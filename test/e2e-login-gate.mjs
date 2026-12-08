// 見積・提案書作成：最初に Google でログインする入口（ユーザーの指示「こちらのアプリも、同様のログインにしてください」2026-12-04）を確かめる。
//   ログインしていない → 入口だけ（中の画面は出ない）→ Google でログイン → 承認されていない → 営業所とお名前で申請 → 承認待ち
//   → 承認される（members の office・name）→ 自動で中に入る。営業所は「行橋」（前と同じ置き場所＝同じ営業所の仕切り・共有見積が見える）、名前は承認の名前
//   → 開き直してもすぐ入る → つながらなくても、この端末で確かめた人は入れる → ログアウトで入口へ
// 本番の Firebase にはつながない（localhost 以外の通信は止める。承認の状態は window.__taiyoTestAccount・__taiyoTestHooks で渡す）。
//   npm run build && node test/e2e-login-gate.mjs <出力フォルダ>
import {createServer} from 'node:http';
import {readFileSync, mkdirSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
const {chromium, devices} = await import(process.env.PLAYWRIGHT ?? '/opt/node-tools/node_modules/playwright/index.mjs');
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
await new Promise((r) => server.listen(5198, r));
const browser = await chromium.launch();
const USER = {email: 'mihon@example.com', name: '見本 花子'};
const errors = [];
const log = (...a) => console.log('•', ...a);

async function context(options, account) {
  const ctx = await browser.newContext({locale: 'ja-JP', ...options});
  await ctx.route('**/*', (r) => (r.request().url().startsWith('http://localhost') ? r.continue() : r.abort()));
  await ctx.addInitScript(([acc, user]) => {
    localStorage.setItem('__forceLoginGate', '1');
    localStorage.setItem('taiyo_portal_session', JSON.stringify({office: '行橋営業所'}));
    localStorage.setItem('taiyo_guide_seen_v1', '1');
    window.__requests = [];
    window.__taiyoTestAccount = JSON.parse(sessionStorage.getItem('__acc') || 'null') || acc;
    const set = (a) => { window.__taiyoTestAccount = a; sessionStorage.setItem('__acc', JSON.stringify(a)); window.dispatchEvent(new Event('taiyo-test-account')); };
    window.__setAccount = set;
    window.__taiyoTestHooks = {
      login: async () => set({status: 'none', user}),
      logout: async () => set({status: 'out', user: null}),
      state: async () => (window.__requests.length ? {requested: true, branchName: window.__requests[0].branchName} : null),
      request: async (email, name, branchName) => { window.__requests.push({email, name, branchName}); },
    };
  }, [account, USER]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('dialog', (d) => d.accept());
  return {ctx, page};
}
const gate = (p) => p.getByRole('main', {name: 'ログイン'});
const login = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('taiyo_login_v1') || 'null'));
const inApp = (p) => p.locator('button', {hasText: 'その他'}).first();

try {
  // ---------------- パソコン：初めて → ログイン → 申請 → 承認されると自動で入る
  const pc = await context({viewport: {width: 1366, height: 860}}, {status: 'out', user: null});
  const p = pc.page;
  await p.goto('http://localhost:5198/');
  await gate(p).getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 30000});
  assert.equal(await inApp(p).count(), 0, 'ログインするまで中の画面は出さない');
  assert.equal(await p.getByText('パスワード').count(), 0, '前の「営業所・名前・パスワード」の画面は出さない');
  await p.screenshot({path: join(out, 'gate-1-out.png')});
  await gate(p).getByRole('button', {name: 'Google でログイン'}).click();
  await gate(p).getByText('このアカウントはまだ承認されていません').waitFor();
  assert.match(await gate(p).innerText(), /ログイン中：mihon@example\.com/);
  assert.equal(await gate(p).getByLabel('営業所').inputValue(), '行橋営業所', 'ポータルで選んだ営業所が初めから入る');
  assert.equal(await gate(p).getByLabel('お名前').inputValue(), '見本 花子', 'Google の名前が初めから入る');
  await gate(p).getByRole('button', {name: '利用を申請'}).click();
  await gate(p).getByText(/申請しました（行橋営業所・承認待ち）/).waitFor();
  assert.deepEqual(await p.evaluate(() => window.__requests), [{email: USER.email, name: '見本 花子', branchName: '行橋営業所'}]);
  assert.equal(await inApp(p).count(), 0, '承認待ちでは中に入れない');
  await p.screenshot({path: join(out, 'gate-2-requested.png')});
  log('ログインしていない → 入口だけ・申請 → 承認待ち OK');

  // 管理者が承認する（members/<メール> に office・name）→ この画面のまま入る
  await p.evaluate((u) => window.__setAccount({status: 'member', user: u, office: '行橋', name: '見本 花子（承認）'}), USER);
  await inApp(p).waitFor({timeout: 15000});
  assert.equal(await gate(p).count(), 0);
  const li = await login(p);
  assert.equal(li.officeCode, '行橋', '営業所の置き場所は前と同じ「行橋」（同じ営業所の仕切り・共有見積が見える）');
  assert.equal(li.office, '行橋営業所');
  assert.equal(li.userName, '見本 花子（承認）', '名前は承認の名前');
  assert.equal(li.email, USER.email);
  await p.keyboard.press('Escape');
  await p.screenshot({path: join(out, 'gate-3-in.png')});
  log('承認されると自動で中に入る（営業所 行橋・承認の名前）OK');

  // 開き直すと、入口を出さずに入る
  await p.reload();
  await inApp(p).waitFor({timeout: 30000});
  assert.equal(await gate(p).count(), 0);
  log('開き直すとすぐ入る OK');

  // ---------------- タブレット（iPad）：同じアカウント（もう承認されている）→ ログインするとすぐ入る
  const tab = await context({...devices['iPad (gen 7)']}, {status: 'out', user: null});
  const t = tab.page;
  await t.goto('http://localhost:5198/');
  await t.evaluate(() => { window.__taiyoTestHooks.login = async () => window.__setAccount({status: 'member', user: {email: 'mihon@example.com', name: '見本 花子'}, office: '行橋', name: '見本 花子（承認）'}); });
  await gate(t).getByRole('button', {name: 'Google でログイン'}).tap();
  await inApp(t).waitFor({timeout: 15000});
  assert.equal((await login(t)).officeCode, '行橋');
  const w = await t.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
  await t.screenshot({path: join(out, 'gate-4-ipad.png')});
  log(`タブレットで同じアカウント → すぐ入る OK（幅 ${w}）`);

  // ---------------- つながらない：この端末で承認を確かめた人は入れる / 確かめたことがない端末は入れない
  {
    const state = await pc.ctx.storageState();
    const off = await browser.newContext({viewport: {width: 1366, height: 860}, locale: 'ja-JP', storageState: state});
    await off.route('**/*', (r) => (r.request().url().startsWith('http://localhost') ? r.continue() : r.abort()));
    await off.addInitScript(() => { window.__taiyoTestAccount = {status: 'unavailable', user: null}; });
    const o = await off.newPage();
    o.on('pageerror', (e) => errors.push(String(e)));
    await o.goto('http://localhost:5198/');
    await inApp(o).waitFor({timeout: 30000});
    assert.equal(await gate(o).count(), 0);
    await off.close();
    const fresh = await context({viewport: {width: 1366, height: 860}}, {status: 'unavailable', user: null});
    await fresh.page.goto('http://localhost:5198/');
    await gate(fresh.page).getByText(/つながりませんでした/).waitFor({timeout: 30000});
    assert.equal(await inApp(fresh.page).count(), 0);
    await fresh.ctx.close();
    log('つながらなくても前に確かめた端末は入れる・確かめたことのない端末は入れない OK');
  }

  // ---------------- 承認の確かめが返ってこない（ユーザーの「確かめていますからうごきません」2026-12-04）：REST で1回読み、理由を出す・読めたら進む
  {
    const probe = async (answer) => {
      const c = await context({viewport: {width: 1366, height: 860}}, {status: 'checking', user: USER, probe: true});
      const seen = [];
      await c.ctx.route(/firebasedatabase\.app\/members\//, (r) => {
        seen.push(r.request().url());
        return answer === 'abort' ? r.abort() : r.fulfill({status: answer.status, contentType: 'application/json', headers: {'access-control-allow-origin': '*'}, body: answer.body});
      });
      await c.page.goto('http://localhost:5198/');
      return {...c, seen};
    };
    for (const [answer, problem, text] of [
      [{status: 404, body: '{"error":"404 Not Found"}'}, 'nodb', /まだ作られていません/],
      [{status: 401, body: '{"error":"Permission denied"}'}, 'rules', /ルールがまだ公開されていません/],
      [{status: 404, body: '{"error":"Database lives in a different region. Please change your database URL to https://example.invalid"}'}, 'region', /場所がシンガポール/],
      ['abort', 'network', /つながりません/],
      [{status: 500, body: '{"error":"x"}'}, 'http', /コード 500/],
    ]) {
      const c = await probe(answer);
      const box = gate(c.page).locator(`[data-gate-problem="${problem}"]`);
      await box.waitFor({timeout: 15000});
      assert.match(await box.innerText(), text);
      assert.equal(await gate(c.page).getByText('確かめています…').count(), 0, '理由を出したら「確かめています…」は出さない');
      await box.getByRole('button', {name: '開き直す'}).waitFor();
      assert.match(c.seen[0], /\/members\/mihon%40example%2Ccom\.json\?auth=test$/, `自分の承認だけを読む ${c.seen[0]}`);
      assert.equal(await inApp(c.page).count(), 0);
      if (problem === 'nodb') await c.page.screenshot({path: join(out, 'gate-5-problem.png')});
      await c.ctx.close();
    }
    // REST で承認が読めたら、そのまま入る
    const ok = await probe({status: 200, body: JSON.stringify({office: '行橋', name: '見本 花子（承認）', email: USER.email})});
    await inApp(ok.page).waitFor({timeout: 15000});
    assert.equal((await login(ok.page)).officeCode, '行橋');
    await ok.ctx.close();
    // 承認がない（null）と読めたら、申請の画面
    const none = await probe({status: 200, body: 'null'});
    await gate(none.page).getByText('このアカウントはまだ承認されていません').waitFor({timeout: 15000});
    await none.ctx.close();
    log('確かめが返ってこない → 理由を出す（まだない・ルール・場所・つながらない）／読めたら入る・申請へ OK');
  }

  // ---------------- 承認を取り消された人は入れない（members が消える）
  await t.evaluate((u) => window.__setAccount({status: 'none', user: u}), USER);
  await gate(t).getByText('このアカウントはまだ承認されていません').waitFor({timeout: 15000});
  log('承認を取り消されると入口に戻る OK');

  // ---------------- ログアウト → 入口
  await inApp(p).click();
  await p.getByRole('button', {name: 'ログアウト'}).click();
  await gate(p).getByRole('button', {name: 'Google でログイン'}).waitFor({timeout: 15000});
  assert.equal(await inApp(p).count(), 0);
  assert.equal(await login(p), null);
  log('ログアウトすると入口 OK');

  assert.deepEqual(errors, []);
  // ---------------- 受注残で承認済み（Firestore）・このアプリの承認にまだ写っていない：管理者なら自分で写して自動で入る
  //                  （2026-12-04 ユーザーの報告「携帯では開きません」＝「管理者が利用者の管理を一度開く必要があります」で止まった）
  {
    const ph = await context({...devices['iPhone 13']}, {status: 'none', user: USER, isAdmin: true});
    const m = ph.page;
    await m.addInitScript(() => {
      window.__taiyoTestHooks.state = async () => ({approved: true, branchName: '行橋営業所', office: '行橋', name: '見本 花子'});
      window.__taiyoTestHooks.mirror = async (email, v) => { window.__mirrored = {email, ...v}; window.__setAccount({status: 'member', user: {email, name: v.name}, office: v.office, name: v.name, isAdmin: true}); };
    });
    await m.goto('http://localhost:5198/index.html');
    await inApp(m).waitFor({timeout: 15000});
    assert.deepEqual(await m.evaluate(() => window.__mirrored), {email: USER.email, office: '行橋', name: '見本 花子'});
    assert.equal(await gate(m).count(), 0);
    await ph.ctx.close();
    // 管理者でない人は写せない（管理者に伝える知らせのまま）
    const st = await context({viewport: {width: 1280, height: 860}}, {status: 'none', user: USER, isAdmin: false});
    await st.page.addInitScript(() => {
      window.__taiyoTestHooks.state = async () => ({approved: true, branchName: '行橋営業所', office: '行橋', name: '見本 花子'});
      window.__taiyoTestHooks.mirror = async () => { window.__mirrored = true; };
    });
    await st.page.goto('http://localhost:5198/index.html');
    // 写せなくても、承認済みなのでそのまま中に入る（2026-12-07 ユーザーの報告「この画面になって開けない。全員分」。前は「承認されています…」の知らせで止まった）
    await inApp(st.page).waitFor({timeout: 15000});
    assert.equal(await gate(st.page).count(), 0);
    assert.equal(await st.page.evaluate(() => window.__mirrored ?? null), null);
    await st.ctx.close();
    log('受注残で承認済み・まだ写っていない：管理者なら自分で写して入る／管理者でない人も承認済みなら入る OK');
  }
  // ---------------- お名前は漢字のフルネーム（2026-12-08 ユーザーの報告「担当名がGoogleの名前になっている。漢字でフルネームにする」）
  //   Google の名前がローマ字なら申請の欄に入れない・ローマ字では申請できない
  //   管理者が受注残の「利用者の管理」で名前を漢字に直す（members の name が変わる）→ 開いたままの画面の「担当」もすぐ変わる
  {
    const ROMA = {email: 'rei@example.com', name: 'mihon taro'};
    const c = await context({viewport: {width: 1366, height: 860}}, {status: 'none', user: ROMA});
    const q = c.page;
    await q.goto('http://localhost:5198/');
    await gate(q).getByText('このアカウントはまだ承認されていません').waitFor({timeout: 30000});
    assert.equal(await gate(q).getByLabel('お名前（漢字のフルネーム）').inputValue(), '', 'ローマ字の Google の名前は入れない');
    await gate(q).getByLabel('お名前（漢字のフルネーム）').fill('mihon taro');
    await gate(q).getByRole('button', {name: '利用を申請'}).click();
    await gate(q).getByText('お名前は漢字のフルネームで入れてください').waitFor();
    assert.deepEqual(await q.evaluate(() => window.__requests), [], 'ローマ字では申請しない');
    await q.screenshot({path: join(out, 'gate-6-kanji-name.png')});
    await gate(q).getByLabel('お名前（漢字のフルネーム）').fill('見本 太郎');
    await gate(q).getByRole('button', {name: '利用を申請'}).click();
    await gate(q).getByText(/申請しました（行橋営業所・承認待ち）/).waitFor();
    assert.equal((await q.evaluate(() => window.__requests))[0].name, '見本 太郎');
    log('お名前は漢字のフルネーム：ローマ字の Google の名前は入れない・ローマ字では申請できない OK');

    // ---------------- 担当名を先に登録（2026-12-08 ユーザーの指示「担当名を先に登録するようにする」→「本人が最初に登録」）
    // 承認の名前がローマ字 → 中に入る前に「担当名の登録」。ローマ字では登録できない → 漢字で登録すると入り、担当はその名前
    const STAFF = (p) => p.getByRole('main', {name: '担当名の登録'});
    await q.evaluate((u) => window.__setAccount({status: 'member', user: u, office: '行橋', name: 'mihon taro'}), ROMA);
    await STAFF(q).waitFor({timeout: 15000});
    assert.equal(await inApp(q).count(), 0, '担当名を登録するまで中に入らない');
    assert.equal(await STAFF(q).getByLabel('担当名（漢字のフルネーム）').inputValue(), '', 'ローマ字の名前は入れておかない');
    await STAFF(q).getByLabel('担当名（漢字のフルネーム）').fill('mihon taro');
    await STAFF(q).getByRole('button', {name: '登録して始める'}).click();
    await STAFF(q).getByText('担当名は漢字のフルネームで入れてください').waitFor();
    assert.equal(await inApp(q).count(), 0);
    await q.screenshot({path: join(out, 'gate-7-staff-name.png')});
    await STAFF(q).getByLabel('担当名（漢字のフルネーム）').fill('見本 太郎');
    await STAFF(q).getByLabel('担当名（漢字のフルネーム）').press('Enter');
    await inApp(q).waitFor({timeout: 15000});
    await q.keyboard.press('Escape');
    const staff = q.getByText(/担当:/).first();
    assert.match(await staff.innerText(), /担当:\s*見本 太郎/);
    assert.equal((await login(q)).userName, '見本 太郎');
    assert.deepEqual(await q.evaluate(() => JSON.parse(localStorage.getItem('taiyo_staff_names_v1'))), {[ROMA.email]: '見本 太郎'}, 'この端末にアカウントごとに残す');
    assert.equal(await q.evaluate(() => window.__savedName ?? null), null, '管理者でない人は承認を書かない');
    // 開き直しても、もう聞かない
    await q.reload();
    await inApp(q).waitFor({timeout: 30000});
    assert.equal(await STAFF(q).count(), 0);
    await q.keyboard.press('Escape');
    assert.match(await q.getByText(/担当:/).first().innerText(), /担当:\s*見本 太郎/);
    // 管理者が承認の名前を漢字に直したら、そちら（承認）を使う
    await q.evaluate((u) => window.__setAccount({status: 'member', user: u, office: '行橋', name: '見本 次郎'}), ROMA);
    await q.waitForFunction(() => JSON.parse(localStorage.getItem('taiyo_login_v1') || 'null')?.userName === '見本 次郎', null, {timeout: 10000});
    assert.match(await q.getByText(/担当:/).first().innerText(), /担当:\s*見本 次郎/, '承認の名前が漢字になればそちら');
    await q.screenshot({path: join(out, 'gate-8-staff-in.png')});
    await c.ctx.close();
    log('担当名の登録：ローマ字の承認 → 先に登録（ローマ字は不可）→ 担当はその名前・開き直しても聞かない・承認が漢字ならそちら OK');
  }
  // ---------------- 前からローマ字の担当で使っていた管理者（スマホ）：次に開くと「担当名の登録」→ 承認の名前も直す
  {
    const ADMIN = {email: 'kanri@example.com', name: 'mihon kanri'};
    const c = await context({...devices['iPhone 13']}, {status: 'member', user: ADMIN, office: '行橋', name: 'mihon kanri', isAdmin: true});
    const q = c.page;
    await q.addInitScript((u) => {
      if (!sessionStorage.getItem('__seededLogin')) {
        sessionStorage.setItem('__seededLogin', '1');
        localStorage.setItem('taiyo_login_v1', JSON.stringify({office: '行橋営業所', officeCode: '行橋', userName: u.name, masterFound: true, loggedInAt: 1, google: true, email: u.email}));
      }
      window.__taiyoTestHooks.saveName = async (email, office, name) => { window.__savedName = {email, office, name}; };
    }, ADMIN);
    await q.goto('http://localhost:5198/');
    const STAFF = q.getByRole('main', {name: '担当名の登録'});
    await STAFF.waitFor({timeout: 30000});
    assert.equal(await inApp(q).count(), 0, '前に入っていても、担当名を登録するまで中に入らない');
    const w = await q.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(w <= 0, `スマホで横にはみ出さない ${w}`);
    await q.screenshot({path: join(out, 'gate-9-staff-phone.png')});
    await STAFF.getByLabel('担当名（漢字のフルネーム）').fill('見本 管理');
    await STAFF.getByRole('button', {name: '登録して始める'}).tap();
    await inApp(q).waitFor({timeout: 15000});
    assert.deepEqual(await q.evaluate(() => window.__savedName), {email: ADMIN.email, office: '行橋', name: '見本 管理'}, '管理者は承認の名前も直す');
    assert.equal((await login(q)).userName, '見本 管理');
    await c.ctx.close();
    log('前からローマ字の管理者：次に開くと担当名の登録 → 承認の名前も直す（スマホ）OK');
  }
  // ---------------- つながらないとき：この端末のログインの名前がローマ字なら、先に登録してから入る
  {
    const OFF = {email: 'off@example.com', name: 'mihon off'};
    const c = await context({viewport: {width: 1280, height: 860}}, {status: 'unavailable', user: null});
    const q = c.page;
    await q.addInitScript((u) => {
      if (sessionStorage.getItem('__seededLogin')) return;
      sessionStorage.setItem('__seededLogin', '1');
      localStorage.setItem('taiyo_login_v1', JSON.stringify({office: '行橋営業所', officeCode: '行橋', userName: u.name, masterFound: true, loggedInAt: 1, google: true, email: u.email}));
    }, OFF);
    await q.goto('http://localhost:5198/');
    const STAFF = q.getByRole('main', {name: '担当名の登録'});
    await STAFF.waitFor({timeout: 30000});
    await STAFF.getByLabel('担当名（漢字のフルネーム）').fill('見本 外出');
    await STAFF.getByRole('button', {name: '登録して始める'}).click();
    await inApp(q).waitFor({timeout: 15000});
    assert.equal((await login(q)).userName, '見本 外出');
    await c.ctx.close();
    log('つながらないとき：ローマ字の担当なら先に登録してから入る OK');
  }
  assert.deepEqual(errors, []);
  console.log('e2e-login-gate OK');
} finally {
  await browser.close();
  server.close();
}
