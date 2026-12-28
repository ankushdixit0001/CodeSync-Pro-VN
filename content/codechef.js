(function () {
  "use strict";
  const emitted = new Set();

  function getProblemCode() {
    return (
      location.pathname.match(/\/problems\/([A-Za-z0-9_]+)/i)?.[1] ||
      location.pathname.match(/\/submit\/([A-Za-z0-9_]+)/i)?.[1] ||
      document.querySelector("[data-cy='problem-code'], .problem-code")?.textContent?.trim() ||
      null
    );
  }

  function extractDescriptionHtml() {
    const el = document.querySelector("#problem-statement, .problem-statement");
    return el ? el.innerHTML : "";
  }

  window.CodeSyncWitness.onNetwork(({ url, reqCode, reqLang, resData }) => {
    if (!window.CodeSyncWitness.isRecentSubmit() || !resData) return;
    const verdict = String(
      resData.result_code || resData.status || resData.data?.result_code || ""
    ).toLowerCase();
    const statusCode = Number(resData.status_code ?? resData.data?.status_code ?? 0);

    if (verdict === "accepted" || verdict === "ac" || verdict === "correct answer" || statusCode === 15) {
      const subId =
        resData.submission_id ||
        resData.submissionId ||
        resData.upid ||
        resData.data?.submission_id ||
        url.match(/[?&]solution_id=(\d+)/)?.[1] ||
        url.match(/\/(\d+)(?:[/?#]|$)/)?.[1] ||
        null;
      const pCode = getProblemCode();
      const key = subId || `${pCode}:${window.CodeSyncWitness.lastSubmitAt}`;
      if (emitted.has(key)) return;
      emitted.add(key);

      const titleEl = document.querySelector("h1[title], .problem-title, h1");
      window.CodeSyncWitness.dispatchAccepted({
        platform: "codechef",
        submissionId: subId,
        problemCode: pCode,
        problemTitle: titleEl?.textContent?.trim() || pCode,
        // The site sends a numeric language id, which says nothing on its own
        language: [reqLang, window.CodeSyncWitness.latestLang].find((l) => l && !/^\d+$/.test(l)) || "",
        descriptionHtml: extractDescriptionHtml(),
        code: reqCode || window.CodeSyncWitness.latestCode
      });
    }
  });
})();
