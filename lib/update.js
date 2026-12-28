import { API_URL } from "./config.js";
import { publicCall } from "./api.js";

export const UPDATE_ALARM = "update-check";
const newer = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** Looks for a newer ZIP. The notification comes once per version; the banner stays until the update is installed. */
export async function checkUpdate() {
  const r = await publicCall("/v1/release");
  const mine = chrome.runtime.getManifest().version;
  const update = r.version && newer(r.version, mine) ? { version: r.version, notes: r.notes || "", size: r.size, url: `${API_URL}/download` } : null;
  const { update: before } = await chrome.storage.local.get("update");
  await chrome.storage.local.set({ update, updateCheckedAt: Date.now() });
  if (update && before?.version !== update.version) {
    chrome.notifications.create("update", { type: "basic", iconUrl: chrome.runtime.getURL("icons/icon128.png"), title: `CodeSync Pro ${update.version} is available`, message: "Click to open the dashboard and download the new ZIP." });
  }
  return { update, version: mine };
}
