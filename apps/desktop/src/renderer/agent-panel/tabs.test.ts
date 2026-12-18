import { describe, expect, it } from "vitest";
import { addTab, closeTab, noTabs, restartTab } from "./tabs";

const three = addTab(addTab(addTab(noTabs, "claude"), "codex"), "claude");

describe("agent tabs", () => {
  it("opens each new conversation in front with its own name", () => {
    expect(three.tabs.map((tab) => tab.title)).toEqual(["Claude", "Codex", "Claude 2"]);
    expect(three.activeKey).toBe(3);
  });

  it("moves to a neighbour when the open tab closes, and to none after the last", () => {
    const two = closeTab(three, 3);
    expect(two.activeKey).toBe(2);
    expect(closeTab(closeTab(two, 2), 1)).toMatchObject({ tabs: [], activeKey: null });
  });

  it("keeps the open tab when another one closes", () => {
    expect(closeTab(three, 1).activeKey).toBe(3);
  });

  it("restarts a conversation in the same place under a new key", () => {
    const restarted = restartTab(three, 2);
    expect(restarted.tabs.map((tab) => [tab.key, tab.title])).toEqual([[1, "Claude"], [4, "Codex"], [3, "Claude 2"]]);
    expect(restarted.activeKey).toBe(3);
  });
});
