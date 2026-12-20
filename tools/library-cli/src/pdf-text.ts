import { extractPdfPages } from "@kowhai/agent-runner/pdf-pages";
import type { PdfReader } from "./read-library.ts";

export const readPdfText: PdfReader = async (bytes) => {
  const result = await extractPdfPages(bytes);
  if (result.ok) {
    return result;
  }
  switch (result.error.kind) {
    case "password":
      return { ok: false, message: "it needs a password" };
    case "too-many-pages":
      return { ok: false, message: `it has ${String(result.error.pages)} pages, more than ${String(result.error.limit)}` };
    case "unreadable":
      return { ok: false, message: result.error.message };
  }
};
