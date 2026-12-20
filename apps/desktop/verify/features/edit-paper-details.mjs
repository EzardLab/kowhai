import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import { showAllPapers } from "./library-nav.mjs";
import { wideWindow } from "../wide-window.mjs";

const appDir = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const exportFile = resolve(appDir, "../../packages/importer/test/fixtures/zotero/library.json");

async function waitFor(probe, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await probe().catch(() => false)) {
      return true;
    }
    await new Promise((done) => setTimeout(done, 200));
  }
  return false;
}

const textOf = async (locator) => ((await locator.textContent()) ?? "").trim();

export async function editPaperDetailsFeature({ evidence }) {
  const userData = await mkdtemp(join(tmpdir(), "kowhai-verify-edit-details-"));
  const env = { ...process.env };
  delete env["KOWHAI_SAMPLE_LIBRARY"];
  delete env["KOWHAI_SYNC_FOLDER"];
  const app = await electron.launch({ args: [appDir, `--user-data-dir=${userData}`], cwd: appDir, env });
  const shots = [];
  try {
    const window = await app.firstWindow();
    await wideWindow(app, window);
    await window.getByTestId("nav-import").click();
    await window.getByTestId("import-file").setInputFiles(exportFile);
    const imported = await waitFor(async () => (await textOf(window.getByTestId("import-summary"))) === "新增 20 篇");

    await showAllPapers(window);
    await window.getByTestId("library-rows").getByRole("button", { name: /Deep learning/u }).click();
    const detail = window.getByTestId("paper-detail");
    const marks = detail.getByTestId("paper-detail-mark");
    const mark = (name) => detail.locator(`[data-testid="paper-detail-mark"][data-detail="${name}"]`);
    const unmarked = (await marks.count()) === 0;

    await detail.getByTestId("paper-details-edit").click();
    const form = detail.getByTestId("paper-details-form");
    const opened = await waitFor(() => form.isVisible());
    const filled =
      (await form.getByTestId("paper-details-field-title").inputValue()) === "Deep learning" &&
      (await form.getByTestId("paper-details-field-authors").inputValue()) === "LeCun, Yann; Bengio, Yoshua; Hinton, Geoffrey" &&
      (await form.getByTestId("paper-details-field-doi").inputValue()) === "10.1038/nature14539";
    shots.push(await evidence.screenshot(window, "edit-details-form.png"));

    await form.getByTestId("paper-details-field-year").fill("15 年");
    await form.getByTestId("paper-details-field-year").press("Enter");
    const refused = await waitFor(() => form.getByText("年份要是 1 到 9999 的整數").isVisible());
    shots.push(await evidence.screenshot(window, "edit-details-refused.png"));

    await form.getByTestId("paper-details-field-year").fill("2016");
    await form.getByTestId("paper-details-field-title").fill("Deep learning, reviewed");
    await form.getByTestId("paper-details-field-doi").fill("");
    await form.getByTestId("paper-details-field-title").press("Enter");
    const closed = await waitFor(async () => (await form.count()) === 0);
    const titled = await waitFor(async () => (await textOf(detail.getByTestId("paper-detail-title"))) === "Deep learning, reviewed");
    const year = (await textOf(detail.getByTestId("paper-detail-source"))).includes("2016");
    const doiCleared = await waitFor(async () => (await detail.getByTestId("paper-detail-doi").count()) === 0 && (await textOf(detail.getByTestId("paper-detail-cleared"))) === "DOI已清空");
    const marked = await waitFor(
      async () => (await mark("title").count()) === 1 && (await mark("year").count()) === 1 && (await mark("doi").count()) === 1 && (await marks.count()) === 3,
    );
    const rowRenamed = await window.getByTestId("library-rows").getByRole("button", { name: /Deep learning, reviewed/u }).isVisible();

    await mark("title").hover();
    const tip = await waitFor(async () => /^標題：.+ 在 \d{4}\/\d{2}\/\d{2} \d{2}:\d{2} 改過$/u.test(await textOf(window.getByTestId("paper-detail-mark-tip"))));
    const tipText = await textOf(window.getByTestId("paper-detail-mark-tip")).catch(() => "");
    shots.push(await evidence.screenshot(window, "edit-details-marked.png"));

    await detail.getByTestId("paper-details-edit").click();
    await form.getByTestId("paper-details-field-venue").fill("Science");
    await form.getByTestId("paper-details-field-venue").press("Escape");
    const cancelled = await waitFor(async () => (await form.count()) === 0);
    const venueKept = (await textOf(detail.getByTestId("paper-detail-source"))).includes("Nature");
    const stillThree = (await marks.count()) === 3;
    shots.push(await evidence.screenshot(window, "edit-details-cancelled.png"));

    await detail.getByTestId("paper-details-edit").click();
    await form.getByTestId("paper-details-field-venue").fill("Natur");
    await form.getByTestId("paper-details-field-venue").press("Enter");
    const venueEdited = await waitFor(async () => (await form.count()) === 0 && (await mark("venue").count()) === 1);
    await detail.getByTestId("paper-details-edit").click();
    await form.getByTestId("paper-details-field-venue").fill("");
    await form.getByTestId("paper-details-field-venue").press("Enter");
    const venueBack = await waitFor(
      async () =>
        (await form.count()) === 0 &&
        (await mark("venue").count()) === 0 &&
        (await textOf(detail.getByTestId("paper-detail-source"))).includes("Nature") &&
        (await marks.count()) === 3,
    );
    shots.push(await evidence.screenshot(window, "edit-details-reset.png"));

    return {
      checks: [
        { name: "the Zotero export adds 20 papers", pass: imported },
        { name: "編輯 turns the details into a form filled with the paper's title, authors and DOI, with no marks before any edit", pass: unmarked && opened && filled, actual: { unmarked, opened, filled } },
        { name: "a year that is not a whole number is refused in the form, which stays open", pass: refused },
        {
          name: "Enter saves the new title and year, clears the DOI, and the row shows the new title",
          pass: closed && titled && year && doiCleared && rowRenamed,
          actual: { closed, titled, year, doiCleared, rowRenamed },
        },
        { name: "the title, year and cleared DOI carry a mark and nothing else does; the title's tooltip says who changed it and when", pass: marked && tip, actual: { marked, tipText } },
        { name: "Esc closes the form without saving the venue", pass: cancelled && venueKept && stillThree, actual: { cancelled, venueKept, stillThree } },
        { name: "emptying the venue someone edited brings back the imported one, with no venue mark", pass: venueEdited && venueBack, actual: { venueEdited, venueBack } },
      ],
      screenshots: shots,
    };
  } finally {
    await app.close().catch(() => app.process().kill());
    await rm(userData, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
