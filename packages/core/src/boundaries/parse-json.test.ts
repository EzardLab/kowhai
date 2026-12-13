import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { parseJson } from "./parse-json";

const paperSchema = z.object({
  title: z.string(),
  year: z.number().int(),
});

describe("parseJson", () => {
  it("returns every value that matches the schema unchanged", () => {
    fc.assert(
      fc.property(
        fc.record({ title: fc.string(), year: fc.integer({ min: -100_000, max: 100_000 }) }),
        (paper) => {
          expect(parseJson(paperSchema, JSON.stringify(paper))).toEqual({ ok: true, value: paper });
        },
      ),
    );
  });

  it("never throws, whatever text it is given", () => {
    fc.assert(
      fc.property(fc.string(), (text) => {
        const result = parseJson(paperSchema, text);
        expect(typeof result.ok).toBe("boolean");
      }),
    );
  });

  it("rejects valid JSON that does not match the schema", () => {
    expect(parseJson(paperSchema, '{"title": 42}').ok).toBe(false);
  });
});
