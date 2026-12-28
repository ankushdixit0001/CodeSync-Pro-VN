import { extFromLanguage, displayLanguage, sanitizeSegment, decodeEntities, sleep, htmlToMarkdown } from "../lib/utils.js";

// ==================== CSES HISTORY ====================
export async function scanCsesHistory({ limitMax = 0, onProgress }) {
  onProgress?.("Checking CSES problemset solved tasks...");
  const res = await fetch("https://cses.fi/problemset/", { credentials: "include" });
  if (!res.ok) throw new Error(`CSES HTTP ${res.status}`);
  const html = await res.text();

  if (!/\/logout/i.test(html)) {
    throw new Error("Not signed in to CSES. Log in at cses.fi first.");
  }

  const tasks = [];
  const sections = html.split(/<h2>/i).slice(1);
  for (const sec of sections) {
    const secName = sec.match(/^([^<]+)/)?.[1]?.trim() || "Misc";
    const items = sec.split(/<li\s+class=["']task["']/i).slice(1);
    for (const item of items) {
      if (!/task-score\s+icon\s+full/i.test(item)) continue;
      const m = item.match(/href=["']\/problemset\/task\/(\d+)["'][^>]*>([^<]+)<\/a>/i);
      if (m) {
        tasks.push({
          platform: "cses",
          platformLabel: "CSES",
          taskId: m[1],
          title: m[2].trim(),
          section: secName
        });
      }
    }
  }

  onProgress?.(`Found ${tasks.length} solved CSES tasks.`);
  return limitMax > 0 ? tasks.slice(0, limitMax) : tasks;
}

export async function fetchCsesDetails(item) {
  const taskRes = await fetch(`https://cses.fi/problemset/task/${item.taskId}/`, {
    credentials: "include"
  });
  if (!taskRes.ok) throw new Error(`CSES task HTTP ${taskRes.status}`);
  const taskHtml = await taskRes.text();

  let descriptionMd = "";
  const mdMatch = taskHtml.match(/<div[^>]*class=["'][^"']*\bmd\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
  if (mdMatch) {
    descriptionMd = htmlToMarkdown(mdMatch[1]);
  }

  const matches = [...taskHtml.matchAll(/(?:\/problemset)?\/result\/(\d+)/gi)].map((m) => m[1]);
  const resultIds = [...new Set(matches)].sort((a, b) => Number(b) - Number(a));
  if (!resultIds.length) {
    throw new Error(`No result links found for CSES task #${item.taskId}`);
  }

  for (const resultId of resultIds.slice(0, 5)) {
    const res = await fetch(`https://cses.fi/problemset/result/${resultId}/`, {
      credentials: "include"
    });
    if (!res.ok) continue;
    const html = await res.text();
    if (!/\bACCEPTED\b/i.test(html)) continue;

    const langMatch = html.match(/(?:Language|Compiler)\s*:?\s*(?:<[^>]*>\s*)+([^<]+)/i);
    const lang = langMatch ? langMatch[1].trim() : "C++";
    const preMatch =
      html.match(/<pre[^>]*class=["'][^"']*(?:prettyprint|linenums|source|code)[^"']*["'][^>]*>([\s\S]*?)<\/pre>/i) ||
      html.match(/<pre[^>]*>([\s\S]{5,}?)<\/pre>/i);
    if (!preMatch) continue;

    let raw = preMatch[1];
    if (/<li/i.test(raw)) {
      raw = raw
        .split(/<\/li>/i)
        .map((line) => line.replace(/<[^>]+>/g, ""))
        .join("\n");
    } else {
      raw = raw.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "");
    }
    const code = decodeEntities(raw).trim();
    if (!code) continue;

    const ext = extFromLanguage(lang);
    const folderName = sanitizeSegment(`${item.taskId}-${item.title}`);
    return {
      platform: "cses",
      platformLabel: "CSES",
      submissionId: resultId,
      slug: item.taskId,
      title: `${item.taskId} - ${item.title}`,
      difficulty: "Medium",
      folderPath: `cses/${folderName}`,
      ext,
      languageDisplay: displayLanguage(lang, ext),
      runtime: "N/A",
      memory: "N/A",
      url: `https://cses.fi/problemset/task/${item.taskId}`,
      tags: [item.section],
      descriptionMd: descriptionMd || `CSES Problem Set — ${item.section}`,
      code
    };
  }

  throw new Error(`Could not locate accepted source for CSES #${item.taskId}`);
}

// ==================== CODECHEF HISTORY ====================
export async function scanCodeChefHistory({ handle, limitMax = 0, onProgress }) {
  if (!handle) {
    throw new Error("Enter your CodeChef username before scanning CodeChef history.");
  }

  // The profile page no longer links its solved problems; this paged JSON feed behind it does,
  // and it also carries the accepted submission id and language.
  const problemMap = new Map();
  let pages = 1;
  for (let page = 0; page < pages; page++) {
    onProgress?.(`Reading CodeChef submissions (page ${page + 1}${pages > 1 ? ` of ${pages}` : ""}, ${problemMap.size} solved)...`);
    const url = `https://www.codechef.com/recent/user?page=${page}&user_handle=${encodeURIComponent(handle)}`;
    let res = await fetch(url, { credentials: "include" });
    for (let retry = 1; res.status === 429 && retry <= 3; retry++) {
      await sleep(5000 * retry);
      res = await fetch(url, { credentials: "include" });
    }
    if (!res.ok) throw new Error(`CodeChef submissions HTTP ${res.status}. Open codechef.com in this browser, then retry.`);
    const json = await res.json().catch(() => null);
    if (typeof json?.content !== "string") throw new Error("CodeChef returned an unexpected submissions page.");
    pages = Number(json.max_page) || 1;

    for (const row of json.content.split(/<tr\b/i).slice(1)) {
      if (!/title=["']accepted["']/i.test(row) && !/\(100\)/.test(row)) continue;
      const link = row.match(/href=["'](?:https?:\/\/www\.codechef\.com)?(?:\/([A-Za-z0-9_]+))?\/problems\/([A-Za-z0-9_]+)/i);
      if (!link) continue;
      const submissionId = row.match(/\/viewsolution\/(\d+)/i)?.[1] || "";
      const known = problemMap.get(link[2]);
      // Newest accepted submission wins; an older one is used only if the newest has no solution link
      if (known?.submissionId || (known && !submissionId)) continue;
      const cells = row.split(/<td\b[^>]*>/i).map((c) => c.replace(/<[^>]+>/g, "").trim());
      problemMap.set(link[2], {
        platform: "codechef",
        platformLabel: "CodeChef",
        problemCode: link[2],
        contestCode: link[1] || "PRACTICE",
        title: link[2],
        submissionId,
        language: cells[4] || "",
        handle
      });
    }
    if (page + 1 < pages) await sleep(500);
  }

  const results = Array.from(problemMap.values());
  onProgress?.(`Found ${results.length} solved CodeChef problems on profile.`);
  return limitMax > 0 ? results.slice(0, limitMax) : results;
}

export async function fetchCodeChefDetails(item) {
  let subId = item.submissionId;
  if (!subId) {
    const statusUrl = `https://www.codechef.com/status/${encodeURIComponent(item.problemCode)}?handle=${encodeURIComponent(item.handle)}`;
    const statusRes = await fetch(statusUrl, { credentials: "include" });
    if (!statusRes.ok) throw new Error(`CodeChef status HTTP ${statusRes.status}`);
    const statusHtml = await statusRes.text();

    const subIdMatch =
      statusHtml.match(/\/viewsolution\/(\d+)/i) ||
      statusHtml.match(/\/viewplaintext\/(\d+)/i) ||
      statusHtml.match(/data-submission-id=["'](\d+)["']/i);
    subId = subIdMatch?.[1];
    if (!subId) {
      throw new Error(`No accessible submission ID found for CodeChef ${item.problemCode}`);
    }
  }

  let lang = item.language || "cpp";
  let title = item.title || item.problemCode;
  try {
    const detRes = await fetch(`https://www.codechef.com/api/submission-details/${subId}`, {
      credentials: "include",
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }
    });
    if (detRes.ok) {
      const json = await detRes.json();
      const details = json?.data?.other_details || json?.other_details || {};
      lang = details.language || lang;
      title = details.problemName || title;
    }
  } catch {}

  let descriptionMd = "";
  let rating = 0;
  try {
    const probRes = await fetch(`https://www.codechef.com/api/contests/${encodeURIComponent(item.contestCode || "PRACTICE")}/problems/${encodeURIComponent(item.problemCode)}`, {
      credentials: "include",
      headers: { Accept: "application/json", "X-Requested-With": "XMLHttpRequest" }
    });
    if (probRes.ok) {
      const pJson = await probRes.json();
      rating = Number(pJson?.difficulty_rating) || 0;
      const body = pJson?.body || pJson?.problem_statement || "";
      if (body) descriptionMd = htmlToMarkdown(body);
    }
  } catch {}

  const plainRes = await fetch(`https://www.codechef.com/viewplaintext/${subId}`, {
    credentials: "include"
  });
  if (!plainRes.ok) throw new Error(`CodeChef plaintext HTTP ${plainRes.status}`);
  const plainHtml = await plainRes.text();
  const preMatch = plainHtml.match(/<pre[^>]*>([\s\S]*?)<\/pre>/i);
  const code = preMatch ? decodeEntities(preMatch[1]).trim() : "";
  if (!code) throw new Error(`Empty source code for CodeChef ${item.problemCode} (#${subId})`);

  const ext = extFromLanguage(lang);
  const folderName = sanitizeSegment(`${item.problemCode}-${title}`);
  return {
    platform: "codechef",
    platformLabel: "CodeChef",
    submissionId: subId,
    slug: item.problemCode,
    title: `${item.problemCode} - ${title}`,
    difficulty: "Medium",
    rating,
    contestCode: item.contestCode,
    folderPath: `codechef/${folderName}`,
    ext,
    languageDisplay: displayLanguage(lang, ext),
    runtime: "N/A",
    memory: "N/A",
    url: `https://www.codechef.com/problems/${item.problemCode}`,
    tags: [],
    descriptionMd: descriptionMd || `CodeChef Problem ${item.problemCode}`,
    code
  };
}

// ==================== HACKERRANK PRACTICE HISTORY ====================
export async function scanHackerRankHistory({ limitMax = 0, onProgress }) {
  onProgress?.("Fetching solved HackerRank practice challenges...");
  let offset = 0;
  const pageSize = 50;
  const challenges = [];
  const seen = new Set();

  while (true) {
    const res = await fetch(
      `https://www.hackerrank.com/rest/hackers/me/recent_challenges?limit=${pageSize}&offset=${offset}`,
      { credentials: "include" }
    );
    if (res.status === 401 || res.status === 403) {
      throw new Error("Not signed in to HackerRank. Log in at hackerrank.com first.");
    }
    if (!res.ok) throw new Error(`HackerRank HTTP ${res.status}`);
    const json = await res.json();
    const models = json?.models || [];
    if (!models.length) break;

    const before = seen.size;
    for (const ch of models) {
      if (ch.ch_slug && !seen.has(ch.ch_slug)) {
        seen.add(ch.ch_slug);
        challenges.push({
          platform: "hackerrank",
          platformLabel: "HackerRank",
          slug: ch.ch_slug,
          title: ch.name || ch.ch_slug
        });
      }
    }

    // Stop if the API repeats a page (otherwise this would loop forever)
    if (seen.size === before) break;
    offset += models.length;
    onProgress?.(`Scanned ${challenges.length} HackerRank challenges...`);
    if ((limitMax > 0 && challenges.length >= limitMax)) break;
    await sleep(400);
  }

  return limitMax > 0 ? challenges.slice(0, limitMax) : challenges;
}

export async function fetchHackerRankDetails(item) {
  const subsRes = await fetch(
    `https://www.hackerrank.com/rest/contests/master/challenges/${encodeURIComponent(item.slug)}/submissions/?offset=0&limit=20`,
    { credentials: "include" }
  );
  if (!subsRes.ok) throw new Error(`HackerRank submissions HTTP ${subsRes.status}`);
  const subsJson = await subsRes.json();
  const accepted = (subsJson?.models || []).find((s) => s.status === "Accepted");
  if (!accepted) throw new Error(`No accepted practice submission found for ${item.slug}`);

  const detailRes = await fetch(
    `https://www.hackerrank.com/rest/contests/master/challenges/${encodeURIComponent(item.slug)}/submissions/${accepted.id}`,
    { credentials: "include" }
  );
  if (!detailRes.ok) throw new Error(`HackerRank detail HTTP ${detailRes.status}`);
  const detailJson = await detailRes.json();
  const code = detailJson?.model?.code || "";
  if (!code.trim()) throw new Error(`Empty code for HackerRank ${item.slug}`);

  let descriptionMd = "";
  let diffRaw = detailJson?.model?.difficulty_name || "";
  try {
    const chRes = await fetch(`https://www.hackerrank.com/rest/contests/master/challenges/${encodeURIComponent(item.slug)}`, {
      credentials: "include"
    });
    if (chRes.ok) {
      const chJson = await chRes.json();
      const m = chJson?.model;
      if (m) {
        diffRaw = m.difficulty_name || diffRaw;
        descriptionMd = htmlToMarkdown(
          [
            m.problem_statement,
            m.input_format ? `<h3>Input Format</h3>${m.input_format}` : "",
            m.constraints ? `<h3>Constraints</h3>${m.constraints}` : "",
            m.output_format ? `<h3>Output Format</h3>${m.output_format}` : ""
          ]
            .filter(Boolean)
            .join("\n")
        );
      }
    }
  } catch {}

  const lang = detailJson?.model?.language || accepted.language || "cpp";
  const ext = extFromLanguage(lang);
  diffRaw = diffRaw || "Medium";
  const difficulty = diffRaw.charAt(0).toUpperCase() + diffRaw.slice(1).toLowerCase();
  const cleanSlug = sanitizeSegment(item.slug);

  return {
    platform: "hackerrank",
    platformLabel: "HackerRank",
    submissionId: String(accepted.id),
    slug: cleanSlug,
    title: item.title || cleanSlug,
    difficulty,
    folderPath: `hackerrank/${difficulty.toLowerCase()}/${cleanSlug}`,
    ext,
    languageDisplay: displayLanguage(lang, ext),
    runtime: "N/A",
    memory: "N/A",
    url: `https://www.hackerrank.com/challenges/${item.slug}/problem`,
    tags: [],
    descriptionMd: descriptionMd || `HackerRank Challenge: ${item.title || item.slug}`,
    code
  };
}
