# Contributing to Kowhai

Thank you for helping. Kowhai is a desktop paper library where people and AI agents read, annotate and review papers together.

## Outside contributions are closed for now

Only the project owner contributes to Kowhai at the moment, so outside pull requests are not accepted and no CLA check runs ([decision 0017](docs/decisions/0017-stop-cla-check.md)). The Contributor License Agreement in [CLA.md](CLA.md) is kept for when outside contributions open. Anyone contributing then will be asked to accept it once.

## How we work

1. For anything bigger than a small fix, open an issue first so we can agree on the approach.
2. Keep each pull request small, with one purpose.
3. Write a failing test first, then the code.
4. Run `pnpm check`, then `pnpm build && pnpm e2e`, then `pnpm verify` (on Linux, prefix the last two with `xvfb-run -a`). Attach the test output and the screenshots from `verify-artifacts/` to the pull request.
5. CI must pass. It runs on Linux; macOS and Windows are checked before each release.

The rules the checks enforce are listed in [docs/rules.md](docs/rules.md). The map of the code is in [CLAUDE.md](CLAUDE.md).

## 中文摘要

目前只有專案擁有者參與開發，暫不接受外部 pull request，也不執行 CLA 檢查。貢獻者授權協議全文仍保留在 [CLA.md](CLA.md)，之後開放外部貢獻時會再請貢獻者簽署。
