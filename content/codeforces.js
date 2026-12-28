(function () {
  "use strict";
  const seen = new Set();
  let pendingCtx = null;

  function parseProblemFromUrl() {
    let m = location.pathname.match(/\/(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)/i);
    if (m) return { contestId: m[1], problemIndex: m[2] };
    m = location.pathname.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/i);
    if (m) return { contestId: m[1], problemIndex: m[2] };
    return {};
  }

  function captureFormContext() {
    const ctx = parseProblemFromUrl();
    const idxEl = document.querySelector("select[name='submittedProblemIndex'], input[name='submittedProblemIndex']");
    if (idxEl?.value) {
      ctx.problemIndex = idxEl.value.trim();
      const cMatch = location.pathname.match(/\/(?:contest|gym)\/(\d+)/i);
      if (cMatch) ctx.contestId = cMatch[1];
    }
    const codeEl = document.querySelector("input[name='submittedProblemCode'], select[name='submittedProblemCode']");
    if (!ctx.problemIndex && codeEl?.value) {
      const m = codeEl.value.trim().match(/^(\d+)\s*([A-Za-z]\d*)$/);
      if (m) {
        ctx.contestId = m[1];
        ctx.problemIndex = m[2];
      }
    }
    const langEl = document.querySelector("select[name='programTypeId'], #programTypeId");
    if (langEl && langEl.selectedIndex >= 0) {
      ctx.language = langEl.options[langEl.selectedIndex]?.text?.trim() || "";
    }
    const titleEl = document.querySelector(".problem-statement .title");
    if (titleEl) {
      ctx.problemName = titleEl.textContent.replace(/^[A-Za-z0-9]+\.\s*/, "").trim();
    }
    const stmtEl = document.querySelector(".problem-statement");
    if (stmtEl) {
      ctx.descriptionHtml = stmtEl.innerHTML;
    }
    if (!ctx.problemIndex) return; // some other form on the site
    ctx.time = Date.now();
    pendingCtx = ctx;
    sessionStorage.setItem("codesync_cf_pending", JSON.stringify(ctx));
  }

  document.addEventListener("submit", (e) => {
    if (e.isTrusted) captureFormContext();
  }, true);

  document.addEventListener("click", (e) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    const btn = e.target.closest("input[type='submit'], button[type='submit'], .submit");
    if (btn) captureFormContext();
  }, true);

  function getPending() {
    if (pendingCtx && Date.now() - pendingCtx.time < 15 * 60 * 1000) return pendingCtx;
    try {
      const raw = sessionStorage.getItem("codesync_cf_pending");
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (Date.now() - parsed.time < 15 * 60 * 1000) {
        pendingCtx = parsed;
        return parsed;
      }
    } catch {}
    return null;
  }

  async function fetchCfSource(submissionId) {
    const csrf = document.querySelector('meta[name="X-Csrf-Token"]')?.content;
    if (!csrf) return null;
    try {
      const res = await fetch("/data/submitSource", {
        method: "POST",
        credentials: "same-origin",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
          "X-Csrf-Token": csrf,
          "X-Requested-With": "XMLHttpRequest"
        },
        body: new URLSearchParams({ submissionId: String(submissionId), csrf_token: csrf })
      });
      if (!res.ok) return null;
      const json = await res.json();
      return json?.source || null;
    } catch {
      return null;
    }
  }

  async function scanStatusTable() {
    const pending = getPending();
    if (!pending) return;

    const detailMatch = location.pathname.match(/\/(?:contest|gym)\/(\d+)\/submission\/(\d+)/i);
    if (detailMatch && document.querySelector(".verdict-accepted")) {
      const [, contestId, subId] = detailMatch;
      if (seen.has(subId)) return;
      seen.add(subId);
      sessionStorage.removeItem("codesync_cf_pending");
      pendingCtx = null;

      const sourceBlock = document.querySelector("#program-source-text");
      const source = sourceBlock?.textContent || (await fetchCfSource(subId));
      window.CodeSyncWitness.dispatchAccepted({
        platform: "codeforces",
        submissionId: subId,
        contestId,
        problemIndex: pending.problemIndex || "",
        problemName: pending.problemName || "",
        language: pending.language || "GNU G++20",
        descriptionHtml: pending.descriptionHtml || "",
        source
      });
      return;
    }

    const rows = document.querySelectorAll("tr[data-submission-id]");
    for (const row of rows) {
      const subId = row.getAttribute("data-submission-id");
      const probLink = row.querySelector("a[href*='/problem/']");
      const href = probLink?.getAttribute("href") || "";
      const m =
        href.match(/\/(?:contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)/i) ||
        href.match(/\/problemset\/problem\/(\d+)\/([A-Za-z0-9]+)/i);

      if (!subId) continue;
      const contestId = m?.[1] || pending.contestId || "0";
      const problemIndex = m?.[2] || pending.problemIndex || "";

      if (pending.problemIndex && problemIndex.toUpperCase() !== pending.problemIndex.toUpperCase()) {
        continue;
      }
      if (pending.contestId && m && m[1] !== pending.contestId) continue;

      // Rows are newest first. Only the latest attempt counts: while it is still being judged,
      // an older accepted row further down must not be taken for it.
      if (seen.has(subId) || !row.querySelector(".verdict-accepted")) return;

      seen.add(subId);
      sessionStorage.removeItem("codesync_cf_pending");
      pendingCtx = null;

      const langCell = row.querySelector("td:nth-child(5)");
      const source = await fetchCfSource(subId);

      window.CodeSyncWitness.dispatchAccepted({
        platform: "codeforces",
        submissionId: subId,
        contestId,
        problemIndex,
        problemName: pending.problemName || probLink?.textContent?.trim() || `${contestId}${problemIndex}`,
        language: langCell?.textContent?.trim() || pending.language || "GNU G++20",
        descriptionHtml: pending.descriptionHtml || "",
        source
      });
      break;
    }
  }

  const observer = new MutationObserver(() => scanStatusTable());
  if (document.body) observer.observe(document.body, { childList: true, subtree: true });
  setInterval(scanStatusTable, 2000);
})();
