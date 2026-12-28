import { call } from "./api.js";
import { refreshMe } from "./account.js";

/** Everything the dashboard shows about the repository, counted by the server. */
export async function refreshRepo({ fresh = true } = {}) {
  const { summary, solved, streak, repo } = await call(`/v1/stats${fresh ? "?fresh=1" : ""}`);
  await chrome.storage.local.set({ repoSummary: summary, repoSolved: solved, streak, repoData: repo });
  return { files: summary.files, commits: repo.totalCommits };
}

export async function refreshAll() {
  const me = await refreshMe();
  if (!me?.repo) throw Object.assign(new Error("Connect GitHub and choose a repository in Settings."), { code: "REPO_REQUIRED" });
  return refreshRepo();
}
