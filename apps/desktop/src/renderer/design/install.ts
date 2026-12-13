import { tokensCss } from "./tokens";

export function installTokens(target: Document): void {
  const style = target.createElement("style");
  style.dataset["kowhaiTokens"] = "";
  style.textContent = tokensCss();
  target.head.prepend(style);
}
