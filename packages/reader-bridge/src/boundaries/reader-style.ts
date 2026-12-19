import { eachInnerDocument } from "./reader-view";

const styleId = "kowhai-reader-style";

function addStyle(doc: Document, css: string): void {
  if (doc.getElementById(styleId) !== null) {
    return;
  }
  const style = doc.createElement("style");
  style.id = styleId;
  style.textContent = css;
  doc.head.append(style);
}

export function styleReader(frame: HTMLIFrameElement, readerCss: string, everywhereCss: string): void {
  if (frame.contentDocument !== null) {
    addStyle(frame.contentDocument, `${readerCss}\n${everywhereCss}`);
  }
  eachInnerDocument(frame, (_inner, innerDoc) => {
    addStyle(innerDoc, everywhereCss);
  });
}
