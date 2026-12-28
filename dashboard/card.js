import { $, $$, h, send, toast, busy } from "../ui/common.js";

const CARD_PATH = "codesync-card.svg";
const CARD_SIZE = { width: 1200, height: 630 };

let S;
let theme;
let svg = "";
const uri = () => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

async function draw() {
  $$("[data-card-theme]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.cardTheme === theme)));
  ({ svg } = await send("GET_CARD", { theme }));
  $("#cardImg").src = uri();
}

async function png() {
  const img = new Image();
  img.src = uri();
  await img.decode();
  const canvas = h("canvas", CARD_SIZE);
  canvas.getContext("2d").drawImage(img, 0, 0);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The image could not be created."))), "image/png"));
}

function showMarkdown(on) {
  const { owner, repo, branch } = S.settings;
  const path = [owner, repo, ...branch.split("/")].map(encodeURIComponent).join("/");
  $("#cardPublish").checked = on;
  $("#cardMd").hidden = !on;
  $("#cardHint").textContent = S.repo?.private
    ? "This repository is private, so the image will not load for other people. Make it public, or use the PNG."
    : "Paste this into your GitHub profile README.";
  $("#cardCode").value = `[![My coding stats](https://raw.githubusercontent.com/${path}/${CARD_PATH})](https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)})`;
}

export async function openCard(state) {
  S = state;
  theme = S.settings.card.theme;
  showMarkdown(S.settings.card.publish);
  try {
    await draw();
    $("#card").showModal();
  } catch (err) {
    toast(err.message, true);
  }
}

$$("[data-card-theme]").forEach((b) => (b.onclick = () => busy(b, async () => {
  theme = b.dataset.cardTheme;
  await draw();
  await send("SET_CARD", { card: { theme } });
})));
$("#cardPublish").onchange = (e) => {
  const on = e.target.checked;
  busy(e.target, async () => {
    try {
      await send("SET_CARD", { card: { publish: on, theme } });
      showMarkdown(on);
    } catch (err) {
      e.target.checked = !on;
      throw err;
    }
  });
};
$("#cardPng").onclick = (e) => busy(e.currentTarget, async () => {
  const url = URL.createObjectURL(await png());
  h("a", { href: url, download: "codesync-card.png" }).click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
});
$("#cardCopy").onclick = (e) => busy(e.currentTarget, async () => {
  await navigator.clipboard.write([new ClipboardItem({ "image/png": png() })]);
  toast("Card copied. Paste it anywhere.");
});
$("#cardMdCopy").onclick = () => navigator.clipboard.writeText($("#cardCode").value).then(() => toast("Markdown copied."));
$("#cardClose").onclick = () => $("#card").close();
