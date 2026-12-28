(function () {
  "use strict";
  const emitted = new Set();

  function slugFromUrl() {
    return location.pathname.match(/\/problems\/([^/]+)/i)?.[1] || null;
  }

  function extractDescriptionHtml() {
    const el = document.querySelector('[data-track-load="description_content"]');
    return el ? el.innerHTML : "";
  }

  function handleAccepted(submissionId, fallbackCode, fallbackLang) {
    const slug = slugFromUrl();
    const key = submissionId || `slug:${slug}:${window.CodeSyncWitness.lastSubmitAt}`;
    if (!slug || emitted.has(key)) return;
    emitted.add(key);

    window.CodeSyncWitness.dispatchAccepted({
      platform: "leetcode",
      submissionId: submissionId || null,
      slug,
      descriptionHtml: extractDescriptionHtml(),
      fallbackCode: fallbackCode || window.CodeSyncWitness.latestCode,
      fallbackLang: fallbackLang || window.CodeSyncWitness.latestLang
    });
  }

  window.CodeSyncWitness.onNetwork(({ url, reqCode, reqLang, resData }) => {
    if (!window.CodeSyncWitness.isRecentSubmit()) return;
    const lowerUrl = url.toLowerCase();
    // "Run" reports Accepted too, under a runcode_ id
    if (lowerUrl.includes("interpret") || lowerUrl.includes("runcode_")) return;
    if (lowerUrl.includes("/check") && !lowerUrl.includes("/submissions/")) return;

    const status = resData?.status_msg || resData?.statusDisplay || "";
    const statusCode = Number(resData?.status_code ?? resData?.statusCode ?? 0);
    if (status === "Accepted" || (statusCode === 10 && resData?.finished === true)) {
      const urlId = url.match(/\/submissions\/detail\/(\d+)/)?.[1];
      const subId = resData?.submission_id || resData?.submissionId || urlId || null;
      handleAccepted(subId, reqCode, reqLang);
    }
  });
})();
