import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { _electron as electron, expect, test } from "@playwright/test";
import { wideWindow } from "./wide-window";

const gutterOf = (selector: string): string =>
  `(() => { const e = document.querySelector(${JSON.stringify(selector)}); const s = getComputedStyle(e); return e.offsetWidth - e.clientWidth - parseFloat(s.borderLeftWidth) - parseFloat(s.borderRightWidth); })()`;

test("the PDF and its sidebar frame get the app's slim scrollbar", async () => {
  test.skip(process.platform === "darwin", "macOS keeps its own scrollbars");
  const userDataDir = await mkdtemp(join(tmpdir(), "kowhai-e2e-scrollbars-"));
  const app = await electron.launch({ args: [".", `--user-data-dir=${userDataDir}`] });
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-reader").click();
    await window.getByTestId("open-pdf").setInputFiles(join(test.info().project.testDir, "fixtures", "eight-page-paper.pdf"));
    const reader = window.frameLocator('[data-testid="reader-frame"]');
    const viewer = reader.frameLocator('iframe[src*="viewer.html"]');
    await expect(viewer.locator(".textLayer span").first()).toBeVisible({ timeout: 30_000 });

    const frame = window.frames().find((candidate) => candidate.url().includes("viewer.html"));
    if (frame === undefined) {
      throw new Error("The PDF view has no frame");
    }
    await expect.poll(() => frame.evaluate<number>(gutterOf("#viewerContainer"))).toBe(12);
    const thumb = "getComputedStyle(document.documentElement).getPropertyValue('--scrollbar-rest').trim()";
    const inApp = await window.evaluate<string>(thumb);
    expect(inApp).not.toBe("");
    expect(await frame.evaluate<string>(thumb)).toBe(inApp);
    expect(await frame.parentFrame()?.evaluate<string>(thumb)).toBe(inApp);
    await window.screenshot({ path: test.info().outputPath("scrollbars-pdf.png") });
  } finally {
    await app.close();
    await rm(userDataDir, { recursive: true, force: true });
  }
});
