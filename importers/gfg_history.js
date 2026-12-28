import { extFromLanguage, displayLanguage, sanitizeSegment, htmlToCleanMarkdown, sleep } from "../lib/utils.js";

// Logic lifted from CodeSync-GFG-Importer-v4.
const GFG_SOLVED_API = "https://practiceapi.geeksforgeeks.org/api/vr/user/problems/submissions/";

export async function scanGfgHistory({ handle, difficultyFilter = "ALL", limitMax = 0, onProgress }) {
  const cleanHandle = String(handle || "").trim();
  if (!cleanHandle) throw new Error("Enter your GeeksforGeeks username before scanning GFG history.");
  const problems = [];
  const seenSlugs = new Set();
  let page = 1;

  while (page <= 60) {
    onProgress?.(`Scanning GeeksforGeeks solved problems (page ${page})...`);
    const res = await fetch(GFG_SOLVED_API, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handle: cleanHandle,
        request_type: "solved",
        page
      })
    });

    if (res.status === 404 || res.status === 406) {
      throw new Error(`GeeksforGeeks username "${cleanHandle}" not found.`);
    }
    if (!res.ok) {
      throw new Error(`GeeksforGeeks API returned HTTP ${res.status}`);
    }

    const json = await res.json();
    const groups = json?.result && typeof json.result === "object" ? json.result : {};
    let addedOnPage = 0;

    for (const [difficulty, entries] of Object.entries(groups)) {
      if (!entries || typeof entries !== "object") continue;
      for (const [id, item] of Object.entries(entries)) {
        if (!item || typeof item !== "object" || !item.slug) continue;
        const slug = String(item.slug).trim();
        if (seenSlugs.has(slug.toLowerCase())) continue;
        seenSlugs.add(slug.toLowerCase());
        addedOnPage += 1;

        const normDiff = String(difficulty || "Easy").trim();
        if (
          difficultyFilter &&
          difficultyFilter !== "ALL" &&
          normDiff.toLowerCase() !== difficultyFilter.toLowerCase()
        ) {
          continue;
        }

        problems.push({
          platform: "gfg",
          platformLabel: "GeeksforGeeks",
          id: String(id),
          slug,
          title: item.pname || slug,
          difficulty: normDiff,
          language: item.lang || "C++"
        });
      }
    }

    if (addedOnPage === 0 || (limitMax > 0 && problems.length >= limitMax)) break;
    page += 1;
    await sleep(350);
  }

  return limitMax > 0 ? problems.slice(0, limitMax) : problems;
}

// Runs inside the GFG problem page (MAIN world); must stay self-contained.
async function inPageExtractSubmittedSolution(targetLang) {
  const sleepInPage = (ms) => new Promise((r) => setTimeout(r, ms));
  const capturedPayloads = [];

  function findSubmittedCodeInObj(obj, depth = 0) {
    if (depth > 7 || !obj) return null;
    if (Array.isArray(obj)) {
      for (const item of obj) {
        if (item && typeof item === "object") {
          const statusStr = JSON.stringify(item).toLowerCase();
          if (statusStr.includes("correct") || statusStr.includes("accepted")) {
            const hit = findSubmittedCodeInObj(item, depth + 1);
            if (hit) return hit;
          }
        }
      }
      for (const item of obj) {
        const hit = findSubmittedCodeInObj(item, depth + 1);
        if (hit) return hit;
      }
      return null;
    }
    if (typeof obj === "object") {
      for (const field of ["sub_code", "user_code", "code", "solution", "source_code", "source"]) {
        const val = obj[field];
        if (typeof val === "string" && val.trim().length > 15) {
          const lang = obj.lang || obj.language || obj.lang_name || "";
          return { code: val, lang };
        }
      }
      for (const nested of Object.values(obj)) {
        const hit = findSubmittedCodeInObj(nested, depth + 1);
        if (hit) return hit;
      }
    }
    return null;
  }

  const origFetch = window.fetch;
  if (typeof origFetch === "function" && !window.__gfgImporterFetchHooked) {
    window.__gfgImporterFetchHooked = true;
    window.fetch = function (...args) {
      const url = typeof args[0] === "string" ? args[0] : args[0]?.url || "";
      return origFetch.apply(this, args).then((res) => {
        if (url.includes("geeksforgeeks.org")) {
          res
            .clone()
            .json()
            .then((data) => {
              const found = findSubmittedCodeInObj(data);
              if (found) capturedPayloads.push(found);
            })
            .catch(() => {});
        }
        return res;
      });
    };
  }

  function readMainEditorCode() {
    let code = "";
    let lang = "";
    if (window.monaco?.editor) {
      const editors = window.monaco.editor.getEditors?.() || [];
      for (const ed of editors) {
        const v = ed.getValue?.() || "";
        const ro = ed.getRawOptions?.()?.readOnly === true;
        if (v.trim().length > code.length && (!ro || !code)) {
          code = v;
          lang = ed.getModel?.()?.getLanguageId?.() || "";
        }
      }
    }
    return { code: code.trim(), lang };
  }

  function isStarterTemplate(code, initialStarter) {
    if (!code || code.trim().length < 20) return true;
    const norm = (s) => s.replace(/\s+/g, " ").trim();
    if (initialStarter && norm(code) === norm(initialStarter)) return true;

    const noComments = code
      .replace(/\/\/.*$/gm, "")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/#.*$/gm, "")
      .replace(/\s+/g, " ")
      .trim();

    if (
      /\{\s*\}\s*;?$/.test(noComments) ||
      /\{\s*return\s*(0|""|''|null|None|false|true|-1|\{\}|\[\])\s*;\s*\}\s*;?$/i.test(noComments) ||
      /def\s+\w+\([^)]*\)\s*:\s*(pass|\.\.\.)\s*$/.test(noComments)
    ) {
      return true;
    }
    return false;
  }

  for (let i = 0; i < 6; i++) {
    if (readMainEditorCode().code.length > 10) break;
    await sleepInPage(1000);
  }
  const initialEditor = readMainEditorCode();
  const initialStarter = initialEditor.code;

  const descEl = document.querySelector(
    ".problems_problem_content__Xm_eO, [class*='problems_problem_content'], .problem-statement"
  );
  const descHtml = descEl ? descEl.innerHTML : "";

  const allClickables = Array.from(
    document.querySelectorAll("button, a, div[role='tab'], span, li, p")
  );
  const submissionsTab = allClickables.find((el) => {
    if (el.children.length > 2) return false;
    const t = (el.textContent || "").trim().toLowerCase();
    return t === "submissions" || t === "my submissions";
  });

  if (submissionsTab) {
    submissionsTab.click();
    await sleepInPage(2200);
  }

  if (capturedPayloads.length > 0) {
    const valid = capturedPayloads.find((p) => !isStarterTemplate(p.code, initialStarter));
    if (valid) {
      return {
        code: valid.code,
        lang: valid.lang || targetLang || "C++",
        descHtml
      };
    }
  }

  const candidateRows = Array.from(
    document.querySelectorAll("tr, [class*='submission' i], [class*='Submission' i]")
  );

  for (const row of candidateRows) {
    const txt = (row.textContent || "").toLowerCase();
    if (txt.includes("status") && txt.includes("language")) continue;
    if (!txt.includes("correct") && !txt.includes("accepted") && !txt.includes("100")) continue;

    let rowLang = targetLang || "";
    for (const l of ["python3", "python", "java", "c++", "cpp", "javascript", "c#", "c"]) {
      if (new RegExp(`\\b${l.replace("+", "\\+")}\\b`, "i").test(txt)) {
        rowLang = l;
        break;
      }
    }

    const viewTrigger =
      row.querySelector("button, a, [role='button'], [title*='View' i], [aria-label*='View' i], svg") ||
      row;
    const clickable = viewTrigger.closest("button, a, [role='button']") || viewTrigger;
    clickable.click();
    await sleepInPage(1800);

    if (capturedPayloads.length > 0) {
      const valid = capturedPayloads.find((p) => !isStarterTemplate(p.code, initialStarter));
      if (valid) {
        return {
          code: valid.code,
          lang: valid.lang || rowLang || targetLang || "C++",
          descHtml
        };
      }
    }

    const modalSelectors = [
      "[role='dialog'] pre",
      "[role='dialog'] code",
      ".modal pre",
      ".modal code",
      "[class*='modal' i] pre",
      "[class*='drawer' i] pre",
      "[class*='submission' i] pre",
      "[class*='codeViewer' i]",
      "[class*='code_viewer' i]"
    ];
    for (const sel of modalSelectors) {
      const el = document.querySelector(sel);
      if (el && el.innerText.trim().length > 15 && !isStarterTemplate(el.innerText, initialStarter)) {
        return {
          code: el.innerText.trim(),
          lang: rowLang || targetLang || "C++",
          descHtml
        };
      }
    }

    if (window.monaco?.editor) {
      const models = window.monaco.editor.getModels?.() || [];
      for (const m of models) {
        const val = m.getValue?.() || "";
        if (val.trim().length > 15 && !isStarterTemplate(val, initialStarter)) {
          return {
            code: val,
            lang: rowLang || m.getLanguageId?.() || targetLang || "C++",
            descHtml
          };
        }
      }
    }
  }

  return { code: "", lang: targetLang || "C++", descHtml };
}

async function extractSubmissionFromGfgTab(slug, targetLang) {
  const candidateUrls = [
    `https://www.geeksforgeeks.org/problems/${encodeURIComponent(slug)}/1`,
    `https://www.geeksforgeeks.org/problems/${encodeURIComponent(slug)}/0`
  ];

  for (const url of candidateUrls) {
    const tab = await chrome.tabs.create({ url, active: false });
    if (!tab?.id) continue;

    try {
      await new Promise((resolve) => {
        let done = false;
        const timer = setTimeout(() => {
          if (!done) {
            done = true;
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
          }
        }, 15000);

        function listener(tabId, info) {
          if (tabId === tab.id && info.status === "complete" && !done) {
            done = true;
            clearTimeout(timer);
            chrome.tabs.onUpdated.removeListener(listener);
            resolve();
          }
        }
        chrome.tabs.onUpdated.addListener(listener);
        // The tab may already have finished loading before the listener was attached
        chrome.tabs.get(tab.id).then((t) => t.status === "complete" && listener(tab.id, t)).catch(() => {});
      });

      const frames = await chrome.scripting
        .executeScript({
          target: { tabId: tab.id },
          world: "MAIN",
          func: inPageExtractSubmittedSolution,
          args: [targetLang || ""]
        })
        .catch(() => []);

      const res = frames?.[0]?.result;
      if (res?.code && res.code.trim().length > 15) {
        return res;
      }
    } finally {
      await chrome.tabs.remove(tab.id).catch(() => {});
    }
  }

  return null;
}

export async function fetchGfgDetails(item) {
  const tabData = await extractSubmissionFromGfgTab(item.slug, item.language);
  const code = tabData?.code || "";
  const lang = tabData?.lang || item.language || "C++";
  const descriptionMd = tabData?.descHtml ? htmlToCleanMarkdown(tabData.descHtml) : "";

  if (!code || !code.trim()) {
    throw new Error(
      `Could not extract accepted submission code from Submissions tab for "${item.slug}".`
    );
  }

  const cleanSlug = sanitizeSegment(item.slug || item.title || "gfg-problem");
  const rawDiff = ["School", "Basic", "Easy", "Medium", "Hard"].includes(item.difficulty)
    ? item.difficulty
    : "Easy";
  const bucketDiff = rawDiff === "School" || rawDiff === "Basic" ? "Easy" : rawDiff;
  // Monaco can report "plaintext"; fall back to the language from the solved list, then C++
  let ext = extFromLanguage(lang);
  if (ext === "txt") ext = extFromLanguage(item.language);
  if (ext === "txt") ext = "cpp";

  return {
    platform: "gfg",
    platformLabel: "GeeksforGeeks",
    submissionId: item.id || cleanSlug,
    slug: cleanSlug,
    title: item.title || cleanSlug,
    difficulty: bucketDiff,
    tags: [rawDiff],
    runtime: "N/A",
    memory: "N/A",
    folderPath: `geeksforgeeks/${rawDiff.toLowerCase()}/${cleanSlug}`,
    ext,
    languageDisplay: displayLanguage(lang, ext),
    url: `https://www.geeksforgeeks.org/problems/${item.slug}/1`,
    descriptionMd,
    code
  };
}
