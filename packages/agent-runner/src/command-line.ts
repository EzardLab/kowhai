const cmdMeta = /([()\][%!^"`<>&|;, *?])/g;

function caretEscape(text: string): string {
  return text.replace(cmdMeta, "^$1");
}

export function quoteForCmd(arg: string): string {
  const escapedQuotes = arg
    .replace(/(\\*)"/g, '$1$1\\"')
    .replace(/(\\*)$/, "$1$1");
  return caretEscape(caretEscape(`"${escapedQuotes}"`));
}

export function cmdLine(command: string, args: readonly string[]): string {
  const parts = [caretEscape(command), ...args.map(quoteForCmd)];
  return `"${parts.join(" ")}"`;
}
