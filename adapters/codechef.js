import {
  extFromLanguage,
  displayLanguage,
  sanitizeSegment,
  decodeEntities,
  htmlToCleanMarkdown
} from "../lib/utils.js";

const CODECHEF = "https://www.codechef.com";

async function fetchCodeChefProblemStatement(problemCode, contestCode = "PRACTICE") {
  if (!problemCode) return { md: "", rating: 0 };
  const contests = [];
  if (contestCode && contestCode.toLowerCase() !== "practice") contests.push(contestCode);
  contests.push("PRACTICE");

  for (const contest of contests) {
    try {
      const res = await fetch(`${CODECHEF}/api/contests/${encodeURIComponent(contest)}/problems/${encodeURIComponent(problemCode)}`, {
        credentials: "include",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }
      });
      if (!res.ok) continue;
      const data = await res.json();
      const body =
        data?.body ||
        data?.problem_statement ||
        data?.problemComponents?.statement ||
        data?.problem_data?.body ||
        "";
      if (body && String(body).trim().length > 20) {
        return { md: htmlToCleanMarkdown(body), rating: Number(data?.difficulty_rating) || 0 };
      }
    } catch {
      // try next contest
    }
  }
  return { md: "", rating: 0 };
}

export async function resolveCodeChefSubmission(payload) {
  const { submissionId, problemCode, problemTitle, language, code: capturedCode, descriptionHtml } = payload;

  let code = capturedCode || "";
  let resolvedCode = problemCode || "";
  let resolvedTitle = problemTitle || problemCode || "Problem";
  let resolvedLang = language || "cpp";
  let contestCode = "practice";

  if (submissionId && /^\d+$/.test(String(submissionId))) {
    try {
      const res = await fetch(`${CODECHEF}/api/submission-details/${submissionId}`, {
        credentials: "include",
        headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }
      });
      if (res.ok) {
        const json = await res.json();
        const root = json?.data || json || {};
        const details = root.other_details || root.otherDetails || {};
        resolvedCode = details.problemCode || root.problemCode || resolvedCode;
        resolvedTitle = details.problemName || root.problemName || resolvedTitle;
        contestCode = details.contestCode || root.contestCode || contestCode;
        resolvedLang = details.language || root.language || resolvedLang;
      }
    } catch {
      // fall back to captured values
    }

    if (!code.trim()) {
      try {
        const plainRes = await fetch(`${CODECHEF}/viewplaintext/${submissionId}`, {
          credentials: "include"
        });
        if (plainRes.ok) {
          const html = await plainRes.text();
          const m = html.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
          if (m) code = decodeEntities(m[1]).trim();
        }
      } catch {
        // fall back
      }
    }
  }

  if (!code || !code.trim()) {
    throw new Error("Could not extract CodeChef source code.");
  }

  let descriptionMd = descriptionHtml ? htmlToCleanMarkdown(descriptionHtml) : "";
  let rating = 0;
  if (resolvedCode) {
    const info = await fetchCodeChefProblemStatement(resolvedCode, contestCode);
    if (!descriptionMd) descriptionMd = info.md;
    rating = info.rating;
  }

  const ext = extFromLanguage(resolvedLang);
  const slug = sanitizeSegment(resolvedCode || resolvedTitle);
  const folderName = sanitizeSegment(`${resolvedCode ? resolvedCode + "-" : ""}${resolvedTitle}`);

  return {
    dedupKey: `codechef:${submissionId || slug}`,
    platform: "codechef",
    platformLabel: "CodeChef",
    submissionId: String(submissionId || slug),
    slug,
    title: resolvedCode ? `${resolvedCode} - ${resolvedTitle}` : resolvedTitle,
    difficulty: "Medium",
    rating,
    contestCode,
    folderPath: `codechef/${folderName}`,
    ext,
    language: resolvedLang,
    languageDisplay: displayLanguage(resolvedLang, ext),
    runtime: "N/A",
    memory: "N/A",
    url:
      contestCode && contestCode !== "practice"
        ? `${CODECHEF}/${contestCode}/problems/${resolvedCode}`
        : `${CODECHEF}/problems/${resolvedCode}`,
    tags: [],
    descriptionMd,
    code
  };
}
