import { getSettings, updatePlatformStats } from "./storage.js";
import { PLATFORM_IDS } from "./platforms.js";

const include = { credentials: "include" };
const need = (h) => {
  if (!h) throw Object.assign(new Error("Add your handle in Settings."), { state: "setup" });
  return h;
};
const signedOut = (site) => Object.assign(new Error(`Not signed in. Log in at ${site} in this browser.`), { state: "signedout" });

const CHECKS = {
  async leetcode() {
    const res = await fetch("https://leetcode.com/graphql", {
      ...include, method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ query: "query { userStatus { isSignedIn username } }" })
    });
    if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
    const user = (await res.json())?.data?.userStatus;
    if (!user?.isSignedIn) throw signedOut("leetcode.com");
    return user.username;
  },
  async gfg(handle) {
    const res = await fetch("https://practiceapi.geeksforgeeks.org/api/vr/user/problems/submissions/", {
      ...include, method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ handle: need(handle), request_type: "solved", page: 1 })
    });
    if (res.status === 404 || res.status === 406) throw new Error(`GeeksforGeeks username "${handle}" not found.`);
    if (!res.ok) throw new Error(`GeeksforGeeks HTTP ${res.status}`);
    return handle;
  },
  async codeforces(handle) {
    const res = await fetch(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(need(handle))}`, include);
    const json = await res.json().catch(() => ({}));
    if (json.status !== "OK") throw new Error(json.comment || `Codeforces HTTP ${res.status}`);
    return json.result[0].handle;
  },
  async codechef(handle) {
    const res = await fetch(`https://www.codechef.com/users/${encodeURIComponent(need(handle))}`, include);
    // Unknown users are redirected away from the profile URL
    if (!res.ok || !res.url.toLowerCase().includes(`/users/${handle.toLowerCase()}`)) throw new Error(`CodeChef user "${handle}" not found.`);
    return handle;
  },
  async hackerrank(handle) {
    const res = await fetch("https://www.hackerrank.com/rest/hackers/me/recent_challenges?limit=1&offset=0", include);
    if (res.status === 401 || res.status === 403) throw signedOut("hackerrank.com");
    if (!res.ok) throw new Error(`HackerRank HTTP ${res.status}`);
    return handle;
  },
  async cses(handle) {
    const res = await fetch("https://cses.fi/problemset/", include);
    if (!res.ok) throw new Error(`CSES HTTP ${res.status}`);
    if (!/\/logout/i.test(await res.text())) throw signedOut("cses.fi");
    return handle;
  }
};

/** LeetCode global rank plus contest percentile (null until a rated contest). Public profile data. */
export async function refreshRank() {
  const username = (await getSettings()).handles.leetcode || (await CHECKS.leetcode());
  const res = await fetch("https://leetcode.com/graphql", {
    ...include, method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: "query rank($username: String!) { matchedUser(username: $username) { profile { ranking } } userContestRanking(username: $username) { rating topPercentage } }",
      variables: { username }
    })
  });
  if (!res.ok) throw new Error(`LeetCode HTTP ${res.status}`);
  const { data } = await res.json();
  const ranking = data?.matchedUser?.profile?.ranking;
  await chrome.storage.local.set({
    leetcodeRank: ranking ? { username, ranking, rating: data.userContestRanking?.rating || 0, top: data.userContestRanking?.topPercentage ?? null } : null
  });
}

export async function testPlatforms(ids = PLATFORM_IDS) {
  const { handles } = await getSettings();
  const results = {};
  await Promise.all(ids.map(async (id) => {
    try {
      const user = await CHECKS[id](handles[id]);
      results[id] = { connection: "connected", detail: "", user: user || "" };
    } catch (err) {
      results[id] = { connection: err.state || "error", detail: err.message };
    }
    await updatePlatformStats(id, { ...results[id], checkedAt: Date.now() });
  }));
  return results;
}
