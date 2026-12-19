# 0027 Claims whose quote was found can be confirmed together

Date: 2026-12-19. Ezard found confirming the AI's claims one at a time too slow, and asked for one press.

## Decision

A paper's waiting claims whose quote is in the paper (`matched` or `other-page`, see [0010](0010-claims-quote-check.md)) can be confirmed with one button, after a question. It is in 任務 and beside the PDF in the reader. The other claims are still handled one by one.

## Why each choice

- **Only where the quote was found.** The quote check is the one thing Kowhai can test by itself. A claim that fails it is where a mistake is most likely.
- **It asks first,** and says that a found quote does not mean the AI read it right. A confirmed claim can be quoted in notes, and no button takes a confirmation back.
- **One paper at a time.** The person has that paper in front of them.
- **It is still a person who confirms.** The button uses the same call as 確認, which agents cannot reach.
