const alnum = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");

/**
 * CodeSync-Pro 2.x wrote "LeetCode/Easy/1.-Two-Sum"; the adapters and both importers write
 * "leetcode/easy/0001-two-sum". These keys make both layouts resolve to the same problem.
 */
function folderKey(platform, folder, legacy) {
  const f = folder.toLowerCase();
  switch (platform) {
    case "leetcode":
      return alnum(f.replace(/^\d+[.-]+/, ""));
    case "codeforces":
      return f.match(/^(\d+[a-z]\d*)(?=-|$)/)?.[1] || alnum(f);
    case "codechef":
      return alnum(f.split("-")[0]);
    case "cses":
      return f.match(/^\d+/)?.[0] || alnum(f);
    default: // GFG and HackerRank: 2.x folders hold the title, the others hold the slug
      return (legacy ? "t:" : "s:") + alnum(f);
  }
}

/** Keys an un-fetched importer item or a resolved submission can match. */
export function problemKeys(item) {
  const p = item.platform;
  if (item.folderPath) {
    const keys = [folderKey(p, item.folderPath.split("/").pop(), false)];
    if (p === "gfg" || p === "hackerrank") keys.push("t:" + alnum(item.title));
    return keys;
  }
  switch (p) {
    case "leetcode":
      return [alnum(item.slug)];
    case "codeforces":
    case "codechef":
      return [alnum(item.problemCode)];
    case "cses":
      return [String(item.taskId)];
    default:
      return ["s:" + alnum(item.slug), "t:" + alnum(item.title)];
  }
}

/** Answers whether a scanned problem is already in the repository, from the list the server sent. */
export function solvedMatcher(solved) {
  const ids = new Set((solved || []).map((s) => s.id));
  return (item) => problemKeys(item).some((k) => ids.has(`${item.platform}|${k}`));
}
