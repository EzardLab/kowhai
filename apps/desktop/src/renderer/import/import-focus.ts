import type { ImportField } from "../library/first-run";
import { createPendingStore, type PendingStore } from "../reader/pending-store";

export const askedImport: PendingStore<{ readonly field: ImportField }> = createPendingStore<{ readonly field: ImportField }>();
