// Sets light or dark before XPNS draws anything, from the choice saved on this device or else the
// phone's own setting. A separate file because the site's security policy allows no inline scripts.
(function () {
  var t = null;
  try { t = localStorage.getItem("xpns-theme"); } catch (e) {}
  if (t !== "light" && t !== "dark") t = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = t;
  var bar = document.querySelector('meta[name="theme-color"]');
  if (bar) bar.setAttribute("content", t === "dark" ? "#141519" : "#f4f4f6");
})();
