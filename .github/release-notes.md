An early preview of Kowhai, the paper library you read and work on together with AI agents.

These builds are **not code-signed**, so your computer will warn you the first time you open them.

| System | File |
| --- | --- |
| macOS (Apple silicon) | `kowhai-*-mac-arm64.dmg` |
| macOS (Intel) | `kowhai-*-mac-x64.dmg` |
| Windows (64-bit) | `kowhai-*-win-x64.exe` |
| Linux (64-bit) | `kowhai-*-linux-x86_64.AppImage` |

**Opening an unsigned build**

- macOS: open the dmg, drag Kowhai to Applications, then right-click Kowhai and choose Open. If macOS still refuses, run `xattr -cr /Applications/Kowhai.app` in Terminal.
- Windows: when SmartScreen appears, choose More info, then Run anyway.
- Linux: run `chmod +x kowhai-*.AppImage` and open it. Some distributions need `libfuse2` first.

`SHA256SUMS.txt` lists a checksum for every file. More detail is in [docs/packaging.md](https://github.com/EzardShih/kowhai/blob/main/docs/packaging.md).
