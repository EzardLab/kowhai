import * as Y from "yjs";
import type { UndoNews, UndoNewsKind, UndoRun, UndoState } from "../shared/undo";

export type StepPlan =
  | { readonly kind: "edit"; readonly label: string; readonly group?: string; readonly join?: string; readonly whileNewPapersUntouched?: boolean }
  | { readonly kind: "import"; readonly batch?: string };

export interface UndoHistoryDeps {
  readonly now: () => number;
  readonly later: (ms: number, run: () => void) => () => void;
  readonly removeFile: (sha256: string, savedAs: number) => Promise<void>;
  readonly importWindowMs?: number;
}

type StackItem = Y.UndoManager["undoStack"][number];

export const importWindowMs = 10_000;

const untracked = new Set(["members"]);

const notFootprint = new Set(["members", "jobs", "paperCandidates", "papers"]);

function json(value: unknown): string {
  return value === undefined ? "" : JSON.stringify(value instanceof Y.AbstractType ? value.toJSON() : value);
}

export function paperFootprint(doc: Y.Doc, paperId: string): string {
  const note = `note:${paperId}`;
  const parts = [`paper=${json(doc.getMap("papers").get(paperId))}`];
  for (const [name, type] of doc.share) {
    if (name === note) {
      parts.push(`${name}=${json(doc.getXmlFragment(name).toJSON())}`);
    } else if (!notFootprint.has(name) && !name.startsWith("note:")) {
      const map = type instanceof Y.Map || type.constructor === Y.AbstractType ? doc.getMap(name) : undefined;
      for (const [key, entry] of map ?? []) {
        const text = json(entry);
        if (key.includes(paperId) || text.includes(paperId)) {
          parts.push(`${name}/${key}=${text}`);
        }
      }
    }
  }
  return parts.sort().join("\n");
}

export function importLabel(papers: number): string {
  return papers > 0 ? `匯入 ${String(papers)} 篇論文` : "匯入 PDF";
}

class Step {
  readonly files = new Map<string, number>();
  readonly newPapers = new Map<string, string>();
  item: StackItem | undefined;
  running = 0;
  papers = 0;
  endsAt: number | undefined;
  finishedAt: number | undefined;
  undoneInTime = false;

  constructor(
    readonly id: number,
    readonly kind: StepPlan["kind"],
    readonly group: string | undefined,
    readonly named: string,
    readonly guardsNewPapers: boolean,
  ) {}

  get label(): string {
    return this.kind === "import" ? importLabel(this.papers) : this.named;
  }
}

export class PersonWrite {
  readonly #saved: (sha256: string, savedAs: number) => void;

  constructor(saved: (sha256: string, savedAs: number) => void) {
    this.#saved = saved;
  }

  savedNewFile(sha256: string, savedAs: number): void {
    this.#saved(sha256, savedAs);
  }
}

function planGroup(plan: StepPlan): string | undefined {
  return plan.kind === "import" ? plan.batch : plan.group;
}

function planJoin(plan: StepPlan): string | undefined {
  return plan.kind === "import" ? plan.batch : plan.join;
}

export class UndoHistory {
  readonly #doc: Y.Doc;
  readonly #deps: UndoHistoryDeps;
  readonly #windowMs: number;
  readonly #manager: Y.UndoManager;
  readonly #steps = new WeakMap<PersonWrite, Step>();
  readonly #stepOf = new WeakMap<StackItem, Step>();
  readonly #holdingFiles = new Set<Step>();
  readonly #listeners = new Set<(state: UndoState) => void>();
  readonly #timers = new Set<() => void>();
  #latest: Step | undefined;
  #news: UndoNews | null = null;
  #serial = 0;
  #stepSerial = 0;
  #poppedParts: readonly string[] = [];
  #removing: Promise<void> = Promise.resolve();

  constructor(doc: Y.Doc, deps: UndoHistoryDeps) {
    this.#doc = doc;
    this.#deps = deps;
    this.#windowMs = deps.importWindowMs ?? importWindowMs;
    doc.on("afterTransaction", this.#widenScope);
    this.#manager = new Y.UndoManager([], { doc, captureTimeout: 0, trackedOrigins: new Set([PersonWrite]) });
    this.#manager.on("stack-item-added", this.#added);
    this.#manager.on("stack-item-popped", this.#popped);
  }

  get state(): UndoState {
    this.#dropExpired();
    const undo = this.#next(this.#manager.undoStack);
    const redo = this.#next(this.#manager.redoStack);
    return {
      undo: this.#offered(undo),
      redo: this.#offered(redo),
      undoStep: undo?.running === 0 ? undo.id : null,
      redoStep: redo?.running === 0 ? redo.id : null,
      news: this.#news,
    };
  }

  onChange(listener: (state: UndoState) => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }

  async record<T>(plan: StepPlan, write: (origin: PersonWrite) => T | Promise<T>, papersAdded?: (output: T) => number): Promise<T> {
    const step = this.#stepFor(plan);
    const origin = new PersonWrite((sha256, savedAs) => {
      step.files.set(sha256, savedAs);
      this.#holdingFiles.add(step);
    });
    this.#steps.set(origin, step);
    const papersBefore = step.guardsNewPapers ? new Set(this.#doc.getMap("papers").keys()) : undefined;
    step.running += 1;
    try {
      const output = await write(origin);
      step.papers += papersAdded?.(output) ?? 0;
      return output;
    } finally {
      step.running -= 1;
      if (papersBefore !== undefined) {
        this.#noteNewPapers(step, papersBefore);
      }
      this.#finish(step);
    }
  }

  undo(expected?: number): UndoRun {
    return this.#run("undone", expected);
  }

  redo(expected?: number): UndoRun {
    return this.#run("redone", expected);
  }

  clear(): void {
    this.#manager.clear();
    this.#latest = undefined;
    this.#sweepFiles(false);
    this.#emit();
  }

  async close(): Promise<void> {
    for (const stop of this.#timers) {
      stop();
    }
    this.#timers.clear();
    this.#manager.clear();
    this.#latest = undefined;
    this.#sweepFiles(true);
    this.#manager.destroy();
    this.#doc.off("afterTransaction", this.#widenScope);
    this.#listeners.clear();
    await this.#removing;
  }

  async filesRemoved(): Promise<void> {
    await this.#removing;
  }

  #stepFor(plan: StepPlan): Step {
    const join = planJoin(plan);
    const latest = this.#latest;
    if (join !== undefined && latest !== undefined && latest.group === join && (latest.running > 0 || this.#inUndoStack(latest))) {
      return latest;
    }
    this.#stepSerial += 1;
    const step = new Step(this.#stepSerial, plan.kind, planGroup(plan), plan.kind === "edit" ? plan.label : "", plan.kind === "edit" && plan.whileNewPapersUntouched === true);
    this.#latest = step;
    return step;
  }

  #noteNewPapers(step: Step, before: ReadonlySet<string>): void {
    const added = [...this.#doc.getMap("papers").keys()].filter((paperId) => !before.has(paperId));
    for (const paperId of new Set([...step.newPapers.keys(), ...added])) {
      step.newPapers.set(paperId, paperFootprint(this.#doc, paperId));
    }
  }

  #touched(step: Step): boolean {
    return [...step.newPapers].some(([paperId, footprint]) => paperFootprint(this.#doc, paperId) !== footprint);
  }

  #run(kind: "undone" | "redone", expected: number | undefined): UndoRun {
    this.#dropExpired();
    const undoing = kind === "undone";
    const skipped = undoing ? this.#dropTouched() : [];
    const stack = undoing ? this.#manager.undoStack : this.#manager.redoStack;
    const next = this.#next(stack);
    if (next === undefined || next.running > 0 || (expected !== undefined && next.id !== expected)) {
      if (skipped.length > 0) {
        this.#tell("skipped", skipped[0] ?? "", [], 0, skipped);
        this.#emit();
      }
      return { ...this.state, ran: false };
    }
    const blockedBelow = stack.findLastIndex((item) => {
      const step = this.#stepOf.get(item);
      return step !== undefined && step !== next && (step.running > 0 || (undoing && this.#touched(step)));
    });
    const ownOnly = expected === undefined || next.item === undefined ? -1 : stack.indexOf(next.item) - 1;
    const blocked = Math.max(blockedBelow, ownOnly);
    const below = stack.slice(0, blocked + 1);
    const setStack = (items: StackItem[]): void => {
      if (undoing) {
        this.#manager.undoStack = items;
      } else {
        this.#manager.redoStack = items;
      }
    };
    setStack(stack.slice(blocked + 1));
    let done: Step | undefined;
    try {
      done = this.#apply(kind, () => (undoing ? this.#manager.undo() : this.#manager.redo()), skipped);
    } finally {
      setStack([...below, ...(undoing ? this.#manager.undoStack : this.#manager.redoStack)]);
    }
    this.#sweepFiles(true);
    this.#emit();
    return { ...this.state, ran: done !== undefined };
  }

  #dropTouched(): string[] {
    const skipped: string[] = [];
    const stack = this.#manager.undoStack;
    for (;;) {
      const step = this.#top(stack);
      if (step === undefined || step.running > 0 || !this.#touched(step)) {
        return skipped;
      }
      stack.pop();
      skipped.push(step.label);
    }
  }

  #finish(step: Step): void {
    if (step.running === 0) {
      step.finishedAt = this.#deps.now();
    }
    if (step.kind === "import" && step.running === 0) {
      step.endsAt = this.#deps.now() + this.#windowMs;
      const stop = this.#deps.later(this.#windowMs, () => {
        this.#timers.delete(stop);
        if (this.#dropExpired()) {
          this.#emit();
        }
      });
      this.#timers.add(stop);
    }
    if (step.item !== undefined && this.#inUndoStack(step)) {
      this.#tell("done", step.label, [], step.id, []);
    }
    this.#sweepFiles(true);
    this.#emit();
  }

  #apply(kind: UndoNewsKind, run: () => StackItem | null, skipped: readonly string[]): Step | undefined {
    this.#poppedParts = [];
    const done = run();
    const step = done === null ? undefined : this.#stepOf.get(done);
    if (step !== undefined) {
      this.#tell(kind, step.label, this.#poppedParts, step.id, skipped);
    } else if (skipped.length > 0) {
      this.#tell("skipped", skipped[0] ?? "", [], 0, skipped);
    }
    return step;
  }

  #tell(kind: UndoNewsKind, label: string, parts: readonly string[], step: number, skipped: readonly string[]): void {
    this.#serial += 1;
    this.#news = { serial: this.#serial, kind, label, parts, step, skipped };
  }

  #next(stack: readonly StackItem[]): Step | undefined {
    for (let index = stack.length - 1; index >= 0; index -= 1) {
      const item = stack[index];
      const step = item === undefined ? undefined : this.#stepOf.get(item);
      if (step === undefined) {
        return undefined;
      }
      if (step.running > 0 || stack !== this.#manager.undoStack || !this.#touched(step)) {
        return step;
      }
    }
    return undefined;
  }

  #offered(step: Step | undefined): string | null {
    return step === undefined || step.running > 0 ? null : step.label;
  }

  #top(stack: readonly StackItem[]): Step | undefined {
    const item = stack.at(-1);
    return item === undefined ? undefined : this.#stepOf.get(item);
  }

  #inUndoStack(step: Step): boolean {
    return step.item !== undefined && this.#manager.undoStack.includes(step.item);
  }

  #expired(item: StackItem, now: number): boolean {
    const step = this.#stepOf.get(item);
    return step !== undefined && step.kind === "import" && step.running === 0 && step.endsAt !== undefined && step.endsAt <= now;
  }

  #dropExpired(): boolean {
    const now = this.#deps.now();
    const undoStack = this.#manager.undoStack.filter((item) => !this.#expired(item, now));
    const redoStack = this.#manager.redoStack.filter((item) => !this.#expired(item, now));
    const dropped = undoStack.length !== this.#manager.undoStack.length || redoStack.length !== this.#manager.redoStack.length;
    if (dropped) {
      this.#manager.undoStack = undoStack;
      this.#manager.redoStack = redoStack;
      this.#sweepFiles(true);
    }
    return dropped;
  }

  #sweepFiles(removeUndone: boolean): void {
    const kept = new Set([...this.#manager.undoStack, ...this.#manager.redoStack].map((item) => this.#stepOf.get(item)));
    for (const step of this.#holdingFiles) {
      if (step.running > 0 || kept.has(step)) {
        continue;
      }
      this.#holdingFiles.delete(step);
      const files = removeUndone && step.undoneInTime ? [...step.files] : [];
      step.files.clear();
      for (const [sha256, savedAs] of files) {
        this.#removing = this.#removing
          .then(() => this.#deps.removeFile(sha256, savedAs))
          .catch((error: unknown) => {
            console.error("Failed to remove the PDF of an undone step", error);
          });
      }
    }
  }

  #emit(): void {
    const state = this.state;
    for (const listener of this.#listeners) {
      listener(state);
    }
  }

  readonly #widenScope = (transaction: Y.Transaction): void => {
    if (!(transaction.origin instanceof PersonWrite)) {
      return;
    }
    for (const [name, type] of this.#doc.share) {
      if (!untracked.has(name) && transaction.changedParentTypes.has(type)) {
        this.#manager.addToScope(type);
      }
    }
  };

  readonly #added = (event: { readonly stackItem: StackItem; readonly origin: unknown; readonly type: "undo" | "redo" }): void => {
    if (event.type !== "undo" || !(event.origin instanceof PersonWrite)) {
      return;
    }
    const step = this.#steps.get(event.origin);
    if (step === undefined) {
      return;
    }
    const stack = this.#manager.undoStack;
    const earlier = step.item;
    if (earlier !== undefined && earlier !== event.stackItem && stack.includes(earlier) && stack.at(-1) === event.stackItem) {
      earlier.insertions = Y.mergeDeleteSets([earlier.insertions, event.stackItem.insertions]);
      earlier.deletions = Y.mergeDeleteSets([earlier.deletions, event.stackItem.deletions]);
      stack.pop();
      return;
    }
    step.item = event.stackItem;
    this.#stepOf.set(event.stackItem, step);
  };

  readonly #popped = (event: { readonly stackItem: StackItem; readonly type: "undo" | "redo"; readonly changedParentTypes: ReadonlyMap<unknown, unknown> }): void => {
    this.#poppedParts = [...this.#doc.share].filter(([, type]) => event.changedParentTypes.has(type)).map(([name]) => name).sort();
    const step = this.#stepOf.get(event.stackItem);
    if (step !== undefined) {
      step.undoneInTime = event.type === "undo" && step.finishedAt !== undefined && this.#deps.now() <= step.finishedAt + this.#windowMs;
    }
    const other = event.type === "undo" ? this.#manager.redoStack : this.#manager.undoStack;
    const moved = other.at(-1);
    if (step === undefined || moved === undefined) {
      return;
    }
    step.item = moved;
    this.#stepOf.set(moved, step);
  };
}
