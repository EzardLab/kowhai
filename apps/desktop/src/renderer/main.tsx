import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { installTokens } from "./design/install";
import { returnToLastPlace } from "./shell/last-place";
import { restorePanelWidths } from "./shell/panel-widths";

installTokens(document);
restorePanelWidths();
returnToLastPlace();

const container = document.getElementById("root");
if (container === null) {
  throw new Error("index.html is missing the #root element");
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
