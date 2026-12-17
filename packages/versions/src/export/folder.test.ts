import {
  addAnnotation,
  addMember,
  addPaper,
  finishJob,
  paperNote,
  proposeClaims,
  rejectClaim,
  setPaperFile,
  startJob,
  verifyClaim,
  type Annotation,
  type Library,
  type Member,
} from "@kowhai/core";
import { describe, expect, it } from "vitest";
import { parse } from "yaml";
import { parseJsonText } from "../boundaries/parse-text";
import { testLibrary, value, writeNote } from "../testing/library";
import { checkExportFolder } from "./check";
import { exportLibrary } from "./folder";
import { annotationsFileSchema, manifestSchema } from "./format";

const quote = { exact: "the twin tracks the core", prefix: "", suffix: "" };
const sha = "a".repeat(64);

function seeded(): {
  library: Library;
  ezard: Member;
  mia: Member;
  paperId: string;
} {
  const library = testLibrary();
  const ezard = value(addMember(library, { name: "Ezard", color: "#F2B705" }));
  const mia = value(addMember(library, { name: "Mia", color: "#1F3B2D" }));
  const paper = value(
    addPaper(library, ezard.id, {
      csl: {
        type: "article-journal",
        title: "Digital twins for nuclear reactors",
        author: [{ family: "Shih", given: "Ezard" }],
        issued: { "date-parts": [[2024]] },
      },
      doi: "10.1016/j.anucene.2024.110000",
    }),
  );
  value(setPaperFile(library, paper.id, { sha256: sha, pageCount: 12 }));
  value(
    addPaper(library, mia.id, {
      csl: { type: "article", title: "Attention is all you need" },
      arxivId: "1706.03762",
    }),
  );
  const rect: [number, number, number, number] = [1, 2, 3, 4];
  const kind: Annotation["kind"] = "highlight";
  const base = {
    paperId: paper.id,
    kind,
    page: 2,
    rects: [rect],
    quote,
    color: "#F2B705",
    comment: "key point",
  };
  value(addAnnotation(library, ezard.id, { ...base, visibility: "team" }));
  value(
    addAnnotation(library, ezard.id, {
      ...base,
      visibility: "private",
      comment: "my own",
    }),
  );
  value(
    addAnnotation(library, mia.id, {
      ...base,
      visibility: "private",
      comment: "mia only",
    }),
  );
  value(
    addAnnotation(library, mia.id, {
      ...base,
      visibility: "team",
      comment: "mia shared",
    }),
  );
  const job = value(
    startJob(library, ezard.id, {
      kind: "extract-claims",
      paperIds: [paper.id],
    }),
  );
  const claims = value(
    proposeClaims(library, {
      jobId: job.id,
      paperId: paper.id,
      claims: [
        { text: "Verified claim", page: 2, quote },
        { text: "Rejected claim", page: 2, quote },
        { text: "Pending claim", page: 2, quote },
      ],
    }),
  );
  value(finishJob(library, job.id, { outcome: "succeeded" }));
  const [first, second] = claims;
  if (first === undefined || second === undefined) {
    throw new Error("expected three claims");
  }
  value(verifyClaim(library, first, ezard));
  value(rejectClaim(library, second, ezard, "not in the paper"));
  const note = paperNote(library, paper.id);
  if (note === undefined) {
    throw new Error("expected a note");
  }
  writeNote(note, [
    { name: "paragraph", text: "Read again before the review." },
  ]);
  return { library, ezard, mia, paperId: paper.id };
}

describe("exporting the library to a folder", () => {
  it("writes the top-level files and a folder for every paper", () => {
    const { library, ezard } = seeded();
    const files = exportLibrary(library, { viewerId: ezard.id });
    expect([...files.keys()]).toEqual([
      "README.md",
      "kowhai-export.json",
      "library.bib",
      "library.json",
      "members.json",
      "papers/attention/metadata.json",
      "papers/shih2024digital/annotations/ezard.yaml",
      "papers/shih2024digital/annotations/mia.yaml",
      "papers/shih2024digital/claims.yaml",
      "papers/shih2024digital/metadata.json",
      "papers/shih2024digital/notes.md",
      "papers/shih2024digital/pdf.json",
    ]);
    expect(checkExportFolder(files)).toEqual({ ok: true });
  });

  it("includes only verified claims and only the annotations the viewer may see", () => {
    const { library, ezard } = seeded();
    const files = exportLibrary(library, { viewerId: ezard.id });
    const claims: unknown = parse(
      files.get("papers/shih2024digital/claims.yaml") ?? "",
    );
    expect(claims).toMatchObject([
      { text: "Verified claim", verifiedBy: ezard.id },
    ]);
    expect(files.get("papers/shih2024digital/claims.yaml")).not.toContain(
      "Pending claim",
    );
    expect(files.get("papers/shih2024digital/claims.yaml")).not.toContain(
      "Rejected claim",
    );
    const mine: unknown = parse(
      files.get("papers/shih2024digital/annotations/ezard.yaml") ?? "",
    );
    expect(mine).toMatchObject([
      { comment: "key point", visibility: "team" },
      { comment: "my own", visibility: "private" },
    ]);
    expect(files.get("papers/shih2024digital/annotations/mia.yaml")).toContain(
      "mia shared",
    );
    expect(
      files.get("papers/shih2024digital/annotations/mia.yaml"),
    ).not.toContain("mia only");
  });

  it("writes the citation in CSL JSON and BibTeX with the same keys", () => {
    const { library, ezard } = seeded();
    const files = exportLibrary(library, { viewerId: ezard.id });
    expect(files.get("library.bib")).toContain("@article{shih2024digital,");
    expect(files.get("library.bib")).toContain("@misc{attention,");
    expect(files.get("library.json")).toContain('"id": "shih2024digital"');
    expect(files.get("library.json")).toContain(
      '"DOI": "10.1016/j.anucene.2024.110000"',
    );
    expect(files.get("papers/shih2024digital/notes.md")).toBe(
      "Read again before the review.\n",
    );
    expect(files.get("papers/shih2024digital/pdf.json")).toBe(
      `{\n  "sha256": "${sha}",\n  "pageCount": 12\n}\n`,
    );
  });

  it("writes the same bytes for the same library", () => {
    const { library, ezard } = seeded();
    expect(exportLibrary(library, { viewerId: ezard.id })).toEqual(
      exportLibrary(library, { viewerId: ezard.id }),
    );
  });

  it("exports text boxes, image areas and ink strokes with their shapes", () => {
    const { library, ezard, paperId } = seeded();
    const rect: [number, number, number, number] = [1, 2, 9, 9];
    const at = { paperId, page: 0, rects: [rect], color: "#2EA8E5" };
    value(addAnnotation(library, ezard.id, { ...at, kind: "text", fontSize: 18, rotation: 90, comment: "boxed words" }));
    value(addAnnotation(library, ezard.id, { ...at, kind: "image" }));
    value(addAnnotation(library, ezard.id, { ...at, kind: "ink", ink: { width: 2, paths: [[1, 2, 8, 8]] } }));
    const files = exportLibrary(library, { viewerId: ezard.id });
    const mine: unknown = parse(files.get("papers/shih2024digital/annotations/ezard.yaml") ?? "");
    expect(mine).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ kind: "text", fontSize: 18, rotation: 90, comment: "boxed words" }),
        expect.objectContaining({ kind: "image", rects: [rect] }),
        expect.objectContaining({ kind: "ink", ink: { width: 2, paths: [[1, 2, 8, 8]] } }),
      ]),
    );
    expect(checkExportFolder(files)).toEqual({ ok: true });
  });

  it("the export check refuses an ink stroke with an odd number of coordinates", () => {
    const entry = {
      id: "a1",
      kind: "ink",
      page: 0,
      rects: [[1, 2, 9, 9]],
      color: "#2EA8E5",
      comment: "",
      visibility: "team",
      createdAt: "2026-12-17T00:00:00.000Z",
      updatedAt: "2026-12-17T00:00:00.000Z",
      replies: [],
    };
    const sample = { ...entry, ink: { width: 2, paths: [[1, 2, 8, 8]] } };
    expect(annotationsFileSchema.safeParse([sample]).error?.issues).toBeUndefined();
    expect(annotationsFileSchema.safeParse([{ ...entry, ink: { width: 2, paths: [[1, 2, 8]] } }]).success).toBe(false);
  });

  it("exports an empty library that still passes the check", () => {
    const files = exportLibrary(testLibrary(), { viewerId: "nobody" });
    expect(checkExportFolder(files)).toEqual({ ok: true });
  });
});

describe("folder names", () => {
  it("names member folders after the member, and uses the id when the name has no Latin letters", () => {
    const library = testLibrary();
    const ezard = value(
      addMember(library, { name: "Ezard Shih", color: "#F2B705" }),
    );
    const twin = value(
      addMember(library, { name: "ezard shih", color: "#F2B705" }),
    );
    const mei = value(addMember(library, { name: "梅", color: "#1F3B2D" }));
    const files = exportLibrary(library, { viewerId: ezard.id });
    const manifest = parseJsonText(
      manifestSchema,
      files.get("kowhai-export.json") ?? "",
    );
    expect(manifest).toMatchObject({
      ok: true,
      value: {
        members: [
          { id: ezard.id, folder: "ezard-shih" },
          { id: twin.id, folder: "ezard-shih-2" },
          { id: mei.id, folder: mei.id },
        ],
      },
    });
    expect(checkExportFolder(files)).toEqual({ ok: true });
  });
});

describe("checking an exported folder", () => {
  function broken(
    change: (files: Map<string, string>) => void,
  ): readonly string[] {
    const { library, ezard } = seeded();
    const files = new Map(exportLibrary(library, { viewerId: ezard.id }));
    change(files);
    const result = checkExportFolder(files);
    return result.ok ? [] : result.problems;
  }

  it("finds a missing metadata file", () => {
    expect(
      broken((files) => files.delete("papers/shih2024digital/metadata.json")),
    ).toEqual(["papers/shih2024digital/metadata.json is missing"]);
  });

  it("finds a stray file and a stray folder", () => {
    expect(
      broken((files) => files.set("papers/shih2024digital/extra.txt", "x")),
    ).toEqual(["papers/shih2024digital/extra.txt is not part of the format"]);
    expect(
      broken((files) => files.set("papers/zz/metadata.json", "{}")),
    ).toEqual(["papers/zz/metadata.json is not part of the format"]);
  });

  it("finds a BibTeX file that lost an entry or a brace", () => {
    expect(
      broken((files) =>
        files.set(
          "library.bib",
          (files.get("library.bib") ?? "").replace(/@misc[\s\S]*$/, ""),
        ),
      ),
    ).toEqual(["library.bib: its entries are not the papers' citation keys"]);
    expect(
      broken((files) =>
        files.set("library.bib", `${files.get("library.bib") ?? ""}}`),
      ),
    ).toEqual(["library.bib: braces do not balance"]);
  });

  it("finds claims and annotations that do not read", () => {
    expect(
      broken((files) =>
        files.set("papers/shih2024digital/claims.yaml", "- text: no id\n"),
      )[0],
    ).toMatch(/^papers\/shih2024digital\/claims.yaml: /);
    expect(
      broken((files) =>
        files.set(
          "papers/shih2024digital/annotations/nobody.yaml",
          files.get("papers/shih2024digital/annotations/ezard.yaml") ?? "",
        ),
      ),
    ).toEqual([
      "papers/shih2024digital/annotations/nobody.yaml: no member with folder nobody",
    ]);
  });

  it("finds a manifest that is not the format", () => {
    expect(
      broken((files) =>
        files.set("kowhai-export.json", '{"format":"other"}'),
      )[0],
    ).toMatch(/^kowhai-export.json: /);
  });
});
