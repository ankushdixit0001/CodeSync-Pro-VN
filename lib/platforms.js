export const PLATFORMS = {
  leetcode: { label: "LeetCode", folder: "leetcode" },
  gfg: { label: "GeeksforGeeks", folder: "geeksforgeeks" },
  codeforces: { label: "Codeforces", folder: "codeforces" },
  codechef: { label: "CodeChef", folder: "codechef" },
  hackerrank: { label: "HackerRank", folder: "hackerrank" },
  cses: { label: "CSES", folder: "cses" }
};
export const PLATFORM_IDS = Object.keys(PLATFORMS);
export const HISTORY_PLATFORMS = ["leetcode", "codeforces", "codechef", "hackerrank", "cses"];

export const NEEDS_HANDLE = ["gfg", "codeforces", "codechef"];

export const RANKS = [
  { min: 750, rank: "CEO", emoji: "👑", img: "ceo" },
  { min: 500, rank: "Architect", emoji: "🔥", img: "architect" },
  { min: 250, rank: "Tech Lead", emoji: "⭐", img: "tech-lead" },
  { min: 100, rank: "Sr Developer", emoji: "🚀", img: "sr-developer" },
  { min: 50, rank: "Developer", emoji: "🌱", img: "developer" },
  { min: 25, rank: "Jr Developer", emoji: "🥉", img: "jr-developer" },
  { min: 10, rank: "Intern", emoji: "⚪", img: "intern" },
  { min: 0, rank: "Learner", emoji: "📘", img: "learner" }
];

export function rankFor(solved) {
  const i = RANKS.findIndex((r) => solved >= r.min);
  return { ...RANKS[i], next: RANKS[i - 1] || null };
}

export function platformId(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "lc") return "leetcode";
  if (s === "cf") return "codeforces";
  if (s === "cc") return "codechef";
  if (s === "hr") return "hackerrank";
  if (s === "geeksforgeeks") return "gfg";
  return PLATFORMS[s] ? s : null;
}
