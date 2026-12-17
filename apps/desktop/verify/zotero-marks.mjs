export async function zoteroMarks(window) {
  const frame = window.frames().find((each) => each.url().includes("reader.html") && !each.isDetached());
  if (frame === undefined) {
    return [];
  }
  return frame.evaluate(`(() => {
    const state = globalThis._reader?._state;
    if (!state) return [];
    return state.annotations
      .filter((mark) => !mark._hidden)
      .map((mark) => ({ text: mark.text ?? "", comment: mark.comment ?? "", selected: state.selectedAnnotationIDs.includes(mark.id) }));
  })()`);
}

export async function selectedMarkText(window) {
  return (await zoteroMarks(window))
    .filter((mark) => mark.selected)
    .map((mark) => mark.text)
    .join("\n");
}
