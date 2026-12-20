# 0028 Reading status in the app

Date: 2026-12-20

## Context

Core keeps one reading status per member and paper (`unread`, `reading`, `read`; [0009](0009-library-model.md)). People asked to see it in the library, to find what they have not read, and not to have to set it every time.

## Decision

- **The library shows it and filters by it.** Every paper line has a reading mark. 只看未讀 beside the search box keeps unread papers only, and is remembered on this computer.
- **The details set it by hand.** 閱讀狀態 has 未讀, 閱讀中 and 已讀. The write goes like folder changes: the renderer calls `window.kowhai.library.changeReadingStatus`, Electron main runs core `setReadingStatus` as the library's owner, and the list reloads on the `papers` change.
- **The reader sets it on its own, with one rule:**
  - Opening a paper (the reader is ready) runs core `startReading`: unread becomes reading, reading and read stay.
  - Reaching the last page marks it read, at most once per opening, and only for papers of two or more pages, so a one-page paper is not read just by opening it.
  - A status the person set by hand after the paper was opened always wins: the reader does not mark that paper read until it is opened again. The renderer keeps a count of hand changes per paper (`HandSetLog`) and compares it with the count when the paper was opened. Opening the paper again is a new reading and starts the rule over.
- **No new core data.** Whether a status was set by hand lives only in the running app. Core has no field for it, and after a restart a new opening starts fresh, which gives the same result.

## Consequences

- Marking a paper 未讀 while it is open in the reader keeps it 未讀, even if the person keeps paging to the end.
- Reading a paper on two offline computers can end as `reading` on both after a sync, as [0009](0009-library-model.md) says.
- If people later want the reader never to touch a status they set, core needs a "set by hand" mark on the paper; that is a data model change.
