/**
 * Code editor on Codeforces problem pages. It never submits anything: it keeps the code attached as a
 * file in the site's own submit form, and the user presses Codeforces' Submit button. A form sent by
 * a script does not pass the site's Cloudflare verification, and it should not try to.
 */
(function () {
  "use strict";
  const m = location.pathname.match(/\/(contest|gym)\/(\d+)\/problem\/([A-Za-z0-9]+)/i) || location.pathname.match(/\/(problemset)\/problem\/(\d+)\/([A-Za-z0-9]+)/i);
  const HANDOFF = "codesync_cf_handoff";
  const DRAFT = "codesync:cf:draft:";
  const MAX_BYTES = 64 * 1024;

  const FAMILIES = {
    cpp: { name: "C++", ext: "cpp", match: /\+\+/, template: "#include <bits/stdc++.h>\nusing namespace std;\n\nint main() {\n    ios::sync_with_stdio(false);\n    cin.tie(nullptr);\n\n    \n    return 0;\n}\n" },
    c: { name: "C", ext: "c", match: /\bgnu c|\bgcc\b|\bc\d{2}\b/i, template: "#include <stdio.h>\n\nint main(void) {\n    \n    return 0;\n}\n" },
    csharp: { name: "C#", ext: "cs", match: /c#/i, template: "using System;\n\nclass Program {\n    static void Main() {\n        \n    }\n}\n" },
    javascript: { name: "JavaScript", ext: "js", match: /javascript|node/i, template: "const lines = require('fs').readFileSync(0, 'utf8').split('\\n');\n\n" },
    java: { name: "Java", ext: "java", match: /\bjava\b/i, template: "import java.util.*;\n\npublic class Main {\n    public static void main(String[] args) {\n        Scanner sc = new Scanner(System.in);\n        \n    }\n}\n" },
    python: { name: "Python", ext: "py", match: /python|pypy/i, template: "import sys\ninput = sys.stdin.readline\n\n" },
    kotlin: { name: "Kotlin", ext: "kt", match: /kotlin/i, template: "fun main() {\n    \n}\n" },
    rust: { name: "Rust", ext: "rs", match: /rust/i, template: "use std::io::*;\n\nfn main() {\n    let mut s = String::new();\n    stdin().read_to_string(&mut s).unwrap();\n    \n}\n" },
    go: { name: "Go", ext: "go", match: /^go\b/i, template: "package main\n\nimport \"fmt\"\n\nfunc main() {\n    \n}\n" },
    other: { name: "Other", ext: "txt", match: /./, template: "" }
  };
  // C# and JavaScript are tested before the looser C++ and Java patterns
  const ORDER = ["csharp", "javascript", "kotlin", "rust", "go", "java", "python", "cpp", "c", "other"];
  const familyOf = (label) => ORDER.find((k) => FAMILIES[k].match.test(label.trim()));

  const read = (k, fallback) => {
    try { return JSON.parse(localStorage.getItem(k)) ?? fallback; } catch { return fallback; }
  };
  const write = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; }
  };

  const findForm = () => [...document.querySelectorAll("form")].find((f) => f.querySelector("select[name='programTypeId']") && f.querySelector("input[type='file']"));
  const signedIn = () => Boolean(document.querySelector("a[href*='/logout']"));

  function fill(form, code, langValue, langText) {
    const select = form.querySelector("select[name='programTypeId']");
    const option = [...select.options].find((o) => o.value === langValue) || [...select.options].find((o) => o.text.trim() === langText)
      || [...select.options].findLast((o) => o.value && familyOf(o.text) === familyOf(langText));
    if (!option) return false;
    if (select.value !== option.value) {
      select.value = option.value;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    }
    const files = new DataTransfer();
    files.items.add(new File([code], `solution.${FAMILIES[familyOf(option.text)].ext}`, { type: "text/plain" }));
    form.querySelector("input[type='file']").files = files.files;
    return true;
  }

  // ---------- Submit page: finish a hand-off from a problem page that had no form ----------
  if (!m) {
    let job = null;
    try { job = JSON.parse(sessionStorage.getItem(HANDOFF)); } catch {}
    const form = findForm();
    if (!job || !form || Date.now() - job.at > 10 * 60_000) return;
    sessionStorage.removeItem(HANDOFF);
    const code = form.querySelector("input[name='submittedProblemCode']");
    const index = form.querySelector("select[name='submittedProblemIndex']");
    if (code) code.value = job.contestId + job.index;
    if (index) {
      const o = [...index.options].find((x) => x.value.toUpperCase() === job.index.toUpperCase());
      if (o) { index.value = o.value; index.dispatchEvent(new Event("change", { bubbles: true })); }
    }
    const ok = fill(form, job.code, job.langValue, job.langText);
    form.scrollIntoView({ block: "center" });
    window.CodeSyncWitness.showToast(ok ? `Code for ${job.contestId}${job.index} is attached. Check it and press Submit.` : "Choose the language, then attach your code: it is saved on the problem page.", !ok);
    return;
  }

  const [, , contestId, index] = m;
  const id = `${contestId}${index}`.toUpperCase();

  chrome.runtime.sendMessage({ type: "CF_EDITOR_ENABLED" }, (res) => {
    if (!chrome.runtime.lastError && res?.enabled) build();
  });

  function build() {
    if (document.getElementById("codesync-cf-editor")) return;
    const statement = document.querySelector(".problem-statement");
    const anchor = statement?.closest(".problemindexholder") || statement || document.querySelector("#pageContent");
    if (!anchor) return;

    const form = findForm();
    const siteLangs = form ? [...form.querySelector("select[name='programTypeId']").options].filter((o) => o.value).map((o) => ({ value: o.value, text: o.text.trim() })) : [];
    const langs = siteLangs.length ? siteLangs : ORDER.filter((k) => k !== "other").map((k) => ({ value: k, text: FAMILIES[k].name }));

    const host = document.createElement("div");
    host.id = "codesync-cf-editor";
    // Codeforces styles inputs and buttons globally; the shadow root keeps both sides apart
    const root = host.attachShadow({ mode: "closed" });
    root.innerHTML = `<style>
      :host { all: initial; display: block; margin: 24px 0; }
      * { box-sizing: border-box; }
      .box { --bg:#fff; --bar:#f6f7fb; --line:#d9dde8; --text:#0f172a; --mut:#5b677c; border:1px solid var(--line); border-radius:10px; overflow:hidden; background:var(--bg); color:var(--text); font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif; }
      .box.dark { --bg:#282c34; --bar:#1d2129; --line:#3a404c; --text:#eef2f9; --mut:#a3aec2; }
      .bar { display:flex; flex-wrap:wrap; align-items:center; gap:8px; padding:9px 12px; background:var(--bar); }
      .bar + .ed, .ed + .bar { border-top:1px solid var(--line); }
      b { font-weight:600; margin-right:4px; } .grow { flex:1; }
      select, button { font:inherit; font-size:13px; height:32px; padding:0 11px; border:1px solid var(--line); border-radius:7px; background:var(--bg); color:var(--text); cursor:pointer; }
      select { max-width:240px; } button:hover { border-color:var(--mut); } button:disabled { opacity:.55; cursor:default; }
      .go { background:#4f46e5; border-color:#4f46e5; color:#fff; font-weight:600; padding:0 18px; } .go:hover:enabled { background:#4338ca; }
      :focus-visible { outline:2px solid #4f46e5; outline-offset:1px; }
      .ed { height:380px; min-height:160px; resize:vertical; overflow:hidden; } .cm-editor { height:100%; font-size:13.5px; } .cm-editor.cm-focused { outline:none; } .cm-scroller { font-family:ui-monospace,Consolas,Menlo,monospace; line-height:1.5; }
      .msg { color:var(--mut); font-size:13px; } .msg.err { color:#c81e1e; } .dark .msg.err { color:#fca5a5; }
    </style>
    <section class="box" aria-label="CodeSync Pro editor">
      <div class="bar"><b>Code editor</b><select aria-label="Language"></select><span class="grow"></span>
        <button type="button" data-a="reset" title="Replace the code with your template">Load template</button>
        <button type="button" data-a="template" title="Use the current code as your template for this language">Save as template</button>
        <button type="button" data-a="theme"></button></div>
      <div class="ed"></div>
      <div class="bar"><span class="msg" role="status"></span><span class="grow"></span><button type="button" class="go" title="Ctrl + Enter"></button></div>
    </section>`;
    anchor.after(host);

    const $ = (s) => root.querySelector(s);
    const select = $("select");
    const box = $(".box");
    const go = $(".go");
    const say = (text, err = false) => { $(".msg").textContent = text; $(".msg").className = `msg${err ? " err" : ""}`; };

    const draft = read(DRAFT + id, null);
    const templates = read("codesync:cf:templates", {});
    const template = (family) => templates[family] ?? FAMILIES[family].template;
    for (const l of langs) select.add(new Option(l.text, l.value));
    const wanted = draft?.lang || read("codesync:cf:lang", null);
    const pick = langs.find((l) => l.text === wanted) || langs.find((l) => wanted && familyOf(l.text) === familyOf(wanted));
    const siteChoice = form?.querySelector("select[name='programTypeId']").value;
    select.value = pick?.value || (langs.some((l) => l.value === siteChoice) ? siteChoice : langs.findLast((l) => familyOf(l.text) === "cpp")?.value || langs[0].value);
    const langText = () => select.selectedOptions[0].text;
    let family = familyOf(langText());

    let dark = read("codesync:cf:dark", matchMedia("(prefers-color-scheme: dark)").matches);
    const paint = () => { box.classList.toggle("dark", dark); $("[data-a=theme]").textContent = dark ? "Light" : "Dark"; };
    paint();

    const editor = window.CodeSyncEditor({ root, parent: $(".ed"), doc: draft?.code ?? template(family), lang: family, dark, onChange: queueSave, onSubmit: submit });

    let timer = 0;
    function save() {
      clearTimeout(timer);
      timer = 0;
      const code = editor.get();
      if (code === template(family)) localStorage.removeItem(DRAFT + id);
      else if (write(DRAFT + id, { code, lang: langText(), t: Date.now() })) say("Draft saved in this browser.");
      else say("Draft could not be saved: browser storage for codeforces.com is full.", true);
      write("codesync:cf:lang", langText());
      attach();
    }

    // ---------- the site's own form ----------
    let ownFile = false; // the user picked a file there; leave it alone
    /** Returns "" when the current code is in the form, otherwise what is missing. */
    function attach() {
      const live = findForm();
      const code = editor.get();
      if (!live || ownFile) return "";
      if (!code.trim() || code === template(family)) {
        live.querySelector("input[type='file']").value = "";
        return "Write your solution first.";
      }
      if (new Blob([code]).size > MAX_BYTES) return "Codeforces accepts at most 64 KB of source code.";
      return fill(live, code, select.value, langText()) ? "" : "Codeforces no longer lists this language. Choose another one.";
    }
    if (form) {
      form.addEventListener("change", (e) => {
        // Setting .files from script fires no event, so a change here is always the user's
        if (e.target.type === "file") ownFile = e.target.files.length > 0;
        if (!e.isTrusted) return;
        if (e.target.name === "programTypeId" && [...select.options].some((o) => o.value === e.target.value)) {
          select.value = e.target.value;
          select.onchange();
        }
      });
      // The last keystrokes may still be waiting for the autosave
      form.addEventListener("pointerdown", () => timer && save(), true);
      form.addEventListener("submit", () => timer && save(), true);
    }
    function queueSave() {
      clearTimeout(timer);
      timer = setTimeout(save, 500);
    }
    addEventListener("pagehide", () => timer && save());
    prune();

    select.onchange = () => {
      const next = familyOf(langText());
      const untouched = !editor.get().trim() || editor.get() === template(family);
      if (next !== family) {
        editor.setLang(next);
        if (untouched) editor.set(template(next));
        family = next;
      }
      save();
    };
    $("[data-a=reset]").onclick = () => {
      if (editor.get().trim() && editor.get() !== template(family) && !confirm("Replace the code in the editor with your template?")) return;
      editor.set(template(family));
      editor.focus();
    };
    $("[data-a=template]").onclick = () => {
      templates[family] = editor.get();
      write("codesync:cf:templates", templates);
      say(`Saved as your ${FAMILIES[family].name} template.`);
    };
    $("[data-a=theme]").onclick = () => { dark = !dark; write("codesync:cf:dark", dark); editor.setDark(dark); paint(); };

    go.textContent = form ? "Go to Submit" : signedIn() ? "Continue to submit page" : "Sign in to submit";
    go.onclick = (e) => e.isTrusted && submit();

    const siteError = form && [...form.querySelectorAll(".error")].map((e) => e.textContent.trim()).find(Boolean);
    say(siteError ? `Codeforces: ${siteError}` : draft ? "Draft restored." : `Problem ${id}`, Boolean(siteError));
    attach();

    function submit() {
      const code = editor.get();
      save();
      if (!code.trim() || code === template(family)) return say("Write your solution first.", true);
      const live = findForm();
      if (live) {
        if (ownFile) say("You chose your own file in Codeforces' Submit box, so the editor's code is not used.", true);
        else {
          const problem = attach();
          if (problem) return say(problem, true);
          say("Code attached. Press Submit in the highlighted Codeforces box.");
        }
        const button = live.querySelector("input[type='submit'], button[type='submit']");
        live.scrollIntoView({ block: "center", behavior: "smooth" });
        live.style.outline = "3px solid #4f46e5";
        live.style.outlineOffset = "4px";
        setTimeout(() => { live.style.outline = ""; }, 6000);
        button?.focus({ preventScroll: true });
        return;
      }
      if (new Blob([code]).size > MAX_BYTES) return say("Codeforces accepts at most 64 KB of source code.", true);
      if (!signedIn()) {
        location.href = `/enter?back=${encodeURIComponent(location.pathname)}`;
        return;
      }
      sessionStorage.setItem(HANDOFF, JSON.stringify({ contestId, index, code, langValue: select.value, langText: langText(), at: Date.now() }));
      location.href = m[1].toLowerCase() === "problemset" ? `/problemset/submit/${contestId}/${index}` : `${location.pathname.replace(/\/problem\/.*$/i, "")}/submit/${index}`;
    }
  }

  /** Keeps the 150 most recent drafts. */
  function prune() {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith(DRAFT));
    if (keys.length <= 150) return;
    keys.map((k) => [k, read(k, {}).t || 0]).sort((a, b) => b[1] - a[1]).slice(150).forEach(([k]) => localStorage.removeItem(k));
  }
})();
