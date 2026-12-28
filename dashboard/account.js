import { $, h, icon, send, busy, toast, ago } from "../ui/common.js";

let S;
let repos = null;
let devices = null;
let key = "";

async function load() {
  const [r, d] = await Promise.all([S.me.github ? send("LIST_REPOS").catch((e) => ({ error: e.message })) : null, send("LIST_DEVICES").catch(() => null)]);
  repos = r;
  devices = d?.devices || null;
  draw();
}
const connect = (e) => busy(e.currentTarget, async () => {
  repos = await send("CONNECT_GITHUB");
  toast(`Connected @${repos.login}. Now choose a repository.`);
  draw();
});

function repoForm() {
  const { repo } = S.me;
  const list = repos?.repos;
  if (!list) return h("p", { class: repos?.error ? "bad full" : "sub full" }, repos?.error || "Loading repositories…");
  const branch = h("input", { id: "g-branch", value: repo?.branch || list[0]?.branch || "main", spellcheck: "false", "aria-label": "Branch", onkeydown: (e) => e.key === "Enter" && e.preventDefault() });
  return [
    h("label", { for: "g-repo" }, "Repository"),
    h("select", { id: "g-repo", onchange: (e) => { branch.value = list.find((r) => r.id === Number(e.target.value))?.branch || "main"; } },
      repo ? null : h("option", { value: "" }, list.length ? "Choose…" : "No repository available"),
      list.map((r) => h("option", { value: String(r.id), selected: r.id === repo?.id }, `${r.fullName}${r.private ? " (private)" : ""}`))),
    h("label", { for: "g-branch" }, "Branch"), branch,
    h("div", { class: "full row wrap" },
      h("button", { class: "btn primary", type: "button", onclick: (e) => busy(e.currentTarget, async () => {
        const id = Number($("#g-repo").value);
        if (!id) throw new Error("Choose a repository first.");
        await send("CHOOSE_REPO", { repoId: id, branch: $("#g-branch").value.trim() });
        toast("Repository saved. Your solutions go there from now on.");
      }) }, repo ? "Save Repository" : "Use This Repository"),
      h("a", { class: "btn", href: "https://github.com/new?name=CP-Solutions&description=My%20solved%20problems", target: "_blank", rel: "noreferrer" }, "Create New on GitHub", icon("out")),
      h("button", { class: "btn", type: "button", title: "Choose on GitHub which repositories CodeSync Pro may use", onclick: (e) => busy(e.currentTarget, () => send("MANAGE_GITHUB")) }, "Give Access to More"),
      h("button", { class: "btn", type: "button", onclick: (e) => busy(e.currentTarget, load) }, "Refresh List"))
  ];
}

function draw() {
  const { github, email, plan } = S.me;
  $("#account").replaceChildren(
    h("h2", {}, "Account"),
    h("span", {}, "Email"), h("div", { class: "row between wrap" }, h("b", {}, email), h("a", { class: `pill ${plan.code === "free" ? "" : "green"}`, href: "#premium" }, plan.name)),
    h("span", {}, "GitHub"), h("div", { class: "row between wrap" }, github ? h("b", {}, `@${github.login}`) : h("span", { class: "sub" }, "Not connected"),
      h("button", { class: `btn small ${github ? "" : "primary"}`, type: "button", onclick: connect }, github ? "Reconnect" : "Connect GitHub")),
    ...(github ? [repoForm()].flat() : [h("p", { class: "sub full" }, "You choose one repository on GitHub. CodeSync Pro can read and write files only there.")]));
  $("#devices").replaceChildren(h("h2", {}, "Devices"), h("p", { class: "sub hint" }, "An account works on 2 devices at a time."),
    ...(devices || []).map((d) => h("div", { class: "st" }, h("div", { class: "grow" }, h("b", {}, d.label), h("small", {}, d.current ? "This device" : `Last used ${ago(d.lastSeenAt)}`)),
      d.current ? null : h("button", { class: "btn small", type: "button", onclick: (e) => busy(e.currentTarget, async () => { await send("REMOVE_DEVICE", { id: d.id }); await load(); }) }, "Remove"))),
    h("div", { class: "row wrap", style: "margin-top:12px" },
      h("button", { class: "btn", type: "button", onclick: (e) => confirm("Log out? Waiting submissions stay in this browser.") && busy(e.currentTarget, () => send("LOGOUT")) }, "Log Out"),
      h("button", { class: "btn danger", type: "button", onclick: remove }, "Delete Account")));
}

function remove(e) {
  const btn = e.currentTarget;
  if (!confirm("Delete your CodeSync Pro account? Your plan, sheet ticks and settings are removed. Files on GitHub stay. A code will be emailed to confirm.")) return;
  busy(btn, async () => {
    await send("SEND_CODE", { email: S.me.email });
    const code = prompt(`Enter the code sent to ${S.me.email}:`);
    if (code) await send("DELETE_ACCOUNT", { code: code.trim() });
  });
}

export function renderAccount(state) {
  S = state;
  const now = JSON.stringify([S.me.email, S.me.github, S.me.repo, S.me.plan.code]);
  if (key === now) return;
  key = now;
  draw();
  load();
}
export const resetAccount = () => { key = ""; repos = devices = null; };
