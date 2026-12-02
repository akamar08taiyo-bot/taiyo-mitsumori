// 見積・提案書作成：Google ログインの欄（同期の詳しい画面）が出て、アプリがふつうに動くことを確かめる（本番の Firebase にはつながない。localhost 以外の通信は止める）。
//   npm run build && node test/e2e-google-login.mjs <出力フォルダ>
import {createServer} from 'node:http';
import {readFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
const out = process.argv[2] ?? 'e2e-out';
mkdirSync(out, {recursive: true});
const root = new URL('../', import.meta.url).pathname;
const server = createServer((req, res) => {
  const p = (req.url || '/').split('?')[0];
  const file = p === '/' ? 'index.html' : p.replace(/^\//, '');
  try {
    const body = readFileSync(join(root, file));
    res.writeHead(200, {'content-type': file.endsWith('.js') ? 'text/javascript' : 'text/html; charset=utf-8'});
    res.end(body);
  } catch { res.writeHead(404); res.end(); }
});
await new Promise((r) => server.listen(5197, r));
const browser = await chromium.launch();
try {
  const ctx = await browser.newContext({viewport: {width: 1500, height: 1000}, locale: 'ja-JP'});
  const blocked = [];
  await ctx.route('**/*', (r) => { const u = r.request().url(); if (u.startsWith('http://localhost')) return r.continue(); blocked.push(u); return r.abort(); });
  await ctx.addInitScript(() => {
    if (sessionStorage.getItem('__s')) return; sessionStorage.setItem('__s', '1');
    localStorage.setItem('taiyo_login_v1', JSON.stringify({office: '行橋営業所', officeCode: '行橋', userName: '見本 太郎', passwordHash: 'x', masterFound: true, loggedInAt: Date.now()}));
    localStorage.setItem('taiyo_users_v1', JSON.stringify([{key: '行橋__見本 太郎', officeCode: '行橋', name: '見本 太郎', hash: 'x', createdAt: 1}]));
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  await page.goto('http://localhost:5197/');
  await page.waitForFunction(() => document.getElementById('root')?.children.length > 0, null, {timeout: 30000});
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape');
  await page.locator('button', {hasText: /同期|ローカル|オフ|OFF/}).first().click();
  const panel = page.locator('[aria-label="Google ログイン"]');
  await panel.waitFor({timeout: 10000});
  await panel.getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 15000});
  await page.screenshot({path: join(out, 'mitsumori-login.png')});
  // 前の Firebase（taiyo-mitsumori-03724）には、引っ越しのボタンを押さないかぎりつながない
  assert.ok(!blocked.some((u) => u.includes('taiyo-mitsumori-03724')), blocked.join('\n'));
  assert.deepEqual(errors, []);
  console.log('ok: 同期の画面に Google でログインが出る・前の Firebase にはつながない・エラーなし');
} finally {
  await browser.close();
  server.close();
}
