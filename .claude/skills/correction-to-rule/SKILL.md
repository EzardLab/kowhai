---
name: correction-to-rule
description: Use when Ezard corrects your work in a review or chat, or when the same review comment appears twice. Turns the correction into a check that fails automatically next time, instead of a note to remember.
---

# Turn a correction into a rule

A correction that lives only in conversation will be forgotten. Make the wrong version fail a check.

## Steps

1. State the correction in one sentence: what was wrong and what right looks like.
2. Pick the lowest layer that can enforce it. Go down this list and stop at the first that works:
   1. **Design it out:** change a type or API so the wrong version cannot be written (for example `Claim<'pending'>` vs `Claim<'verified'>`).
   2. **Dependency boundary:** add a rule to `.dependency-cruiser.cjs`.
   3. **Lint rule:** add to `eslint.config.js` (`no-restricted-syntax`, `no-restricted-imports`, ...) or write a rule in `tools/eslint-rules/src/`.
   4. **Test:** a unit, property or Playwright test that fails on the wrong version.
   5. **Text:** one short line in `CLAUDE.md`, only when nothing above can express it.
3. Write the error message so it says how to fix the problem, not only what is wrong.
4. Prove the check works: add a failing case (a `RuleTester` invalid case, a test, or run the check against a deliberately bad file and paste the output in the pull request).
5. Fix any existing code the new check flags.
6. Add a row to `docs/rules.md`: the rule, why, and what enforces it.
7. Put the check in the same pull request as the fix it came from, and mention the original correction in the description.

## Do not

- Turn a check off, loosen it, or add an exception to get a green build. Ask Ezard instead.
- Add a rule nobody asked for. Each rule comes from a real correction or from the dev doc.
