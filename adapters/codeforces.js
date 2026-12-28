import {
  extFromLanguage,
  displayLanguage,
  sanitizeSegment,
  decodeEntities,
  htmlToCleanMarkdown,
  createPacer
} from "../lib/utils.js";

const API = "https://codeforces.com/api";
const pacer = createPacer({ min: 350, max: 12000 });

async function cfApi(path) {
  return pacer.paced(async () => {
    const res = await fetch(`${API}/${path}`, { credentials: "include" });
    if (res.status === 429 || res.status >= 500) {
      pacer.noteOutcome(false);
      const err = new Error(`Codeforces API busy (${res.status})`);
      err.retryable = true;
      throw err;
    }
    const json = await res.json();
    if (json.status !== "OK") throw new Error(json.comment || "Codeforces API error");
    pacer.noteOutcome(true);
    return json.result;
  });
}

function extractSourceFromHtml(html) {
  const patterns = [
    /<pre[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/pre>/i,
    /<textarea[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/textarea>/i,
    /<pre[^>]*class=["'][^"']*prettyprint[^"']*["'][^>]*>([\s\S]*?)<\/pre>/i
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) {
      const cleaned = decodeEntities(
        m[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
      );
      if (cleaned.trim()) return cleaned;
    }
  }
  return null;
}

function extractProblemStatementFromHtml(html) {
  const startMatch = html.match(/<div[^>]*class=["'][^"']*problem-statement[^"']*["'][^>]*>/i);
  if (!startMatch) return "";
  const startIdx = startMatch.index;
  // Slice up to the sidebar/footer boundary
  const slice = html.slice(startIdx, startIdx + 60000);
  const endMarker = slice.search(/<div[^>]*id=["']footer["']|<script[^>]*>\s*\$\(function/i);
  const block = endMarker > 0 ? slice.slice(0, endMarker) : slice;
  return htmlToCleanMarkdown(block);
}

async function fetchProblemStatement(contestId, problemIndex) {
  if (!contestId || contestId === "0" || !problemIndex) return "";
  const urls = [
    `https://codeforces.com/contest/${contestId}/problem/${problemIndex}`,
    `https://codeforces.com/problemset/problem/${contestId}/${problemIndex}`,
    `https://codeforces.com/gym/${contestId}/problem/${problemIndex}`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) continue;
      const html = await res.text();
      const md = extractProblemStatementFromHtml(html);
      if (md && md.length > 40) return md;
    } catch {
      // try next URL
    }
  }
  return "";
}

async function fetchSourceFromSubmissionPage(contestId, submissionId) {
  const urls = [
    `https://codeforces.com/contest/${contestId}/submission/${submissionId}`,
    `https://codeforces.com/gym/${contestId}/submission/${submissionId}`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) continue;
      const html = await res.text();
      const src = extractSourceFromHtml(html);
      if (src) return src;
    } catch {
      // try next URL
    }
  }
  return null;
}

export async function resolveCodeforcesSubmission(payload) {
  const {
    submissionId,
    contestId,
    problemIndex,
    problemName,
    language,
    source,
    handle,
    descriptionHtml
  } = payload;

  let subMeta = null;
  if (handle && submissionId) {
    try {
      const list = await cfApi(`user.status?handle=${encodeURIComponent(handle)}&from=1&count=30`);
      subMeta = list.find((s) => String(s.id) === String(submissionId)) || null;
      if (subMeta) {
        const verdict = String(subMeta.verdict || "").toUpperCase();
        if (!verdict || verdict === "TESTING") {
          const err = new Error("Codeforces submission is still running tests.");
          err.retryable = true;
          throw err;
        }
        if (verdict !== "OK") {
          throw new Error(`Codeforces submission verdict is ${verdict}, skipping.`);
        }
        const pType = String(subMeta.author?.participantType || "").toUpperCase();
        if (["CONTESTANT", "OUT_OF_COMPETITION", "VIRTUAL"].includes(pType) && subMeta.testset === "PRETESTS") {
          const err = new Error("Waiting for Codeforces system tests after pretests passed.");
          err.retryable = true;
          throw err;
        }
      }
    } catch (err) {
      if (err.retryable || err.message.includes("verdict is")) throw err;
    }
  }

  const resolvedContest = subMeta?.contestId || contestId || "0";
  const resolvedIndex = subMeta?.problem?.index || problemIndex || "";
  const resolvedName = subMeta?.problem?.name || problemName || `${resolvedContest}${resolvedIndex}`;
  const resolvedLang = subMeta?.programmingLanguage || language || "GNU G++20";
  const rating = subMeta?.problem?.rating ? String(subMeta.problem.rating) : "Unrated";

  let code = source;
  if ((!code || !code.trim()) && submissionId && resolvedContest !== "0") {
    code = await fetchSourceFromSubmissionPage(resolvedContest, submissionId);
  }
  if (!code || !code.trim()) {
    throw new Error("Could not extract Codeforces source code. Ensure you are logged in.");
  }

  let descriptionMd = descriptionHtml ? htmlToCleanMarkdown(descriptionHtml) : "";
  if (!descriptionMd) {
    descriptionMd = await fetchProblemStatement(resolvedContest, resolvedIndex);
  }

  const ext = extFromLanguage(resolvedLang);
  const problemCode = `${resolvedContest}${resolvedIndex}`;
  const folderName = sanitizeSegment(`${problemCode}-${resolvedName}`);
  const difficulty =
    rating === "Unrated" ? "Medium" : Number(rating) < 1300 ? "Easy" : Number(rating) <= 1800 ? "Medium" : "Hard";

  return {
    dedupKey: `codeforces:${submissionId || problemCode}`,
    platform: "codeforces",
    platformLabel: "Codeforces",
    submissionId: String(submissionId || problemCode),
    slug: problemCode,
    title: `${problemCode} - ${resolvedName}`,
    difficulty,
    rating,
    participantType: subMeta?.author?.participantType || "",
    folderPath: `codeforces/${rating}/${folderName}`,
    ext,
    language: resolvedLang,
    languageDisplay: displayLanguage(resolvedLang, ext),
    runtime: subMeta?.timeConsumedMillis ? `${subMeta.timeConsumedMillis} ms` : "N/A",
    memory: subMeta?.memoryConsumedBytes ? `${Math.round(subMeta.memoryConsumedBytes / 1024)} KB` : "N/A",
    url: `https://codeforces.com/contest/${resolvedContest}/problem/${resolvedIndex}`,
    tags: subMeta?.problem?.tags || [],
    descriptionMd,
    code
  };
}
