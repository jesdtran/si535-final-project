# Intellectual Property and Information Law

An interactive learning companion for **SI 519: Intellectual Property and Information Law** (University of Michigan School of Information, Fall 2026). Students can check the syllabus and upcoming deadlines, work through the course week by week, look up concepts, cases, and statutes, see how they connect, check their understanding, and keep notes. Progress and notes are saved in the browser, and, once accounts are turned on, in each student's own account so they can pick up on another device.

It's a static site: plain HTML, CSS, and JavaScript modules reading JSON files, with no build step and no AI service. The only outside request is for the IBM Plex fonts from Google Fonts; if it's blocked, the site falls back to system fonts. **Accounts** (sign-in, roles, password reset, synced progress) are optional and use Supabase Auth and a Supabase Postgres database; with an empty `js/config.js` the site runs exactly as before, with no accounts. See [Accounts](#accounts).

> **Educational use only.** This companion site is a supplemental learning resource for SI 519. It is not legal advice and does not replace the assigned readings, lectures, or the instructor's guidance.

## Quick start

**Live site:** <https://jesdtran.github.io/si535-final-project/>

**Run it yourself.** You need only Python 3 (already on macOS and most Linux) and a web browser. No packages, no build step, and no API keys:

```bash
git clone https://github.com/jesdtran/si535-final-project.git
cd si535-final-project
python3 -m http.server 8000
```

Open <http://localhost:8000>. Every course feature works, with progress and notes saved in your browser. `js/config.js` holds the class's Supabase project URL and public key, so the account pages talk to that project, but its email links always return to the published site. To run without accounts, empty both values in `js/config.js`; to use your own project, follow [Set up Supabase](#set-up-supabase-one-time).

**Try the account system without Supabase** (needs Node 20 or later): `cd tests/accounts && npm install && npm run mock`, then open <http://localhost:8531/si-535-final-project/>. Synthetic test accounts are in `tests/accounts/seed.mjs`. `npm test` runs the 18 database-permission tests.

| What | Needed? |
| --- | --- |
| Python 3 | Yes, to serve the files (any static server works) |
| Node 20+ | Only for the account tests and local stand-in |
| Supabase project | Only for real accounts; the publishable key in `js/config.js` is public by design. Never add a secret or `service_role` key |

### Note formatting

Every note editor (reading panel, Notes tab, “Take a note”, and “Add a note here” on case and concept pages) has a Canvas-style toolbar: bold, italic, underline, strikethrough, highlight, heading, bulleted and numbered lists, quote, clear formatting, undo and redo. Shortcuts: ⌘/Ctrl+B, I, U; ⌘/Ctrl+Shift+H to highlight; typing `- `, `1. `, `### ` or `> ` at the start of a line starts a list, heading or quote. On phones the toolbar is one row that scrolls sideways.

Notes are still stored as plain text with a few marks (`**bold**`, `*italic*`, `++underline++`, `~~strike~~`, `==highlight==`, `### heading`, `- item`, `1. item`, `> quote`), so backup, restore, search and Markdown export are unchanged. `js/editor.js` converts between that text and the editor; notes are displayed from text nodes only, and pasted or dropped content goes in as plain text, so nothing typed or pasted is ever run as HTML. Older plain-text notes display as before.

## The eight sections

| Tab | What it does |
| --- | --- |
| **Overview** | A dashboard built only from your own activity: overall and per-module progress, continue learning, recently viewed items, recent notes, saved materials, practice results by area of law, and rule-based recommendations (missed questions, unfinished modules, unreviewed concepts, weakest practice area). It also lists the next deadlines from the syllabus. |
| **Syllabus** | The course syllabus: class time and location, instructor and GSI contacts and office hours, description and learning objectives, every deadline with a color status tag (Overdue in red, Due today, 1–3 days left, 4–7 days left, Later, Submitted; computed from the device's date) and a “Submitted” checkbox students tick for their own tracking (saved in the browser, not connected to Canvas), plus a button to mark everything before today as submitted, the weekly schedule with before- and after-class assignments (a pinned “Jump to” rail of week chips takes you straight to any week and highlights the week you are reading), assignment descriptions (the Legal Analysis, Advocacy Brief and Recorded Presentation each show their rubric's point summary with **Read the instructions** and **Read the grading rubric** buttons that open them on the site (an assignment page at `#/assignments/<id>` with Instructions and Grading rubric tabs, a jump list of criteria, and every criterion's levels, points and descriptions; the tables stack on phones), plus links to the printable PDFs from Canvas in `files/assignments/`; the Legal Analysis rubric follows Canvas except that Legal Research and Selection of Authorities is worth 25 points, as in the course's Word rubric, so it totals 140 like the syllabus; that criterion's level ranges copy the other 25-point criterion, at the course team's direction), point breakdown and grading scale, and course policies. Readings that have a case or statute page in the app link to it. |
| **Readings** | All 40 course files, week by week, readable on the site: 28 court-opinion files (most are instructor-edited excerpts; Sony has separate Week 6 and Week 7 excerpts), two Congressional Research Service reports, two course handouts (the Copyright Primer and the § 512 page), four Cornell LII reference pages (§ 107 and the Wex entries on defamation, trademark and patent), and four copyrighted publications posted at the course team's request (Kerr's "How to Read a Legal Opinion"; a scanned casebook excerpt with Easterbrook, Lessig and Frischmann; Reimann's introduction to the Yahoo! symposium; and the National Constitution Center's First Amendment briefing), each with its source named. PDFs open in the browser's own viewer (embedded on larger screens; "Open PDF full screen" on phones). The three Word files were converted to formatted text. While reading, **Take notes** (or the floating "Take a note" button) opens a notes panel docked **beside** the file (pinned while you scroll) or **below** it; the student picks, and the choice is remembered. In **below**, the reading and the notes share one screen: the reading scrolls in its own area on top, the notes fill the rest, and two handles size the reading: the bar under it makes it taller or shorter, and the bar on its right edge makes it wider or narrower (drag them, or focus one and use the arrow keys; double-click to reset). In **beside**, the bar between the reading and the notes makes the reading wider or narrower, and the bar under a PDF makes it taller or shorter. The sizes are remembered, separately for each layout. Below 1000px wide it always sits below. The title field can be hidden (**Hide title**) to focus on writing; closing the panel then asks for a name, defaulting to “Untitled Notes”, then “Untitled Notes 1”, “Untitled Notes 2”, and so on. The panel keeps one running note per reading, saves as you type, and attaches it to the case (or the week's module), so it also appears in Notes and on the case page. Syllabus readings, module "From the syllabus" boxes and case pages link to the matching file. Week 3's files appear as "Also in the course files", because the syllabus lists Week 3's readings as TBD. **In the courts now** follows new and ongoing cases on 14 course topics (from `data/watch.json`): each topic has a “Newest decisions” and a “Newest filings” link that runs a live CourtListener search sorted newest first, so it stays current with no upkeep. It is not a curated list, and the page says so. Module pages show the topics for that week. Another section, **Cases without a course file**, lists the 12 cases the course discusses whose opinions aren't in the files, each linked to CourtListener (Free Law Project's free archive of U.S. opinions); case pages without a course file get the same link as their main button. |
| **Modules** | Chronological list plus detail. Each module has its overview, learning objective, reading notes, key concepts and terms, cases, statutes, the course comparison table, practice exercises with model analyses, flashcards, sources, previous/next and related modules, and module notes. Every material can be marked reviewed. A “From the syllabus” box lists that week's assigned readings and after-class work. |
| **Learn** | A searchable knowledge base with Concepts, Court Cases, Statutes, and Glossary. Filter by keyword, area of law, module, concept, or case. Concept, case, and statute pages link to each other; any item can be saved, marked reviewed, or given a note. **Compare cases** puts two cases side by side with shared concepts, computed differences, and any verified direct relationship. |
| **Connections** | An interactive knowledge graph (zoom, pan, search, filters by node type, relationship type, and area). It starts from one item and expands outward. Selecting a node or connection explains it. A **Table view** lists the same connections for screen readers and keyboard users. |
| **Practice** | 64 multiple-choice questions (knowledge checks, hypotheticals, case analysis, compare-and-contrast, misconceptions), filterable by module, area, concept, case, type, or previously missed. Feedback explains why the correct answer is right and why the chosen answer is wrong, then links to the concepts, cases, and statutes to review. |
| **Notes** | My Notes (create, edit, delete, search, organize by module and topic, attach to an item, autosave, export to Markdown, download a backup and restore it in another browser) and Saved Materials. A round pencil button (it expands to show **Take a note** on hover or keyboard focus) on every other page opens a note dialog that attaches the note to the module, concept, case, or statute being viewed. |

An **About & sources** page (in the sidebar) explains how content was checked and lets a student erase their saved data.

## Running it locally

The app loads JSON with `fetch`, which browsers block for pages opened straight from disk. Serve the folder instead:

```bash
cd si-535-final-project
python3 -m http.server 8000
```

Then open <http://localhost:8000>. With both values in `js/config.js` empty, accounts are off.

To try the account pages without a Supabase project, run the local stand-in (Node 20 or later). It serves the site with a test configuration, a fake email outbox, and the real database rules running in an in-memory Postgres:

```bash
cd si-535-final-project/tests/accounts
npm install
npm run mock      # then open http://localhost:8531/si-535-final-project/
```

Its synthetic accounts and passwords are in `tests/accounts/seed.mjs`. Email links appear at <http://localhost:54331/__outbox>.

## Look and branding

Colors follow the University of Michigan brand palette (brand.umich.edu): Michigan Blue `#00274C` and Maize `#FFCB05` for the sidebar, links, and buttons, with supporting colors (Taubman Teal, Ross Orange, Wave Field Green, A2 Amethyst, Law Quad Stone) used only as section accents. Maize is never used for text on a light background. Type is IBM Plex, one of the brand's general-use typefaces.

Each page section is a card with a colored top edge and a matching heading (`cardify()` in `js/ui.js` groups each `h2.section-title` with the content after it). The heading text always names the section, so color is never the only cue. All heading, link, and nav text meets WCAG AA contrast in light and dark themes.

The site uses no U-M logos, Block M, seal, or university photography. U-M's guidelines reserve the marks for official units, sponsored student organizations, and licensed vendors, and a course companion made by an individual isn't clearly covered. Check with the university's brand team before adding any.

## Publishing on GitHub Pages

1. Push this folder's contents to a GitHub repository (the files can sit at the repository root or in `/docs`).
2. In **Settings → Pages**, choose **Deploy from a branch**, pick the branch and folder, and save.

**After editing CSS or JavaScript,** raise the `?v=` number everywhere it appears (`index.html`, every `import` in `js/`, and the data fetch in `js/data.js`) so returning visitors don't get a stale cached file. All copies must use the same number.

All paths are relative, so it works at `https://<user>.github.io/<repo>/`. Routes use the URL hash (`#/learn/cases/feist`), so every page can be bookmarked or shared and no server rewrites are needed.

## Project layout

```
index.html            App shell: sidebar navigation and main region
css/styles.css        All styling (light and dark themes)
js/main.js            Boot, router, sidebar and theme
js/router.js          Hash routing helpers
js/data.js            Loads data/*.json, builds indexes, search, relationship vocabulary
js/store.js           Shared learner state persisted to localStorage ("lic:v3")
js/ui.js              DOM helper and shared components (save, review, notes panel)
js/editor.js          Note formatting: toolbar editor and safe display of formatted notes
js/views/*.js         One file per tab: overview, syllabus, readings, modules, learn, connections, practice, notes, about,
                      plus account.js (sign in, sign up, confirm, reset, settings) and admin.js (manage users)
js/auth.js            Accounts: Supabase Auth session, email links, account calls
js/sync.js            Saves each signed-in student's progress to their account and loads it on other devices
js/config.js          Supabase project URL and publishable key (empty = accounts off); see js/config.example.js
js/vendor/            Supabase JavaScript client 2.120.0 (MIT license), served from the site, not a CDN
data/*.json           All course content (see below)
supabase/migrations/  Database tables, access rules and account functions (run once in Supabase)
supabase/templates/   The two email templates (confirm sign-up, reset password)
tests/accounts/       Permission tests (PGlite) and the local stand-in for trying accounts without Supabase
```

## Data model

Every item has a stable `id` used in URLs, links, and saved progress. Items reference each other by ID instead of repeating text.

| File | Contents |
| --- | --- |
| `course.json` | Course name, term, recurring question, disclaimer, non-class weeks |
| `areas.json` | Areas of law |
| `modules.json` | One entry per module: `sections` (reading notes), `glossaryIds`, `caseIds`, `conceptIds`, `statuteIds`, `principleIds`, `comparison`, `exercises`, `flashcards`, `practiceIds`, `related`, `sources`, `prev`/`next` |
| `concepts.json` | `definition`, `explanation`, `purpose`, `howItWorks`, `framework`, `limitations`, `examples`, `misconceptions`, `statutes`, `modules`, `sources` |
| `cases.json` | `name`, `citation`, `court`, `year`, `facts`, `proceduralHistory`, `issue`, `governingLaw`, `holding`, `reasoning`, `significance`, `courseRelevance`, `nuances`, `verified` (`"opinion"` or `"slides"`), `source`, `opinionUrl`, `courtListener` (`url`, `kind`) |
| `statutes.json` | `citation`, `purpose`, `provisions`, `explanation`, `url` |
| `principles.json` | Cross-cutting ideas from Week 1 (Lessig's four modalities, the law of the horse, technological assumptions) |
| `glossary.json` | Terms with definitions, modules, and an optional `conceptId` |
| `practice.json` | Questions with `type`, `options[].feedback`, `explanation`, `conceptIds`, `caseIds`, `statuteIds`, `open` (true for hypotheticals that are open to argument) |
| `relationships.json` | Typed edges: `source`, `target`, `type`, `basis`, `note` |
| `readings.json` | One entry per course file: `id`, `title`, `week`, `case` (if it is a case in the app), `kind`, `format` (`pdf`, `text`, or null if not posted), `file` (path under `readings/`), page count or word count, and a provenance `note` |
| `assignments.json` | Instructions and grading rubric for each assignment shown on its in-site page. Instructions were converted from the course's Word files and checked against the Canvas print; rubric criteria, levels and points come from the Canvas rubric PDFs |
| `syllabus.json` | Class information, description, objectives, `assignments`, `points`, grading `scale`, `due` (`[name, ISO date, week or assignment id]`), `weeks` (readings with optional `case`/`statute`/`href` links, after-class work, linked `module`), and `policies` |
| `watch.json` | `title`, `modules`, `cases` (related course cases), `q` (CourtListener query). Links sort by CourtListener's own `order_by` values: `dateFiled desc` for opinions (`type=o`), `entry_date_filed desc` for federal docket filings in RECAP (`type=r`). Edit this file to add, drop or reword topics. |

**CourtListener links.** `kind: "opinion"` links are built from the case's own reporter citation (`/c/<reporter>/<volume>/<page>/`) and were checked on Dec 7, 2026 to open that opinion (19 cases). Where a case has no reporter citation, or the citation didn't resolve (Alice, Cox), `kind: "search"` runs a CourtListener search for the case name, and the page says it's a search. The app links out instead of calling CourtListener's API, because the API needs a private key that a public static site can't keep secret, and CourtListener pages can't be embedded.

**Relationship types.** `illustrates` (case → concept), `governed-by` (concept → statute), `related` (conceptual link), and the case-to-case types `cites`, `applies`, `follows`, `distinguishes`, `clarifies`, `narrows`, `criticizes`, `overrules`. `belongs-to` (item → area) and `introduces` (module → item) are derived from the `areas` and module ID lists when the app loads.

**Basis.** `opinion` means the relationship was confirmed in the citing opinion's text. `course` means a conceptual link drawn from the course materials (for example, two cases compared in a module), not a citation.

### Editing content

Edit the JSON files directly and reload. To add a case: add it to `cases.json`, add its ID to the module's `caseIds`, and add `illustrates` edges in `relationships.json` for the concepts it demonstrates. Only add a case-to-case edge when the citing opinion shows it, and use `cites` unless the opinion clearly applies, follows, distinguishes, clarifies, narrows, criticizes, or overrules the other case. Run any JSON validator before publishing; a syntax error stops the app from loading.

## What's saved, and where

Everything a student does is stored in their own browser's `localStorage` under `lic:v3`: reviewed materials, saved items, notes, recently viewed items, practice attempts, the current comparison, and theme. Without accounts, nothing is sent anywhere. With accounts on, a signed-in student's progress (everything above except display settings such as theme and reader layout) is also saved to their row in the `progress` table, which only they can read or write; see [Accounts](#accounts). Signing out removes it from the browser. **Erase my saved data** on the About page also clears the copy in the account when the student is signed in. Because notes live in one browser, the Notes tab offers **Download backup** (a JSON file of notes and saved items) and **Restore from backup**, which adds new notes and keeps the most recently edited copy of any note found in both; restoring never deletes anything. Progress from the earlier version (`lic:v2`) is migrated on first load.

## Accounts

Accounts are optional. With an empty `js/config.js` (the default), none of this appears and the site works as before. Once connected to Supabase:

- **Students** sign up with name, email and password, confirm their email from a link, then sign in. They stay signed in across refreshes and visits. After signing in they return to the page they were on (or were trying to open). In **Account settings** they can change their display name and password, set, change or remove an optional security question, see their sync status, sign out, or sign out of all devices.
- **Forgot password** sends a single-use link that expires after an hour. The page shows the same confirmation for any address, so it doesn't reveal who has an account. Expired or already-used links say so and offer a new one.
- **Progress follows the student.** Notes, practice attempts, reviewed items, saved materials, the case comparison and submitted-deadline checkmarks are saved to the student's account and loaded on any device they sign in on. Work done before signing in is added to the account at first sign-in. Signing out removes it from the browser. Display settings (theme, reader layout) stay with the device.
- **Admins** get **Manage users** in the sidebar: search by name or email, see role, status (Active, Disabled, Email not confirmed), join date and last sign-in, change a user's role, and disable or re-enable an account. Admins can't see students' notes, progress or security answers.

### How access is enforced

The browser never decides who can see or change what. `supabase/migrations/20261207120000_accounts.sql` sets the rules inside the database:

| Data | Who can read | Who can change |
| --- | --- | --- |
| `profiles` (name, role, disabled) | the student (own row); active admins (all rows) | the student, display name only. Role and status change only through the `admin_set_role` / `admin_set_disabled` functions, which refuse anyone who isn't an active admin. Column privileges and a trigger both block direct edits. |
| `progress` (study data) | the student only | the student only. No admin access. |
| `private.security_answers`, `private.recovery_checks`, `private.admin_audit` | nobody through the API (the `private` schema isn't exposed, and every privilege is revoked) | only the account functions |

New accounts are always students, even if a sign-up request asks for another role. A disabled account loses access to its data and all admin powers immediately; the app signs it out with a message. Admins can't change their own role or disable themselves, so the last admin can't lock everyone out. Each admin action is recorded in `private.admin_audit` (viewable in the Supabase SQL editor).

Editing browser storage or opening `#/admin` directly doesn't help: the page asks the database, and the database refuses (tested below).

### Set up Supabase (one time)

1. Create a project at supabase.com (the free tier is enough for a class).
2. **SQL Editor:** paste and run `supabase/migrations/20261207120000_accounts.sql`. (Or, with the Supabase CLI linked to the project, `supabase db push`.)
3. **Authentication → Sign In / Providers → Email:** keep Email enabled; turn on **Confirm email** and **Secure password change**; set the minimum password length to 8 or more. Keep the email link (OTP) expiry at 3600 seconds, which the pages describe as "an hour".
4. **Authentication → URL Configuration:**
   - **Site URL:** `https://<user>.github.io/<repo>` with no trailing slash. The email templates build links from it.
   - **Redirect URLs:** add `https://<user>.github.io/<repo>/**`, and `http://localhost:8000/**` if you also test locally.
5. **Authentication → Emails → Templates:** replace **Confirm signup** and **Reset password** with the contents of `supabase/templates/confirm-signup.html` and `reset-password.html`. They send students to the site with a one-time token that the site uses only after the student clicks **Confirm my email** or **Continue**. That keeps link-preview scanners from using up the link, and the link works on any device. (Supabase lets you edit templates only after you set up custom SMTP in step 6. Until then the default templates work too, but only when the link is opened in the same browser that asked for it; the site tells students so.)
6. **Email delivery:** Supabase's built-in email sender allows only a few emails per hour and is meant for testing. For a class, set up custom SMTP under **Authentication → Emails → SMTP Settings** (for example, a university or transactional email account).
7. **Project Settings → API Keys:** copy the **Project URL** and the **publishable** key (`sb_publishable_…`; older projects call it the `anon` key) into `js/config.js`. See `js/config.example.js`. The publishable key is meant to be public. **Never** use the secret or `service_role` key in this repository; the app refuses to start accounts if it sees one.
8. Raise the `?v=` number (see Publishing) and publish.

Testing locally against the real project: serve the folder on port 8000 as above and add `http://localhost:8000/**` to Redirect URLs. Email links always open the Site URL, so open them, then continue there, or temporarily point Site URL at `http://localhost:8000`.

### Create the first admin

Admin rights can't be granted from the website, only from Supabase's own dashboard, which runs as the database owner:

1. Sign up on the site with your own email and confirm it.
2. In Supabase, open **SQL Editor** and run, with your email:
   ```sql
   update public.profiles set role = 'admin'
   where id = (select id from auth.users where email = 'your-uniqname@umich.edu');
   ```
3. Reload the site. **Manage users** appears in the sidebar. Make any other admins from there.

### Security questions, and their limit

Students can set an optional security question in Account settings. Changing or removing it requires their current password, and the database also requires a sign-in within the last 10 minutes. The answer is normalized (case and spacing ignored), hashed with SHA-256 in the browser, and stored only as a salted bcrypt hash of that hash. It's never sent back to the browser and never shown to admins. During a reset, the question is asked only **after** the student opens a valid reset link. The database accepts answers only from a session created by a reset email within the last hour. Five wrong answers lock the question for 15 minutes.

**Limitation.** Supabase Auth has no setting that makes a password change wait for an extra check. The question is therefore enforced by this site's reset page, not by Supabase. Someone who already controls a student's email could open the reset link and call Supabase's password API directly, skipping the question. The verified email link remains the real recovery method. The question adds a step for people using the site normally, but it isn't a security guarantee, and it never grants access on its own. Supabase doesn't log request bodies by default. Don't turn on statement-level logging (such as pgaudit) for the account functions, so answers stay out of logs.

### Disabled accounts

Disabling an account takes effect in the database at once: its data and functions are refused, and the app signs it out with a "this account has been disabled" message. Supabase Auth itself still accepts the password, so to block sign-in at the Auth level as well, also use **Authentication → Users → Ban user** (or delete the user, which deletes their profile and progress too).

### Sessions

The Supabase session is kept in this browser's `localStorage` (`lic-auth`) and refreshed automatically, so students stay signed in across refreshes. If a session expires or is ended elsewhere (for example **Sign out of all devices**), the site shows "Your session ended" with a sign-in link that returns to the same page. Changes not yet saved are kept aside for that student and added back when they sign in again; nothing is shown to the next person using the browser. Session lifetime settings are under **Authentication → Sessions** in Supabase.

### Testing

```bash
cd tests/accounts
npm install
npm test        # 18 permission tests against the real migration in PGlite (Postgres)
npm run mock    # the local stand-in for trying every page in a browser
```

The permission tests use synthetic accounts and check, as the real `authenticated` and `anon` database roles:
- New accounts are students, even when the sign-up asks for admin.
- Anonymous visitors can't read or call anything.
- A student sees only their own profile and progress.
- A student can't overwrite, insert or delete another student's progress.
- A student can't promote themselves or re-enable themselves.
- A student calling admin functions directly is refused.
- Private tables and helper functions are unreachable.
- Admins can list, search, change roles and disable accounts, but can't change their own account.
- Admins can't read progress.
- Disabled accounts and disabled admins lose access.
- Security-question changes need a recent sign-in.
- Answers are stored as bcrypt hashes.
- Answers are accepted only from a reset-email session, with five tries and then a lock.
- Deleting a user removes their data.

`tests/accounts/mock-supabase.mjs` imitates the parts of Supabase Auth the site uses, so the pages can be tried end to end. It's test tooling only and must never be deployed.

### Known limits

- Progress sync keeps one copy per student. When copies meet (signing in, or unsaved changes after a session ended), notes and other items are combined. If two devices edit at the same moment, the later save wins. A note deleted on one device can come back if another device saves an older copy before it reloads.
- Changing the account email and deleting one's own account aren't in the site. Admins can do both in the Supabase dashboard.
- If you publish the whole folder, GitHub Pages also serves `supabase/` and `tests/`. They contain no secrets; the test passwords work only in the local stand-in. To keep them off the site, publish from a folder without them.

## How content was checked

- **Holdings.** 27 case holdings were compared with the opinions supplied with the readings (ten were added on Dec. 7, 2026: Reno, Zippo, Zeran, Sony, ROSS, ProCD, Rosenbach and Mobley, whose opinions arrived that day, plus Carpenter and FTC v. Wyndham, whose excerpts were already on the Readings page. ROSS's court, date and holding were corrected from the opinion, Carpenter's holding now says the seven-day threshold comes from the slides, and these cards gained a procedural history). Those cases are labeled "Verified in supplied opinion." The rest follow the lecture slides and are labeled so.
- **Case-to-case relationships.** 18 relationships were confirmed in the citing opinion's text (for example, Grokster *clarifies* Sony; Kadrey *criticizes* Bartz on market harm; Feist *follows* Burrow-Giles). No supplied opinion distinguishes, narrows, or overrules another course case, so those labels aren't used. Mentions of similarly named but different cases (Barnes v. Yahoo!, Cox v. Louisiana, Meyers Bros. Parking) were excluded.
- **Supplementary explanations.** Concept pages label each section either "Course materials" or "Supplementary explanation" (written for this app to explain course material).
- **Statutes.** Statute pages paraphrase the slides and link to Cornell LII (or the Illinois General Assembly for BIPA). The course files include the text of § 107 and a course page reproducing parts of § 512; those two pages say so and point to the Readings copy.
- **Opinion links.** Supreme Court cases link to Justia and Equustek to CanLII. Other cases use a labeled CourtListener search rather than a guessed direct link.
- **Syllabus.** Taken from the Fall 2026 syllabus. Policy text is lightly condensed and written in the third person ("the instructor"); two typos were corrected. Week 3's readings and Reflection 3's title are shown as not listed, as in the syllabus. Update `syllabus.json` if the schedule changes.
- **Practice feedback.** All 64 questions explain every answer choice. The notes on wrong answers are explanations written for the app from the course materials, not quotations from them; if a future question lacks a note for a choice, the app says so instead of inventing one.

## Modules and sources

| Module | Cases (✓ = holding checked against a supplied opinion) |
| --- | --- |
| Week 1 · Introduction to Information Law & Regulatory Frameworks | Reno v. ACLU ✓ |
| Week 2 · Jurisdiction & the Borderless Internet | Zippo ✓, Yahoo! v. LICRA (slides and the Reimann article), Google v. Equustek ✓ |
| Week 3 · Speech Rights | none; built from the two CRS readings |
| Week 4 · Defamation, Section 230, & Harmful Speech | Zeran v. AOL ✓, Anderson v. TikTok ✓ |
| Week 5 · Copyright I: Foundations | Burrow-Giles v. Sarony ✓, Feist v. Rural ✓ |
| Week 6 · Copyright II: Fair Use | Sony ✓, Authors Guild v. Google ✓, Fox News v. TVEyes ✓; lecture: Apple v. Corellium, Capitol Records v. ReDigi |
| Week 7 · Copyright III: Secondary Liability | Sony ✓, MGM v. Grokster ✓, Cox v. Sony Music ✓; lecture: Napster, Shelter Capital (Veoh) |
| Week 8 · Copyright IV: Generative AI | Thaler v. Perlmutter ✓, Thomson Reuters v. ROSS ✓, Bartz v. Anthropic ✓, Kadrey v. Meta ✓ |
| Week 9 · Trademarks and Patent Law | Matal v. Tam ✓, Myriad ✓; lecture: Iancu v. Brunetti, Alice v. CLS Bank |
| Week 10 · Contracts as Private Information Law | ProCD ✓, Berman ✓, hiQ v. LinkedIn (2022) ✓; lecture: Davidson, Meyer v. Uber |
| Week 11 · Privacy, Surveillance, & Data Governance | Carpenter ✓, FTC v. Wyndham ✓, Rosenbach ✓; lecture: Cothron, U.S. v. Smith, U.S. v. Chatrie |
| Week 12 · Accountability, Liability, & Emerging Problems | In re Social Media ✓, Mobley v. Workday ✓, Amazon v. Perplexity ✓; lecture: Garcia v. Character Technologies |
| Weeks 14–15 · Advocacy | no cases; built from the Week 14 slides and the Advocacy Brief Instructions |

Week 13 (Thanksgiving) has no class. The Week 15 roundtables are covered inside the Weeks 14–15 module.

### Source gaps

These sources were not available, so the related content follows the lecture slides:

- **Opinions not supplied:** Yahoo! v. LICRA (the Reimann article is supplied, not the decisions) and all lecture examples. Their pages are labeled "From course slides; opinion not supplied" and omit anything the slides don't cover.
- **Mobley:** the supplied order leaves out the court's discussion of the employment-agency theory (only its conclusion dismissing that theory remains), and the card's note about 2025 collective certification comes from the slides.
- **Week 1:** the Lessig/Easterbrook reading is a scan with no text layer, so it couldn't be used.
- **Week 3:** there is no lecture deck or outline, and the Week 3 briefing document wasn't supplied. The module is built from CRS R47986 (pp. 1–8) and CRS IF11072.
- **Other missing readings:** the Week 2 Personal Jurisdiction Primer.

## What must stay out of this repository

Keep the raw course archive, attendance, grades, rosters, student submissions, group work, and any other private records outside this folder and out of Git. `.gitignore` excludes `.DS_Store`, `*.zip` archives, `.env` files, keys and local Supabase state as a backstop. The app contains no student data: student accounts and progress live only in the Supabase project, never in this repository. Never commit a Supabase secret or `service_role` key; the app needs only the publishable key.

## Accessibility

- Semantic landmarks, one `h1` per page, a skip link, and labeled form controls. Focus moves to the page heading on navigation, and a live region announces saves, answers, and filter results.
- Every feature works from the keyboard with a visible focus outline. In the graph, Tab moves between items, Enter selects, and E expands an item's connections.
- Information is never conveyed by color alone: graph items differ by shape and text label, connections by line style and label, and answer feedback by text ("Correct answer", "Your answer").
- The Table view is a full text alternative to the graph.
- Light, dark, and system themes, switched with an icon button in the sidebar footer (monitor = system, sun = light, moon = dark; the button names the current and next theme for screen readers); responsive down to phone width.

## Disclaimer and AI-use disclosure

This is a study aid, not legal advice. Case summaries are teaching paraphrases; read the assigned materials.

The app and its content were drafted with the help of an AI assistant (Claude, by Anthropic), working from the SI 519 teaching materials: syllabus, lecture slides and outlines, activity sheets, assignment instructions, and the supplied readings. All content should be reviewed by the course team before students rely on it.
