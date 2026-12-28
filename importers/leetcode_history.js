import { extFromLanguage, displayLanguage, sanitizeSegment, sleep, htmlToMarkdown } from "../lib/utils.js";

const LC = "https://leetcode.com";

async function getCsrf() {
  try {
    const c = await chrome.cookies.get({ url: LC, name: "csrftoken" });
    return c?.value || "";
  } catch {
    return "";
  }
}

async function gql(query, variables) {
  const token = await getCsrf();
  const res = await fetch(`${LC}/graphql`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-csrftoken": token } : {})
    },
    body: JSON.stringify({ query, variables })
  });
  if (res.status === 429) {
    const err = new Error("LeetCode rate limit (429).");
    err.code = "RATE_LIMIT";
    err.waitMs = 30_000;
    throw err;
  }
  if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data || {};
}

// Phase 1: Scan all accepted submissions via paginated GraphQL submissionList
export async function scanLeetCodeHistory({ limitMax = 0, onProgress }) {
  const userCheck = await gql("query { userStatus { isSignedIn username } }", {});
  if (!userCheck?.userStatus?.isSignedIn) {
    throw new Error("Not signed in to LeetCode. Log in at leetcode.com first.");
  }

  const query = `
    query submissionList($offset: Int!, $limit: Int!) {
      submissionList(offset: $offset, limit: $limit) {
        hasNext
        submissions {
          id
          title
          titleSlug
          statusDisplay
          lang
          timestamp
        }
      }
    }
  `;

  let offset = 0;
  const pageSize = 20;
  let hasNext = true;
  const uniqueBySlug = new Map();

  while (hasNext) {
    const data = await gql(query, { offset, limit: pageSize });
    const listObj = data?.submissionList;
    const items = listObj?.submissions || [];
    hasNext = Boolean(listObj?.hasNext) && items.length > 0;
    offset += items.length;

    for (const sub of items) {
      if (sub.statusDisplay !== "Accepted") continue;
      // Keep the most recent accepted submission per problem slug
      if (!uniqueBySlug.has(sub.titleSlug)) {
        uniqueBySlug.set(sub.titleSlug, {
          platform: "leetcode",
          platformLabel: "LeetCode",
          submissionId: String(sub.id),
          slug: sub.titleSlug,
          title: sub.title || sub.titleSlug,
          lang: sub.lang,
          timestamp: Number(sub.timestamp || 0) * 1000
        });
      }
    }

    onProgress?.(`Scanned ${offset} LeetCode submissions (${uniqueBySlug.size} unique solved)...`);
    if (limitMax > 0 && uniqueBySlug.size >= limitMax) break;
    if (hasNext) await sleep(600);
  }

  const results = Array.from(uniqueBySlug.values());
  return limitMax > 0 ? results.slice(0, limitMax) : results;
}

// Phase 2: Fetch full source code & metadata for a single queued submission
export async function fetchLeetCodeDetails(item) {
  const query = `
    query submissionDetails($submissionId: Int!) {
      submissionDetails(submissionId: $submissionId) {
        code
        runtimeDisplay
        memoryDisplay
        lang { name verboseName }
        question {
          questionFrontendId
          title
          titleSlug
          difficulty
          content
          topicTags { name }
        }
      }
    }
  `;
  const data = await gql(query, { submissionId: Number(item.submissionId) });
  const d = data?.submissionDetails;
  if (!d?.code) throw new Error(`Missing source code for LeetCode #${item.submissionId}`);

  const q = d.question || {};
  const slug = q.titleSlug || item.slug;
  const rawLang = d.lang?.verboseName || d.lang?.name || item.lang || "cpp";
  const ext = extFromLanguage(rawLang);
  const num = q.questionFrontendId ? String(q.questionFrontendId).padStart(4, "0") + "-" : "";
  const folderName = `${num}${sanitizeSegment(slug)}`;
  const difficulty = q.difficulty || "Medium";

  return {
    platform: "leetcode",
    platformLabel: "LeetCode",
    submissionId: item.submissionId,
    slug,
    title: q.questionFrontendId ? `${q.questionFrontendId}. ${q.title}` : q.title || slug,
    difficulty,
    folderPath: `leetcode/${difficulty.toLowerCase()}/${folderName}`,
    ext,
    languageDisplay: displayLanguage(rawLang, ext),
    runtime: d.runtimeDisplay || "N/A",
    memory: d.memoryDisplay || "N/A",
    url: `${LC}/problems/${slug}/`,
    tags: (q.topicTags || []).map((t) => t.name),
    descriptionMd: htmlToMarkdown(q.content || ""),
    code: d.code
  };
}
