(function () {
  "use strict";
  let lastSyncedTimestamp = 0;

  function extractSlug() {
    return location.pathname.match(/\/(?:problems|problem)\/([A-Za-z0-9_-]+)/i)?.[1] || null;
  }

  function extractDifficulty() {
    const el = document.querySelector("[class*='difficulty'], .level");
    if (el) {
      const t = el.textContent.trim().toLowerCase();
      for (const lvl of ["school", "basic", "easy", "medium", "hard"]) {
        if (t.includes(lvl)) return lvl[0].toUpperCase() + lvl.slice(1);
      }
    }
    return "Easy";
  }

  function extractLanguage() {
    const picker = document.querySelector(
      ".divider.text, .lang-selector, [class*='language'] button, select[name*='lang']"
    );
    return (picker?.value || picker?.textContent || window.CodeSyncWitness.latestLang || "C++").trim();
  }

  function extractDescriptionHtml() {
    const el = document.querySelector(
      "[class*='problems_problem_content'], .problems_problem_content__Xm_eO, .problem-statement"
    );
    return el ? el.innerHTML : "";
  }

  function scoutEditorCode() {
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = chrome.runtime.getURL("gfg-scout.js");
      const handler = (ev) => {
        if (ev.source === window && ev.data?.type === "ALGOC_GFG_CODE") {
          window.removeEventListener("message", handler);
          s.remove();
          resolve(ev.data.code || "");
        }
      };
      window.addEventListener("message", handler);
      (document.head || document.documentElement).appendChild(s);
      setTimeout(() => {
        window.removeEventListener("message", handler);
        s.remove();
        resolve("");
      }, 1500);
    });
  }

  async function scan() {
    if (!window.CodeSyncWitness.isRecentSubmit(150_000)) return;
    if (window.CodeSyncWitness.lastSubmitAt === lastSyncedTimestamp) return;

    const text = document.body?.innerText || "";
    if (!/Problem Solved Successfully|All test cases passed/i.test(text)) return;

    const slug = extractSlug();
    if (!slug) return;

    let code = window.CodeSyncWitness.latestCode;
    if (!code || code.trim().length < 5) {
      code = await scoutEditorCode();
    }
    if (!code || code.trim().length < 5) return;

    lastSyncedTimestamp = window.CodeSyncWitness.lastSubmitAt;
    const titleEl = document.querySelector("[class*='ProblemHeading'] h3, h3, h1");

    window.CodeSyncWitness.dispatchAccepted({
      platform: "gfg",
      slug,
      title: titleEl?.textContent?.trim() || slug,
      difficulty: extractDifficulty(),
      language: extractLanguage(),
      url: location.href,
      descriptionHtml: extractDescriptionHtml(),
      code
    });
  }

  const observer = new MutationObserver(() => scan());
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  setInterval(scan, 1500);
})();
