// Checks gmcp_signin.js on pages that are built like a sign-in form. node test/signin_test.cjs
const { chromium } = require(process.env.PLAYWRIGHT || 'playwright');
const fs = require('fs');
const assert = require('assert');
const script = fs.readFileSync(__dirname + '/../android/assets/gmcp_signin.js', 'utf8').replace('(EMAIL)', '("a.b@gmail.com")');
const form = (inner) => `<body><button onclick="log('google')">Continue with Google</button><form onsubmit="event.preventDefault();log('submit:'+value)">${inner}</form>
<script>window.events=[];window.value='';function log(x){events.push(x)};
document.addEventListener('input',e=>{window.value=e.target.value;const b=document.querySelector('#go');if(b)b.disabled=!window.value})</script></body>`;
(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const run = async (html, rounds = 3) => { await page.setContent(html); const out = []; for (let i = 0; i < rounds; i++) { out.push(await page.evaluate(script)); if (out.at(-1) === 'sent') break; } return [out, await page.evaluate('window.events')]; };
  assert.deepEqual(await run(form('<input type="email" name="email"><button id="go" type="submit" disabled>Continue with email</button>')), [['filled', 'sent'], ['submit:a.b@gmail.com']]);
  assert.deepEqual(await run(form('<input autocomplete="email"><button type="button" onclick="log(\'sso\')">Continue with SSO</button><button id="go" type="submit">Continue</button>')), [['filled', 'sent'], ['submit:a.b@gmail.com']]);
  assert.deepEqual(await run('<body><p>Loading</p></body>', 2), [['none', 'none'], undefined]);
  assert.deepEqual((await run(form('<input type="email" style="display:none"><button id="go">Continue with email</button>'), 1))[0], ['none']);
  await browser.close();
  console.log('sign-in script ok');
})().catch((e) => { console.error(e); process.exit(1); });
