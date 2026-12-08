-- Accounts for the SI 519 study companion.
--
-- What this sets up, all enforced inside the database so the browser cannot grant itself access:
--   * public.profiles   one row per account: display name, role (student | admin), disabled flag.
--                       Students read and rename only themselves; only admin functions change role or status.
--   * public.progress   each student's saved study progress (notes, quiz attempts, reviewed items...).
--                       Readable and writable by that student only. Admins cannot read it.
--   * private.*         security-question hashes, recovery checks and an admin audit log. The private
--                       schema is not exposed through the Supabase API; only the functions below touch it.
--   * admin_* functions user search, role changes and disabling, refused unless the caller is an active admin.
--
-- Run it once in the Supabase SQL editor (or with `supabase db push`). See README → Accounts.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
-- Row-level-security policies call private.is_admin() / private.is_active(), so signed-in users need
-- to be able to resolve the schema. They get EXECUTE on those two helpers only; every private table
-- stays revoked.
grant usage on schema private to authenticated;

-- ---------------------------------------------------------------- profiles

create table public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default ''
               check (char_length(display_name) <= 60 and display_name !~ '[[:cntrl:]]'),
  role         text not null default 'student' check (role in ('student', 'admin')),
  disabled     boolean not null default false,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.profiles enable row level security;
-- Supabase grants every new public table to anon and authenticated by default; narrow that.
revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name) on public.profiles to authenticated;   -- column-level: role and disabled are not writable

-- ---------------------------------------------------------------- helpers (private)

create function private.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'admin' and not p.disabled);
$$;

create function private.is_active() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id = auth.uid() and not p.disabled);
$$;

-- The caller's sign-in methods with their times, from the access token's `amr` claim.
create function private.auth_methods() returns table (method text, at timestamptz)
language sql stable set search_path = '' as $$
  select e ->> 'method', to_timestamp((e ->> 'timestamp')::double precision)
  from jsonb_array_elements(
         case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) e
  where jsonb_typeof(e) = 'object' and e ? 'timestamp';
$$;

-- Sensitive changes need a recent sign-in. Signing in again with the password starts a new session
-- whose amr timestamp is "now"; refreshing a token does not reset it.
create function private.require_fresh_auth(max_age interval default interval '10 minutes') returns void
language plpgsql stable set search_path = '' as $$
begin
  if coalesce((select max(at) from private.auth_methods()), '-infinity') < now() - max_age then
    raise exception 'reauthentication_required' using errcode = 'P0001', hint = 'Confirm your password and try again.';
  end if;
end $$;

-- True only for a session opened from a password-reset email: a reset was requested in the last hour
-- and this session was created by an email link after that request.
create function private.in_recovery() returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare sent timestamptz;
begin
  select u.recovery_sent_at into sent from auth.users u where u.id = auth.uid();
  if sent is null or sent < now() - interval '1 hour' then return false; end if;
  return exists (
    select 1 from private.auth_methods() m
    where m.method in ('otp', 'recovery', 'magiclink') and m.at >= sent - interval '5 seconds');
end $$;

-- Block role/status/id changes by anyone except database owners and the admin functions below
-- (which run as the function owner). Column grants already stop this; the trigger is a second lock.
create function private.guard_profile() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated')
     and (new.id is distinct from old.id or new.role is distinct from old.role
          or new.disabled is distinct from old.disabled or new.created_at is distinct from old.created_at) then
    raise exception 'Only an admin can change roles or account status' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger guard_profile before update on public.profiles
  for each row execute function private.guard_profile();

-- Every new account starts as an active student. The display name is the only value taken from the
-- sign-up form; a role in user metadata is ignored.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(btrim(regexp_replace(coalesce(new.raw_user_meta_data ->> 'display_name', ''), '[[:cntrl:]]', '', 'g')), 60))
  on conflict (id) do nothing;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create policy "profiles: read own, admins read all" on public.profiles
  for select to authenticated
  using (id = (select auth.uid()) or (select private.is_admin()));
create policy "profiles: rename own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) and (select private.is_active()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------- progress

create table public.progress (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb
             check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 2000000),
  updated_at timestamptz not null default now()
);
alter table public.progress enable row level security;
revoke all on public.progress from anon, authenticated;
grant select, insert, update, delete on public.progress to authenticated;
-- No admin policy on purpose: progress and notes are private to the student.
create policy "progress: own only" on public.progress
  for all to authenticated
  using (user_id = (select auth.uid()) and (select private.is_active()))
  with check (user_id = (select auth.uid()) and (select private.is_active()));

-- ---------------------------------------------------------------- private tables

create table private.security_answers (
  user_id         uuid primary key references auth.users (id) on delete cascade,
  question        text not null check (char_length(question) between 5 and 200),
  answer_hash     text not null,              -- bcrypt (salted) of the browser's SHA-256 digest; the answer itself is never sent or stored
  failed_attempts int not null default 0,
  locked_until    timestamptz,
  updated_at      timestamptz not null default now()
);
create table private.recovery_checks (
  user_id   uuid primary key references auth.users (id) on delete cascade,
  passed_at timestamptz not null
);
create table private.admin_audit (
  id     bigint generated always as identity primary key,
  actor  uuid,
  target uuid,
  action text not null,
  detail text,
  at     timestamptz not null default now()
);
alter table private.security_answers enable row level security;
alter table private.recovery_checks enable row level security;
alter table private.admin_audit enable row level security;
revoke all on private.security_answers, private.recovery_checks, private.admin_audit from public, anon, authenticated;

-- ---------------------------------------------------------------- student functions

create function public.get_my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', p.id, 'display_name', p.display_name, 'role', p.role, 'disabled', p.disabled, 'created_at', p.created_at,
    'security_question', (select s.question from private.security_answers s where s.user_id = p.id))
  from public.profiles p where p.id = auth.uid();
$$;

create function public.set_display_name(new_name text) returns text
language plpgsql security invoker set search_path = '' as $$
declare clean text := btrim(regexp_replace(coalesce(new_name, ''), '[[:cntrl:]]', '', 'g'));
begin
  if char_length(clean) not between 1 and 60 then
    raise exception 'invalid_display_name' using errcode = '22023', hint = 'Use 1 to 60 characters.';
  end if;
  update public.profiles set display_name = clean where id = auth.uid();
  if not found then raise exception 'not_allowed' using errcode = '42501'; end if;
  return clean;
end $$;

create function public.get_my_progress() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object('data', p.data, 'updated_at', p.updated_at) from public.progress p where p.user_id = auth.uid();
$$;

create function public.save_my_progress(new_data jsonb) returns timestamptz
language sql security invoker set search_path = '' as $$
  insert into public.progress as p (user_id, data, updated_at) values (auth.uid(), new_data, now())
  on conflict (user_id) do update set data = excluded.data, updated_at = now()
  returning p.updated_at;
$$;

create function public.set_security_question(question text, answer_digest text) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); q text := btrim(coalesce(question, ''));
begin
  if uid is null or not private.is_active() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform private.require_fresh_auth();
  if char_length(q) not between 5 and 200 then raise exception 'invalid_question' using errcode = '22023'; end if;
  if coalesce(answer_digest, '') !~ '^[0-9a-f]{64}$' then raise exception 'invalid_answer' using errcode = '22023'; end if;
  insert into private.security_answers (user_id, question, answer_hash)
  values (uid, q, extensions.crypt(answer_digest, extensions.gen_salt('bf', 10)))
  on conflict (user_id) do update
    set question = excluded.question, answer_hash = excluded.answer_hash,
        failed_attempts = 0, locked_until = null, updated_at = now();
end $$;

create function public.remove_security_question() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not private.is_active() then raise exception 'not_allowed' using errcode = '42501'; end if;
  perform private.require_fresh_auth();
  delete from private.security_answers where user_id = auth.uid();
end $$;

-- Recovery step 2 (after the reset email link): which question to ask, if any.
create function public.recovery_security_question() returns text
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.in_recovery() then raise exception 'recovery_link_required' using errcode = '42501'; end if;
  return (select s.question from private.security_answers s where s.user_id = auth.uid());
end $$;

-- Checks the answer. Five wrong answers lock the check for 15 minutes. Works only inside a session
-- opened from a reset email, so it can never stand in for the email link.
create function public.verify_security_answer(answer_digest text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); r private.security_answers%rowtype;
begin
  if not private.in_recovery() then raise exception 'recovery_link_required' using errcode = '42501'; end if;
  select * into r from private.security_answers where user_id = uid for update;
  if not found then return jsonb_build_object('ok', true, 'required', false); end if;
  if r.locked_until is not null and r.locked_until > now() then
    return jsonb_build_object('ok', false, 'locked_until', r.locked_until);
  end if;
  if coalesce(answer_digest, '') ~ '^[0-9a-f]{64}$' and extensions.crypt(answer_digest, r.answer_hash) = r.answer_hash then
    update private.security_answers set failed_attempts = 0, locked_until = null where user_id = uid;
    insert into private.recovery_checks (user_id, passed_at) values (uid, now())
      on conflict (user_id) do update set passed_at = now();
    return jsonb_build_object('ok', true, 'required', true);
  end if;
  if r.failed_attempts + 1 >= 5 then
    update private.security_answers set failed_attempts = 0, locked_until = now() + interval '15 minutes' where user_id = uid;
    return jsonb_build_object('ok', false, 'locked_until', now() + interval '15 minutes');
  end if;
  update private.security_answers set failed_attempts = r.failed_attempts + 1 where user_id = uid;
  return jsonb_build_object('ok', false, 'remaining', 5 - (r.failed_attempts + 1));
end $$;

-- ---------------------------------------------------------------- admin functions

create function public.admin_list_users(search text default '', max_rows int default 50, skip int default 0)
returns table (id uuid, email text, display_name text, role text, disabled boolean,
               email_confirmed_at timestamptz, last_sign_in_at timestamptz, created_at timestamptz, total bigint)
language plpgsql stable security definer set search_path = '' as $$
declare pat text := '%' || replace(replace(replace(btrim(coalesce(search, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not private.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  return query
    select p.id, u.email::text, p.display_name, p.role, p.disabled, u.email_confirmed_at, u.last_sign_in_at, p.created_at,
           count(*) over ()
    from public.profiles p join auth.users u on u.id = p.id
    where u.email ilike pat or p.display_name ilike pat
    order by p.created_at desc
    limit least(greatest(coalesce(max_rows, 50), 1), 200) offset greatest(coalesce(skip, 0), 0);
end $$;

create function public.admin_set_role(target uuid, new_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  if new_role not in ('student', 'admin') then raise exception 'invalid_role' using errcode = '22023'; end if;
  if target = auth.uid() then raise exception 'cannot_change_own_account' using errcode = '42501'; end if;
  update public.profiles set role = new_role where id = target;
  if not found then raise exception 'no_such_user' using errcode = 'P0002'; end if;
  insert into private.admin_audit (actor, target, action, detail) values (auth.uid(), target, 'set_role', new_role);
end $$;

create function public.admin_set_disabled(target uuid, value boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_admin() then raise exception 'admin_only' using errcode = '42501'; end if;
  if target = auth.uid() then raise exception 'cannot_change_own_account' using errcode = '42501'; end if;
  update public.profiles set disabled = coalesce(value, false) where id = target;
  if not found then raise exception 'no_such_user' using errcode = 'P0002'; end if;
  insert into private.admin_audit (actor, target, action, detail)
    values (auth.uid(), target, case when value then 'disable' else 'enable' end, null);
end $$;

-- ---------------------------------------------------------------- function privileges

-- Postgres lets everyone execute new functions, and Supabase also grants them to anon. Lock down,
-- then allow signed-in users only the calls the app makes. Each function checks its own rules.
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_admin(), private.is_active() to authenticated;

revoke execute on function
  public.get_my_account(), public.set_display_name(text), public.get_my_progress(), public.save_my_progress(jsonb),
  public.set_security_question(text, text), public.remove_security_question(),
  public.recovery_security_question(), public.verify_security_answer(text),
  public.admin_list_users(text, int, int), public.admin_set_role(uuid, text), public.admin_set_disabled(uuid, boolean)
  from public, anon;
grant execute on function
  public.get_my_account(), public.set_display_name(text), public.get_my_progress(), public.save_my_progress(jsonb),
  public.set_security_question(text, text), public.remove_security_question(),
  public.recovery_security_question(), public.verify_security_answer(text),
  public.admin_list_users(text, int, int), public.admin_set_role(uuid, text), public.admin_set_disabled(uuid, boolean)
  to authenticated;
