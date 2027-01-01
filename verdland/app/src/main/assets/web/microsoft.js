// Fills in the two lists on Microsoft's download page for Windows 11 on ARM, the same way a
// visitor would, and hands the resulting link to the app. "stuck" lets the visitor take over.
(function () {
  if (window.verdlandAuto || location.host !== "www.microsoft.com") return;
  window.verdlandAuto = true;
  var wanted = "@LANGUAGE@", step = 0, waited = 0, early = 0, pressed;
  function pick(list, match) {
    var i = Array.prototype.findIndex.call(list.options, match);
    if (i < 0) return false;
    list.selectedIndex = i;
    list.dispatchEvent(new Event("input", { bubbles: true }));
    list.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }
  function press(button) { step++; waited = 0; pressed = button; setTimeout(function () { button.click(); }, 300); }
  var timer = setInterval(function () {
    var iso = Array.prototype.find.call(document.links, function (a) { return /\.iso(\?|$)/i.test(a.href); });
    if (iso) { clearInterval(timer); Verdland.link(iso.href); return; }
    // Each step gets three minutes, not counting the time a slow connection needs for the page.
    var complete = document.readyState === "complete";
    if (complete && ++waited > 360) { clearInterval(timer); Verdland.stuck(); return; }
    var edition = document.querySelector("#product-edition"), language = document.querySelector("#product-languages");
    var next = document.querySelector("#submit-product-edition"), confirm = document.querySelector("#submit-sku");
    // A button does nothing until the page's own scripts are there. So wait for them, but not forever, and press again if nothing happens.
    if (pressed && waited > 0 && waited % 80 === 0) pressed.click();
    if (step === 0 && edition && next && edition.options.length > 1 && (complete || ++early > 120)) {
      if (pick(edition, function (o) { return /^\d+$/.test(o.value) && /Windows 11/i.test(o.text); })) press(next);
    } else if (step === 1 && language && confirm && language.options.length > 1) {
      var ok = pick(language, function (o) { return o.text.trim() === wanted; }) ||
        pick(language, function (o) { return /^English \(United States\)$/.test(o.text.trim()); });
      if (ok) press(confirm);
    }
  }, 500);
})();
