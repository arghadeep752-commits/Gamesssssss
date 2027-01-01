// Fills in the two lists on Microsoft's download page for Windows 11 on ARM, the same way a
// visitor would, and hands the resulting link to the app. "stuck" lets the visitor take over.
(function () {
  if (window.verdlandAuto || location.host !== "www.microsoft.com") return;
  window.verdlandAuto = true;
  var wanted = "@LANGUAGE@", step = 0, waited = 0;
  function pick(list, match) {
    var i = Array.prototype.findIndex.call(list.options, match);
    if (i < 0) return false;
    list.selectedIndex = i;
    list.dispatchEvent(new Event("input", { bubbles: true }));
    list.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  var timer = setInterval(function () {
    var iso = Array.prototype.find.call(document.links, function (a) { return /\.iso(\?|$)/i.test(a.href); });
    if (iso) { clearInterval(timer); Verdland.link(iso.href); return; }
    // Each step gets a minute and a half, not counting the time a slow connection needs for the page.
    if (document.readyState === "complete" && ++waited > 180) { clearInterval(timer); Verdland.stuck(); return; }
    var edition = document.querySelector("#product-edition"), language = document.querySelector("#product-languages");
    var next = document.querySelector("#submit-product-edition"), confirm = document.querySelector("#submit-sku");
    if (step === 0 && edition && next && edition.options.length > 1) {
      if (pick(edition, function (o) { return /^\d+$/.test(o.value) && /Windows 11/i.test(o.text); })) { step = 1; waited = 0; setTimeout(function () { next.click(); }, 300); }
    } else if (step === 1 && language && confirm && language.options.length > 1) {
      var ok = pick(language, function (o) { return o.text.trim() === wanted; }) ||
        pick(language, function (o) { return /^English \(United States\)$/.test(o.text.trim()); });
      if (ok) { step = 2; waited = 0; setTimeout(function () { confirm.click(); }, 300); }
    }
  }, 500);
})();
