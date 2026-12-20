import * as Y from "yjs";
import { requireMember } from "./members";
import { requirePaper } from "./papers";
import { comparisonFieldsSchema, comparisonQuestionTextSchema, storedComparisonQuestionSchema } from "./schemas";
import { byTimeThenId, check, collectedPaperIds, collectedPaperKey, collection, entry, fail, insertEntry, ok, transact, type Library } from "./store";
import type { Comparison, ComparisonQuestion, Result } from "./types";

const questionPrefix = "question:";

function questionKey(questionId: string): string {
  return `${questionPrefix}${questionId}`;
}

interface Ordered {
  readonly id: string;
  readonly order: number;
}

function byOrderThenId(a: Ordered, b: Ordered): number {
  if (a.order !== b.order) {
    return a.order - b.order;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function rows(library: Library, stored: Y.Map<unknown>): Ordered[] {
  return collectedPaperIds(stored)
    .filter((paperId) => entry(library, "papers", paperId) !== undefined)
    .map((paperId) => {
      const order = stored.get(collectedPaperKey(paperId));
      return { id: paperId, order: typeof order === "number" ? order : 0 };
    })
    .sort(byOrderThenId);
}

function questions(stored: Y.Map<unknown>): (ComparisonQuestion & Ordered)[] {
  const found: (ComparisonQuestion & Ordered)[] = [];
  for (const [key, raw] of stored.entries()) {
    if (!key.startsWith(questionPrefix)) {
      continue;
    }
    const parsed = storedComparisonQuestionSchema.safeParse(raw);
    if (parsed.success) {
      found.push({ ...parsed.data, id: key.slice(questionPrefix.length) });
    }
  }
  return found.sort(byOrderThenId);
}

function nextOrder(items: readonly Ordered[]): number {
  return items.reduce((highest, item) => Math.max(highest, item.order + 1), 0);
}

export function getComparison(library: Library, id: string): Comparison | undefined {
  const stored = entry(library, "comparisons", id);
  const fields = comparisonFieldsSchema.safeParse(stored?.toJSON());
  if (stored === undefined || !fields.success) {
    return undefined;
  }
  return {
    ...fields.data,
    paperIds: rows(library, stored).map((row) => row.id),
    questions: questions(stored).map(({ id, text, addedBy, addedAt }) => ({ id, text, addedBy, addedAt })),
  };
}

export function listComparisons(library: Library): Comparison[] {
  return [...collection(library, "comparisons").keys()]
    .map((id) => getComparison(library, id))
    .filter((found) => found !== undefined)
    .sort(byTimeThenId((found) => found.createdAt));
}

export function requireComparison(library: Library, id: string): Result<Comparison> {
  const found = getComparison(library, id);
  return found === undefined ? fail("comparison-not-found", `No comparison ${id}`) : ok(found);
}

function checkPapers(library: Library, paperIds: readonly string[]): Result<readonly string[]> {
  for (const paperId of paperIds) {
    const paper = requirePaper(library, paperId);
    if (!paper.ok) {
      return paper;
    }
  }
  return ok(paperIds);
}

function checkQuestions(texts: readonly string[]): Result<string[]> {
  const checked: string[] = [];
  for (const text of texts) {
    const one = check(comparisonQuestionTextSchema, text);
    if (!one.ok) {
      return one;
    }
    checked.push(one.value);
  }
  return ok(checked);
}

function putPapers(library: Library, stored: Y.Map<unknown>, paperIds: readonly string[]): void {
  let order = nextOrder(rows(library, stored));
  for (const key of paperIds.map(collectedPaperKey)) {
    if (!stored.has(key)) {
      stored.set(key, order);
      order += 1;
    }
  }
}

function putQuestions(library: Library, stored: Y.Map<unknown>, by: string, texts: readonly string[]): ComparisonQuestion[] {
  let order = nextOrder(questions(stored));
  const addedAt = library.now();
  const added: ComparisonQuestion[] = [];
  for (const text of texts) {
    const id = library.newId();
    stored.set(questionKey(id), { text, addedBy: by, addedAt, order });
    added.push({ id, text, addedBy: by, addedAt });
    order += 1;
  }
  return added;
}

export interface NewComparison {
  readonly name: string;
  readonly paperIds?: readonly string[];
  readonly questions?: readonly string[];
}

export function createComparison(library: Library, by: string, input: NewComparison): Result<Comparison> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const papers = checkPapers(library, input.paperIds ?? []);
  if (!papers.ok) {
    return papers;
  }
  const texts = checkQuestions(input.questions ?? []);
  if (!texts.ok) {
    return texts;
  }
  const checked = check(comparisonFieldsSchema, { id: library.newId(), name: input.name, createdBy: by, createdAt: library.now() });
  if (!checked.ok) {
    return checked;
  }
  const fields = checked.value;
  transact(library, () => {
    insertEntry(library, "comparisons", fields.id, fields);
    const stored = entry(library, "comparisons", fields.id);
    if (stored !== undefined) {
      putPapers(library, stored, papers.value);
      putQuestions(library, stored, by, texts.value);
    }
  });
  return requireComparison(library, fields.id);
}

function change(library: Library, id: string, apply: (stored: Y.Map<unknown>) => void): Result<Comparison> {
  const stored = entry(library, "comparisons", id);
  if (stored === undefined || getComparison(library, id) === undefined) {
    return fail("comparison-not-found", `No comparison ${id}`);
  }
  transact(library, () => {
    apply(stored);
  });
  return requireComparison(library, id);
}

export function renameComparison(library: Library, id: string, name: string): Result<Comparison> {
  const current = requireComparison(library, id);
  if (!current.ok) {
    return current;
  }
  const checked = check(comparisonFieldsSchema.shape.name, name);
  if (!checked.ok) {
    return checked;
  }
  if (checked.value === current.value.name) {
    return current;
  }
  return change(library, id, (stored) => {
    stored.set("name", checked.value);
  });
}

function hasPaper(cell: Y.Map<unknown>, paperIds: readonly string[]): boolean {
  const paperId = cell.get("paperId");
  return typeof paperId === "string" && paperIds.includes(paperId);
}

function removeCells(library: Library, matches: (cell: Y.Map<unknown>) => boolean): void {
  const cells = collection(library, "comparisonCells");
  for (const [key, value] of cells.entries()) {
    if (value instanceof Y.Map && matches(value)) {
      cells.delete(key);
    }
  }
}

export function removeComparison(library: Library, id: string): Result<Comparison> {
  const current = requireComparison(library, id);
  if (current.ok) {
    transact(library, () => {
      collection(library, "comparisons").delete(id);
      removeCells(library, (cell) => cell.get("comparisonId") === id);
    });
  }
  return current;
}

export function addComparisonPapers(library: Library, id: string, paperIds: readonly string[]): Result<Comparison> {
  const current = requireComparison(library, id);
  if (!current.ok) {
    return current;
  }
  const papers = checkPapers(library, paperIds);
  if (!papers.ok) {
    return papers;
  }
  if (papers.value.every((paperId) => current.value.paperIds.includes(paperId))) {
    return current;
  }
  return change(library, id, (stored) => {
    putPapers(library, stored, papers.value);
  });
}

export function removeComparisonPapers(library: Library, id: string, paperIds: readonly string[]): Result<Comparison> {
  const current = requireComparison(library, id);
  if (!current.ok) {
    return current;
  }
  const removed = paperIds.filter((paperId) => current.value.paperIds.includes(paperId));
  if (removed.length === 0) {
    return current;
  }
  return change(library, id, (stored) => {
    for (const paperId of removed) {
      stored.delete(collectedPaperKey(paperId));
    }
    removeCells(library, (cell) => cell.get("comparisonId") === id && hasPaper(cell, removed));
  });
}

export function addComparisonQuestion(library: Library, by: string, id: string, text: string): Result<ComparisonQuestion> {
  const member = requireMember(library, by);
  if (!member.ok) {
    return member;
  }
  const stored = entry(library, "comparisons", id);
  if (stored === undefined || getComparison(library, id) === undefined) {
    return fail("comparison-not-found", `No comparison ${id}`);
  }
  const checked = check(comparisonQuestionTextSchema, text);
  if (!checked.ok) {
    return checked;
  }
  let added: ComparisonQuestion[] = [];
  transact(library, () => {
    added = putQuestions(library, stored, by, [checked.value]);
  });
  const [question] = added;
  return question === undefined ? fail("invalid-input", "No question was added") : ok(question);
}

export function removeComparisonQuestion(library: Library, id: string, questionId: string): Result<Comparison> {
  const current = requireComparison(library, id);
  if (!current.ok) {
    return current;
  }
  if (!current.value.questions.some((question) => question.id === questionId)) {
    return fail("question-not-found", `No question ${questionId} in comparison ${id}`);
  }
  return change(library, id, (stored) => {
    stored.delete(questionKey(questionId));
    removeCells(library, (cell) => cell.get("comparisonId") === id && cell.get("questionId") === questionId);
  });
}
