(function () {
  "use strict";
  if (window.__codesyncWitnessInstalled) return;
  window.__codesyncWitnessInstalled = true;

  window.CodeSyncWitness = {
    lastSubmitAt: 0,
    latestCode: null,
    latestLang: null,
    networkListeners: [],

    isRecentSubmit(ttlMs = 10 * 60 * 1000) {
      return this.lastSubmitAt > 0 && Date.now() - this.lastSubmitAt <= ttlMs;
    },

    onNetwork(fn) {
      this.networkListeners.push(fn);
    },

    showToast(text, isError = false) {
      const prev = document.getElementById("codesync-pro-toast");
      if (prev) prev.remove();

      const el = document.createElement("div");
      el.id = "codesync-pro-toast";
      el.textContent = text;
      Object.assign(el.style, {
        position: "fixed",
        bottom: "22px",
        right: "22px",
        zIndex: "2147483647",
        padding: "11px 16px",
        borderRadius: "12px",
        background: "rgba(11, 18, 32, 0.94)",
        backdropFilter: "blur(12px)",
        color: isError ? "#fca5a5" : "#6ee7b7",
        border: `1px solid ${isError ? "rgba(239,68,68,0.5)" : "rgba(16,185,129,0.5)"}`,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
        fontSize: "13px",
        fontWeight: "600",
        boxShadow: "0 12px 28px rgba(0,0,0,0.45)"
      });
      document.body.appendChild(el);
      setTimeout(() => el.remove(), 4500);
    },

    dispatchAccepted(payload) {
      chrome.runtime.sendMessage({ type: "SUBMISSION_ACCEPTED", payload }, (res) => {
        if (res?.updateAvailable) {
          return this.showToast("CodeSync Pro: Different solution saved. Update GitHub from Sync Logs.");
        }
        if (!res || res.skipped || res.deduplicated) return;
        if (res.ok) {
          this.showToast(`CodeSync Pro: Pushed "${res.title || payload.slug}" to GitHub`);
        } else if (res.limited) {
          this.showToast(`CodeSync Pro: ${res.error} This one is saved in Sync Logs.`, true);
        } else if (res.queued) {
          this.showToast(`CodeSync Pro: Saved for later (${res.error})`, true);
        } else if (res.error) {
          this.showToast(`CodeSync Pro: ${res.error}`, true);
        }
      });
    }
  };

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== location.origin || !event.data) return;
    if (event.data.type === "__CODESYNC_SUBMIT_WITNESS__") {
      window.CodeSyncWitness.lastSubmitAt = event.data.timestamp || Date.now();
      if (event.data.editorCode) window.CodeSyncWitness.latestCode = event.data.editorCode;
      if (event.data.editorLang) window.CodeSyncWitness.latestLang = event.data.editorLang;
    } else if (event.data.type === "__CODESYNC_NETWORK_EVENT__") {
      if (event.data.reqCode) window.CodeSyncWitness.latestCode = event.data.reqCode;
      if (event.data.reqLang) window.CodeSyncWitness.latestLang = event.data.reqLang;
      for (const fn of window.CodeSyncWitness.networkListeners) {
        try {
          fn(event.data);
        } catch {}
      }
    }
  });
})();
