const styleId = "kowhai-reader-style";

export function styleReader(frame: HTMLIFrameElement, css: string): void {
  const doc = frame.contentDocument;
  if (doc === null || doc.getElementById(styleId) !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = styleId;
  style.textContent = css;
  doc.head.append(style);
}
