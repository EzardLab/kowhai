# Confirm the claims whose quote was found

One button confirms all of a paper's waiting claims whose quote is in the paper. It is in 任務 above the paper's claims, and in the reader under AI 論點.

## Sub-features

- `claims-confirm-matching` ("確認引文相符的 N 則") shows when two or more such claims wait. It counts quote checks `matched` and `other-page` (found on another page, number corrected). The rest stay for a person to read one by one. The reader also leaves out a claim it could not find in the open PDF (引文不符).
- It asks first (`claims-confirm-matching-ask`): `claims-confirm-matching-yes` confirms, `claims-confirm-matching-cancel` goes back.
- A claim whose edit or reject form is open is left out, so half-written text is not lost.
- If some could not be confirmed, the others still are, and `claims-confirm-matching-error` says how many failed and why.

## How to get to it (user POV)

Click 任務 and a paper under 等你確認, or open the paper in the reader.

## Driving it with Playwright Electron

`pnpm verify --feature confirm-matching-claims`. The driver confirms the sample review library's claims in 任務, then those of a seeded paper in the reader.

End state that proves it: five passing checks and the screenshots `confirm-matching-ask`, `confirm-matching-done`, `confirm-matching-reader-ask` and `confirm-matching-reader-done`.

## Gotchas

- The reader finds 引文不符 after the PDF has loaded. Wait for `data-marked="no"` before reading the button's number.
