import type { ReaderAnnotation } from "./annotation";
import { changeBetween, movedOnPage, readerToDraft, type AnnotationChange, type AnnotationDraft, type StoredAnnotation } from "./convert";

export interface AnnotationStore {
  readonly add: (draft: AnnotationDraft) => Promise<StoredAnnotation>;
  readonly update: (id: string, change: AnnotationChange) => Promise<StoredAnnotation>;
  readonly remove: (id: string) => Promise<void>;
}

export interface UnsupportedAnnotation {
  readonly readerId: string;
  readonly message: string;
}

export interface AnnotationSessionOptions {
  readonly store: AnnotationStore;
  readonly stored: readonly StoredAnnotation[];
  readonly pageText: (page: number) => Promise<string | undefined>;
  readonly onChange: (annotations: readonly StoredAnnotation[]) => void;
  readonly onUnsupported: (annotations: readonly UnsupportedAnnotation[]) => void;
  readonly onError: (error: unknown) => void;
}

export interface AnnotationSession {
  readonly saved: (annotations: readonly ReaderAnnotation[]) => Promise<void>;
  readonly deleted: (readerIds: readonly string[]) => Promise<void>;
  readonly annotations: () => readonly StoredAnnotation[];
  readonly storedIdFor: (readerId: string) => string | undefined;
  readonly readerIdFor: (storedId: string) => string | undefined;
  readonly edit: (storedId: string, change: AnnotationChange) => Promise<StoredAnnotation | undefined>;
  readonly discard: (storedId: string) => Promise<void>;
  readonly move: (storedId: string, place: Pick<AnnotationDraft, "page" | "rects" | "quote">) => Promise<StoredAnnotation | undefined>;
  readonly settled: () => Promise<void>;
}

const hasChange = (change: AnnotationChange): boolean => Object.keys(change).length > 0;

export function createAnnotationSession(options: AnnotationSessionOptions): AnnotationSession {
  const current = new Map<string, StoredAnnotation>(options.stored.map((annotation) => [annotation.id, annotation]));
  const storedIdByReaderId = new Map<string, string>(options.stored.map((annotation) => [annotation.id, annotation.id]));
  const queues = new Map<string, Promise<void>>();
  const removedInApp = new Set<string>();

  const publish = () => {
    options.onChange([...current.values()]);
  };

  const enqueue = (readerId: string, work: () => Promise<void>): Promise<void> => {
    const previous = queues.get(readerId) ?? Promise.resolve();
    const next = previous.then(work).catch((error: unknown) => {
      options.onError(error);
    });
    queues.set(readerId, next);
    return next;
  };

  const readerIdFor = (storedId: string): string | undefined => {
    for (const [readerId, each] of storedIdByReaderId) {
      if (each === storedId) {
        return readerId;
      }
    }
    return undefined;
  };

  const add = async (readerId: string, draft: AnnotationDraft) => {
    const stored = await options.store.add(draft);
    current.set(stored.id, stored);
    storedIdByReaderId.set(readerId, stored.id);
  };

  const remove = async (storedId: string) => {
    await options.store.remove(storedId);
    current.delete(storedId);
  };

  const apply = async (annotation: ReaderAnnotation, unsupported: UnsupportedAnnotation[]) => {
    if (removedInApp.has(annotation.id)) {
      return;
    }
    const storedId = storedIdByReaderId.get(annotation.id);
    const previous = storedId === undefined ? undefined : current.get(storedId);
    const quick = readerToDraft(annotation, undefined);
    if (!quick.ok) {
      unsupported.push({ readerId: annotation.id, message: quick.message });
      return;
    }
    const placed = async (): Promise<AnnotationDraft> => {
      if (quick.draft.quote === undefined) {
        return quick.draft;
      }
      const anchored = readerToDraft(annotation, await options.pageText(annotation.position.pageIndex));
      return anchored.ok ? anchored.draft : quick.draft;
    };
    if (storedId === undefined || previous === undefined) {
      await add(annotation.id, await placed());
      return;
    }
    if (movedOnPage(previous, quick.draft)) {
      await remove(storedId);
      await add(annotation.id, await placed());
      return;
    }
    const change = changeBetween(previous, quick.draft);
    if (hasChange(change)) {
      current.set(storedId, await options.store.update(storedId, change));
    }
  };

  return {
    saved: async (annotations) => {
      const unsupported: UnsupportedAnnotation[] = [];
      await Promise.all(annotations.map((annotation) => enqueue(annotation.id, () => apply(annotation, unsupported))));
      if (unsupported.length > 0) {
        options.onUnsupported(unsupported);
      }
      publish();
    },
    deleted: async (readerIds) => {
      await Promise.all(
        readerIds.map((readerId) =>
          enqueue(readerId, async () => {
            const storedId = storedIdByReaderId.get(readerId);
            storedIdByReaderId.delete(readerId);
            if (storedId !== undefined && current.has(storedId)) {
              await remove(storedId);
            }
          }),
        ),
      );
      publish();
    },
    annotations: () => [...current.values()],
    storedIdFor: (readerId) => storedIdByReaderId.get(readerId),
    readerIdFor,
    edit: async (storedId, change) => {
      const result: { updated: StoredAnnotation | undefined } = { updated: undefined };
      await enqueue(readerIdFor(storedId) ?? storedId, async () => {
        if (!current.has(storedId) || !hasChange(change)) {
          result.updated = current.get(storedId);
          return;
        }
        const updated = await options.store.update(storedId, change);
        current.set(storedId, updated);
        result.updated = updated;
      });
      publish();
      return result.updated;
    },
    move: async (storedId, place) => {
      const readerId = readerIdFor(storedId) ?? storedId;
      const result: { moved: StoredAnnotation | undefined } = { moved: undefined };
      await enqueue(readerId, async () => {
        const previous = current.get(storedId);
        if (previous === undefined) {
          return;
        }
        const draft: AnnotationDraft = {
          kind: previous.kind,
          page: place.page,
          rects: place.rects,
          color: previous.color,
          comment: previous.comment,
          ...(place.quote === undefined ? {} : { quote: place.quote }),
          ...(previous.fontSize === undefined ? {} : { fontSize: previous.fontSize }),
          ...(previous.rotation === undefined ? {} : { rotation: previous.rotation }),
          ...(previous.ink === undefined ? {} : { ink: previous.ink }),
        };
        await remove(storedId);
        await add(readerId, draft);
        const movedId = storedIdByReaderId.get(readerId);
        result.moved = movedId === undefined ? undefined : current.get(movedId);
      });
      publish();
      return result.moved;
    },
    discard: async (storedId) => {
      const readerId = readerIdFor(storedId) ?? storedId;
      await enqueue(readerId, async () => {
        removedInApp.add(readerId);
        storedIdByReaderId.delete(readerId);
        if (current.has(storedId)) {
          await remove(storedId);
        }
      });
      publish();
    },
    settled: async () => {
      await Promise.all(queues.values());
    },
  };
}
