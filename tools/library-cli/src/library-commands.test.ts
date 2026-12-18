import { describe, expect, it } from "vitest";
import type { AppCall } from "./app-client.ts";
import { readJson } from "./boundaries/app-messages.ts";
import {
  parseLibraryArgs,
  runLibraryCommand,
  type CommandDeps,
} from "./library-commands.ts";

const snapshot = {
  papers: [
    {
      id: "p1",
      csl: {
        title: "Molten salt reactor kinetics",
        author: [{ given: "Ada", family: "Lin" }],
        issued: { "date-parts": [[2021]] },
        abstract: "Delayed neutron precursors drift.",
      },
      doi: "10.1/msr",
      hasPdf: true,
    },
    {
      id: "p2",
      csl: { title: "Tokamak edge plasma", author: [{ literal: "ITER Team" }] },
      hasPdf: false,
    },
    { id: "p3", csl: { title: "Graphite ageing" }, hasPdf: false },
  ],
  collections: [
    { id: "f1", name: "Reactors", paperIds: ["p1"] },
    { id: "f2", name: "Fusion", parentId: "f1", paperIds: ["p2"] },
  ],
  annotations: [],
  claims: [],
};

function deps(
  answers: Record<string, unknown>,
  files: Record<string, string> = {},
): CommandDeps & { readonly sent: { call: string; input: unknown }[] } {
  const sent: { call: string; input: unknown }[] = [];
  return {
    sent,
    call: (call, input): Promise<AppCall> => {
      sent.push({ call, input });
      return Promise.resolve(
        call in answers
          ? { ok: true, value: answers[call] }
          : { ok: false, message: `no ${call}` },
      );
    },
    readText: (path) => {
      const text = files[path];
      return text === undefined
        ? Promise.reject(new Error("ENOENT"))
        : Promise.resolve(text);
    },
  };
}

function ids(text: string): unknown[] {
  const rows = readJson(text);
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.map((row: unknown): unknown => (typeof row === "object" && row !== null ? Reflect.get(row, "id") : undefined));
}

function args(line: string) {
  const parsed = parseLibraryArgs(line.split(" "));
  if (parsed === undefined) {
    throw new Error(`could not parse ${line}`);
  }
  return parsed;
}

describe("library-cli library commands", () => {
  it("parses the commands and refuses unknown flags, missing values and the accept command", () => {
    expect(parseLibraryArgs(["papers", "list", "--unfiled", "--json"])).toEqual(
      {
        command: { kind: "papers-list", unfiled: true },
        json: true,
        dataDir: undefined,
      },
    );
    expect(
      parseLibraryArgs([
        "papers",
        "list",
        "--folder",
        "f1",
        "--data-dir",
        "/tmp/k",
      ]),
    ).toEqual({
      command: { kind: "papers-list", unfiled: false, folderId: "f1" },
      json: false,
      dataDir: "/tmp/k",
    });
    expect(
      parseLibraryArgs(["papers", "search", "molten", "salt"])?.command,
    ).toEqual({ kind: "papers-search", query: "molten salt" });
    expect(
      parseLibraryArgs(["classify", "propose", "s.json", "--allow-new-folders"])
        ?.command,
    ).toEqual({
      kind: "classify-propose",
      file: "s.json",
      allowNewFolders: true,
    });
    expect(parseLibraryArgs(["classify", "accept", "s1"])).toBeUndefined();
    expect(parseLibraryArgs(["papers", "list", "--folder"])).toBeUndefined();
    expect(
      parseLibraryArgs(["papers", "list", "--folder", "f1", "--unfiled"]),
    ).toBeUndefined();
    expect(parseLibraryArgs(["folders", "list", "--tree"])).toBeUndefined();
  });

  it("lists papers with first author, year, DOI and folder paths, and filters by folder or unfiled", async () => {
    const all = await runLibraryCommand(
      args("papers list --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(readJson(all.text)).toEqual([
      {
        id: "p1",
        title: "Molten salt reactor kinetics",
        firstAuthor: "Ada Lin",
        year: 2021,
        doi: "10.1/msr",
        folders: [{ id: "f1", path: "Reactors" }],
      },
      {
        id: "p2",
        title: "Tokamak edge plasma",
        firstAuthor: "ITER Team",
        year: null,
        doi: null,
        folders: [{ id: "f2", path: "Reactors / Fusion" }],
      },
      {
        id: "p3",
        title: "Graphite ageing",
        firstAuthor: null,
        year: null,
        doi: null,
        folders: [],
      },
    ]);
    const unfiled = await runLibraryCommand(
      args("papers list --unfiled --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(ids(unfiled.text)).toEqual(["p3"]);
    const inFusion = await runLibraryCommand(
      args("papers list --folder f2"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(inFusion.text).toContain("Tokamak edge plasma");
    expect(inFusion.text).not.toContain("Molten");
    const missing = await runLibraryCommand(
      args("papers list --folder nope"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(missing.ok).toBe(false);
  });

  it("searches titles, authors, abstracts and DOIs, every word must match", async () => {
    const found = await runLibraryCommand(
      args("papers search neutron 2021 --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(readJson(found.text)).toEqual([]);
    const byAbstract = await runLibraryCommand(
      args("papers search delayed NEUTRON --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(ids(byAbstract.text)).toEqual(["p1"]);
    const byAuthor = await runLibraryCommand(
      args("papers search iter --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(ids(byAuthor.text)).toEqual(["p2"]);
  });

  it("lists folders by path with paper counts", async () => {
    const folders = await runLibraryCommand(
      args("folders list --json"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(readJson(folders.text)).toEqual([
      { id: "f1", path: "Reactors", parentId: null, papers: 1 },
      { id: "f2", path: "Reactors / Fusion", parentId: "f1", papers: 1 },
    ]);
    const human = await runLibraryCommand(
      args("folders list"),
      deps({ "library:list-papers": snapshot }),
    );
    expect(human.text.split("\n")[0]).toMatch(/^id\s+path\s+papers$/u);
  });

  it("sends a proposal file to the app and reports what was stored and skipped", async () => {
    const file = JSON.stringify({
      suggestions: [
        { paperId: "p3", folderId: "f1", reason: "graphite moderators" },
        { paperId: "p1", folderId: "f1", reason: "x" },
      ],
    });
    const fake = deps(
      {
        "classify:propose": {
          ok: true,
          jobId: "j1",
          proposed: [{ id: "s1", paperId: "p3" }],
          skipped: [{ paperId: "p1", reason: "already-in-collection" }],
        },
      },
      { "s.json": file },
    );
    const result = await runLibraryCommand(
      args("classify propose s.json"),
      fake,
    );
    expect(result.ok).toBe(true);
    expect(result.text).toContain("1 suggestion(s) stored as pending");
    expect(result.text).toContain("p1: already-in-collection");
    expect(fake.sent).toEqual([
      {
        call: "classify:propose",
        input: {
          suggestions: [
            { paperId: "p3", folderId: "f1", reason: "graphite moderators" },
            { paperId: "p1", folderId: "f1", reason: "x" },
          ],
          allowNewFolders: false,
        },
      },
    ]);
  });

  it("explains the file format when the proposal file is not usable", async () => {
    const result = await runLibraryCommand(
      args("classify propose bad.json"),
      deps({}, { "bad.json": "[1, 2]" }),
    );
    expect(result.ok).toBe(false);
    expect(result.text).toContain('{"suggestions"');
    expect(
      (await runLibraryCommand(args("classify propose none.json"), deps({})))
        .text,
    ).toContain("Could not read none.json");
  });

  it("lists pending suggestions with the folder they would go to", async () => {
    const pending = [
      {
        id: "s1",
        paperId: "p3",
        paperTitle: "Graphite ageing",
        target: { kind: "existing", folderId: "f1", folderPath: "Reactors" },
        reason: "graphite moderators",
        jobId: "j1",
      },
      {
        id: "s2",
        paperId: "p2",
        paperTitle: "Tokamak edge plasma",
        target: {
          kind: "new",
          name: "Plasma",
          parentId: "f2",
          parentPath: "Reactors / Fusion",
        },
        reason: "edge plasma",
        jobId: "j1",
      },
    ];
    const result = await runLibraryCommand(
      args("classify pending"),
      deps({ "classify:pending": pending }),
    );
    expect(result.text).toContain("Reactors / Fusion / Plasma (new)");
    expect(result.text).toContain("graphite moderators");
    const none = await runLibraryCommand(
      args("classify pending"),
      deps({ "classify:pending": [] }),
    );
    expect(none.text).toBe("No pending folder suggestions.");
  });

  it("passes on the reason when the app cannot be reached", async () => {
    const result = await runLibraryCommand(args("folders list"), deps({}));
    expect(result).toEqual({ ok: false, text: "no library:list-papers" });
  });
});
