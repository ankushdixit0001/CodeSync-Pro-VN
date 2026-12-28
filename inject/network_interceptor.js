(function () {
  "use strict";
  if (window.__codesyncMainInstalled) return;
  window.__codesyncMainInstalled = true;

  const SUBMIT_WINDOW_MS = 10 * 60 * 1000;
  let lastSubmitAt = 0;
  let latestEditorCode = null;
  let latestEditorLang = null;

  function readLiveEditorSnapshot() {
    try {
      if (window.monaco?.editor) {
        const editors = window.monaco.editor.getEditors?.() || [];
        for (const ed of editors) {
          const val = ed.getValue?.();
          if (val && val.trim()) {
            const langId = ed.getModel?.()?.getLanguageId?.() || null;
            return { code: val, lang: langId };
          }
        }
        const models = window.monaco.editor.getModels?.() || [];
        for (const m of models) {
          const val = m.getValue?.();
          if (val && val.trim()) {
            return { code: val, lang: m.getLanguageId?.() || null };
          }
        }
      }
    } catch {}

    try {
      if (window.ace?.edit) {
        for (const el of document.querySelectorAll(".ace_editor")) {
          const ed = window.ace.edit(el);
          const val = ed.getValue?.();
          if (val && val.trim()) {
            const mode = ed.session?.$modeId?.split("/").pop() || null;
            return { code: val, lang: mode };
          }
        }
      }
    } catch {}

    try {
      for (const el of document.querySelectorAll(".CodeMirror")) {
        const cm = el.CodeMirror;
        const val = cm?.getValue?.();
        if (val && val.trim()) {
          return { code: val, lang: cm.getMode?.()?.name || null };
        }
      }
    } catch {}

    const textareas = Array.from(document.querySelectorAll("textarea"))
      .filter((t) => t.value && t.value.trim().length > 10)
      .sort((a, b) => b.value.length - a.value.length);
    if (textareas[0]) {
      return { code: textareas[0].value, lang: null };
    }

    return { code: null, lang: null };
  }

  function recordTrustedSubmit() {
    lastSubmitAt = Date.now();
    const snap = readLiveEditorSnapshot();
    if (snap.code) latestEditorCode = snap.code;
    if (snap.lang) latestEditorLang = snap.lang;

    window.postMessage(
      {
        type: "__CODESYNC_SUBMIT_WITNESS__",
        timestamp: lastSubmitAt,
        editorCode: latestEditorCode,
        editorLang: latestEditorLang
      },
      location.origin
    );
  }

  function isSubmitElement(target) {
    if (!(target instanceof Element)) return false;
    const btn = target.closest("button, [role='button'], input[type='submit']");
    if (!btn) return false;
    const sig = [
      btn.getAttribute("data-e2e-locator"),
      btn.getAttribute("data-cy"),
      btn.getAttribute("data-testid"),
      btn.getAttribute("aria-label"),
      btn instanceof HTMLInputElement ? btn.value : btn.textContent
    ]
      .filter(Boolean)
      .join(" ")
      .replace(/\s+/g, " ")
      .trim()
      .toLowerCase();

    if (sig.includes("run") && !sig.includes("submit")) return false;
    return (
      sig === "submit" ||
      sig.includes("console-submit-button") ||
      sig.includes("submit code") ||
      sig.includes("submit solution") ||
      sig.includes("run & submit") ||
      sig.includes("run and submit")
    );
  }

  document.addEventListener(
    "click",
    (e) => {
      if (e.isTrusted && isSubmitElement(e.target)) recordTrustedSubmit();
    },
    true
  );

  document.addEventListener(
    "keydown",
    (e) => {
      if (e.isTrusted && (e.ctrlKey || e.metaKey) && e.key === "Enter") {
        recordTrustedSubmit();
      }
    },
    true
  );

  function extractRequestPayload(body) {
    if (!body || typeof body !== "string") return {};
    try {
      const json = JSON.parse(body);
      return {
        code: json.typed_code || json.sourceCode || json.code || json.source || null,
        lang: json.lang || json.language || json.language_id || null
      };
    } catch {
      return {};
    }
  }

  function emitNetworkEvent(url, reqPayload, resData) {
    if (Date.now() - lastSubmitAt > SUBMIT_WINDOW_MS) return;
    window.postMessage(
      {
        type: "__CODESYNC_NETWORK_EVENT__",
        url: String(url || ""),
        reqCode: reqPayload.code || latestEditorCode,
        reqLang: reqPayload.lang || latestEditorLang,
        resData
      },
      location.origin
    );
  }

  const origFetch = window.fetch;
  if (typeof origFetch === "function") {
    window.fetch = function (...args) {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      const body = args[1]?.body;
      const reqPayload = extractRequestPayload(typeof body === "string" ? body : "");

      return origFetch.apply(this, args).then((response) => {
        if (
          url.includes("/submit") ||
          url.includes("/check") ||
          url.includes("/submission") ||
          url.includes("/ide/")
        ) {
          response
            .clone()
            .json()
            .then((data) => emitNetworkEvent(url, reqPayload, data))
            .catch(() => {});
        }
        return response;
      });
    };
  }

  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__csUrl = String(url || "");
    return origOpen.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function (body, ...rest) {
    const reqPayload = extractRequestPayload(typeof body === "string" ? body : "");
    if (
      this.__csUrl &&
      (this.__csUrl.includes("/submit") ||
        this.__csUrl.includes("/check") ||
        this.__csUrl.includes("/submission") ||
        this.__csUrl.includes("/ide/"))
    ) {
      this.addEventListener(
        "load",
        () => {
          try {
            const data = JSON.parse(this.responseText);
            emitNetworkEvent(this.__csUrl, reqPayload, data);
          } catch {}
        },
        { once: true }
      );
    }
    return origSend.call(this, body, ...rest);
  };
})();
