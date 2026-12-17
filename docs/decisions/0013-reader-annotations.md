# 0013 Reader annotations: anchoring and relocation

Date: 2026-12-13. Phase 1 #3: reading and annotation.

## Decision

zotero/reader ([0003](0003-zotero-reader.md)) draws and edits highlights, underlines and sticky notes. `packages/reader-bridge` turns what it reports into core annotations ([0009](0009-library-model.md)) and back. The reader screen saves through core's write functions only.

- **Each annotation keeps both a position and its words.** `page` and `rects` (PDF points, from the reader) say where it sits; `quote` (W3C TextQuoteSelector: `exact`, plus up to 32 characters of `prefix` and `suffix` from the page's text, whitespace collapsed) says what it covers. A sticky note has a position and no quote.
- **Text boxes, image areas and ink are kept too** (changed 2026-12-17). A text box keeps its rectangle, `fontSize` and `rotation`, and its words in `comment`. An image area keeps its rectangle only; the picture itself is not stored, so the reader's sidebar shows the area without a thumbnail. Ink keeps its strokes and pen width in `ink`, and `rects` holds their bounding box so lists and exports can place it. Core refuses a shape that does not fit the kind (ink without strokes, strokes on a highlight, a font size on anything but a text box). An annotation the reader reports with no readable position is still reported as unsupported and removed. An older copy of the app that meets a kind it does not know leaves it out of the screen rather than failing.
- **Core owns ids.** The reader makes its own ids; `createAnnotationSession` maps them to the ids `addAnnotation` returns, and annotations reopened from the library use their core ids in the reader.
- **Moving is remove and add.** Core lets `kind`, `color` and `comment` change in place. When a reader edit changes the page, the rectangles, the quoted words, an ink stroke, or a text box's size or rotation, the session removes the stored annotation and adds a new one.
- **One queue per annotation.** Saves and deletes for the same reader annotation run in order, so an edit that arrives while the first save is still writing waits for it. A failed write is reported and later edits still run.
- **"需重新定位" when the words are gone.** When a paper is opened, each stored quote is checked against its page's text (whitespace-insensitive). An annotation whose quote is no longer on that page, or whose page no longer exists, is marked as needing relocation. A page whose text cannot be read is not marked.
- **"重新定位" moves it on request.** A marked card has a "重新定位" button. `anchorQuote` searches the page's text for the quote (whitespace-insensitive), trying the stored page first and then the pages around it, and picks between repeats by how much of the saved prefix and suffix match. It rebuilds the rectangles from the page's text positions, sized like zotero/reader's own (from the font's descent to its ascent), and the session moves the annotation with remove and add. When the words are on no page, the card says so and nothing is stored.

## Why

- Rectangles alone break silently when a PDF is replaced by another version; words alone cannot place a highlight that has no text. Keeping both lets the reader draw from the rectangles and lets the library notice when they no longer cover the same words.
- Marking first, moving on request: Kowhai never moves a highlight by itself, because a wrong guess would be stored and synced. The person sees the mark, presses "重新定位", and sees where the highlight landed.
- Remove and add for moves keeps core's update rules (no position changes in place, which two devices could merge into a shape neither drew).
