import { $, h, icon, fillIcons, send, toast, busy, num, ago, plural, onState, avatar, autoSync, isActive, progress } from "../ui/common.js";

let S;
const open = async (tab) => {
  const url = chrome.runtime.getURL("dashboard/dashboard.html");
  const [found] = await chrome.tabs.query({ url: `${url}*` });
  if (found) {
    await chrome.tabs.update(found.id, { active: true, url: `${url}#${tab}` });
    await chrome.windows.update(found.windowId, { focused: true });
  } else await chrome.tabs.create({ url: `${url}#${tab}` });
  window.close();
};

function render(state) {
  S = state;
  const [text, color] = autoSync(S);
  $("#acct").replaceChildren(
    avatar(S.account, 38),
    h("div", { class: "grow" },
      h("b", {}, S.account ? `@${S.account.login}` : S.loggedIn ? S.me.email : "Not logged in"),
      h("small", {}, S.configured ? `${S.settings.owner}/${S.settings.repo}` : S.loggedIn ? "Connect GitHub to start" : "Log in to start syncing")),
    h("span", { class: `pill ${color}` }, text === "SETUP NEEDED" ? "Setup" : text === "ACTIVE" ? "Active" : "Paused"));
  $("#counts").replaceChildren(...[[S.summary?.total, "Solutions"], [S.summary?.files, "Repo files"], [S.logs.length, "Sync logs"]].map(([n, l]) => h("div", {}, h("b", {}, num(n)), h("span", {}, l))));

  const j = S.job;
  const show = isActive(j) || j.status === "paused";
  $("#job").hidden = !show && !S.queue.length;
  $("#job").replaceChildren(...(show
    ? [h("p", {}, j.phase), h("div", { class: "bar" }, h("i", { style: `width:${progress(j)}%` }))]
    : [h("span", {}, `${plural(S.queue.length, "submission")} waiting to be pushed`)]));
  $("#update").hidden = !S.update;
  if (S.update) $("#update").textContent = `Update to ${S.update.version}`;
  $("#run").disabled = show;
  $("#runText").textContent = S.loggedIn ? "Import History" : "Log In";
  $("#fetch").disabled = !S.configured;
  $("#fetch").title = S.repo ? `Last fetched ${ago(S.repo.fetchedAt)}` : "";
}

function themeIcon() {
  const dark = document.documentElement.dataset.theme === "dark";
  $("#theme").replaceChildren(icon(dark ? "moon" : "sun"));
  $("#theme").setAttribute("aria-label", `Switch to ${dark ? "light" : "dark"} theme`);
}

fillIcons();
themeIcon();
document.addEventListener("themechange", themeIcon);
$("#version").textContent = `v${chrome.runtime.getManifest().version}`;
$("#theme").onclick = () => setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
$("#full").onclick = () => open("dashboard");
$("#settings").onclick = () => open("settings");
$("#fetch").onclick = (e) => busy(e.currentTarget, async () => {
  const r = await send("FETCH_GITHUB");
  toast(`${plural(r.files, "file")}, ${plural(r.commits, "commit")} on GitHub.`);
});
$("#run").onclick = () => open(S.loggedIn ? "importer" : "");
$("#update").onclick = () => open("dashboard");
onState(render);
