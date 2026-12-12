# Brief: web-reader

- 作成日: 2026-12-13（日本時間）
- Discovery判定: Path C — Web版の新規単一スコープ機能
- 状態: 要件・設計・タスクはユーザーの委任に基づき承認。実装および配信用ビルドの自動検証を実施。

## Problem

個人利用者が、Google Driveに保存したZIP漫画をiPhone / iPadで読みたい。現在のSwift製iOSアプリは無料Appleアカウントで実機利用しており、7日ごとの再署名・再インストールが継続利用の負担になっている。ユーザーは、ZIP漫画を展開してビューアーで読めれば、ネイティブアプリである必要はないと表明している。

## Current State

- 既存アプリは `GD-MangaReader/` にあるSwiftUI / XcodeGen製iOSアプリ。Google Drive連携、ZIP展開、漫画閲覧、読書位置保存などがある。
- Web版、Web用の依存関係管理・ビルド・配信設定はない。
- 既存Driveブラウザは `manga` フォルダを起点とし、`drive.readonly` を利用する。Google Pickerを使う選択式の操作とは異なる。
- READMEにはRAR対応の記載があるが、現行 `ArchiveService.swift` はRARを未対応として扱う。初版提案はZIP / CBZを対象とし、READMEだけからRAR対応を引き継がない。
- `.kiro/specs/offline-mode/` は既存Swift版の仕様で、requirements / design / tasksは承認済み。Web版の新規仕様とは分けて扱う。
- `.github/workflows/ios.yml` には変更パス条件がなく、Webだけの変更でもiOSジョブが実行される構成。

## Desired Outcome

Google Drive上のZIP漫画を、iPhone / iPadのSafariまたはホーム画面から開くWeb版で取得・展開・閲覧できる。利用のためにXcodeで週ごとのビルドを行わず、利用者が専用バックエンドやMacを常時起動する必要もない。

既存iOS版を残してWeb版を試せる状態を作り、移行判断は実機での使い勝手を確認してから行えるようにする。

## Approach

### 合意済みの方向

同じリポジトリ直下の `web/` に、静的配信で利用できるWebアプリ（PWA）を追加する。既存の `GD-MangaReader/` は移動せず残す。ユーザーはこの構成について「進めて」と指示済み。advisorも同リポジトリへの追加を推奨済み。

ユーザーは追加確認で「まずはDriveから開いて読めればよい」を選択し、初版では漫画本体のオフライン保存は不要と回答した。これは端末内の読書位置保存とは別の事項であり、requirements全体の承認ではない。

### 要件確認に出す初版案

Google Identity ServicesとGoogle PickerでユーザーがZIP / CBZを選び、Drive APIからブラウザへ直接取得して端末内で展開・閲覧する。漫画をWeb配信先へ転送する構成にはしない。OAuth未設定でもビューアーを検証できるよう、端末内ZIP / CBZの選択も提案する。

Google Picker + `drive.file` を初版候補とするが、この選択式UIと初版機能の詳細は未承認。`drive.file` 自体には書き込み権限も含まれるため、読み取り専用スコープとは表現しない。アプリが行う操作は取得に限定する案とする。

### 比較した方式

| 方式 | 動作と利点 | 負担・制約 | 規模 |
| --- | --- | --- | --- |
| Pickerで選んだZIPを直接読む（推奨案） | 静的配信と端末内処理で成立し、選択したファイル単位の権限を使える | 現行の自前フォルダブラウザとは操作が変わり、Google設定と実認証確認が必要 | 中 |
| 現行同様のDriveフォルダブラウザをWebで再構築 | 既存の `manga` 起点の操作に近づけられる | 全Driveの読み取りスコープはrestricted。認可と一覧・階層・検索の扱いが増える | 大 |
| 端末内ZIPの読み込みだけを先に提供 | Google設定なしで閲覧部分を検証できる | Driveとの直接連携がなく、ユーザーによる事前取得が必要。これだけでは最終目的を満たさない | 小 |

フレームワーク、ZIPライブラリの採用バージョン、配信サービス、データ保存方式はこの段階で固定しない。

## Scope

以下はrequirements承認に向けた初版提案であり、全機能の合意を意味しない。

- **In**: 同リポジトリの `web/`、iPhone / iPad向け表示、DriveからのZIP / CBZ選択・取得、端末内ZIP展開、画像ファイルの自然順表示、右から左へのページ送り、拡大、端末内の読書位置保存、ホーム画面からの起動、ローカルZIP入力、失敗時の表示、Web用検証とiOSから分離したビルド設定。
- **Out（確認済み）**: 漫画本体のオフライン保存。初版はDriveから開いて読めることを優先する。
- **Out（提案）**: 初版ではRAR / CBR、シリーズ一括ダウンロード、現行Driveブラウザ全機能の移植、端末間の読書位置同期、無人バックグラウンド取得、漫画データや認証情報を扱う専用バックエンド、恒久保存の保証を対象外とする案。iOS版の廃止・仕様変更も扱わない。

## Boundary Candidates

- **入力**: Driveの認可・ファイル選択・取得と、ローカルファイル選択。入力後のZIP処理へ、取得元とファイル識別情報を渡す。
- **アーカイブ処理**: 対応画像の抽出、順序、エラー、処理量・メモリの制限。ページ表示のための画像を提供する。
- **閲覧**: ページ送り、表示・拡大、読書位置の保存と復元。Driveの権限処理には依存させない。
- **Web実行環境**: ホーム画面起動、静的配信、Web用ビルド・テスト。既存iOSのビルドとは分離する。

これらは一つの「ZIPを選んで読む」機能内の境界とし、この段階では複数specへ分割しない。

## Out of Boundary

- 既存iOS向け `offline-mode` の受け入れ条件・実装を変更しない。
- SwiftUIやiOS用認証・ZIP処理コードをそのままWebへ共有する前提を置かない。
- 公開作業、push、PR作成、Google Cloud設定変更は今回のdiscoveryでは実行しない。
- Web版を配信するためにリポジトリ全体を公開する前提を置かない。

## Upstream / Downstream

- **Upstream**: 既存iOS版の読書体験とファイル順序に関する知見、Google Drive / Picker APIとGoogle Identity Services、Safariの対応API、Web型OAuthクライアントと配信originの設定。
- **Downstream**: Web版の実機検証、使い勝手の評価。必要になればオフラインライブラリ、Driveブラウザ、一括取得、端末間同期を別途検討する。

## Existing Spec Touchpoints

- **Extends**: なし。新規 `web-reader` として作成する。
- **Adjacent**: `.kiro/specs/offline-mode/` はSwift版に限定。Webでのオフライン動作・保存保証へ自動的に適用しない。
- **Reference**: `.kiro/steering/product.md` と既存Reader / Archive / Drive関連実装を参照する。iOS専用のsteering記述の整理は、後続で権限のある仕様担当が行う。

## Constraints

- requirements / design / tasksには、それぞれ人間の承認が必要。PWAとリポジトリ配置の方向、および初版で漫画本体のオフライン保存を必要としない点は確認済みだが、未作成の各成果物の承認として扱わない。
- Google連携にはWeb application型OAuthクライアント、許可origin、Picker用設定などが必要。既存iOSクライアントをそのまま流用しない。クライアントシークレットやrefresh tokenをWeb配信物へ含めない。
- ブラウザ用token modelのアクセストークンは短命。期限切れ時の再認可はユーザー操作から行う設計が必要で、無期限の認証維持を保証しない。
- Safariの保存データには容量制限・自動削除がある。読書位置を含め、Web保存データの恒久保持を保証しない。
- 大容量ZIP、展開後サイズ、ファイル数、同時処理、画像デコードで必要になるメモリ量を考慮し、上限と失敗時の挙動を後続で決める。
- **未確認**: iPhone / iPad Safariとホーム画面起動でのGoogle実認証、実ファイル取得、大容量ZIP、拡大・ページ操作、再起動後の読書位置復元、配信先とその設定。
- zip.jsはSafari対応の検討候補。方式viabilityの資料確認では、静的配信＋直接取得を妨げる根本的不整合は見つからなかったが、実機での動作確認を代替しない。BSD-3-Clauseの表示条件を採用時に満たす。

## References

方式確認日: 2026-12-13。実機確認の証拠とは区別する。

- [Google Picker概要](https://developers.google.com/workspace/drive/picker/guides/overview)
- [Google Picker Web設定例](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample)
- [Google token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model)
- [Web型OAuth設定](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid)
- [Drive APIスコープ](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)
- [Safariの保存ポリシー](https://webkit.org/blog/14403/updates-to-storage-policy/)
- [zip.js](https://gildas-lormeau.github.io/zip.js/) / [ライセンス](https://github.com/gildas-lormeau/zip.js/blob/master/LICENSE)
