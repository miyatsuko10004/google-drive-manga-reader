# Web版の事前調査

調査日: 2026-12-13（日本時間）

これは仕様策定への入力資料であり、承認済みの要件・設計ではない。

## ユーザーが選択した方向

- 同じリポジトリの `web/` に、iPhone / iPadで利用するWeb版を追加する。
- Google Drive上のZIP漫画を取得し、端末内で展開して閲覧する。
- 無料Appleアカウントによる7日ごとの再署名・再インストールを不要にする。
- 専用バックエンドや常時起動するMacを必要としない構成を目指す。
- 既存の `GD-MangaReader/` は残す。
- 初版は「まずはDriveから開いて読めればよい」。漫画本体の次回起動以降のオフライン保存は初版に含めない（2026-12-13のユーザー回答）。

## 既存コードから参照できる点

| 対象 | 現状 | Web版での扱いの候補 |
| --- | --- | --- |
| `Services/DriveService.swift` | `manga` フォルダを起点にした独自ブラウザー | 初版はGoogle Pickerによるファイル選択を提案。独自ブラウザーとの操作差を要件で確認する |
| `App/Config.swift` | `drive.readonly`、画像はJPEG / PNG / WebP / GIF | 権限とブラウザーの画像対応を別途決める。環境固有の設定値をコピーしない |
| `Services/ArchiveService.swift` | ZIP / CBZ展開、画像以外や一部のメタデータを除外。RAR / CBRは未対応 | 初版はZIP / CBZを対象とする候補。READMEのRAR対応記述を根拠に実装済みとは判断しない |
| `Views/ReaderView.swift` | 読書方向、ズーム、見開き、ページ進捗の保存 | 操作仕様の参考にする。SwiftUIの実装コードはWebへ直接流用しない |
| `.kiro/specs/offline-mode/` | 承認済みの既存iOS版の仕様 | Web版の承認として流用・変更しない |
| `.github/workflows/ios.yml` | `master` のpush / PRすべてでiOSビルド・テスト | Web用の検証を追加する際に、変更パスによる実行条件の分離を検討する |

ソースコードのパスは、特記のない行では `GD-MangaReader/GD-MangaReader/` 配下。

## 公式ドキュメントで確認したこと

### Google認証とDriveアクセス

Google Identity Servicesのtoken modelは、ブラウザーから直接Google APIへアクセスできる。アクセストークンは短命で、期限切れ時はユーザー操作を起点に再取得する。Appleの週次再ビルドは不要になるが、Googleへの再認証まで不要になるという意味ではない。

出典: [Use the token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)

Web版にはWeb application型のOAuthクライアントと、許可するJavaScript originの設定が必要。既存のiOS用クライアントIDをそのまま流用する前提にはしない。ブラウザーへclient secretやrefresh tokenを配布しない。

出典: [Google Identity Servicesの設定](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)

Google Pickerと `drive.file` を組み合わせると、ユーザーが選択したファイルにアクセスできる。`drive.file` は非機密スコープだが、対象ファイルの変更権限も含むため、「読み取り専用の権限」とは表現しない。閲覧用のアプリケーションコードでは書き込みAPIを使わない設計を検討する。全Driveへの `drive.readonly` は制限付きスコープに分類される。

出典: [Drive APIのスコープ](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)、[Google Picker](https://developers.google.com/workspace/drive/picker/guides/overview)

Driveのバイナリファイルは `files.get` の `alt=media` で取得できる。ブラウザーでの実認証・ZIP取得はまだ試していない。

出典: [ファイルのダウンロード](https://developers.google.com/workspace/drive/api/guides/manage-downloads)

### ZIP展開

zip.jsはSafari対応を記載しており、端末内でのZIP展開の候補になる。ただし、画像エントリー数や展開後の総サイズの上限はアプリ側で管理する必要がある。ライブラリの採用と具体的な上限値は設計時に決定する。

出典: [zip.js](https://gildas-lormeau.github.io/zip.js/)

### Safariと端末内保存

SafariのWebストレージには容量上限があり、保存に失敗したり、自動削除されたりする場合がある。ホーム画面から起動するWebアプリでも、保存データの恒久保持は保証できない。読書位置の端末内保存と、漫画本体のオフライン保存は別の要件として扱う。

出典: [WebKitのストレージポリシー](https://webkit.org/blog/14403/updates-to-storage-policy/)

## 初版の受け入れ条件候補

1. iPhone / iPadのSafariで、DriveのZIP / CBZを選択して取得できる。
2. 漫画本体を独自のサーバーへ送らず、端末内で画像を表示できる。
3. `1.jpg`, `2.jpg`, `10.jpg` を自然な順序で表示し、サブフォルダー内の同名画像も失わない。
4. 右から左へのページ送り、拡大、同じ端末・同じoriginでの読書位置の復元ができる。
5. ホーム画面から起動できる。新しい本の取得には通信が必要であることを画面から判断できる。
6. ローカルZIPを開く経路により、Google認証の未設定時にもビューアーを検証できる。
7. 取得失敗、認証期限切れ、破損ZIP、画像のないZIP、容量不足で次の操作を案内できる。
8. Web版の検証手順とGoogle設定手順を用意し、既存iOS版とは独立してビルドできる。

これらは承認待ちの候補であり、ユーザーが各機能の採用・初版範囲を承認した記録ではない。

## 設計・実装で検証する点

- Safari通常タブとホーム画面起動の両方でGoogle認証・Pickerが完了するか。
- ZIPの容量・画像の寸法・エントリー数に対するメモリー使用量と操作感。
- 中断・再選択時に進行中の取得や展開を取り消し、不要な画像データを解放できるか。
- 非画像ファイル、メタデータ、同名画像、入れ子フォルダー、日本語ファイル名の扱い。
- 読書位置を本と結び付ける識別方法と、本の更新時・別アカウント利用時の扱い。
- 将来オフライン保存を追加する場合の容量管理・削除・再取得。初版では対象外。
- 配信先のorigin / サブパス、Google側の設定、更新時のキャッシュ切り替え。

## 検証済み・未検証

- 実行環境: Node.js `v26.12.1`、npm `11.20.0` を確認。
- 既存の構成・iOS実装・CI設定・承認済み仕様の境界を確認。
- 本調査時点でWebコード、Google Cloud設定、配信先は未作成。
- Google実認証、ユーザーのZIPによる動作、Safari実機、大容量ZIP、オフライン動作は未検証。
