import {
  extFromLanguage,
  displayLanguage,
  sanitizeSegment,
  decodeEntities,
  htmlToCleanMarkdown
} from "../lib/utils.js";

export async function resolveGfgSubmission(payload) {
  const { slug, title, difficulty, language, code, url, descriptionHtml } = payload;
  if (!code || !code.trim()) {
    throw new Error("Could not read GeeksforGeeks editor code.");
  }
  const cleanSlug = sanitizeSegment(slug || title || "gfg-problem");
  const diff = ["School", "Basic", "Easy", "Medium", "Hard"].includes(difficulty)
    ? difficulty
    : "Easy";
  const ext = extFromLanguage(language || "cpp");
  const descriptionMd = descriptionHtml ? htmlToCleanMarkdown(descriptionHtml) : "";

  return {
    dedupKey: `gfg:${cleanSlug}:${ext}`,
    platform: "gfg",
    platformLabel: "GeeksforGeeks",
    submissionId: `${cleanSlug}-${Date.now()}`,
    slug: cleanSlug,
    title: title || cleanSlug,
    difficulty: diff === "School" || diff === "Basic" ? "Easy" : diff,
    folderPath: `geeksforgeeks/${diff.toLowerCase()}/${cleanSlug}`,
    ext,
    language: language || "C++",
    languageDisplay: displayLanguage(language, ext),
    runtime: "N/A",
    memory: "N/A",
    url: url || `https://www.geeksforgeeks.org/problems/${slug}/1`,
    tags: [diff],
    descriptionMd,
    code
  };
}

export async function resolveHackerRankSubmission(payload) {
  const { slug, title, difficulty, language, code, url, descriptionHtml } = payload;
  if (!code || !code.trim()) {
    throw new Error("Could not read HackerRank editor code.");
  }

  let resolvedTitle = title || slug;
  let resolvedDiff = difficulty || "Medium";
  let descriptionMd = "";

  try {
    const res = await fetch(`https://www.hackerrank.com/rest/contests/master/challenges/${slug}`, {
      credentials: "include"
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.model) {
        resolvedTitle = data.model.name || resolvedTitle;
        if (data.model.difficulty_name) {
          resolvedDiff =
            data.model.difficulty_name.charAt(0).toUpperCase() +
            data.model.difficulty_name.slice(1).toLowerCase();
        }
        const rawParts = [
          data.model.problem_statement,
          data.model.input_format ? `<h3>Input Format</h3>${data.model.input_format}` : "",
          data.model.constraints ? `<h3>Constraints</h3>${data.model.constraints}` : "",
          data.model.output_format ? `<h3>Output Format</h3>${data.model.output_format}` : ""
        ]
          .filter(Boolean)
          .join("\n");
        descriptionMd = htmlToCleanMarkdown(rawParts);
      }
    }
  } catch {
    // fallback to DOM scraped values
  }

  if (!descriptionMd && descriptionHtml) {
    descriptionMd = htmlToCleanMarkdown(descriptionHtml);
  }

  const cleanSlug = sanitizeSegment(slug || resolvedTitle);
  const ext = extFromLanguage(language || "cpp");

  return {
    dedupKey: `hackerrank:${cleanSlug}:${ext}`,
    platform: "hackerrank",
    platformLabel: "HackerRank",
    submissionId: `${cleanSlug}-${Date.now()}`,
    slug: cleanSlug,
    title: resolvedTitle,
    difficulty: resolvedDiff,
    folderPath: `hackerrank/${resolvedDiff.toLowerCase()}/${cleanSlug}`,
    ext,
    language: language || "C++",
    languageDisplay: displayLanguage(language, ext),
    runtime: "N/A",
    memory: "N/A",
    url: url || `https://www.hackerrank.com/challenges/${slug}/problem`,
    tags: [],
    descriptionMd,
    code
  };
}

async function fetchCsesTaskStatement(taskId) {
  if (!taskId) return { name: "", descriptionMd: "" };
  try {
    const taskRes = await fetch(`https://cses.fi/problemset/task/${taskId}/`, {
      credentials: "include"
    });
    if (!taskRes.ok) return { name: "", descriptionMd: "" };
    const html = await taskRes.text();
    const titleMatch = html.match(/<div[^>]*class=["'][^"']*title-block[^"']*["'][^>]*>[\s\S]*?<h1[^>]*>([^<]+)<\/h1>/i) ||
      html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    const name = titleMatch ? titleMatch[1].trim() : "";

    // Extract problem statement inside <div class="md"> or <div class="content">
    const mdMatch = html.match(/<div[^>]*class=["'][^"']*\bmd\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    let descriptionMd = "";
    if (mdMatch) {
      descriptionMd = htmlToCleanMarkdown(mdMatch[1]);
    } else {
      const contentStart = html.search(/<div[^>]*class=["'][^"']*\bcontent\b[^"']*["'][^>]*>/i);
      if (contentStart >= 0) {
        const slice = html.slice(contentStart, contentStart + 30000);
        const end = slice.search(/<h4>\s*Your submissions|<div[^>]*class=["'][^"']*nav/i);
        descriptionMd = htmlToCleanMarkdown(end > 0 ? slice.slice(0, end) : slice);
      }
    }
    return { name, descriptionMd, taskHtml: html };
  } catch {
    return { name: "", descriptionMd: "" };
  }
}

export async function resolveCsesSubmission(payload) {
  let { resultId, taskId, name, language, code: passedCode } = payload;
  let code = passedCode || "";
  let resolvedLang = language || "C++";
  let resolvedName = name || `Task ${taskId || resultId}`;
  let resolvedTaskId = taskId || "";
  let descriptionMd = "";

  // If triggered manually from /problemset/task/<taskId>/, find the latest resultId + statement
  if (resolvedTaskId && /^\d+$/.test(String(resolvedTaskId))) {
    const taskInfo = await fetchCsesTaskStatement(resolvedTaskId);
    if (taskInfo.name) resolvedName = taskInfo.name;
    if (taskInfo.descriptionMd) descriptionMd = taskInfo.descriptionMd;
    if (!resultId && taskInfo.taskHtml) {
      const matches = [...taskInfo.taskHtml.matchAll(/(?:\/problemset)?\/result\/(\d+)/gi)].map((m) => m[1]);
      if (matches.length) {
        resultId = matches.sort((a, b) => Number(b) - Number(a))[0];
      }
    }
  }

  if (resultId && /^\d+$/.test(String(resultId))) {
    const res = await fetch(`https://cses.fi/problemset/result/${resultId}/`, {
      credentials: "include"
    });
    if (res.ok) {
      const html = await res.text();
      if (/WRONG ANSWER|TIME LIMIT EXCEEDED|RUNTIME ERROR|COMPILE ERROR/i.test(html)) {
        throw new Error(`CSES submission #${resultId} was not accepted.`);
      }
      if (!resolvedTaskId) {
        resolvedTaskId = html.match(/\/problemset\/task\/(\d+)/i)?.[1] || "";
        if (resolvedTaskId && !descriptionMd) {
          const taskInfo = await fetchCsesTaskStatement(resolvedTaskId);
          if (taskInfo.name) resolvedName = taskInfo.name;
          if (taskInfo.descriptionMd) descriptionMd = taskInfo.descriptionMd;
        }
      }
      const langMatch = html.match(/(?:Language|Compiler)\s*:?\s*(?:<[^>]*>\s*)+([^<]+)/i);
      if (langMatch) resolvedLang = langMatch[1].trim();

      const preMatch =
        html.match(/<pre[^>]*class=["'][^"']*(?:prettyprint|linenums|source|code)[^"']*["'][^>]*>([\s\S]*?)<\/pre>/i) ||
        html.match(/<pre[^>]*>([\s\S]{5,}?)<\/pre>/i);
      if (preMatch) {
        let raw = preMatch[1];
        if (/<li/i.test(raw)) {
          raw = raw
            .split(/<\/li>/i)
            .map((line) => line.replace(/<[^>]+>/g, ""))
            .join("\n");
        } else {
          raw = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
        }
        code = decodeEntities(raw).trim();
      }
    }
  }

  if (!code || !code.trim()) {
    throw new Error("Could not extract CSES source code. Ensure you are signed in to cses.fi and have an accepted submission.");
  }

  const ext = extFromLanguage(resolvedLang);
  const folderName = sanitizeSegment(`${resolvedTaskId ? resolvedTaskId + "-" : ""}${resolvedName}`);

  return {
    dedupKey: `cses:${resultId || resolvedTaskId}`,
    platform: "cses",
    platformLabel: "CSES",
    submissionId: String(resultId || resolvedTaskId),
    slug: resolvedTaskId || folderName,
    title: resolvedTaskId ? `${resolvedTaskId} - ${resolvedName}` : resolvedName,
    difficulty: "Medium",
    folderPath: `cses/${folderName}`,
    ext,
    language: resolvedLang,
    languageDisplay: displayLanguage(resolvedLang, ext),
    runtime: "N/A",
    memory: "N/A",
    url: resolvedTaskId ? `https://cses.fi/problemset/task/${resolvedTaskId}` : "https://cses.fi/problemset/",
    tags: [],
    descriptionMd,
    code
  };
}
