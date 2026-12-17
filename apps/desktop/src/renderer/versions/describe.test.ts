import { describe, expect, it } from "vitest";
import type { VersionSummary } from "../../shared/versions";
import { countsText, exportText, reasonName, restoreText, versionTime, versionTitle } from "./describe";

const counts = { members: 1, papers: 3, annotations: 4, verifiedClaims: 2, notes: 1 };
const version: VersionSummary = { id: "v1", createdAt: "2026-12-13T08:05:00.000Z", reason: "auto", counts };

describe("version text", () => {
  it("names each reason and falls back to it when there is no label", () => {
    expect(reasonName("manual")).toBe("手動儲存");
    expect(reasonName("before-restore")).toBe("回復前的備份");
    expect(versionTitle(version)).toBe("自動儲存");
    expect(versionTitle({ ...version, label: "投稿前" })).toBe("投稿前");
  });

  it("formats the time in local time and keeps a bad time as is", () => {
    expect(versionTime(version.createdAt)).toMatch(/^2026\/12\/1[34] \d{2}:05$/);
    expect(versionTime("not a time")).toBe("not a time");
  });

  it("lists the counts a member cares about", () => {
    expect(countsText(counts)).toBe("3 篇論文 · 4 個標註 · 2 條已確認重點 · 1 份筆記");
  });

  it("describes a restore", () => {
    expect(restoreText({ ok: true, restored: "v1", backup: "v2", added: 1, removed: 2, changed: 3 }, [version])).toMatch(/^已回到 2026\/12\/1[34] \d{2}:05 的版本，書庫現在有 3 篇論文。回復前的書庫存成「回復前的備份」。$/);
    expect(restoreText({ ok: true, restored: "gone", backup: "v2", added: 0, removed: 0, changed: 0 }, [version])).toBe("已回到這一版。回復前的書庫存成「回復前的備份」。");
    expect(restoreText({ ok: false, message: "No version v9" }, [])).toBe("沒有回復：No version v9");
  });

  it("describes an export and says nothing when the picker was cancelled", () => {
    expect(exportText({ ok: true, folder: "/tmp/kowhai-library", files: 9, papers: 2, committed: true })).toBe(
      "已匯出 2 篇論文（9 個檔案）到 /tmp/kowhai-library，並記錄成新的一版。",
    );
    expect(exportText({ ok: true, folder: "/x", files: 1, papers: 0, committed: false })).toContain("內容和上次匯出相同");
    expect(exportText({ ok: false, cancelled: true, message: "" })).toBeNull();
    expect(exportText({ ok: false, cancelled: false, message: "full" })).toBe("沒有匯出：full");
  });
});
