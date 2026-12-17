async function goToLibrary(window) {
  const library = window.getByTestId("nav-library");
  if ((await library.getAttribute("aria-current")) !== "page") {
    await library.click();
  }
  await window.getByTestId("folder-column").or(window.getByTestId("folder-peek")).waitFor({ state: "visible", timeout: 5_000 });
  return library;
}

export async function openLibrary(window) {
  const library = await goToLibrary(window);
  if (!(await window.getByTestId("folder-column").isVisible())) {
    await library.click();
  }
  await window.getByTestId("folder-column").waitFor({ state: "visible", timeout: 5_000 });
}

export async function showAllPapers(window) {
  await goToLibrary(window);
  const all = window.getByTestId("nav-all-papers");
  if (!(await all.isVisible())) {
    await window.getByTestId("folder-peek").click();
  }
  await all.click();
}
