import { BlobReader, BlobWriter, TextReader, ZipWriter } from "@zip.js/zip.js";
import { expect, test } from "@playwright/test";

const png = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4eq0aAAUKAkf1b3E5AAAAAElFTkSuQmCC",
  "base64",
);
async function sampleZip() {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false });
  for (const name of ["ch1/10.png", "ch1/2.png", "ch1/1.png", "ch2/1.png"]) {
    await writer.add(name, new BlobReader(new Blob([new Uint8Array(png)])));
  }
  await writer.add("__MACOSX/ignored.png", new BlobReader(new Blob([new Uint8Array(png)])));
  await writer.add("readme.txt", new TextReader("not a page"));
  return Buffer.from(await (await writer.close()).arrayBuffer());
}

test("reads a local ZIP in numeric order and supports zoom and page boundaries", async ({ page }) => {
  await page.goto("/");
  await page.locator("#file").setInputFiles({
    name: "sample.zip",
    mimeType: "application/zip",
    buffer: await sampleZip(),
  });
  await expect(page.locator("#count")).toHaveText("1 / 4");
  await expect(page.locator("#page")).toHaveAttribute("alt", "1ページ · ch1/1.png");
  await expect(page.getByRole("button", { name: "前へ" })).toBeDisabled();
  await page.getByRole("button", { name: "拡大" }).click();
  await expect(page.getByRole("button", { name: "全体表示" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "2ページ · ch1/2.png");
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "3ページ · ch1/10.png");
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "4ページ · ch2/1.png");
  await expect(page.getByRole("button", { name: "次へ" })).toBeDisabled();
});

test("shows a broken ZIP error and permits reopening a valid file", async ({ page }) => {
  await page.goto("/");
  const file = page.locator("#file");
  await file.setInputFiles({ name: "broken.zip", mimeType: "application/zip", buffer: Buffer.from("broken") });
  await expect(page.getByRole("alert")).toContainText("ZIPを開けません");
  await file.setInputFiles({ name: "sample.zip", mimeType: "application/zip", buffer: await sampleZip() });
  await expect(page.locator("#count")).toHaveText("1 / 4");
});

test("opens a Drive comic, restores its page and reauthorizes after expiry", async ({ page }) => {
  const data = await sampleZip();
  let mediaStatus = 200;
  await page.route("https://accounts.google.com/gsi/client", route => {
    return route.fulfill({
      contentType: "application/javascript",
      body: `window.google = { accounts: { oauth2: {
        initTokenClient(config) {
          return { requestAccessToken() { window.authRequests = (window.authRequests ?? 0) + 1; config.callback({
            access_token: "test-token", scope: config.scope, expires_in: 3600,
          }); } };
        }
      } } };`,
    });
  });
  await page.route("https://apis.google.com/js/api.js", route => route.fulfill({
    contentType: "application/javascript",
    body: `window.gapi = { load(_name, options) {
      window.google.picker = {
        DocsView: class {
          setMode() { return this; }
          setIncludeFolders() { return this; }
          setSelectFolderEnabled() { return this; }
        },
        DocsViewMode: { LIST: "list" },
        ViewId: { DOCS: "docs" },
        Response: { ACTION: "action", DOCUMENTS: "docs" },
        Action: { PICKED: "picked", CANCEL: "cancel", ERROR: "error" },
        Document: { ID: "id", NAME: "name" },
        PickerBuilder: class {
          addView() { return this; }
          setAppId() { return this; }
          setDeveloperKey() { return this; }
          setOAuthToken() { return this; }
          setOrigin() { return this; }
          setLocale() { return this; }
          setCallback(callback) { this.callback = callback; return this; }
          build() {
            return { dispose() {}, setVisible: () => this.callback({
              action: "picked", docs: [{ id: "book1", name: "sample.cbz" }]
            }) };
          }
        }
      };
      options.callback();
      window.pickerReady = true;
    } };`,
  }));
  await page.route("https://www.googleapis.com/drive/v3/files/book1?**", async route => {
    expect(route.request().headers()["authorization"]).toBe("Bearer test-token");
    const isMedia = new URL(route.request().url()).searchParams.get("alt") === "media";
    if (isMedia) {
      await route.fulfill({ status: mediaStatus, body: data, contentType: "application/zip" });
    } else {
      await route.fulfill({ json: { size: String(data.byteLength), capabilities: { canDownload: true } } });
    }
  });

  const load = async () => {
    await page.goto("/");
    await page.waitForFunction(() => Reflect.get(window, "pickerReady") === true);
  };
  const drive = page.getByRole("button", { name: "Google Driveから開く" });
  await load();
  await drive.click();
  await expect(page.locator("#page")).toBeVisible();
  await page.getByRole("button", { name: "次へ" }).click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "2ページ · ch1/2.png");

  await load();
  await drive.click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "2ページ · ch1/2.png");
  await page.getByRole("button", { name: "本を閉じる" }).click();
  mediaStatus = 401;
  await drive.click();
  await expect(page.getByRole("alert")).toContainText("認証が切れました");
  mediaStatus = 200;
  await drive.click();
  await expect(page.locator("#page")).toHaveAttribute("alt", "2ページ · ch1/2.png");
  expect(await page.evaluate(() => Reflect.get(window, "authRequests"))).toBe(2);
});
