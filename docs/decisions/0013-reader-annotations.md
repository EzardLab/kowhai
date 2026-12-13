# 0013 Reader annotations: anchoring and relocation

Date: 2026-12-13. Phase 1 #3: reading and annotation.

## Decision

zotero/reader ([0003](0003-zotero-reader.md)) draws and edits highlights, underlines and sticky notes. `packages/reader-bridge` turns what it reports into core annotations ([0009](0009-library-model.md)) and back. The reader screen saves through core's write functions only.

- **Each annotation keeps both a position and its words.** `page` and `rects` (PDF points, from the reader) say where it sits; `quote` (W3C TextQuoteSelector: `exact`, plus up to 32 characters of `prefix` and `suffix` from the page's text, whitespace collapsed) says what it covers. A sticky note has a position and no quote.
- **Other kinds are not kept.** Ink, image and text-box annotations are reported to the screen as unsupported and removed from the reader, so nothing is shown that will not be saved.
- **Core owns ids.** The reader makes its own ids; `createAnnotationSession` maps them to the ids `addAnnotation` returns, and annotations reopened from the library use their core ids in the reader.
- **Moving is remove and add.** Core lets `kind`, `color` and `comment` change in place. When a reader edit changes the page, the rectangles or the quoted words, the session removes the stored annotation and adds a new one.
- **One queue per annotation.** Saves and deletes for the same reader annotation run in order, so an edit that arrives while the first save is still writing waits for it. A failed write is reported and later edits still run.
- **"需重新定位" when the words are gone.** When a paper is opened, each stored quote is checked against its page's text (whitespace-insensitive). An annotation whose quote is no longer on that page, or whose page no longer exists, is marked as needing relocation. A page whose text cannot be read is not marked.

## Why

- Rectangles alone break silently when a PDF is replaced by another version; words alone cannot place a highlight that has no text. Keeping both lets the reader draw from the rectangles and lets the library notice when they no longer cover the same words.
- Marking instead of moving: v1 does not try to find the words elsewhere and move the highlight, because a wrong guess would be stored and synced. The person sees the mark and fixes it.
- Remove and add for moves keeps core's update rules (no position changes in place, which two devices could merge into a shape neither drew).
