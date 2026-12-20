import { addMember, addPaper, editPaperDetails, openLibrary, type Library } from "@kowhai/core";
import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import type { PaperDetailName, PaperDetailsEdit, PaperDetailValues } from "../../shared/paper-details-api";
import { checkForm, clearEditedError, editNote, formFrom, parseAuthors, type DetailsForm } from "./paper-details-form";

const values: PaperDetailValues = {
  title: "Old title",
  authors: [{ family: "Smith", given: "Ann" }, { family: "Lee" }, { literal: "Huldra Team" }],
  year: 2019,
  venue: "Journal of Old Things",
  doi: "10.1000/OLD",
  abstract: null,
};

const none: ReadonlySet<PaperDetailName> = new Set();

function changed(edit: Partial<DetailsForm>): DetailsForm {
  return { ...formFrom(values), ...edit };
}

describe("formFrom", () => {
  it("writes each detail as the text the form shows", () => {
    expect(formFrom(values)).toEqual({
      title: "Old title",
      authors: "Smith, Ann; Lee; Huldra Team",
      year: "2019",
      venue: "Journal of Old Things",
      doi: "10.1000/OLD",
      abstract: "",
    });
  });
});

describe("parseAuthors", () => {
  it("reads 姓, 名 or one whole name per author, split by semicolons", () => {
    expect(parseAuthors("Smith, Ann; Lee ；Huldra Team\n王，小明")).toEqual({
      ok: true,
      value: [{ family: "Smith", given: "Ann" }, { literal: "Lee" }, { literal: "Huldra Team" }, { family: "王", given: "小明" }],
    });
    expect(parseAuthors("Lee,")).toEqual({ ok: true, value: [{ family: "Lee" }] });
    expect(parseAuthors(", Ann")).toEqual({ ok: false, error: "逗號前要寫姓" });
  });
});

describe("checkForm", () => {
  it("sends only the details that changed", () => {
    expect(checkForm(formFrom(values), formFrom(values), none)).toEqual({ ok: true, edit: {} });
    expect(checkForm(formFrom(values), changed({ title: " New title ", year: "2024", abstract: "Short." }), none)).toEqual({
      ok: true,
      edit: { title: "New title", year: 2024, abstract: "Short." },
    });
    expect(checkForm(formFrom(values), changed({ authors: "Lee, Bo; Huldra Team" }), none)).toEqual({
      ok: true,
      edit: { authors: [{ family: "Lee", given: "Bo" }, { literal: "Huldra Team" }] },
    });
  });

  it("keeps the imported value when a field nobody edited is cleared", () => {
    expect(checkForm(formFrom(values), changed({ title: "", venue: "  ", doi: "" }), none)).toEqual({ ok: true, edit: {} });
  });

  it("does not yet clear a detail someone edited", () => {
    expect(checkForm(formFrom(values), changed({ venue: "" }), new Set<PaperDetailName>(["venue"]))).toEqual({ ok: false, errors: { venue: clearEditedError } });
  });

  it("says which field is wrong and why", () => {
    expect(checkForm(formFrom(values), changed({ year: "2024.5", doi: "not a doi", title: "x".repeat(1001) }), none)).toEqual({
      ok: false,
      errors: { year: "年份要是 1 到 9999 的整數", doi: "DOI 要像 10.1234/abcd 這樣", title: "標題最多 1000 個字" },
    });
    expect(checkForm(formFrom(values), changed({ year: "0" }), none)).toMatchObject({ ok: false });
    expect(checkForm(formFrom(values), changed({ authors: "x".repeat(201) }), none)).toEqual({ ok: false, errors: { authors: "每位作者最多 200 個字" } });
  });

  it("accepts what core accepts and refuses what core refuses", () => {
    let next = 0;
    const library: Library = openLibrary(new Y.Doc(), { now: () => "2026-12-20T00:00:00.000Z", newId: () => `id-${String((next += 1))}` });
    const member = addMember(library, { name: "Ezard", color: "#F2B705" });
    if (!member.ok) {
      throw new Error(member.message);
    }
    const paper = addPaper(library, member.value.id, { csl: { type: "article-journal", title: "Old title" } });
    if (!paper.ok) {
      throw new Error(paper.message);
    }
    const many = Array.from({ length: 1001 }, (_, index) => `A${String(index)}`);
    const tries: readonly (readonly [Partial<DetailsForm>, PaperDetailsEdit])[] = [
      [{ title: "New" }, { title: "New" }],
      [{ title: "x".repeat(1000) }, { title: "x".repeat(1000) }],
      [{ title: "x".repeat(1001) }, { title: "x".repeat(1001) }],
      [{ year: "1" }, { year: 1 }],
      [{ year: "9999" }, { year: 9999 }],
      [{ year: "0" }, { year: 0 }],
      [{ year: "12345" }, { year: 12345 }],
      [{ venue: "v".repeat(500) }, { venue: "v".repeat(500) }],
      [{ venue: "v".repeat(501) }, { venue: "v".repeat(501) }],
      [{ doi: "10.1234/abc" }, { doi: "10.1234/abc" }],
      [{ doi: "10.12/abc" }, { doi: "10.12/abc" }],
      [{ doi: "10.1234/a b" }, { doi: "10.1234/a b" }],
      [{ abstract: "a".repeat(20_000) }, { abstract: "a".repeat(20_000) }],
      [{ abstract: "a".repeat(20_001) }, { abstract: "a".repeat(20_001) }],
      [{ authors: "Lee, Bo; Team" }, { authors: [{ family: "Lee", given: "Bo" }, { literal: "Team" }] }],
      [{ authors: `${"x".repeat(200)}, ${"y".repeat(200)}` }, { authors: [{ family: "x".repeat(200), given: "y".repeat(200) }] }],
      [{ authors: `Lee, ${"y".repeat(201)}` }, { authors: [{ family: "Lee", given: "y".repeat(201) }] }],
      [{ authors: "z".repeat(201) }, { authors: [{ literal: "z".repeat(201) }] }],
      [{ authors: many.slice(0, 1000).join("; ") }, { authors: many.slice(0, 1000).map((literal) => ({ literal })) }],
      [{ authors: many.join("; ") }, { authors: many.map((literal) => ({ literal })) }],
    ];
    for (const [form, edit] of tries) {
      const checked = checkForm(formFrom(values), changed(form), none);
      const accepted = editPaperDetails(library, member.value.id, paper.value.id, edit).ok;
      expect({ form: Object.keys(form), accepted: checked.ok }).toEqual({ form: Object.keys(form), accepted });
      if (checked.ok) {
        expect(checked.edit).toEqual(edit);
      }
    }
  });
});

describe("editNote", () => {
  it("says who changed a detail and when", () => {
    expect(editNote({ by: "Ezard", at: "2026-12-20T08:05:00.000Z" })).toMatch(/^Ezard 在 2026\/12\/2\d \d{2}:05 改過$/u);
    expect(editNote({ by: "Ezard", at: "soon" })).toBe("Ezard 改過");
  });
});
