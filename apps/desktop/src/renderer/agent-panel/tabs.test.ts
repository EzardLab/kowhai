import { describe, expect, it } from "vitest";
import { addTab, closeTab, noTabs, restartTab, typeInClaude } from "./tabs";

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

  it("types a question into the open Claude tab", () => {
    const typed = typeInClaude(three, "問題");
    expect(typed.activeKey).toBe(3);
    expect(typed.tabs.map((tab) => tab.typed?.text ?? null)).toEqual([null, null, "問題"]);
  });

  it("brings the latest Claude tab forward when another agent's tab is open", () => {
    const onCodex = { ...three, activeKey: 2 };
    const typed = typeInClaude(onCodex, "問題");
    expect(typed.activeKey).toBe(3);
    expect(typed.tabs.length).toBe(3);
  });

  it("opens a Claude tab when there is none", () => {
    const typed = typeInClaude(addTab(noTabs, "codex"), "問題");
    expect(typed.tabs.map((tab) => [tab.agent, tab.typed?.text ?? null])).toEqual([["codex", null], ["claude", "問題"]]);
    expect(typed.activeKey).toBe(typed.tabs[1]?.key);
  });

  it("gives every question its own key, so the same words asked twice are typed twice", () => {
    const once = typeInClaude(three, "問題");
    const twice = typeInClaude(once, "問題");
    expect(twice.tabs[2]?.typed?.key).not.toBe(once.tabs[2]?.typed?.key);
  });

  it("does not type an old question again after a restart", () => {
    const typed = typeInClaude(three, "問題");
    expect(restartTab(typed, 3).tabs[2]?.typed).toBeNull();
  });
});
