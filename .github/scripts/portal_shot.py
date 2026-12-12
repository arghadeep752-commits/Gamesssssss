#!/usr/bin/env python3
"""Opens the real portal page like a phone would and saves screenshots."""
import asyncio, sys
from playwright.async_api import async_playwright

OUT = sys.argv[1]

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 800, 'height': 360}, device_scale_factor=2, is_mobile=True, has_touch=True)
        pg = await ctx.new_page()
        logs = []
        pg.on('console', lambda m: logs.append('%s: %s' % (m.type, m.text)))
        pg.on('pageerror', lambda e: logs.append('PAGEERROR: %s' % e))
        await pg.goto('http://127.0.0.1:8080/')
        await pg.wait_for_timeout(20000)
        await pg.screenshot(path=OUT + '/portal-desktop-phone.png')
        state = await pg.evaluate("() => ({mode: window.cpc.mode(), connected: window.cpc.isConnected()})")
        await pg.click('#fab')
        await pg.wait_for_timeout(800)
        await pg.screenshot(path=OUT + '/portal-menu-phone.png')
        await b.close()
        with open(OUT + '/portal-browser.txt', 'w') as f:
            f.write('state: %s\n' % state + '\n'.join(logs[-80:]) + '\n')
        print(state)
        if not state.get('connected'):
            sys.exit(1)

asyncio.run(main())
