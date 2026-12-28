import { extFromLanguage, displayLanguage, sanitizeSegment, decodeEntities, htmlToMarkdown } from "../lib/utils.js";

const API = "https://codeforces.com/api";

export async function scanCodeforcesHistory({ handle, limitMax = 0, onProgress }) {
  if (!handle) {
    throw new Error("Enter your Codeforces handle before scanning Codeforces history.");
  }

  onProgress?.(`Fetching submission history for Codeforces user "${handle}"...`);
  const res = await fetch(`${API}/user.status?handle=${encodeURIComponent(handle)}&from=1&count=10000`, {
    credentials: "include"
  });
  if (!res.ok) throw new Error(`Codeforces API HTTP ${res.status}`);
  const json = await res.json();
  if (json.status !== "OK") throw new Error(json.comment || "Codeforces API error");

  const uniqueByProblem = new Map();
  for (const sub of json.result || []) {
    if (sub.verdict !== "OK") continue;
    const contestId = sub.contestId || sub.problem?.contestId || 0;
    const index = sub.problem?.index || "";
    if (!contestId || !index) continue;
    const key = `${contestId}${index}`;

    if (!uniqueByProblem.has(key)) {
      uniqueByProblem.set(key, {
        platform: "codeforces",
        platformLabel: "Codeforces",
        submissionId: String(sub.id),
        contestId: String(contestId),
        problemIndex: index,
        problemCode: key,
        title: sub.problem?.name || key,
        rating: sub.problem?.rating ? String(sub.problem.rating) : "Unrated",
        language: sub.programmingLanguage || "GNU G++20",
        runtime: sub.timeConsumedMillis ? `${sub.timeConsumedMillis} ms` : "N/A",
        memory: sub.memoryConsumedBytes ? `${Math.round(sub.memoryConsumedBytes / 1024)} KB` : "N/A",
        tags: sub.problem?.tags || [],
        participantType: sub.author?.participantType || ""
      });
    }
  }

  const results = Array.from(uniqueByProblem.values());
  onProgress?.(`Found ${results.length} unique solved Codeforces problems.`);
  return limitMax > 0 ? results.slice(0, limitMax) : results;
}

function extractSourceHtml(html) {
  const patterns = [
    /<pre[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/pre>/i,
    /<textarea[^>]*id=["']program-source-text["'][^>]*>([\s\S]*?)<\/textarea>/i,
    /<pre[^>]*class=["'][^"']*prettyprint[^"']*["'][^>]*>([\s\S]*?)<\/pre>/i
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m) {
      const text = decodeEntities(m[1].replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, ""));
      if (text.trim()) return text;
    }
  }
  return null;
}

async function fetchCfStatement(contestId, index) {
  const urls = [
    `https://codeforces.com/contest/${contestId}/problem/${index}`,
    `https://codeforces.com/problemset/problem/${contestId}/${index}`,
    `https://codeforces.com/gym/${contestId}/problem/${index}`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) continue;
      const html = await res.text();
      const startMatch = html.match(/<div[^>]*class=["'][^"']*problem-statement[^"']*["'][^>]*>/i);
      if (!startMatch) continue;
      const slice = html.slice(startMatch.index, startMatch.index + 55000);
      const end = slice.search(/<div[^>]*id=["']footer["']|<script[^>]*>\s*\$\(function/i);
      const md = htmlToMarkdown(end > 0 ? slice.slice(0, end) : slice);
      if (md && md.length > 40) return md;
    } catch {}
  }
  return "";
}

export async function fetchCodeforcesDetails(item) {
  const urls =
    item.participantType === "GYM" || Number(item.contestId) >= 100000
      ? [
          `https://codeforces.com/gym/${item.contestId}/submission/${item.submissionId}`,
          `https://codeforces.com/contest/${item.contestId}/submission/${item.submissionId}`
        ]
      : [
          `https://codeforces.com/contest/${item.contestId}/submission/${item.submissionId}`,
          `https://codeforces.com/gym/${item.contestId}/submission/${item.submissionId}`
        ];

  let code = null;
  let blocked = false;
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (res.status === 429 || res.status === 503) {
        const err = new Error("Codeforces rate limit / anti-bot throttle.");
        err.code = "RATE_LIMIT";
        err.waitMs = 30_000;
        throw err;
      }
      if (res.status === 403) blocked = true;
      if (!res.ok) continue;
      const html = await res.text();
      code = extractSourceHtml(html);
      if (code) break;
    } catch (err) {
      if (err.code === "RATE_LIMIT") throw err;
    }
  }

  if (!code || !code.trim()) {
    if (blocked) throw new Error(`Codeforces refused the background request for #${item.submissionId} (403). Open codeforces.com in this browser, then use Retry failed.`);
    throw new Error(`Could not read Codeforces source for #${item.submissionId}. Make sure you are logged in at codeforces.com.`);
  }

  const descriptionMd = await fetchCfStatement(item.contestId, item.problemIndex);
  const ext = extFromLanguage(item.language);
  const folderName = sanitizeSegment(`${item.problemCode}-${item.title}`);
  const rating = item.rating || "Unrated";
  const difficulty =
    rating === "Unrated" ? "Medium" : Number(rating) < 1300 ? "Easy" : Number(rating) <= 1800 ? "Medium" : "Hard";

  return {
    platform: "codeforces",
    platformLabel: "Codeforces",
    submissionId: item.submissionId,
    slug: item.problemCode,
    title: `${item.problemCode} - ${item.title}`,
    difficulty,
    rating,
    participantType: item.participantType,
    folderPath: `codeforces/${rating}/${folderName}`,
    ext,
    languageDisplay: displayLanguage(item.language, ext),
    runtime: item.runtime,
    memory: item.memory,
    url: `https://codeforces.com/contest/${item.contestId}/problem/${item.problemIndex}`,
    tags: item.tags || [],
    descriptionMd: descriptionMd || `Codeforces Problem ${item.problemCode} (Rating: ${rating}).`,
    code
  };
}
