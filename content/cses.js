(function () {
  "use strict";
  const seen = new Set();

  document.addEventListener(
    "submit",
    (e) => {
      if (!e.isTrusted) return;
      const m = location.pathname.match(/\/problemset\/(?:task|submit)\/(\d+)/i);
      if (m) {
        sessionStorage.setItem(
          "codesync_cses_pending",
          JSON.stringify({ taskId: m[1], time: Date.now() })
        );
      }
    },
    true
  );

  function scan() {
    const resultMatch = location.pathname.match(/\/problemset\/result\/(\d+)/i);
    if (!resultMatch) return;

    const resultId = resultMatch[1];
    if (seen.has(resultId)) return;

    let pending = null;
    try {
      pending = JSON.parse(sessionStorage.getItem("codesync_cses_pending") || "null");
    } catch {}
    if (!pending || Date.now() - pending.time > 15 * 60 * 1000) return;

    const text = document.body?.innerText || "";
    if (!/\bACCEPTED\b/i.test(text)) return;
    if (/WRONG ANSWER|TIME LIMIT EXCEEDED|RUNTIME ERROR|COMPILE ERROR/i.test(text)) return;

    seen.add(resultId);
    sessionStorage.removeItem("codesync_cses_pending");

    const titleEl = document.querySelector(".title-block h1, .content h1, h1");
    window.CodeSyncWitness.dispatchAccepted({
      platform: "cses",
      resultId,
      taskId: pending.taskId,
      name: titleEl?.textContent?.trim() || null
    });
  }

  scan();
  const observer = new MutationObserver(() => scan());
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
})();
