// About: disclaimer, how content was sourced and verified, and data controls.
import { D } from "../data.js?v=62";
import * as St from "../store.js?v=62";
import { h, kicker, link, toast } from "../ui.js?v=62";
import { A, accountsOn } from "../auth.js?v=62";

export function renderAbout() {
  const verified = D.cases.filter((c) => c.verified === "opinion");
  const slides = D.cases.filter((c) => c.verified !== "opinion");
  const opinionEdges = D.relationships.filter((e) => e.basis === "opinion").length;
  const full = D.practice.filter((q) => q.options.every((o) => o.feedback)).length;
  const reset = h("button", { type: "button", class: "btn btn-danger" }, "Erase my progress, notes, and saved items");
  reset.addEventListener("click", () => {
    const where = A.status === "signedIn" ? "in this browser and in your account" : "in this browser";
    if (confirm(`Erase all progress, practice history, notes, and saved items ${where}? This can't be undone.`)) { St.resetAll(); toast("Your data was erased."); location.hash = "#/"; }
  });
  return h("div", { class: "page prose", style: "max-width:820px" },
    h("header", { class: "page-head" }, kicker("About this app"), h("h1", {}, "About & sources")),
    h("h2", { class: "section-title" }, "Educational use only"),
    h("p", { class: "lede" }, D.course.disclaimer),
    h("p", {}, "Explanations are original summaries written for study. Where the app explains something in its own words rather than restating the course materials, the page labels it “Supplementary explanation.”"),
    h("h2", { class: "section-title" }, "How the content was checked"),
    h("ul", {},
      h("li", {}, `${verified.length} case holdings were checked against opinions supplied with the course readings. These cases are labeled “Verified in supplied opinion.”`),
      h("li", {}, `${slides.length} cases follow the lecture slides because their opinions weren't supplied. They're labeled “From course slides,” and details the slides don't cover are left out.`),
      h("li", {}, `${opinionEdges} case-to-case relationships (such as “cites” or “clarifies”) were confirmed in the text of the citing opinion. A neutral “cites” label is used unless the opinion clearly applies, follows, clarifies, or criticizes the other case. “Related” links between cases come from course comparisons, not citations.`),
      h("li", {}, `Statute summaries are paraphrased from the slides, and each statute page links to the official text. The course files include § 107 and a course page reproducing parts of § 512; both are on the Readings page.`),
      h("li", {}, `Opinion links point to Justia (Supreme Court), CanLII (Supreme Court of Canada), and CourtListener, Free Law Project's free archive of U.S. opinions. CourtListener links built from a case's citation were checked to open that opinion; for cases without a reporter citation, or where the citation didn't resolve, the link runs a CourtListener search instead and says so. The app doesn't call CourtListener's API: its API needs a private key, which a public static site can't keep secret.`),
      h("li", {}, `${full} of ${D.practice.length} practice questions explain every answer choice. The rest explain the correct answer and, where written, the wrong ones.`)),
    h("h2", { class: "section-title" }, "Privacy"),
    accountsOn()
      ? h("p", {}, "Progress, practice history, notes, and saved items are stored in this browser. If you sign in, they are also saved to your account so you can continue on another device; only you can read them, and course admins can't. Signing out removes them from this browser.")
      : h("p", {}, "There are no accounts and no server. Progress, practice history, notes, and saved items are stored only in this browser's local storage. Clearing your browser data removes them."),
    h("div", { class: "row" }, reset),
    h("h2", { class: "section-title" }, "Course"),
    h("p", {}, `${D.course.code}: ${D.course.title}, ${D.course.term}. ${D.modules.length} modules. Start with `, link("module", D.modules[0].id), "."),
    h("h2", { class: "section-title" }, "AI assistance"),
    h("p", {}, "This app was built with help from Claude, an AI model made by Anthropic, working from the supplied course materials. The course content was reviewed against those materials as described above."));
}
