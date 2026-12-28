(function () {
  "use strict";
  let lastSyncedTimestamp = 0;

  function extractSlug() {
    return location.pathname.match(/\/challenges\/([^/]+)/i)?.[1] || null;
  }

  function extractDescriptionHtml() {
    const el = document.querySelector(".challenge-body-html, .challenge-text, .problem-statement");
    return el ? el.innerHTML : "";
  }

  function emit(code, language) {
    const slug = extractSlug();
    if (!slug || !code || code.trim().length < 5) return;
    if (window.CodeSyncWitness.lastSubmitAt === lastSyncedTimestamp) return;
    lastSyncedTimestamp = window.CodeSyncWitness.lastSubmitAt;

    const titleEl = document.querySelector(".hr_tour-challenge-name, .ui-icon-chevron-right + span, h1");
    const langEl = document.querySelector(".select2-selection__rendered");
    window.CodeSyncWitness.dispatchAccepted({
      platform: "hackerrank",
      slug,
      title: titleEl?.textContent?.trim() || slug,
      language: language || langEl?.textContent?.trim() || window.CodeSyncWitness.latestLang || "C++",
      url: location.href,
      descriptionHtml: extractDescriptionHtml(),
      code
    });
  }

  // The judge's own answer. "Run Code" goes to /compile_tests and never reaches this point.
  window.CodeSyncWitness.onNetwork(({ url, resData }) => {
    if (!/\/submissions(?:\/|\?|$)/.test(url) || !window.CodeSyncWitness.isRecentSubmit()) return;
    const m = resData?.model;
    if (!m || Array.isArray(m) || !m.status) return;
    if (m.status === "Accepted") emit(m.code || window.CodeSyncWitness.latestCode, m.language);
  });

  // Fallback when the response was not visible. Run Code says "passed the sample test cases", which is not a solve.
  function scan() {
    const since = Date.now() - window.CodeSyncWitness.lastSubmitAt;
    if (!window.CodeSyncWitness.isRecentSubmit(150_000) || since < 5000) return;
    const text = document.body?.innerText || "";
    if (/You (?:have )?(?:successfully )?solved this challenge/i.test(text)) emit(window.CodeSyncWitness.latestCode);
  }

  setInterval(scan, 1500);
})();
