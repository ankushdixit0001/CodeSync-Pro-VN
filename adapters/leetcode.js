import { extFromLanguage, displayLanguage, sanitizeSegment, htmlToCleanMarkdown } from "../lib/utils.js";

const LC = "https://leetcode.com";

async function getCsrfToken() {
  try {
    const cookie = await chrome.cookies.get({ url: LC, name: "csrftoken" });
    return cookie?.value || "";
  } catch {
    return "";
  }
}

async function lcGraphQL(query, variables) {
  const token = await getCsrfToken();
  const res = await fetch(`${LC}/graphql`, {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { "x-csrftoken": token } : {})
    },
    body: JSON.stringify({ query, variables })
  });
  if (!res.ok) throw new Error(`LeetCode GraphQL HTTP ${res.status}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(json.errors[0].message);
  return json.data || {};
}

export async function fetchLatestAcceptedForSlug(slug) {
  const query = `
    query questionSubmissionList($questionSlug: String!, $limit: Int!, $offset: Int!, $status: Int) {
      questionSubmissionList(questionSlug: $questionSlug, limit: $limit, offset: $offset, status: $status) {
        submissions { id lang langName timestamp }
      }
    }
  `;
  const data = await lcGraphQL(query, {
    questionSlug: slug,
    limit: 1,
    offset: 0,
    status: 10
  });
  const list = data?.questionSubmissionList?.submissions || [];
  if (!list.length) {
    throw new Error(`No accepted submission found on LeetCode for "${slug}".`);
  }
  return list[0].id;
}

async function fetchQuestionFallback(titleSlug) {
  try {
    const query = `
      query questionData($titleSlug: String!) {
        question(titleSlug: $titleSlug) {
          questionFrontendId
          title
          titleSlug
          difficulty
          content
          topicTags { name slug }
        }
      }
    `;
    const data = await lcGraphQL(query, { titleSlug });
    return data?.question || null;
  } catch {
    return null;
  }
}

export async function resolveLeetCodeSubmission({
  submissionId,
  slug,
  fallbackCode,
  fallbackLang,
  descriptionHtml: domDescriptionHtml
}) {
  let subId = submissionId;
  if (!subId && slug) {
    subId = await fetchLatestAcceptedForSlug(slug);
  }
  if (!subId) throw new Error("Missing LeetCode submission ID.");

  const query = `
    query submissionDetails($submissionId: Int!) {
      submissionDetails(submissionId: $submissionId) {
        code
        runtimeDisplay
        memoryDisplay
        statusCode
        lang { name verboseName }
        question {
          questionFrontendId
          title
          titleSlug
          difficulty
          content
          topicTags { name slug }
        }
      }
    }
  `;

  const data = await lcGraphQL(query, { submissionId: Number(subId) });
  const details = data?.submissionDetails;
  const code = details?.code || fallbackCode;
  if (!code || !code.trim()) {
    throw new Error("Could not fetch LeetCode source code. Make sure you are signed in.");
  }

  let q = details?.question || {};
  const resolvedSlug = q.titleSlug || slug || `problem-${subId}`;
  if (!q.content) {
    const extraQ = await fetchQuestionFallback(resolvedSlug);
    if (extraQ) q = { ...extraQ, ...q, content: extraQ.content || q.content };
  }

  const rawLang = details?.lang?.verboseName || details?.lang?.name || fallbackLang || "cpp";
  const ext = extFromLanguage(rawLang);
  const num = q.questionFrontendId ? String(q.questionFrontendId).padStart(4, "0") + "-" : "";
  const folderName = `${num}${sanitizeSegment(resolvedSlug)}`;
  const difficulty = q.difficulty || "Medium";
  const rawHtml = q.content || domDescriptionHtml || "";

  return {
    dedupKey: `leetcode:${subId}`,
    platform: "leetcode",
    platformLabel: "LeetCode",
    submissionId: String(subId),
    slug: resolvedSlug,
    title: q.questionFrontendId ? `${q.questionFrontendId}. ${q.title}` : q.title || resolvedSlug,
    difficulty,
    folderPath: `leetcode/${difficulty.toLowerCase()}/${folderName}`,
    ext,
    language: rawLang,
    languageDisplay: displayLanguage(rawLang, ext),
    runtime: details?.runtimeDisplay || "N/A",
    memory: details?.memoryDisplay || "N/A",
    url: `${LC}/problems/${resolvedSlug}/`,
    tags: (q.topicTags || []).map((t) => t.name),
    descriptionMd: htmlToCleanMarkdown(rawHtml),
    code
  };
}
