# 0020 library-cli serves MCP without the MCP SDK

Date: 2026-12-18.

## Problem

Step 4 of the classification plan (dev doc section 7) wraps the library-cli reading commands and `classify propose` / `classify pending` as MCP tools, so Claude Code can add Kowhai with `claude mcp add`. The plan named `@modelcontextprotocol/sdk` (MIT). That package also brings in the HTTP side of MCP: express, hono, cors, jose, ajv, eventsource, pkce-challenge and more, about 17 direct dependencies, and it wants zod schemas, which library-cli does not use.

## Decision

`library-cli mcp` speaks the MCP stdio transport itself: one JSON-RPC 2.0 message per line on stdin and stdout. It answers `initialize` (it agrees to the client's protocol version when it knows it, 2024-11-05 to 2025-11-25, and offers its newest otherwise), `ping`, `tools/list` and `tools/call`, ignores notifications, and answers anything else with a JSON-RPC error. It adds no dependency.

Each tool call runs the same code as the matching CLI command with `--json` (`library-commands.ts`), so the socket rules still hold: tools only read the library or propose suggestions, and there is no tool that accepts or rejects.

## What this costs

- New MCP features (resources, prompts, progress, cancellation, the HTTP transport) are not there. Tools are all this needs.
- If a future MCP version changes how tools are listed or called, `mcp-server.ts` has to follow by hand. Its tests pin the messages it sends.
- If we later want resources or the HTTP transport, switching to the SDK is a contained change in `tools/library-cli/src/mcp-*.ts`.
