export const usage = ["usage: library-cli --version", "       library-cli import-check <Zotero export .bib or .json>"].join("\n");

export function runCli(args: readonly string[]): string {
  if (args.includes("--version")) {
    return "library-cli 0.0.0";
  }
  return usage;
}
