// Runs on the claude.ai sign-in page after the user picked a Google account in Auto Palax.
// Puts the address into "Continue with email" and sends it. Auto Palax calls it again until it says "sent".
(function (email) {
  var shown = function (e) { return e && e.offsetParent !== null && !e.disabled; };
  var field = Array.prototype.find.call(
    document.querySelectorAll('input[type=email], input[autocomplete~=email], input[autocomplete~=username], input[name=email], input#email'), shown);
  if (!field) return 'none';
  if (field.value !== email) {
    // Pages made with React only notice a value that is set this way.
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(field, email);
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return 'filled';
  }
  var form = field.form || field.closest('form') || document;
  var other = /google|apple|sso|microsoft/i;
  var buttons = Array.prototype.filter.call(form.querySelectorAll('button, input[type=submit]'), function (b) {
    return shown(b) && !other.test((b.textContent || b.value || '') + (b.getAttribute('aria-label') || ''));
  });
  var button = buttons.find(function (b) { return /continue|email/i.test(b.textContent || b.value || ''); }) ||
    buttons.find(function (b) { return b.type === 'submit'; });
  if (!button) return 'filled';
  button.click();
  return 'sent';
})(EMAIL)
