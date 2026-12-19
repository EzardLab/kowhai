import { scrollbarCss } from "./scrollbar";
import { tokensCss } from "./tokens";

export function installTokens(target: Document): void {
  const style = target.createElement("style");
  style.dataset["kowhaiTokens"] = "";
  style.textContent = `${tokensCss()}\n${scrollbarCss(window.kowhai.platform)}`;
  target.head.prepend(style);
}
