import { isComic, MAX_ARCHIVE, TOO_LARGE } from "./archive";

const scope = "https://www.googleapis.com/auth/drive.file";
const clientId: string | undefined = import.meta.env.VITE_GOOGLE_CLIENT_ID;
const apiKey: string | undefined = import.meta.env.VITE_GOOGLE_API_KEY;
const project: string | undefined = import.meta.env.VITE_GOOGLE_PROJECT_NUMBER;
export const driveConfigured = Boolean(clientId && apiKey && project && /^\d+$/.test(project));

declare const gapi: {
  load(name: "picker", callbacks: { callback(): void; onerror(): void; timeout: number; ontimeout(): void }): void;
};

interface DriveFile {
  id: string;
  name: string;
  resourceKey?: string;
}

let token: { value: string; until: number } | undefined;
let loading: Promise<void> | undefined;
let ready = false;

function script(url: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const tag = document.createElement("script");
    const fail = () => {
      clearTimeout(timer);
      tag.remove();
      reject(new Error("Googleに接続できません。通信を確認して再試行してください。"));
    };
    const timer = window.setTimeout(fail, 15000);
    tag.src = url;
    tag.async = true;
    tag.onload = () => { clearTimeout(timer); resolve(); };
    tag.onerror = fail;
    document.head.append(tag);
  });
}

export function loadDrive(): Promise<void> {
  if (!loading) {
    const gis = typeof google !== "undefined" && google.accounts?.oauth2
      ? Promise.resolve() : script("https://accounts.google.com/gsi/client");
    const picker = typeof gapi !== "undefined"
      ? Promise.resolve() : script("https://apis.google.com/js/api.js");

    loading = Promise.all([gis, picker]).then(() => new Promise<void>((resolve, reject) => {
      const fail = () => reject(new Error("Google Driveの選択画面を読み込めません。"));
      gapi.load("picker", { callback: resolve, onerror: fail, timeout: 12000, ontimeout: fail });
    })).then(() => { ready = true; }).catch(error => {
      loading = undefined;
      throw error;
    });
  }
  return loading;
}

export function driveReady() {
  return ready;
}

function authorize(signal: AbortSignal): Promise<string | undefined> {
  if (token && token.until > Date.now()) return Promise.resolve(token.value);
  return new Promise((resolve, reject) => {
    const abort = () => finish();
    const finish = (value?: string, error?: Error) => {
      signal.removeEventListener("abort", abort);
      if (error) reject(error);
      else resolve(value);
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      google.accounts.oauth2.initTokenClient({
        client_id: clientId!,
        scope,
        include_granted_scopes: false,
        callback(response) {
          if (signal.aborted) return;
          if (response.error || !response.access_token || !response.scope?.split(/\s+/).includes(scope)) {
            finish(undefined, new Error("Google Driveへのアクセス許可が必要です。ボタンから認証をやり直してください。"));
            return;
          }
          const lifetime = Number(response.expires_in);
          token = { value: response.access_token, until: Date.now() + Math.max(0, lifetime - 30) * 1000 };
          finish(token.value);
        },
        error_callback(error) {
          if (error.type === "popup_closed") finish();
          else finish(undefined, new Error("Googleの認証画面を開けません。ポップアップの設定を確認して再試行してください。"));
        },
      }).requestAccessToken({ prompt: "" });
    } catch {
      finish(undefined, new Error("Google認証を開始できません。設定と通信を確認してください。"));
    }
  });
}

function selectFile(accessToken: string, signal: AbortSignal): Promise<DriveFile | undefined> {
  return new Promise((resolve, reject) => {
    let picker: google.picker.Picker | undefined;
    const abort = () => finish();
    const finish = (file?: DriveFile, error?: Error) => {
      signal.removeEventListener("abort", abort);
      picker?.dispose();
      if (error) reject(error);
      else resolve(file);
    };
    const p = google.picker;
    signal.addEventListener("abort", abort, { once: true });
    try {
      // Folder navigation remains available, including for CBZ files stored as octet-stream.
      picker = new p.PickerBuilder()
        .addView(new p.DocsView(p.ViewId.DOCS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(p.DocsViewMode.LIST))
        .setAppId(project!)
        .setDeveloperKey(apiKey!)
        .setOAuthToken(accessToken)
        .setOrigin(location.origin)
        .setLocale("ja")
        .setCallback(response => {
          if (response[p.Response.ACTION] === p.Action.CANCEL) finish();
          if (response[p.Response.ACTION] === p.Action.ERROR) {
            token = undefined;
            finish(undefined, new Error("Driveの選択画面でエラーが起きました。設定を確認して再試行してください。"));
          }
          if (response[p.Response.ACTION] === p.Action.PICKED) {
            const item = response[p.Response.DOCUMENTS]?.[0];
            const id = item?.[p.Document.ID];
            const name = item?.[p.Document.NAME];
            if (typeof id !== "string" || typeof name !== "string" || !isComic(name)) {
              finish(undefined, new Error("ZIPまたはCBZファイルを選んでください。"));
            } else {
              const resourceKey = item && "resourceKey" in item && typeof item.resourceKey === "string"
                ? item.resourceKey : undefined;
              finish({ id, name, resourceKey });
            }
          }
        }).build();
      picker.setVisible(true);
    } catch {
      finish(undefined, new Error("Driveの選択画面を開けません。設定を確認してください。"));
    }
  });
}

async function fetchDrive(file: DriveFile, query: string, accessToken: string, signal: AbortSignal) {
  const headers = new Headers({ Authorization: `Bearer ${accessToken}` });
  if (file.resourceKey) headers.set("X-Goog-Drive-Resource-Keys", `${file.id}/${file.resourceKey}`);
  let response: Response;
  try {
    response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?${query}`, {
      headers, signal, cache: "no-store",
    });
  } catch {
    signal.throwIfAborted();
    throw new Error("Driveから取得できません。通信を確認してもう一度お試しください。");
  }
  if (response.status === 401) {
    token = undefined;
    throw new Error("Googleの認証が切れました。Driveを開き直して認証してください。");
  }
  if (response.status === 403 || response.status === 404) {
    throw new Error("ファイルが見つからないか、ダウンロードする権限がありません。");
  }
  if (!response.ok) throw new Error("Driveから取得できません。もう一度お試しください。");
  return response;
}

export async function openDrive(signal: AbortSignal, onDownload: (name: string) => void) {
  signal.throwIfAborted();
  const accessToken = await authorize(signal);
  if (!accessToken || signal.aborted) return;
  const file = await selectFile(accessToken, signal);
  if (!file || signal.aborted) return;
  onDownload(file.name);
  const meta = await fetchDrive(file, "fields=size,capabilities(canDownload)&supportsAllDrives=true", accessToken, signal);
  const data: { size?: string; capabilities?: { canDownload?: boolean } } = await meta.json();
  if (data.capabilities?.canDownload === false) throw new Error("ダウンロードする権限がありません。");
  if (Number(data.size) > MAX_ARCHIVE) throw new Error(TOO_LARGE);
  const media = await fetchDrive(file, "alt=media&supportsAllDrives=true", accessToken, signal);
  const reader = media.body?.getReader();
  if (!reader) throw new Error("Driveから漫画データを取得できません。");
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_ARCHIVE) {
        await reader.cancel();
        throw new Error(TOO_LARGE);
      }
      chunks.push(new Uint8Array(value));
    }
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof Error && error.message === TOO_LARGE) throw error;
    throw new Error("漫画の取得が中断されました。通信を確認して開き直してください。");
  } finally {
    reader.releaseLock();
  }
  return { ...file, blob: new Blob(chunks) };
}
