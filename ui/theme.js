// Loaded as a classic script in <head> so the saved theme is applied before first paint.
(() => {
  const apply = (t) => (document.documentElement.dataset.theme = t === "dark" ? "dark" : "light");
  try { apply(localStorage.getItem("theme")); } catch { apply("light"); }
  chrome.storage.local.get("theme").then(({ theme }) => mirror(theme));
  chrome.storage.onChanged.addListener((c, area) => area === "local" && c.theme && mirror(c.theme.newValue));
  function mirror(theme) {
    apply(theme);
    try { localStorage.setItem("theme", theme === "dark" ? "dark" : "light"); } catch {}
    document.dispatchEvent(new Event("themechange"));
  }
  window.setTheme = (theme) => { mirror(theme); return chrome.storage.local.set({ theme }); };
})();
