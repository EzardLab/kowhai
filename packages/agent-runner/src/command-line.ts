const cmdMeta = /([()\][%!^"`<>&|;, *?])/g;

export function quoteForCmd(arg: string): string {
  const escapedQuotes = arg
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/(\\*)$/, "$1$1");
  return `"${escapedQuotes}"`.replace(cmdMeta, "^$1");
}

export function cmdLine(command: string, args: readonly string[]): string {
  const parts = [command.replace(cmdMeta, "^$1"), ...args.map(quoteForCmd)];
  return `"${parts.join(" ")}"`;
}
