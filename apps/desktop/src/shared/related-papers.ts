export const relatedPapersChannel = "find-papers:related";

export function parseRelatedPaperId(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}
