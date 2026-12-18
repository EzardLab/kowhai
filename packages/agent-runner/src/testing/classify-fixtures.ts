import { fileURLToPath } from "node:url";

export const classifyStream = fileURLToPath(new URL("../../test/fixtures/classify/synthetic-reactors.jsonl", import.meta.url));
