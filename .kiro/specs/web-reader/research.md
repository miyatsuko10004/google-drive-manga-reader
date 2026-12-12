# Web版の技術調査

調査日 2026-12-13。既存コードの調査と選択肢は [事前調査](../../../docs/web-reader-investigation.md) と [概要書](brief.md) を参照。

- Google Pickerで選んだファイルを `drive.file` で取得する。Google Identity Servicesのブラウザ用トークン方式を使い、選択されたファイルの取得以外のDrive操作は行わない。Google側のライブラリを自作せず、ZIP取得はDrive REST APIへの直接リクエストとする。[Picker設定](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample) · [認可](https://developers.google.com/identity/oauth2/web/guides/use-token-model) · [ダウンロード](https://developers.google.com/workspace/drive/api/guides/manage-downloads)
- zip.jsを採用する。エントリ単位の取得が可能でSafari対応を明記している。一度に表示する画像は1枚とし、入力・展開後サイズを制限する。[zip.js](https://gildas-lormeau.github.io/zip.js/)
- ViteとTypeScriptで静的ファイルを生成する。画面は開始画面と閲覧画面のみなので、DOM APIとCSSで実装する。[Vite](https://vite.dev/guide/static-deploy.html)
- ホーム画面への追加にはmanifestを用意する。読書位置はlocalStorageに保存し、ブラウザーによる削除からの復元は提供しない。[WebKitの保存ポリシー](https://webkit.org/blog/14403/updates-to-storage-policy/)
- iOSとWebは個別にビルドする。既存のiOSワークフローの発火条件は保持し、Webのワークフローに独立した変更パス条件を設ける。実Google認可と端末上のメモリ余裕は実機で確認する。
