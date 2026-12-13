# Contributing to Kowhai

Thank you for helping. Kowhai is a desktop paper library where people and AI agents read, annotate and review papers together.

## Before your first pull request: the CLA

Kowhai asks every outside contributor to accept a Contributor License Agreement (CLA) once. The full text is in [CLA.md](CLA.md). Please read it; this section is only a plain summary, and the CLA itself is what counts.

What it says, in plain words:

- **You keep your copyright.** You still own what you wrote and can use it anywhere else.
- **You give the project owner a broad license to it.** The project owner may use, change and share your contribution, and may license it under other terms in the future. Kowhai is AGPL-3.0-only today; the CLA lets the owner move to another license later, for example MIT once Kowhai no longer includes AGPL code from other projects, without asking every past contributor again. It also allows proprietary licenses.
- **You give a patent license** for any of your patents that your contribution needs, the same way the Apache CLA does.
- **You confirm the work is yours to give.** If your employer owns what you write, you need its permission first.
- **No warranty and no support duty.** You give your contribution as is.
- **Past releases do not change.** Anything already released under AGPL-3.0 stays available under AGPL-3.0.

How to sign:

1. Open your pull request.
2. A bot comments with a link to the CLA and asks you to sign. The **CLA** check stays red until you do.
3. If you agree, post this exact comment on the pull request from your own GitHub account:

   ```
   I have read the CLA Document and I hereby sign the CLA
   ```

4. The bot records your GitHub account name, the pull request and the date on the `cla-signatures` branch, and the check turns green. You only sign once; later pull requests pass on their own.

If the bot says a commit "is not linked to a GitHub user", the email on that commit is not one of your GitHub account's emails. Add that email to your GitHub account, or change the commit's author email, then comment `recheck`.

## How we work

1. For anything bigger than a small fix, open an issue first so we can agree on the approach.
2. Keep each pull request small, with one purpose.
3. Write a failing test first, then the code.
4. Run `pnpm check`, then `pnpm build && pnpm e2e`, then `pnpm verify` (on Linux, prefix the last two with `xvfb-run -a`). Attach the test output and the screenshots from `verify-artifacts/` to the pull request.
5. CI must pass on macOS, Windows and Linux.

The rules the checks enforce are listed in [docs/rules.md](docs/rules.md). The map of the code is in [CLAUDE.md](CLAUDE.md).

## 中文摘要

第一次送 pull request 前，請先簽署貢獻者授權協議（CLA），全文見 [CLA.md](CLA.md)，以全文為準。

- 你保有自己程式碼的著作權。
- 你授權專案擁有者使用、修改、散布你的貢獻，並可在未來以其他授權條款釋出，例如之後改用 MIT，也包括專有授權。
- 你提供貢獻所需的專利授權。
- 你確認這份貢獻是你有權提供的；若著作權屬於雇主，需先取得同意。
- 已經以 AGPL-3.0 釋出的版本不會因此改變。

簽署方式：在你的 pull request 留言 `I have read the CLA Document and I hereby sign the CLA`，機器人會記錄你的 GitHub 帳號，之後的 pull request 不用再簽。
