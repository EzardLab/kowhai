export async function openDriveFeature({ app, window, evidence }) {
  await app.evaluate(({ ipcMain }) => {
    const status = { state: "signed-in", message: "", email: "someone@example.com" };
    globalThis.kowhaiDriveOpens = 0;
    ipcMain.removeHandler("google:status");
    ipcMain.handle("google:status", () => status);
    ipcMain.removeHandler("google:open-drive");
    ipcMain.handle("google:open-drive", () => {
      globalThis.kowhaiDriveOpens += 1;
      return globalThis.kowhaiDriveOpens === 1 ? status : { ...status, message: "Kowhai could not open its Google Drive folder." };
    });
  });
  await window.reload();
  await window.getByTestId("nav-sync").click();
  const button = window.getByTestId("google-open-drive");
  await button.waitFor({ state: "visible", timeout: 15_000 });
  const label = (await button.textContent())?.trim();
  const screenshot = await evidence.screenshot(window, "open-drive.png");
  await button.click();
  await button.click();
  const message = window.getByTestId("google-message");
  await message.waitFor({ state: "visible", timeout: 5_000 });
  const shown = await message.textContent();
  const opens = await app.evaluate(() => globalThis.kowhaiDriveOpens);
  return {
    checks: [
      { name: "signed in, the sync screen offers to open Google Drive", pass: label === "打開 Google Drive", actual: label },
      { name: "each click asks main to open the folder", pass: opens === 2, actual: opens },
      { name: "a folder that cannot be opened says so", pass: shown?.includes("could not open") === true, actual: shown },
    ],
    screenshots: [screenshot],
  };
}
