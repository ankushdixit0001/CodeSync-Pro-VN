import { $, h, icon, logo, num, toast, send } from "../ui/common.js";
import { lockCard } from "./premium.js";
import { PLATFORMS } from "../lib/platforms.js";

let S;
let SHEETS = null;
let loadedFor = "";
let loading = false;
let current = localStorage.getItem("sheet");
const view = { q: "", status: "all", diff: "all" };
const open = new Set();
const opened = new Set(); // sheets whose first section was opened automatically

const color = (sheet) => `var(--${sheet.platform ? `p-${sheet.platform}` : "indigo"})`;
const mark = (item) => S.marks[item.key] || {};
/** A manual tick or untick wins over what the repository says. */
const isDone = (item) => mark(item).done ?? Boolean(item.dir);

const setMark = (item, patch) => send("SET_MARK", { key: item.key, patch }).catch((e) => toast(e.message, true));

function savedNote() {
  if (S.backup.dirty) return `Not saved on the server yet: ${S.backup.error || "waiting for a connection."} It will be sent later.`;
  return "Ticks and stars are saved in your account and appear on your other device.";
}

/** Fetched again after a push, because the server marks solved problems. */
async function load(key) {
  loading = true;
  try {
    ({ sheets: SHEETS } = await send("GET_SHEETS"));
    loadedFor = key;
  } catch (err) {
    if (!SHEETS) $("#sheetBody").replaceChildren(h("p", { class: "empty" }, `Sheets could not be loaded: ${err.message}`), h("button", { class: "btn", type: "button", onclick: () => renderSheets(S) }, "Try Again"));
  }
  loading = false;
}

const level = (d) => {
  const n = Number(d);
  return n ? (n < 1300 ? "Easy" : n <= 1800 ? "Medium" : "Hard") : d;
};
const pillColor = { Easy: "green", Medium: "amber", Hard: "purple" };
const bar = (done, total, c) => h("div", { class: "bar" }, h("i", { style: `width:${total ? (done / total) * 100 : 0}%;background:${c}` }));
const badge = (sheet, big) => (sheet.platform ? logo(sheet.platform, big) : h("span", { class: `logo text a2z${big ? " big" : ""}`, "aria-hidden": "true" }, sheet.tag));
const ext = (href, cls, label, ...kids) => h("a", { class: cls, href, target: "_blank", rel: "noreferrer", title: label, "aria-label": label }, ...kids);

function row(item, dir, done) {
  const m = mark(item);
  const { p } = item;
  const where = p ? PLATFORMS[p].label : item.u ? new URL(item.u).hostname.replace(/^www\./, "") : "";
  return h("div", { class: `prob${done ? " done" : ""}` },
    h("input", { type: "checkbox", checked: done, "aria-label": `Solved: ${item.t}`, onchange: (e) => setMark(item, { done: e.target.checked }) }),
    h("div", { class: "what" },
      item.u ? ext(item.u, "ptitle", `Open on ${where}`, item.t) : h("span", { class: "ptitle" }, item.t),
      item.k ? h("small", {}, item.k) : null),
    h("span", { class: "lvl" }, item.d ? h("span", { class: `pill ${pillColor[level(item.d)] || ""}` }, item.d) : null),
    h("div", { class: "links" },
      dir ? ext(`https://github.com/${encodeURIComponent(S.settings.owner)}/${encodeURIComponent(S.settings.repo)}/tree/${encodeURIComponent(S.settings.branch)}/${dir.split("/").map(encodeURIComponent).join("/")}`, "lk", "Your solution on GitHub", icon("repo")) : null,
      item.a ? ext(item.a, "lk", "Article", icon("file")) : null,
      item.v ? ext(item.v, "lk", "Video", icon("play")) : null,
      item.g ? ext(item.g, "lk", "GeeksforGeeks", logo("gfg")) : null,
      item.u ? ext(item.u, "btn small solve", `Solve on ${where}`, p ? logo(p) : null, p ? "Solve" : "Open") : null,
      h("button", { class: `iconbtn star${m.star ? " on" : ""}`, type: "button", "aria-pressed": String(Boolean(m.star)), "aria-label": `Revise later: ${item.t}`, title: "Revise later", onclick: () => setMark(item, { star: !m.star }) }, icon("star"))));
}

export async function renderSheets(state) {
  S = state;
  const locked = !S.me.plan.sheets;
  $("#sheetLock").replaceChildren(...(locked ? [lockCard("Practice sheets are part of Premium", "Striver A2Z, GFG 160 Days, Love Babbar 450, DSA 185, Codeforces 90 Days and HackerRank Roadmap, with solved problems ticked from your repository.")] : []));
  $("#sheetMain").hidden = locked;
  if (locked) { SHEETS = null; loadedFor = ""; return; }
  const key = `${S.me.email}|${S.summary?.total}`;
  if (loadedFor !== key && !loading) {
    if (!SHEETS) $("#sheetBody").replaceChildren(h("p", { class: "empty" }, "Loading sheets…"));
    await load(key);
  }
  if (!SHEETS) return;
  if (!SHEETS.some((s) => s.id === current)) current = SHEETS[0].id;
  const all = SHEETS.map((s) => s.sections);
  // Bonus sections are extra practice and do not count towards the sheet's own total
  const count = (sections) => {
    const items = sections.filter((s) => !s.bonus || sections.length === 1).flatMap((s) => s.items);
    return [items.filter((i) => isDone(i)).length, items.length];
  };

  $("#sheetCards").replaceChildren(...SHEETS.map((s, i) => {
    const [done, total] = count(all[i]);
    return h("button", { class: "sheet", type: "button", "aria-pressed": String(s.id === current), onclick: () => {
      current = s.id;
      localStorage.setItem("sheet", s.id);
      Object.assign(view, { q: "", status: "all", diff: "all" });
      $("#sheetQ").value = "";
      renderSheets(S);
    } }, badge(s), h("span", { class: "grow" }, h("b", {}, s.name), h("small", {}, `${num(done)} / ${num(total)}`), bar(done, total, color(s))));
  }));

  const n = SHEETS.findIndex((s) => s.id === current);
  const sheet = SHEETS[n];
  const sections = all[n];
  const items = sections.flatMap((s) => s.items);
  const [done, total] = count(sections);
  const bonus = sections.filter((s) => s.bonus).map((s) => count([s]))[0];
  const stars = items.filter((i) => mark(i).star).length;
  const next = items.find((i) => i.u && !isDone(i));
  $("#sheetHead").replaceChildren(h("div", { class: "row wrap shead" }, badge(sheet, true),
    h("div", { class: "grow" }, h("h2", {}, sheet.full), h("p", { class: "sub" }, `${num(done)} of ${num(total)} done • ${num(total - done)} left${bonus ? ` • ${bonus[0]} of ${bonus[1]} bonus` : ""}${stars ? ` • ${stars} starred` : ""}`), bar(done, total, color(sheet))),
    h("b", { class: "big" }, `${total ? Math.floor((done / total) * 100) : 0}%`),
    next ? h("a", { class: "btn primary", href: next.u, target: "_blank", rel: "noreferrer", title: next.t }, "Solve next", icon("out")) : null));

  $("#sheetStatus").replaceChildren(...[["all", "All"], ["todo", "To do"], ["done", "Done"], ["star", "Starred"]].map(([k, label]) =>
    h("button", { type: "button", "aria-pressed": String(view.status === k), onclick: () => { view.status = k; renderSheets(S); } }, label)));
  const diffs = [...new Set(items.map((i) => i.d).filter(Boolean))];
  const order = ["Easy", "Medium", "Hard"];
  diffs.sort((a, b) => (order.indexOf(a) + 1 || Number(a) || 0) - (order.indexOf(b) + 1 || Number(b) || 0));
  const select = $("#sheetDiff");
  select.hidden = !diffs.length;
  select.replaceChildren(h("option", { value: "all" }, "All difficulties"), ...diffs.map((d) => h("option", { value: d }, d)));
  select.value = view.diff;

  const q = view.q.trim().toLowerCase();
  const filtering = q || view.status !== "all" || view.diff !== "all";
  const keep = (i, section) =>
    (!q || `${i.t} ${i.k || ""} ${section.name}`.toLowerCase().includes(q)) &&
    (view.diff === "all" || i.d === view.diff) &&
    (view.status === "all" || (view.status === "star" ? mark(i).star : isDone(i) === (view.status === "done")));

  if (!opened.has(sheet.id)) {
    opened.add(sheet.id);
    const first = Math.max(0, sections.findIndex((s) => s.items.some((i) => !isDone(i))));
    open.add(`${sheet.id}.${first}`);
  }
  const blocks = sections.map((s, si) => {
    const list = s.items.filter((i) => keep(i, s));
    if (!list.length) return null;
    const id = `${sheet.id}.${si}`;
    const [d, t] = count([s]);
    const body = h("div", { class: "probs" });
    const fill = () => body.childElementCount || body.append(...list.map((i) => row(i, i.dir, isDone(i))));
    const el = h("details", { class: "card sect" },
      h("summary", {}, h("span", { class: "grow" }, s.name), h("span", { class: "sbar" }, bar(d, t, color(sheet))), h("span", { class: "muted n" }, `${d} / ${t}`)), body);
    el.open = Boolean(filtering) || open.has(id);
    if (el.open) fill();
    // Rows are built only when a section is opened
    el.addEventListener("toggle", () => {
      if (el.open) fill();
      if (!filtering) open[el.open ? "add" : "delete"](id);
    });
    return el;
  }).filter(Boolean);
  $("#sheetBody").replaceChildren(...(blocks.length ? blocks : [h("p", { class: "empty" }, "No problems match.")]));
  $("#sheetNote").textContent = savedNote();
}

$("#sheetQ").oninput = (e) => { view.q = e.target.value; renderSheets(S); };
$("#sheetDiff").onchange = (e) => { view.diff = e.target.value; renderSheets(S); };
