import type { StoredAnnotation } from "./convert";
import { quoteMatches } from "./quote";

export async function annotationsNeedingRelocation(
  annotations: readonly StoredAnnotation[],
  pageText: (page: number) => Promise<string | undefined>,
): Promise<ReadonlySet<string>> {
  const lost = new Set<string>();
  for (const annotation of annotations) {
    if (annotation.quote === undefined) {
      continue;
    }
    const text = await pageText(annotation.page);
    if (text !== undefined && !quoteMatches(annotation.quote, text)) {
      lost.add(annotation.id);
    }
  }
  return lost;
}
