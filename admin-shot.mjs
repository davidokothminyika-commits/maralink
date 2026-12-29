import { chromium } from '@playwright/test';
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto('http://127.0.0.1:5174', { waitUntil: 'networkidle' });
await p.screenshot({ path: 'admin-login.png' });
console.log('url:', p.url());
console.log('title:', await p.title());
console.log('text:', (await p.locator('body').innerText()).slice(0, 300).replace(/\n+/g, ' | '));
await b.close();
