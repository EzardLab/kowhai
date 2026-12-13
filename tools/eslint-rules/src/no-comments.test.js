import { RuleTester } from "eslint";
import { describe, it } from "vitest";
import { noComments } from "./no-comments.js";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

new RuleTester().run("no-comments", noComments, {
  valid: [
    "const answer = 42;",
    "// TODO(#12): handle scanned PDFs\nconst answer = 42;",
    "#!/usr/bin/env node\nconst answer = 42;",
  ],
  invalid: [
    { code: "// explains the next line\nconst answer = 42;", errors: [{ messageId: "noComment" }] },
    { code: "/* block */ const answer = 42;", errors: [{ messageId: "noComment" }] },
    { code: "// TODO: no issue number\nconst answer = 42;", errors: [{ messageId: "noComment" }] },
    { code: "// eslint-disable-next-line\nconst answer = 42;", errors: [{ messageId: "noComment" }] },
  ],
});
