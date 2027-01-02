# md2html

[![Codecov](https://codecov.io/gh/katsu996/md2html/graph/badge.svg)](https://app.codecov.io/gh/katsu996/md2html)

Markdown文字列または1つのMarkdownファイルを、既定スタイル込みの自己完結したHTML文書へ変換するTypeScriptライブラリとCLIです。生成HTMLは外部CSS、外部JavaScript、Webフォントへ依存しません。既定CSS付きのHTMLにはライト／ダークテーマ切替のための固定インラインJavaScriptを含みますが、JavaScriptが無効な環境でも端末設定に従うテーマ表示はCSSだけで機能します。

## 対応環境

- Node.js `26.15.1`（pnpmを使う場合は `12.30.0`）。公開パッケージの`engines`も完全一致を要求するため、別のパッチ版でも警告が出たり、厳格な環境ではインストールに失敗したりする場合があります。
- Node.jsのESM・CJSと、`exports`の`browser`条件を解決するES2022対応バンドラーをサポートします。ブラウザでは文字列変換と`HtmlDocument`、`Md2HtmlError`、`DEFAULT_CSS`のみ利用できます。TypeScriptでもブラウザ用の型を選ぶ場合は`moduleResolution: "bundler"`で`customConditions: ["browser"]`を指定してください。

公開パッケージ名は`@katsu996/md2html`です。公開後は次の形式で導入できます。

```bash
pnpm add @katsu996/md2html
```

## ライブラリ

```ts
import { convertMdToHtml } from "@katsu996/md2html";

const document = convertMdToHtml("# Hello", { lang: "ja" });
document.customCss(".md2html h1 { color: red; }");

console.log(document.toString());
console.log(`${document}`);
```

チェーン形式も利用できます。

```ts
const html = convertMdToHtml("# Hello")
  .title("Greeting")
  .customCss(".md2html h1 { color: blue; }")
  .toString();
```

### `convertMdToHtml(markdown, options)`

| option       | 既定値                      | 内容                                          |
| ------------ | --------------------------- | --------------------------------------------- |
| `title`      | H1または`Markdown Document` | HTMLの`title`                                 |
| `lang`       | `und`                       | 文書言語タグ                                  |
| `defaultCss` | `true`                      | 既定の記事CSSを含めるか                       |
| `customCss`  | `[]`                        | 文字列または文字列配列の追加CSS               |
| `rawHtml`    | `escape`                    | `escape` または `allow`                       |
| `gfm`        | `true`                      | table、取り消し線、task list等を有効化        |
| `breaks`     | `false`                     | `gfm`の設定にかかわらず単一改行を`<br>`へ変換 |

見出しには、インライン装飾を除いたテキストの空白を`-`に置き換えたIDを付けます。大文字・小文字は維持し、重複時は`-2`、`-3`と連番を付けます。例えば`## 見出し`へは`[移動](#見出し)`でリンクできます。空の見出しは`heading`、テーマや脚注の予約名は`heading-`を付けたIDになります。

独自のインライン装飾では、`==ハイライト==` と `++挿入++` は記号のすぐ内側に空白を置かない場合に適用します。`x^2^` と `H~2~O` の上付き・下付きは、コードやリンクなどの内部を除き、空白をまたぎません。`a == b, c == d` や `x^2 + y^2` はそのまま表示します。

GFM有効時は装飾内の自動リンクも認識します。`++連絡先: dev++alerts@example.org++` のメールアドレス内の `++` は挿入の終端にはなりません。URL末尾の `==` と装飾の終端が紛らわしい場合は `==<https://example.org/?id=YQ==>==` のようにURLを山括弧で囲むと区別できます。

空白を含む相対パスは `[議事録](<./Meeting Notes.html>)` や `![図](<images/図 1.png>)` のように山括弧で囲みます。パス中の半角スペースは `%20` として出力し、既存の `%20` は二重にエンコードしません。

`HtmlDocument`は`title(value)`、`lang(value)`、`customCss(css)`、`useDefaultCss(enabled?)`を持ち、すべて同一インスタンスを返します。CSSの適用順は、ブラウザ既定 → `DEFAULT_CSS` → `options.customCss` → `document.customCss()`の呼び出し順です。

`DEFAULT_CSS`、`HtmlDocument`、`Md2HtmlError`もexportされます。ライブラリで発生する安定エラーコードは`INVALID_ARGUMENT`、`INVALID_OPTION`、`MARKDOWN_PARSE_FAILED`、`HTML_BUILD_FAILED`です。

`convertMarkdownFile()`と`generateIndex()`は、さらに次の安定エラーコードを返します。

| コード                    | 発生条件                                                                          |
| ------------------------- | --------------------------------------------------------------------------------- |
| `FILE_READ_FAILED`        | 入力Markdownファイルの読み込みに失敗                                              |
| `FILE_WRITE_FAILED`       | 出力HTML・目次ファイルの書き込みに失敗。既存出力が`force`なしで存在する場合も含む |
| `INDEX_GENERATION_FAILED` | 目次生成時のフォルダ読み取り（`readdir`）に失敗                                   |

### `convertMarkdownFile(inputPath, options)`

MarkdownファイルをHTMLファイルへ変換するNode.js向けAPIです。

| option      | 既定値                    | 内容                                                   |
| ----------- | ------------------------- | ------------------------------------------------------ |
| `output`    | 入力と同フォルダの`.html` | 出力先HTMLパス                                         |
| `force`     | `false`                   | 既存出力HTMLの上書き許可（目次には適用されない）       |
| `index`     | `false`                   | 変換成功後に出力先フォルダの目次（`index.html`）を更新 |
| `siteTitle` | `目次`                    | 目次ページのタイトル・見出し（`index: true`時に有効）  |

`index`を有効にした出力HTMLには「目次へ戻る」リンクが追加されます。`ConvertOptions`（`title`、`lang`、`defaultCss`、`customCss`等）も指定でき、`lang`・`defaultCss`・`customCss`は目次ページへも引き継がれます。

`index: true`（CLIでは`--index`）の場合、記事の出力先は目次に掲載できる`.html`（大文字・小文字は不問）に限ります。`.htm`や拡張子なしの出力先は`INVALID_OPTION`（CLI終了コード2）で拒否します。目次を生成しない場合は拡張子の制限はありません。

目次生成時に出力先の`index.html`がディレクトリの場合、記事を書き込む前にエラーになります。記事の保存後に目次更新だけが失敗した場合は、保存済みの記事のパスをエラーに表示します。記事は削除されないので、原因を解消した後に`generateIndex()`で目次だけを再生成できます。

### `generateIndex(folderPath, options)`

既存HTMLだけを対象に、目次（`index.html`）を作成・更新します。既存の`index.html`は手書きでも置換します。それ以外のHTMLは変更しません。

```ts
const result = await generateIndex("./public", { siteTitle: "資料一覧" });
console.log(result.indexPath); // ./public/index.html
console.log(result.entries); // ファイル名・href・作成日時の一覧（昇順）
```

| option       | 既定値 | 内容                            |
| ------------ | ------ | ------------------------------- |
| `siteTitle`  | `目次` | 目次ページのタイトル・見出し    |
| `lang`       | `und`  | 目次ページの言語タグ            |
| `defaultCss` | `true` | 既定CSS（テーマ切替含む）の適用 |
| `customCss`  | `[]`   | 追加CSS                         |

目次は出力先フォルダ直下に実在する`.html`（`index.html`自身を除く）をファイル名昇順で掲載し、エントリにはリンクとローカル時刻の作成日時（`YYYY-MM-DD HH:mm`）を表示します。手作業で作成したHTMLや対応するMarkdownを持たないHTMLも掲載対象です。詳細は[目次機能の要件定義](docs/INDEX_REQUIREMENTS.md)と[詳細設計](docs/INDEX_DESIGN.md)を参照してください。

同じライブラリインスタンスで同じ出力フォルダに対して `convertMarkdownFile()`（`index: true`）と `generateIndex()` を並行実行した場合、目次の収集から保存までは順番に実行します。別プロセスのCLIやワーカー間では共有されないため、同じフォルダへの `--index` 付き変換は逐次実行してください。記事を並行生成した場合は、すべての処理が終わってから `generateIndex()` を一度実行すると、最終状態が目次に反映されます。`index: false` で生成した記事には「目次へ戻る」リンクは付きません。

## CLI

```text
md2html <input.md | -> [options]
```

```bash
# input.html を入力ファイルと同じ場所へ作成
md2html input.md

# CSS、title、langを指定
md2html input.md -o output.html --css ./custom.css --title "My document" --lang ja

# stdinからstdoutへ出力
cat input.md | md2html - --stdout > output.html

# 変換後に出力先フォルダの目次（index.html）を作成・更新
md2html docs/report.md --index --site-title 資料一覧
```

| option                 | short       | 内容                                                                    |
| ---------------------- | ----------- | ----------------------------------------------------------------------- |
| `--output <path>`      | `-o`        | 出力HTMLファイル                                                        |
| `--css <path>`         |             | UTF-8のCSSファイル。複数指定可                                          |
| `--title <text>`       |             | HTMLタイトル                                                            |
| `--lang <tag>`         |             | 文書言語                                                                |
| `--default-css`        |             | 設定にかかわらず既定CSSを使用                                           |
| `--no-default-css`     |             | 既定CSSを省略                                                           |
| `--allow-html`         |             | Markdown中の生HTMLを許可                                                |
| `--no-allow-html`      |             | 設定にかかわらず生HTMLをエスケープ                                      |
| `--config <path>`      |             | 指定したJSON設定を使用                                                  |
| `--no-config`          |             | 設定ファイルの自動探索を無効化                                          |
| `--stdout`             |             | HTMLを標準出力へ出力                                                    |
| `--index`              |             | `.html`への変換成功後に出力先フォルダの目次（`index.html`）を作成・更新 |
| `--site-title <text>`  |             | 目次ページのタイトル・見出し（既定: 目次）                              |
| `--force`              | `-f`        | 既存の出力ファイルを置換                                                |
| `--help` / `--version` | `-h` / `-v` | ヘルプ / バージョン                                                     |

入力パス、`--output`、`--css`、`--config`に空文字列は指定できません。標準入力を読む前に終了コード2で拒否します。

stdinでは`--stdout`または`--output`が必須です。ファイル入力では出力先を省略すると、拡張子を`.html`へ変更した同じディレクトリのファイルが選ばれます。既存の記事は`--force`なしでは変更しません。`--index`を指定すると既存の`index.html`は`--force`なしでも置換します。記事と目次の両方について、入力Markdown、使用するCSS、読み込んだ設定ファイルとの衝突を、書き込み前に拒否します。`--force`でもこの保護は解除できません。大文字・小文字を区別しない環境では、`INDEX.html`も目次と同一扱いです。

標準出力への書き込みに失敗すると終了コード1を返します。パイプの読み手が先に終了した場合（`EPIPE`）は診断を表示しません。

### CLI設定ファイル

毎回同じ変換オプションを渡す代わりに、次のいずれかへJSON設定を置けます。

- `package.json`の`md2html`プロパティ
- `.md2htmlrc`
- `.md2htmlrc.json`
- `md2html.config.json`

例えば`md2html.config.json`は次のように記述します。

```json
{
  "css": ["./styles/article.css", "./styles/print.css"],
  "title": "Project documentation",
  "lang": "ja",
  "defaultCss": true,
  "allowHtml": false
}
```

`css`は1つの文字列でも文字列配列でも指定できます。相対CSSパスは設定ファイルがあるディレクトリを基準に解決されます。

新しいファイルを作りたくない場合は、既存の`package.json`へ同じ内容を追加できます。

```json
{
  "name": "example-project",
  "md2html": {
    "css": "./styles/article.css",
    "lang": "ja",
    "defaultCss": false
  }
}
```

設定はCLIを実行したカレントディレクトリから親ディレクトリへ探索します。各ディレクトリでは`package.json`、`.md2htmlrc`、`.md2htmlrc.json`、`md2html.config.json`の順に確認し、最初に見つかった設定だけを使用します。`package.json`に`md2html`プロパティがなければ探索を継続します。

優先順位は「CLIオプション > 読み込んだ設定 > 組み込み既定値」です。CLIで1つ以上の`--css`を渡した場合は設定側の`css`配列全体を置き換えます。特定ファイルを使う場合は`--config <path>`、一時的に設定を無視する場合は`--no-config`を指定してください。出力先、標準出力、既存ファイル置換のような実行単位の操作は、意図しない書き込みを避けるため設定項目には含めていません。

## 安全性

- 既定ではMarkdown中の生HTMLをHTML文字参照へエスケープします。
- `--allow-html`、`allowHtml: true`、`rawHtml: "allow"`はMarkdown中の生HTMLを**サニタイズせず**そのまま出力します。信頼できるMarkdown専用のオプションであり、信頼されない入力では有効化しないでください。
- linkは`http`、`https`、`mailto`、`tel`、相対URL、fragmentだけを許可します。imageは`http`、`https`、相対URLだけを許可します。`![図](#章)`のようなfragmentだけの画像は代替テキストにし、`icons.svg#icon`のようなファイル名付きの参照は保持します。
- `javascript:`、`vbscript:`、`data:`、`file:`および難読化されたスキームはリンク化せず、可読なテキストへ縮退します。
- title、lang、style要素の終端文字列は文脈別に検証またはエスケープします。

## ライト／ダークテーマ切替

既定CSS付きの生成HTMLには、画面右上にライト／ダークテーマ切替ボタンが含まれます。初期表示は端末の`prefers-color-scheme`に従い、ボタンでライトとダークを切り替えられます。

- 手動選択はそのページを開いている間だけ有効で、再読み込みすると自動選択へ戻ります。
- 端末設定の保存や追跡は行いません。CookieやWeb Storageは使用しません。
- `defaultCss: false`またはCLIの`--no-default-css`では、テーマ切替ボタンと制御スクリプトも出力されません。
- 印刷時は常にライト系で、切替ボタンは印刷されません。
- カスタムCSSから`data-md2html-theme`、`.md2html-theme-toggle`、`--md2html-*`変数を使って表示を上書きできます。
- Markdown中の画像自体の色は変更しません。

制御スクリプトは入力MarkdownやCSSをコードへ補間せず、外部通信、Cookie、Web Storageを使用しません。詳細は[カラーテーマ切替機能 要件定義書](docs/THEME_SWITCHING_REQUIREMENTS.md)を参照してください。

## パッケージ構成（`package.json` の論理3分割）

`package.json` は単一ファイルのため物理分割できません。代わりにフィールドを次の3群に分けて責務を管理します（単一ファイルの星型構造に由来する低凝集の文書化による補完）。

### Group A: Runtime / Metadata

公開パッケージの素性を表す群です。

- `name`、`version`、`description`、`license`、`author`
- `type`（`module`）、`sideEffects: false`
- `exports`（`./dist/lib/index` のESM/CJS、`./dist/browser/index` のブラウザ用ESMと各型定義）、`bin`（`md2html` → `./dist/bin/md2html.js`）
- `files`（`dist`、`README.md`、`LICENSE` のみ配布）

### Group B: Scripts

開発・検証・配布の操作を表す群です。`scripts` がハブになります。

- `build` / `dev`（tsdown）
- `typecheck`、`lint`、`test` / `test:watch` / `test:coverage` / `coverage:summary`
- `sample` / `sample:stdout`（動作確認用）
- `prepack`（`typecheck` → `test` → `build`）

### Group C: Publishing / Env

依存と公開・実行環境を表す群です。

- `dependencies`: `marked` のみ。`src/browser.ts`からNode.jsのファイル入出力処理を除外し、ブラウザ向けバンドルにNode.js組み込みモジュールが入らないことを検証します。
- `devDependencies`: ビルド・検証用（`typescript`、`vitest`、`oxlint`、`oxfmt`、`tsdown`、`publint`、`@arethetypeswrong/core` 等）。HTML文字参照のデコーダー（`entities/decode`）はライセンス表記とともに各成果物に組み込みます。
- `repository`、`engines`（Node.js・pnpm固定）、`devEngines`、`publishConfig`（`access: public`）、`packageManager`（pnpm固定）

`devDependencies` → `package` → `dependencies` という参照の橋は設定上不可避であり、コード分割の対象外です。ランタイム依存を追加する場合は Group C の方針（browser bundleへの混入有無、R-06の確認項目）に照らして検討してください。

## 開発

`mise.toml`でNode.js `26.15.1`とpnpm `12.30.0`を固定しています。miseを使わない場合は`.node-version`と`package.json`の`packageManager`に合わせてください。`devEngines.runtime`は`26`を指定し、pnpmが使う実際のバージョンは`pnpm-lock.yaml`に固定しています。

CIではNode.js `22`・`24`（互換性確認）と`26`、pnpm `12`をメジャー指定し、カバレッジ計測とリリース検証にはNode.js `26`を使います。Windowsでもパス解決、設定ファイル、原子的な書き込み、目次生成とファイル名の大小文字判定を検証します。依存の導入時だけ`engines`をCI用に切り替え、テストと配布の前に`package.json`の完全固定を復元します。

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run lint
pnpm test
pnpm run test:coverage
pnpm run build
pnpm run check:package
pnpm exec vitest bench --run
```

`pnpm run build`はpublintとATTWを実行します。`pnpm run check:package`はビルド後のtarballをリポジトリ外の一時ディレクトリに展開し、配布対象・依存宣言・CLIのshebang・同梱ライセンスを検証し、実行時依存の`marked`だけを配置します。CLIのバージョン、ESMとCJSの型チェック・実行（混在時のクラスの同一性を含む）、ブラウザ用バンドルと`browser`条件での型解決（Node.js専用APIの除外を含む）を確認します。`vitest bench`は長文の変換性能を比較する開発用ベンチマークです。

### リリース失敗時の再開

Releaseワークフローはバージョン更新コミットとタグをまとめてpushします。push前に失敗した場合は原因を直し、同じ増分を指定して再実行します。push後にnpm公開やGitHub Release作成で失敗した場合は、`main`で新たにReleaseを起動し、`bump`に`resume`を選びます。次のバージョンへ進める前に行ってください。

`resume`は`main`の`package.json`に対応するタグが履歴にあることを確認し、そのコミットから再ビルドします。npm未公開なら公開し、公開済みならtarballの整合性が一致した場合のみGitHub Release作成へ進みます。不一致やレジストリの通信エラーでは停止します。既存のタグや公開済みバージョンの上書きは行いません。
