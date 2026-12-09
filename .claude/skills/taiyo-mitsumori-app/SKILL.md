---
name: taiyo-mitsumori-app
description: 太陽シルバーサービスの業務アプリ「見積・提案書作成」（リポジトリ akamar08taiyo-bot/taiyo-mitsumori、公開は https://akamar08taiyo-bot.github.io/taiyo-mitsumori/ 、太陽ポータルの先頭のタイル）を直す・機能を足す・公開するときに必ず使う。病院・施設向けの介護用品・消耗品の御見積書・提案書（ケース入数・○○単価）・価格改定のご案内（改定前／改定後・値上がり率）・社内用（仕切り・利益、比較表）・年間コスト試算書、見積もり一覧・メーカー仕切り一覧・営業所共有、印刷・PDF保存・📗 Excel保存、提案資料、ログイン（営業所・名前・パスワード）、Firebase の話が出たら、アプリ名を言われなくても使う。1ファイルの src/index.html を直してビルドする手順、Excel 出力の関数、架空データでのブラウザの確かめ方（スクリプト付き）、公開の状態と落とし穴がまとまっている。似た名前のものと取り違えない：消耗品売上管理の見積書作成・発注書・価格改定（taiyo-uriage-bunseki-app）、価格改定・休暇案内作成ツール、チラシ作成（消耗品）の quote.html（画面の見出しが同じ「見積・提案書作成」。taiyo-shohin-chirashi-app）、住宅改修の見積書（taiyo-jutaku-mitsumori-app）、特定福祉用具（taiyo-tokutei-app）は別のアプリ。
---

# 見積・提案書作成（taiyo-mitsumori）

太陽シルバーサービス㈱の営業担当が、病院・施設向けの見積書などを作るアプリ。依頼してくるのは行橋営業所の担当者（プログラマーではない。返事は短い：「入ります」「公開して」）。
このスキルは 2026年10月のセッション（全部の帳票を Excel でも保存できるようにした）までの知識をまとめたもの。

ポータル全体に共通のこと（公開の流れ・ユーザーの好み・報告のしかた）は `taiyo-portal` スキル、Excel の作り方と確かめ方の詳しいことは `taiyo-excel-export` スキルにある（入っていれば一緒に読む）。

## まず全体をつかむ

| もの | 場所 |
|---|---|
| ソース | `akamar08taiyo-bot/taiyo-mitsumori` の `src/index.html`（約8,160行の1ファイル。React は `<script type="text/babel">` の中）。**直すのはここ** |
| ビルドしたもの | ルートの `index.html`（約1.8MB）。これもコミットする（GitHub Pages が main のルートを配信。`.nojekyll` あり） |
| ビルド | `build.js`（esbuild で JSX と依存を1ファイルに、Tailwind を静的な CSS に、CDN のタグを外す）。`package.json` の scripts は `build` だけ |
| 御見積書の部品 | ルートの `taiyo-estimate.js`（`window.TaiyoEstimate`。特定福祉用具の販売見積書と同じ形の印刷・PDF・Excel。ソースは akamar08taiyo-bot/- の `src/kit/estimate.tsx`（2026-12-08 の版はブランチ claude/new-session-3xmxra。本番は claude/care-insurance-auto-transfer-3z0c9n）の `src/kit/estimate.tsx`・`src/tokutei/estimateDoc.ts`、`npm run build:kit` → `dist-kit/taiyo-estimate.js`）。**中は直さない**。入れ替えたら頭の注釈の版と `src/index.html` の `?v=` も変える。build.js は消さない（CDN のタグだけ外す） |
| デザインの決まり | `DESIGN.md`（「画面は機能ごとの色、紙は明朝とネイビー、数字は右揃え」。Excel 出力の節とチェックリストもある）。画面・帳票を変える前に読む |
| データ | localStorage（`taiyo_proposals_v1`・`taiyo_draft_v1`・`taiyo_login_v1`・`taiyo_office_info_v1`・`taiyo_users_v1` など）と Firebase RTDB（`database.rules.json`・`firebase.json`）。**テストで本番の Firebase につながない** |
| 公開 | main に push → 「pages build and deployment」。ポータルのタイル `name:'見積・提案書作成'` はこの URL を開くだけ（ポータルの `jutaku-mitsumori/` は住宅改修の別のアプリ） |

詳しいことは必要になったときに読む：
- コードの地図・Excel 出力の関数・帳票ごとの作り → `references/codebase.md`
- ビルド・ブラウザでの確かめ方（`scripts/`）・Excel の確かめ方・公開とデプロイの確かめ方 → `references/build-test-publish.md`

## 画面と帳票

- ログイン：**2026-12-09 から全営業所 Google ログイン**（ユーザーの「他の人もお願いします」。`docs/ログインと引っ越し.md`）。使えるのは受注残・進捗管理の「利用者の管理」で承認された人だけ。
  営業所は承認の営業所（`cloudAccount.office`）、担当は承認の名前（漢字でなければ本人が「担当名の登録」で入れる）。前の「営業所（19か所）→ 名前 → パスワード」の画面（`LoginScreen`）はソースに残っているが、本番では出ない（localhost のテストだけ）。
  営業所の共有（仕切り・共有見積など）は、その営業所の人が初めて開いた端末で前の Firebase から自動で写る（`migrateOfficeShared`。上書きしない）。
  前の試しの URL `login-test.html` は本番（`./`）へ移すだけのページ（`?…`・`#…` はそのまま渡す。QR の共有の URL のため）。
- モードは3つ（`appMode`）：見積作成（quote）・提案書作成（proposal）・価格改定（kaitei）。
- 帳票は5種類、どれも 印刷・PDF・Excel：①御見積書（見積作成モード。2026-12-02 から特定福祉用具の「販売見積書」と同じ形＝taiyo-estimate.js。ユーザーの指示「他の太陽ポータル内のアプリも、申請書アプリの見積もりの形式や幅、色合いと全く同じ形にする」） ②提案書（ケース入数・○○単価）③価格改定（改定前／改定後・○○単価・差額・値上がり率）
  ④社内用（仕切りと利益まで。価格改定のときは比較表。A4横）⑤年間コスト試算書（月間使用個数から。棒グラフ・円グラフ付き）。
- Excel のボタンは4か所（文字が場所で違う）：ツールバーと提案資料の画面（試算書）は「📗 Excel保存」、各印刷プレビューは「📗 Excelで保存」（`#print-toolbar-excel`）、見積もり一覧のカードは「📗 Excel」（見積を開いてから保存）。

## 直すときの流れ

1. `src/index.html` を直す（ビルドした `index.html` は直接直さない）。コメントは日本語で「なぜ」を書く。
2. 帳票を変えるなら、印刷と Excel の両方を同じ `prepare…Data`（`prepareQuotePrintData`・`prepareKaiteiPrintData`・`prepareEstimateDocData`）から作る。片方だけ直さない。
   見積作成モードの御見積書は `buildQuoteKitDoc()`（`prepareQuotePrintData` → 部品の doc）だけを直し、印刷・PDF・Excel は部品（`printQuoteKit`・`handleExcel` の先頭）が作る。`useQuoteKit()` が false（部品が読めない）ならこれまでの形で出る。
3. `npm install` → `npm run build`。`package-lock.json` はリポジトリに入れていない（.gitignore）ので、ソースを変えなくても依存の版が動いて `index.html` が変わることがある（165行の差が出た）。
   **直す前に一度ビルドして `git diff --stat index.html` で依存の版による差を見ておき**、自分の変更による差と分ける。ビルドのあとは動くことをブラウザで確かめる。
4. ブラウザで確かめる（`scripts/harness.js`。架空のデータ・localhost 以外の通信を止める）。Excel は XSD・LibreOffice の再計算・画像で印刷と見比べる。
5. `src/index.html` と `index.html` を同じコミットに入れて、作業用のブランチに push する。**main への push は本番の公開**なので、ユーザーの「公開して」のあと。

## Excel 出力（要点。詳しくは `references/codebase.md`）

- 見積作成モードの御見積書の Excel は部品の `TaiyoEstimate.xlsx(doc)`（会社の原本 mitsumori.xltx に書き込む。式＋キャッシュ値、税込の行があれば合計の表は答え）を `xlDownload` で「宛先_日付.xlsx」に。以下はそれ以外の帳票。
- Office Open XML を手で書く（zip だけ fflate の `zipSync`・`strToU8`）。ファイルはブラウザの中で作り、どこにも送らない。共通の部品は `createXlsxBook()`（`// ===== Excel（.xlsx）出力` から LoginScreen の前まで）。
- 帳票ごとの関数：`buildQuoteXlsx`（見積書・提案書）・`buildKaiteiXlsx`・`buildInternalXlsx`・`buildEstimateDocXlsx`。入口は `handleExcel(kind)`（'doc'・'internal'・'estimate'）。一覧のカードからは `pendingExcelProp` を経由。
  ファイル名は `xlFileName`（PDF と同じ形「宛先_日付.xlsx」。価格改定は「価格改定_」、社内用は「社内用_」、試算書は「年間コスト試算書_」が前に付く）。
- 金額は式＋開いた時点の値（キャッシュ）。丸めは JS の `Math.round` に合わせる（負の数は `INT(x+0.5)`。`xlRoundF`）。式が 8000 字を超えるときは値だけ。
- 書体は `BIZ UDP明朝 Medium`（試算書だけ `游ゴシック`）。字の幅は実測（`XL_ASCII_EM`・`xlTextEm`）、折り返しは使える幅を 0.93 倍で見積もる（字体が置き換わる PC で行が増えるので）。
  数値セルは「縮小して全体を表示」にして ### を出さない。題名の字間は文字の間に半角スペース（10字以下だけ。入らなければ詰めて縮小）。
- 印刷設定：A4、横1ページ（fitToWidth=1・fitToHeight=0）、左右中央（社内用だけ `hCenter:false`）。余白（mm）は見積書・提案書・価格改定 左右22・上17・下15、社内用（横）8、試算書 16。見出し行の繰り返しは価格改定と社内用。
- 値上がりの赤・値下がりの緑は条件付き書式。試算書のグラフは Excel のグラフ（元データは印刷範囲の外の H〜I 列）。

## ユーザーの好み（このアプリで言われたこと）

- 依頼：「見積もりが PDF で出力となっているため、Excel ベースで（印刷できるように）…文字は一番近いもの・類似しているものに…Excel 出力機能を全て付け加えて」。「全て」は全部の帳票。
- 中身は印刷・PDF と同じ並び・色・枠・値。金額は Excel の式で、開いた時点の値は PDF と同じ。
- ボタンの色は DESIGN.md に従う（ツールバーはほかの出力と同じ灰色、印刷プレビューは緑 #15803d。一覧のカードの薄い緑はコードにだけある）。住宅改修で言われた「控えめな色」は、このアプリでは頼まれたら合わせる（新しく濃い色は足さない）。
- 画面に説明文を足さない（説明は「その他▾」の使い方ガイドとタイルの使い方の文へ）。
- 報告はやさしい日本語で、架空のデータで作った見本の .xlsx と、印刷と並べた画像を付け、会社の Excel で一度開いてもらう。

## 落とし穴

- 御見積書の部品（2026-12-02）：アプリの `@page { margin: 12mm 10mm }` は #root の中の <style>（部品の書式より後ろ）なので、そのままだと部品の紙が縮んで印刷される → 部品の印刷の画面を出しているあいだだけ `#quote-kit-page-style`（`@page { margin: 0 }`）を body の最後に置く。
  部品の PDF は html2canvas が字の位置を 1px の <img> で測るので、Tailwind の `img { display:block }` で字が下にずれて罫線に重なった → 絵にしているあいだだけ `body > div > img[width="1"][height="1"] { display:inline }`。どちらも見積作成モードの御見積書のときだけ（提案書などの出力は1バイトも変えていない）。
  部品は1行を欄の幅まで縮めるので、とても長い品名・備考は `kitWrap` で読める長さ（品名は全角22字・備考25字）に分けてから渡す。
- `<t xml:space="preserve">` は先頭・末尾に空白や改行があるときだけ付ける（XSD の検査で引っかかった。Excel も同じ書き方）。
- 太字の「4,000 ml」が ### になった → 字の幅を fontTools の実測にし、数値セルを縮小表示に。行の高さは 409pt まで。
- 発行元ボックスの日付が切れる → 縮小表示。御見積金額の小数は値に合わせて桁を出す。備考のメモの改行は印刷と同じく空白1つ。長い価格改定の題名は字間をあけずに縮小。
- XML に書けない文字を除く正規表現は `\uFFFE\uFFFF` のようにエスケープで書く（文字そのものを書かない）。
- `src/index.html` の importmap には jspdf・html2canvas・fflate・firebase/auth が入っていない → ブラウザで試すときはビルドした `index.html` を使う。
- Playwright：印刷の afterprint の後片付けでプレビューが消える（`window.print` を止める）、印刷ボタンに 800ms の二重押し防止、初回に使い方ガイドが開く（Esc）、モーダルの裏のボタンを押さないようセレクタを絞る、
  日本語のダウンロード名は `LANG=C.UTF-8` で（harness.js はそうしている）。
- main への push とポータルの `git pull` は、作業環境の安全確認（本番への公開）で止められたことがある。回り道をせず、ユーザーに聞く。

## 公開の状態（2026-12-09）

- **Google ログインの版を本番の index.html にした**（ユーザーの「公開して」→「ふつうの版も Google ログインの版に替える」かに「そうです。他の人もお願いします。」）。
  Google の版のブランチ（`claude/busy-hawking-u6gc85` → `claude/happy-einstein-nt0k1v`）に main をマージして、main をそこまで進めた。これからは main の `src/index.html` がそのまま Google の版。
- 受注残・進捗管理のほうは、本番の index.html は前のまま（営業所のアクセスコード・本社の集計ダッシュボード）。Google の版は `login-test.html`（本社の集計はない）。

## これから（2026-10-21 の時点。下の 1・4 はもう済んだ）

1. **Excel 保存はまだ公開していない。** `claude/excel-export`（0d4e3e3）は main（0ad1b7a）より1コミット先で、早送りでマージできる。ユーザーの「公開して」を待っている。
   公開の手順は `references/build-test-publish.md` の4（main が動いていないか確かめる → 早送りで push → Pages の success → ポータルのタイルの使い方の文に Excel 保存を足す）。
2. 会社の Excel で警告が出ないか、BIZ UDP明朝 Medium の無い PC でどう見えるか（どちらもまだ）。
3. 別のセッションの PR #1（デバッグ修正：保存容量・金額の端数・税の備考。2026-09-29）が開いたまま。
4. （2026-12-02）御見積書を販売見積書と同じ形にしたもの（taiyo-estimate.js）はブランチ `claude/busy-hawking-u6gc85`。main には入れていない（ユーザーの「公開して」を待つ）。
   確かめは `scripts/quote-kit.js`（印刷の画面・PDF・Excel・合計の比べ）。部品にない：行のマーカー（黄色）・赤字、小数の単価の表示（#,##0 で丸めて見える）。
5. （2026-12-02）ユーザーの「提案書・価格改定は色合いを変えてください。」で、提案書・価格改定のご案内の色合いを御見積書と同じにした（形・中身はそのまま。同じブランチ）。
   印刷は提案書が `handlePrint` の `estCss`（部品なしの御見積書も同じ HTML を通るので提案書のときだけ足す）、価格改定は `buildKaiteiPrintHtml` の CSS、Excel は `XL_PAL_EST`。
   罫線を黒にしたら html2canvas の字のずれ（上の落とし穴）が目立ったので、提案書・価格改定の PDF も `html2canvasBaseline` で同じ直しを入れた。
6. （2026-12-08）御見積書の写真（2枚になった見積）を見てのユーザーの指示。ブランチ `claude/new-session-3xmxra`（`claude/estimate-page2` の続き）。**2026-12-09 にユーザーの「公開する。」で main に早送りで公開した（7d2c346）。**
   同じ部品を使うチラシ作成（消耗品）・消耗品売上管理・特定福祉用具は、まだ前の部品のまま（入れ替えるかはユーザーに聞いている）。
   部品を 2026-12-08 14:10 版に入れ替えた（`?v=20261208-1410`。`login-test.html` の `?v=` も同じに。login-test.html は別のセッションのビルドなので、その1行だけ）。
   - 2枚目：題は1枚目と同じ大きさ・宛名は1枚目だけ・空の行は書いた行の下に3行だけ（行の高さ・列の幅は1枚目と同じ）・つづきの表の上の線。どれも部品の側（taiyo-tokutei-app スキルの「2026-12-08 の直し」）。
   - 見出し（品名・数量…）の字を上下のまん中に（部品の側。印刷・PDF 保存・Excel の3つを画像で確かめた）。
   - 長い宛名：`buildQuoteKitDoc` は宛先の1段目・2段目を**改行**でつないで渡す（前は全角の空白）。部品は、1行に入れば1行、入らなければその改行（なければ法人名のあとなど自然な区切り）で2行。
   - 提案書・部品なしの御見積書の宛名（印刷 `handlePrint` の `pClientFit`・Excel `buildQuoteXlsx` の `xClientFit`）も、価格改定と同じ `kaiteiClientFit` を通す（`proposalClientFit`・`PROPOSAL_LEFT_MM`）。
     前は 15pt のまま折り返していて、Excel が「社会福祉法人見本福祉会特別養護／老人ホーム見本園」と語の途中で分けた。
     `kaiteiClientFit` は、空白のない長い名前を `window.TaiyoEstimate.nameSplit`（自然な区切り）で2段に分け、min（10pt）でも入らない行は折り返さずに `CLIENT_FLOOR_PT`（7pt）まで小さくする。
   - 確かめ：`scripts/quote-kit.js`（`TESTDATA` に長い宛名＋24商品の見本。2枚・印刷の PDF・PDF 保存・Excel・スマホの幅）、`scripts/harness.js`（提案書・価格改定の Excel と印刷を、長い宛名4通りで）、
     `run-all.sh`（全部の帳票の Excel の XSD の検査）。見本のデータはリポジトリに入れていない（作り方：`testdata.js` を require して `clientName`・`clientName2`・`quoteGroups` を差しかえる）。
   - `npm run build` は、ソースを変えなくても `index.html` が177行変わった（依存の版。上の「直すときの流れ」3）。
