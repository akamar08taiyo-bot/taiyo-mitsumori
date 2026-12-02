// 見積作成モードの御見積書（ルートの taiyo-estimate.js。特定福祉用具の販売見積書と同じ形）を、アプリのボタンから出して確かめる（架空のデータ。localhost 以外の通信は止める）。
// ツールバーの「印刷」→ 部品の印刷の画面（紙の数・合計・スクリーンショット・print の媒体の PDF）→ 画面の 📗 Excelで保存 → 閉じる → 📄 PDF保存 → 📗 Excel保存。
// 部品に渡した doc は <outdir>/doc.json に、合計は TaiyoEstimate.totals で出す（テストの側で部品の関数を包んで記録する。アプリには何も足していない）。
// usage: node quote-kit.js <url> <outdir> [old]
//   old を付けると、部品を入れる前のビルドの印刷の合計（御見積金額・小計・消費税・合計）を読む（合計が1円も違わないかの比べ）
//   環境変数：TESTDATA（既定は testdata.js）・TOGGLE_TOTAL=1（「合計表示」を切って showTotal:false を試す）・
//   FILL='品名|数量|単価'（2つ目のカテゴリの入力途中の行に打つ）と DISMISS=1（「入力途中…」の確かめで「キャンセル」＝追加せずに印刷）・VW／VH（画面の大きさ）
const fs = require('fs'); const path = require('path');
const PW = process.env.PLAYWRIGHT_DIR || ['/opt/node-tools/node_modules/playwright', '/opt/node22/lib/node_modules/playwright'].find((p) => fs.existsSync(p));
const { chromium } = require(PW);
const SK = __dirname;
const DATA = process.env.TESTDATA ? path.resolve(process.env.TESTDATA) : path.join(SK, 'testdata.js');
const { login, officeInfo, draftFor } = require(DATA);
const SAVED = require(DATA).saved || null;
const [url, outdir, old] = process.argv.slice(2);
const MODE = process.env.MODE || 'quote';
fs.mkdirSync(outdir, { recursive: true });
const log = (...a) => console.log(...a);
(async () => {
  const browser = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } });
  const ctx = await browser.newContext({ acceptDownloads: true, viewport: { width: Number(process.env.VW || 1500), height: Number(process.env.VH || 1000) }, locale: 'ja-JP', deviceScaleFactor: 1 });
  await ctx.route('**/*', (route) => { const u = route.request().url(); if (u.startsWith('http://localhost') || u.startsWith('http://127.0.0.1') || u.startsWith('data:') || u.startsWith('blob:')) return route.continue(); return route.abort(); });
  await ctx.addInitScript(([l, o, d, saved]) => {
    if (saved && !sessionStorage.getItem('__seeded')) localStorage.setItem('taiyo_proposals_v1', JSON.stringify(saved));
    window.print = () => { window.__printCalls = (window.__printCalls || 0) + 1; };
    const _click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__dlNames = (window.__dlNames || []).concat(this.download); } return _click.apply(this, arguments); };
    // 部品に渡した doc を記録する（テストの側だけ）
    let T;
    Object.defineProperty(window, 'TaiyoEstimate', { configurable: true, get: () => T, set: (v) => {
      T = v; window.__docs = [];
      for (const k of ['openPrint', 'pdf', 'xlsx', 'saveXlsx']) { const f = v[k]; v[k] = function (doc, ...rest) { window.__docs.push({ fn: k, doc: JSON.parse(JSON.stringify(doc)) }); return f.call(this, doc, ...rest); }; }
    } });
    if (sessionStorage.getItem('__seeded')) return; sessionStorage.setItem('__seeded', '1');
    localStorage.setItem('taiyo_login_v1', JSON.stringify(l));
    localStorage.setItem('taiyo_office_info_v1', JSON.stringify(o));
    localStorage.setItem('taiyo_draft_v1', JSON.stringify(d));
    localStorage.setItem('taiyo_users_v1', JSON.stringify([{ key: '行橋__' + l.userName, officeCode: '行橋', name: l.userName, hash: 'x', createdAt: 1 }]));
  }, [login, officeInfo, draftFor(MODE), SAVED]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); if (process.env.DISMISS && /入力途中/.test(d.message())) d.dismiss(); else d.accept(); });
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__appMounted || (document.getElementById('root') && document.getElementById('root').children.length > 0), null, { timeout: 30000 });
  await page.waitForTimeout(1500);
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(300);
  if (process.env.FILL) { const [n, q, p] = process.env.FILL.split('|'); await page.getByPlaceholder('商品名 (例: 除菌液 500ml)', { exact: true }).nth(1).fill(n); await page.getByPlaceholder('数量', { exact: true }).nth(1).fill(q); await page.getByPlaceholder('単価', { exact: true }).nth(1).fill(p); await page.waitForTimeout(400); }
  if (process.env.TOGGLE_TOTAL) { await page.evaluate(() => { const sp = [...document.querySelectorAll('span')].find(s => s.textContent === '合計表示:'); sp.parentElement.querySelector('label').click(); }); await page.waitForTimeout(500); log('toggled 合計表示 →', await page.evaluate(() => { const sp = [...document.querySelectorAll('span')].find(s => s.textContent === '合計表示:'); return sp.parentElement.querySelector('input').checked; })); }
  const screenTotal = await page.evaluate(() => { const el = [...document.querySelectorAll('span')].find(s => /御見積金額 合計/.test(s.textContent) && s.children.length === 0); return el ? el.textContent + ' ' + el.nextElementSibling.textContent : null; });
  log('screen total:', screenTotal);
  if (old) {
    await page.getByRole('button', { name: '印刷', exact: true }).first().click();
    await page.waitForSelector('#print-content-holder .page');
    await page.waitForTimeout(500);
    const t = await page.evaluate(() => ({ grand: document.querySelector('#print-content-holder .grand-total')?.textContent, breakdown: [...document.querySelectorAll('#print-content-holder .tax-row')].map(r => r.textContent.trim()) }));
    log('old print:', JSON.stringify(t));
    fs.writeFileSync(path.join(outdir, 'old-print.html'), await page.$eval('#print-content-holder', e => e.innerHTML));
    await page.$('#print-content-holder .page').then(el => el.screenshot({ path: path.join(outdir, 'old-print.png') }));
    log('errors', JSON.stringify(errors), 'dialogs', JSON.stringify(dialogs));
    await browser.close(); return;
  }
  const save = async (dl, name) => { const fn = path.join(outdir, name || dl.suggestedFilename()); await dl.saveAs(fn); return fn; };
  // 1. ツールバーの「印刷」→ 部品の印刷の画面
  await page.getByRole('button', { name: '印刷', exact: true }).first().click();
  await page.waitForSelector('#taiyo-estimate-print .tse-sheet');
  await page.waitForTimeout(1200);
  const info = await page.evaluate(() => {
    const d = window.__docs.at(-1).doc; const T = window.TaiyoEstimate;
    return { sheets: document.querySelectorAll('#taiyo-estimate-print .tse-sheet').length, pageCount: T.pageCount(d), overflow: T.overflow(d), noteOverflow: T.noteOverflow(d), totals: T.totals(d), title: document.title, printCalls: window.__printCalls || 0, pageStyle: !!document.getElementById('quote-kit-page-style'), doc: d };
  });
  log('print overlay: sheets', info.sheets, 'pageCount', info.pageCount, 'overflow', info.overflow, 'noteOverflow', info.noteOverflow, 'title', info.title, 'printCalls', info.printCalls, 'pageStyle', info.pageStyle);
  log('kit totals:', JSON.stringify({ subtotal: info.totals.subtotal, taxTotal: info.totals.taxTotal, total: info.totals.total, byRate: info.totals.byRate }));
  fs.writeFileSync(path.join(outdir, 'doc.json'), JSON.stringify(info.doc, null, 1));
  await page.screenshot({ path: path.join(outdir, 'overlay.png') });
  // 紙の画面（全ページ）
  const sheets = await page.$$('#taiyo-estimate-print .tse-sheet');
  for (const [i, s] of sheets.entries()) { await s.scrollIntoViewIfNeeded(); await s.screenshot({ path: path.join(outdir, `sheet-${i + 1}.png`) }); }
  // 印刷の PDF（ブラウザの印刷と同じ：print の媒体・CSS の用紙）
  await page.emulateMedia({ media: 'print' });
  await page.pdf({ path: path.join(outdir, 'print.pdf'), preferCSSPageSize: true, printBackground: true });
  await page.emulateMedia({ media: 'screen' });
  // 印刷の画面の 📗 Excelで保存
  { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: '📗 Excelで保存' }).click()]);
    log('overlay excel:', path.basename(await save(dl, 'overlay-' + dl.suggestedFilename()))); }
  await page.getByRole('button', { name: '閉じる', exact: true }).click();
  await page.waitForTimeout(300);
  log('after close: overlay', await page.locator('#taiyo-estimate-print').count(), 'pageStyle', await page.locator('#quote-kit-page-style').count(), 'title', await page.title());
  // 2. ツールバーの 📄 PDF保存
  { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 90000 }), page.getByRole('button', { name: '📄 PDF保存', exact: true }).first().click()]);
    log('toolbar pdf:', path.basename(await save(dl)), 'leftover', await page.locator('.tse-capture, .tse-veil').count()); }
  await page.waitForTimeout(600);
  // 3. ツールバーの 📗 Excel保存
  { const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 60000 }), page.getByRole('button', { name: '📗 Excel保存', exact: true }).first().click()]);
    log('toolbar excel:', path.basename(await save(dl))); }
  await page.waitForTimeout(800);
  log('toast:', await page.evaluate(() => [...document.querySelectorAll('.toast-pop')].map(e => e.textContent).join(' | ')));
  log('docs passed to kit:', JSON.stringify(await page.evaluate(() => window.__docs.map(x => x.fn))));
  log('errors', JSON.stringify(errors), 'dialogs', JSON.stringify(dialogs));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
