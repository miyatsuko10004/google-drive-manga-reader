import { BlobReader, ZipReader, type FileEntry } from "@zip.js/zip.js";

const MiB = 1024 * 1024;
export const MAX_ARCHIVE = 100 * MiB;
export const TOO_LARGE = "漫画のサイズまたはページ数が上限を超えています。別のファイルを選んでください。";
const MAX_PAGE = 20 * MiB;
const MAX_TOTAL = 512 * MiB;
const order = new Intl.Collator("ja", { numeric: true, sensitivity: "base" });
const imageTypes: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
};

export function isComic(name: string) {
  return /\.(zip|cbz)$/i.test(name);
}

export interface ComicPage {
  path: string;
  extract(signal: AbortSignal): Promise<Blob>;
}

function makePage(entry: FileEntry, type: string): ComicPage {
  return {
    path: entry.filename,
    async extract(signal) {
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      const output = new WritableStream<Uint8Array>({
        write(chunk) {
          size += chunk.byteLength;
          if (size > MAX_PAGE) throw new Error(TOO_LARGE);
          chunks.push(new Uint8Array(chunk));
        },
      });
      await entry.getData(output, { signal, checkCrc32: true });
      return new Blob(chunks, { type });
    },
  };
}

export async function readComic(file: Blob, signal: AbortSignal): Promise<ComicPage[]> {
  if (file.size > MAX_ARCHIVE) throw new Error(TOO_LARGE);
  const reader = new ZipReader(new BlobReader(file));
  let entries = 0;
  let total = 0;
  const pages: ComicPage[] = [];
  try {
    for await (const entry of reader.getEntriesGenerator()) {
      signal.throwIfAborted();
      if (++entries > 2000) throw new Error(TOO_LARGE);
      const parts = entry.filename.split(/[\\/]/);
      if (entry.directory || entry.symlink || parts.some(part => part.startsWith(".") || part === "__MACOSX")) continue;
      const extension = /\.([a-z]+)$/i.exec(parts.at(-1) ?? "")?.[1].toLowerCase();
      const type = extension && Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : undefined;
      if (!type) continue;
      if (entry.encrypted) throw new Error("パスワード付きZIPは開けません。");
      total += entry.uncompressedSize;
      if (entry.uncompressedSize > MAX_PAGE || total > MAX_TOTAL || pages.length >= 1000) {
        throw new Error(TOO_LARGE);
      }
      pages.push(makePage(entry, type));
    }
  } catch (error) {
    if (signal.aborted || (error instanceof Error && (error.message === TOO_LARGE || error.message.startsWith("パスワード")))) {
      throw error;
    }
    throw new Error("ZIPを開けません。ファイルの形式や破損を確認してください。");
  } finally {
    await reader.close();
  }
  if (!pages.length) throw new Error("ZIPの中に表示できる画像がありません。");
  return pages.sort((left, right) =>
    order.compare(left.path, right.path) || (left.path < right.path ? -1 : Number(left.path > right.path)),
  );
}
