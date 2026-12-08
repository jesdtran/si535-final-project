// Synthetic test accounts for the local stand-in (mock-supabase.mjs) only. Not real people, and these
// passwords exist nowhere else. Never create these accounts in a real Supabase project.
export const SEED = [
  { email: "gsi.admin@example.com", password: "Admin-test-519!", name: "Test Admin", role: "admin" },
  {
    email: "alpha.student@example.com", password: "Alpha-test-519!", name: "Alpha Student", role: "student",
    progress: {
      reviewed: { "case:reno": "2026-11-02T15:00:00.000Z", "module:week01": "2026-11-02T15:05:00.000Z" },
      bookmarks: [{ type: "case", id: "zippo", at: "2026-11-03T10:00:00.000Z" }],
      notes: [{ id: "nseed1", title: "Sample note: Reno v. ACLU", body: "<p>Sample synthetic note for testing sync.</p>", attach: { type: "case", id: "reno" }, module: "week01", topic: "", created: "2026-11-02T15:10:00.000Z", updated: "2026-11-02T15:10:00.000Z" }],
      recent: [{ type: "case", id: "reno", at: "2026-11-02T15:00:00.000Z" }],
      attempts: [{ qid: "week01-q1", choice: 0, correct: true, at: "2026-11-02T15:20:00.000Z" }, { qid: "week01-q2", choice: 1, correct: false, at: "2026-11-02T15:21:00.000Z" }],
      compare: ["reno", "zippo"], revealed: {}, submitted: {},
    },
  },
  { email: "beta.student@example.com", password: "Beta-test-519!", name: "Beta Student", role: "student",
    progress: { notes: [{ id: "nseed2", title: "Beta's private note", body: "<p>Only Beta should ever see this.</p>", attach: null, module: null, topic: "", created: "2026-11-04T09:00:00.000Z", updated: "2026-11-04T09:00:00.000Z" }] } },
];

// Used in the browser walkthrough to try sign-up, email confirmation and password reset from scratch
// (created through the sign-up page, so it is not in SEED). Passwords: at sign-up, after "Change password"
// in account settings, and after the reset-link test. Security-question answer used in the walkthrough too.
export const SIGNUP_TEST = { email: "gamma.student@example.com", name: "Gamma Student", password: "Gamma-test-519!", changedPassword: "Gamma-change-519!", newPassword: "Gamma-reset-519!", securityAnswer: "Ann Arbor Open" };
