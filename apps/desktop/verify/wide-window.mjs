export async function wideWindow(app, window) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline && !(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isVisible() ?? false).catch(() => false))) {
    await new Promise((done) => setTimeout(done, 100));
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 900));
  while (Date.now() < deadline && (await window.evaluate(() => globalThis.innerWidth).catch(() => 0)) !== 1440) {
    await new Promise((done) => setTimeout(done, 100));
  }
}
