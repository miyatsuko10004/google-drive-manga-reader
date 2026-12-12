# GD Manga Reader Web

iPhone / iPadのSafariでGoogle Driveまたは端末内のZIP／CBZを開く漫画ビューアーです。Driveから端末へ直接取得し、ページ画像をブラウザー内で展開します。

## ローカルで試す

Node.js 22.12以降が必要です。

```sh
cd web
npm ci
npm run dev -- --port 5173 --strictPort
```

`http://localhost:5173` を開き、「端末のファイルを開く」でZIP／CBZを選びます。Google設定がなくても端末内のファイルは読めます。

## Google Drive連携

Google Cloudで次を設定します。既存のiOS用OAuthクライアントとは別に、同じプロジェクト内にWeb用クライアントを作成できます。

1. Google Drive APIとGoogle Picker APIを有効にします。
2. OAuth同意画面を設定し、`https://www.googleapis.com/auth/drive.file` を登録します。外部向けで「テスト中」の場合は利用するGoogleアカウントをテストユーザーに追加します。
3. OAuthクライアントの種類を「ウェブ アプリケーション」にし、承認済みJavaScript生成元に配信先のoriginを追加します。ローカルで認可を試す場合は `http://localhost` と `http://localhost:5173` を追加します。originにパスは含めません。
4. 同じプロジェクトでブラウザー向けAPIキーを作成します。Webサイト制限には配信URLと `https://docs.google.com/*` を、API制限にはDrive APIとPicker APIを追加します。ローカルで試す場合は開発用のURLも許可します。
5. `.env.example` を `.env.local` にコピーし、Web用クライアントID、制限済みAPIキー、プロジェクト番号を設定して再起動・再ビルドします。これらはブラウザーで参照できる値です。クライアントシークレットは設定しません。

「Google Driveから開く」を押してアクセスを許可し、ZIP／CBZを選びます。Googleの認証が切れたときは同じボタンから再認証します。

[Google Pickerの設定例](https://developers.google.com/workspace/drive/picker/guides/web-picker-sample) · [Driveの権限](https://developers.google.com/workspace/drive/api/guides/api-specific-auth)

## 配信と利用

`npm run build` で作成した `web/dist/` の中身をHTTPSの静的ホスティングへ配信します。サブパスに配信するときも、ファイル間の相対パスを維持します。CSPやCOOPを追加する場合はGoogleのポップアップとPickerに必要な通信を許可します。[Googleのヘッダー設定](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid#content_security_policy_and_coop)

iOS / iPadOS 17以降で、Safariの共有メニューから「ホーム画面に追加」を選びます。OSに「Webアプリとして開く」の切り替えがある場合は有効にします。ビューアーの左側にある「次へ」で読み進め、拡大ボタンで細部を確認できます。

ZIP／CBZ内のJPEG・PNG・WebP・GIFを表示します。初版の上限はZIP本体100 MiB、全2,000エントリ／画像1,000枚、展開後1画像20 MiB／画像合計512 MiBです。端末のメモリーや画像の寸法によっては、上限内でも開けない場合があります。

Google Driveの同じ漫画を開き直すと、同じブラウザー環境で保存済みのページから再開します。漫画本体は毎回取得します。端末間の同期や、ブラウザーデータを削除した後の読書位置の復元には対応していません。

## 検証

```sh
npx playwright install chromium webkit
npm run test:build
npm test
```

テスト用ビルドは仮のGoogle設定を使い、テスト中のGoogle通信をモックに差し替えます。公開するときは通常の `npm run build` で作り直します。

配信後、対象のiPhone／iPadで確認します。

1. Safariの通常タブでURLを開き、Driveのアクセスを許可し、JPEG・PNGを含むZIPを開く。
2. 左の「次へ」、拡大、全体表示を試し、同じ環境で開き直して読書位置の復元を確認する。
3. ホーム画面に追加したアイコンから起動し、認可・ファイル選択・閲覧ができることを確認する。
4. 普段読む最大に近い容量のZIPを試す。選択を取り消した場合と、圏外で開こうとした場合も開始画面からやり直せることを確認する。
