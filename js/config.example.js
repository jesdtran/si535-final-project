// Example accounts configuration. Copy the two values into js/config.js.
//
// Where to find them in Supabase: Project Settings → API (or "API Keys").
//   supabaseUrl  the Project URL, like https://abcdefghijklmnop.supabase.co
//   supabaseKey  the publishable key (sb_publishable_...) or, on older projects, the "anon public" key.
//
// Both are public by design: anyone who opens the site can see them in the browser. Access is decided
// by the database rules in supabase/migrations/, not by hiding this key.
//
// NEVER use the secret key (sb_secret_...) or the service_role key here or anywhere in this repository.
// They bypass every access rule. The app refuses to start accounts if it detects one.
export const CONFIG = {
  supabaseUrl: "https://YOUR-PROJECT-REF.supabase.co",
  supabaseKey: "sb_publishable_REPLACE_ME",
};
