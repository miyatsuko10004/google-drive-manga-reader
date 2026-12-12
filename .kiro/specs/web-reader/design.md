# Web漫画リーダー設計

iOS/iPadOS 17以降のSafariを対象とする。HTTPSの静的配信から開始画面を開き、Google Driveまたは端末内のZIP／CBZを選択する。解凍と表示には端末のブラウザーを使う。

## Boundary Commitments

- Drive連携は認可、ファイルの選択、メタデータと本体の取得を担当する。
- ZIP処理は入力の確認、画像の索引作成、指定ページの展開を担当する。画面やGoogle APIを参照しない。
- 画面はファイルの取得、ページ表示・操作、位置の保存を調整する。

## Out of Boundary

漫画本体の永続保存、同期、RAR、既存iOSアプリの変更と配信設定は対象外。

## Allowed Dependencies

Vite、TypeScript、zip.js、Google Identity Services、Google Picker、Drive REST API、標準Web API。テストはPlaywrightを使用する。Web版の動作にはGoogle設定、静的HTTPS配信、Driveアクセス時の通信が必要。

## Revalidation Triggers

認可方式、公開origin、対応iOS、アーカイブ上限または依存ライブラリ更新時はSafariとホーム画面起動での動作を再確認する。

## Data flow and contracts

1. 開始画面のボタンからGoogle認可を開始。JSライブラリは先に読み込み、認可ダイアログはユーザーの操作から開く。トークンはメモリで保持し、期限切れや401時は破棄する。
2. Pickerで選んだファイルIDを使い、Driveから名前・サイズを確認する。本体はブラウザーへ直接取得し、サイズ上限をダウンロード中も適用する。キャンセルはAbortSignalで伝播する。
3. ZIP読込はBlobを受け取り、画像エントリをフルパスの自然順で列挙する。同じファイル名でもパスが異なる画像は保持する。JPEG／PNG／WebP／GIFを対象とし、隠しファイル、メタデータ、シンボリックリンクは読み飛ばす。
4. 閲覧中は前・次のボタンと横スワイプを備える。左側が「次」。拡大はボタンと画像領域のスクロールで操作できる。表示対象の変更時に処理を中断し、古い画像URLを解放する。
5. DriveファイルIDごとに、正常表示できたページを0始まりの整数で保存する。有効な範囲内の値のみ復元する。保存に失敗しても閲覧を続ける。ローカルファイルは保存対象と区別し、進捗の復元を保証する対象はDriveファイル。
6. ブラウザー向けAPIキー、プロジェクト番号、OAuthクライアントIDは公開可能な設定値としてビルド時に渡す。認可トークンと個人ファイルの情報は配信物に含めない。

初期上限は圧縮状態100 MiB、アーカイブ全体2,000エントリ、表示画像1,000枚、個別画像の展開後20 MiB、対象画像合計512 MiB。エントリ列挙時に宣言値を確認し、展開中にも出力サイズを制限する。上限は対応を保証する端末性能値ではなく、実機検証で調整する。

## File Structure Plan

| ファイル | 担当 |
| --- | --- |
| `web/src/archive.ts` | エントリ検証、自然順、ページ単位の展開 |
| `web/src/drive.ts` | Google認可、Picker、Drive取得 |
| `web/src/main.ts` | 開始画面・リーダー、操作、位置保存 |
| `web/src/style.css`, `web/index.html` | レイアウト、開始・閲覧画面 |
| `web/public/manifest.webmanifest`, `web/public/icon.png` | ホーム画面用情報 |
| `web/package.json`, `web/tsconfig.json`, `web/vite.config.ts` | Webビルド |
| `web/tests/reader.spec.ts`, `web/playwright.config.ts` | ブラウザー検証 |
| `web/README.md`, `web/.env.example` | 開発、Google初期設定、配信と実機テスト |
| `.github/workflows/web.yml` | Web単独のビルドとテスト |

## Requirements Traceability

| 担当 | 要件ID |
| --- | --- |
| 静的配信・起動・利用手順 | 1.1, 1.2, 1.3, 1.4, 1.5, 1.6 |
| Drive認可・選択・取得 | 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7 |
| アーカイブ処理 | 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7, 3.8 |
| ビューアー | 4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8 |
| 端末内の読書位置 | 5.1, 5.2, 5.3, 5.4, 5.5, 5.6 |
| ローカル選択・操作の復帰 | 6.1, 6.2, 6.3, 6.4, 6.5, 6.6 |
| データ移動・設定・ビルド | 7.1, 7.2, 7.3, 7.4, 7.5, 7.6, 7.7 |

## Testing Strategy

小さなZIPを使い、自然順、同名画像、拡大、境界ページ、破損後の再選択をブラウザーで検証する。GoogleライブラリとDriveレスポンスをテスト内で置き換え、選択、取得、再開、401時の再認可を検証する。静的ビルドの出力を使ったテストで配信時の参照先を確認する。実Google連携、ホーム画面起動、端末での代表的な大容量ZIPは配信時の実機確認に残す。
