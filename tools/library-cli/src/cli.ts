export const usage = [
  "usage: library-cli --version",
  "       library-cli import-check <Zotero export .bib or .json>",
  "       library-cli export-check <exported folder>",
  "       library-cli export <sync folder> <out folder> [--as <member id>]",
  "",
  "While Kowhai is open (add --json for agents, --data-dir <folder> for another library):",
  "       library-cli papers list [--folder <id> | --unfiled]",
  "       library-cli papers search <words>",
  "       library-cli folders list",
  "       library-cli classify pending",
  "       library-cli classify propose <suggestions.json> [--allow-new-folders]",
  "       library-cli mcp [--data-dir <folder>]   (MCP server on stdio for Claude Code)",
  "Suggestions stay pending until a member accepts or rejects them in Kowhai.",
].join("\n");

export function runCli(args: readonly string[]): string {
  if (args.includes("--version")) {
    return "library-cli 0.0.0";
  }
  return usage;
}

export interface ExportArgs {
  readonly syncFolder: string;
  readonly outFolder: string;
  readonly memberId?: string;
}

export function parseExportArgs(args: readonly string[]): ExportArgs | undefined {
  const positional: string[] = [];
  let memberId: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--as") {
      memberId = args[index + 1];
      if (memberId === undefined || memberId === "") {
        return undefined;
      }
      index += 1;
    } else if (arg !== undefined) {
      positional.push(arg);
    }
  }
  const [syncFolder, outFolder] = positional;
  if (syncFolder === undefined || outFolder === undefined || positional.length !== 2) {
    return undefined;
  }
  return memberId === undefined ? { syncFolder, outFolder } : { syncFolder, outFolder, memberId };
}
