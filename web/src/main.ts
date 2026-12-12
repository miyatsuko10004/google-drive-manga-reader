import { isComic, readComic, TOO_LARGE, type ComicPage } from "./archive";
import { driveConfigured, driveReady, loadDrive, openDrive } from "./drive";
import "./style.css";

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element: ${id}`);
  return found as T;
}

const start = element("start");
const reader = element("reader");
const drive = element<HTMLButtonElement>("drive");
const local = element<HTMLButtonElement>("local");
const input = element<HTMLInputElement>("file");
const cancel = element<HTMLButtonElement>("cancel");
const status = element("status");
const startError = element("start-error");
const setup = element("setup");
const close = element<HTMLButtonElement>("close");
const title = element("title");
const zoom = element<HTMLButtonElement>("zoom");
const next = element<HTMLButtonElement>("next");
const previous = element<HTMLButtonElement>("previous");
const viewport = element("viewport");
const image = element<HTMLImageElement>("page");
const count = element("count");
const pageStatus = element("page-status");
const readerStatus = element("reader-status");

let pending: AbortController | undefined;
let rendering: AbortController | undefined;
let imageUrl: string | undefined;
let book: { name: string; pages: ComicPage[]; progressKey?: string } | undefined;
let pageIndex = 0;
let zoomed = false;
let lastSource: HTMLButtonElement = drive;

function errorText(error: unknown) {
  if (error instanceof RangeError) return "端末のメモリーが不足しています。小さなファイルを選んでください。";
  return error instanceof Error ? error.message : "漫画を開けません。別のファイルを選んでください。";
}

function showError(message: string) {
  startError.textContent = message;
  startError.hidden = !message;
}

function setBusy(message: string) {
  const busy = Boolean(message);
  status.textContent = message;
  drive.disabled = busy;
  local.disabled = busy;
  cancel.hidden = !busy;
}

async function openBook(
  message: string,
  acquire: (signal: AbortSignal) => Promise<{ name: string; blob: Blob; id?: string } | undefined>,
) {
  if (pending) return;
  const operation = new AbortController();
  pending = operation;
  setBusy(message);
  showError("");
  try {
    const selected = await acquire(operation.signal);
    if (!selected || operation.signal.aborted) return;
    status.textContent = `${selected.name} を展開しています…`;
    const pages = await readComic(selected.blob, operation.signal);
    operation.signal.throwIfAborted();
    const progressKey = selected.id ? `manga-reader:drive:${selected.id}` : undefined;
    let saved = 0;
    try {
      if (progressKey) saved = Number(localStorage.getItem(progressKey));
    } catch {
      saved = 0;
    }
    book = { name: selected.name, pages, progressKey };
    title.textContent = book.name;
    readerStatus.hidden = true;
    start.hidden = true;
    reader.hidden = false;
    close.focus();
    showPage(Number.isInteger(saved) && saved >= 0 && saved < pages.length ? saved : 0);
  } catch (error) {
    if (!operation.signal.aborted) showError(errorText(error));
  } finally {
    if (pending === operation) {
      pending = undefined;
      setBusy("");
    }
  }
}

function releaseImage() {
  image.hidden = true;
  image.removeAttribute("src");
  image.alt = "";
  if (imageUrl) URL.revokeObjectURL(imageUrl);
  imageUrl = undefined;
}

function setZoom(value: boolean) {
  zoomed = value;
  viewport.classList.toggle("zoomed", value);
  zoom.textContent = value ? "全体表示" : "拡大";
  zoom.setAttribute("aria-pressed", String(value));
  viewport.scrollTo(0, 0);
}

function savePosition(key: string, index: number) {
  try {
    localStorage.setItem(key, String(index));
  } catch {
    readerStatus.textContent = "読書位置を保存できませんでした。";
    readerStatus.hidden = false;
  }
}

function showPage(index: number) {
  if (!book || index < 0 || index >= book.pages.length) return;
  rendering?.abort();
  releaseImage();
  setZoom(false);
  zoom.disabled = true;
  pageIndex = index;
  const current = book;
  const page = current.pages[index];
  count.textContent = `${index + 1} / ${current.pages.length}`;
  next.disabled = index === current.pages.length - 1;
  previous.disabled = index === 0;
  pageStatus.textContent = "ページを読み込んでいます…";
  const operation = new AbortController();
  rendering = operation;
  void renderPage(page, index, operation.signal, current.progressKey);
}

async function renderPage(page: ComicPage, index: number, signal: AbortSignal, progressKey?: string) {
  try {
    const blob = await page.extract(signal);
    if (signal.aborted) return;
    imageUrl = URL.createObjectURL(blob);
    image.src = imageUrl;
    await image.decode();
    if (signal.aborted) return;
    image.alt = `${index + 1}ページ · ${page.path}`;
    image.hidden = false;
    zoom.disabled = false;
    pageStatus.textContent = "";
    if (progressKey) savePosition(progressKey, index);
  } catch (error) {
    if (signal.aborted) return;
    releaseImage();
    pageStatus.textContent = error instanceof Error && error.message === TOO_LARGE
      ? error.message : "このページを表示できません。前後のページに移動できます。";
  }
}

function closeBook() {
  rendering?.abort();
  releaseImage();
  book = undefined;
  reader.hidden = true;
  start.hidden = false;
  lastSource.focus();
}

drive.addEventListener("click", () => {
  if (!driveConfigured) {
    setup.hidden = false;
    showError("Google Driveとの連携が未設定です。設定手順を確認するか、端末のファイルを開いてください。");
  } else if (!navigator.onLine) {
    showError("Driveから漫画を取得するには通信が必要です。");
  } else if (!driveReady()) {
    void openBook("Google Driveを準備しています…", async signal => {
      await loadDrive();
      if (!signal.aborted) showError("準備ができました。もう一度「Google Driveから開く」を押してください。");
      return undefined;
    });
  } else {
    lastSource = drive;
    void openBook("Google Driveで漫画を選んでください…", signal =>
      openDrive(signal, name => { status.textContent = `${name} を取得しています…`; }),
    );
  }
});

local.addEventListener("click", () => input.click());
input.addEventListener("change", () => {
  const file = input.files?.[0];
  input.value = "";
  if (!file) return;
  if (!isComic(file.name)) {
    showError("ZIPまたはCBZファイルを選んでください。");
    return;
  }
  lastSource = local;
  void openBook("漫画を開いています…", async () => ({ name: file.name, blob: file }));
});

cancel.addEventListener("click", () => {
  pending?.abort();
  pending = undefined;
  setBusy("");
  lastSource.focus();
});
close.addEventListener("click", closeBook);
next.addEventListener("click", () => showPage(pageIndex + 1));
previous.addEventListener("click", () => showPage(pageIndex - 1));
zoom.addEventListener("click", () => setZoom(!zoomed));

window.addEventListener("keydown", event => {
  if (!book || event.altKey || event.ctrlKey || event.metaKey) return;
  if (event.key === "ArrowLeft" && !zoomed) showPage(pageIndex + 1);
  else if (event.key === "ArrowRight" && !zoomed) showPage(pageIndex - 1);
  else if (event.key === "Escape") closeBook();
  else return;
  event.preventDefault();
});

let swipe: { x: number; y: number; id: number } | undefined;
viewport.addEventListener("pointerdown", event => {
  swipe = event.isPrimary && event.pointerType === "touch" && !zoomed
    ? { x: event.clientX, y: event.clientY, id: event.pointerId } : undefined;
});
viewport.addEventListener("pointercancel", () => { swipe = undefined; });
viewport.addEventListener("pointerup", event => {
  if (swipe?.id !== event.pointerId) return;
  const x = event.clientX - swipe.x;
  const y = event.clientY - swipe.y;
  swipe = undefined;
  if (Math.abs(x) > 48 && Math.abs(x) > 1.5 * Math.abs(y)) showPage(pageIndex + (x > 0 ? 1 : -1));
});

if (driveConfigured) void loadDrive().catch(() => { /* Drive can be retried from the start screen. */ });
