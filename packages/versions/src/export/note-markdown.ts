import * as Y from "yjs";

type Node = Y.XmlElement | Y.XmlText | Y.XmlHook;

const blockNames = new Set(["paragraph", "heading", "bulletList", "orderedList", "listItem", "blockquote", "codeBlock", "horizontalRule", "taskList", "taskItem"]);

function escapeInline(text: string): string {
  return text.replace(/([\\`*_[\]])/g, "\\$1");
}

function attribute(attributes: unknown, key: string): unknown {
  return typeof attributes === "object" && attributes !== null ? Reflect.get(attributes, key) : undefined;
}

function deltaText(text: Y.XmlText, code: boolean): string {
  let out = "";
  for (const part of text.toDelta()) {
    const insert: unknown = attribute(part, "insert");
    if (typeof insert !== "string") {
      continue;
    }
    const marks: unknown = attribute(part, "attributes");
    if (code || attribute(marks, "code") !== undefined) {
      out += code ? insert : `\`${insert.replace(/`/g, "'")}\``;
      continue;
    }
    let piece = escapeInline(insert);
    if (attribute(marks, "bold") !== undefined) {
      piece = `**${piece}**`;
    }
    if (attribute(marks, "italic") !== undefined) {
      piece = `*${piece}*`;
    }
    if (attribute(marks, "strike") !== undefined) {
      piece = `~~${piece}~~`;
    }
    const href: unknown = attribute(attribute(marks, "link"), "href");
    if (typeof href === "string" && /^(https?:|mailto:)/.test(href)) {
      piece = `[${piece}](${href.replace(/[()\s]/g, encodeURIComponent)})`;
    }
    out += piece;
  }
  return out;
}

function children(node: Y.XmlElement | Y.XmlFragment): Node[] {
  return node.toArray();
}

function inline(node: Y.XmlElement | Y.XmlFragment, code = false): string {
  let out = "";
  for (const child of children(node)) {
    if (child instanceof Y.XmlText) {
      out += deltaText(child, code);
    } else if (child instanceof Y.XmlElement) {
      out += child.nodeName === "hardBreak" ? "  \n" : inline(child, code);
    }
  }
  return out;
}

function hasBlockChildren(node: Y.XmlElement): boolean {
  return children(node).some((child) => child instanceof Y.XmlElement && blockNames.has(child.nodeName));
}

function indentLines(text: string, prefix: string, first = prefix): string {
  return text
    .split("\n")
    .map((line, index) => (line === "" ? line : (index === 0 ? first : prefix) + line))
    .join("\n");
}

function listItems(node: Y.XmlElement, ordered: boolean): string {
  const items = children(node).filter((child): child is Y.XmlElement => child instanceof Y.XmlElement);
  return items
    .map((item, index) => {
      const marker = ordered ? `${String(index + 1)}. ` : item.getAttribute("checked") === undefined ? "- " : `- [${String(item.getAttribute("checked")) === "true" ? "x" : " "}] `;
      const body = blocks(item).trimEnd();
      return indentLines(body, " ".repeat(marker.length), marker);
    })
    .join("\n");
}

function block(node: Node): string {
  if (node instanceof Y.XmlText) {
    const text = deltaText(node, false);
    return text.trim() === "" ? "" : text;
  }
  if (!(node instanceof Y.XmlElement)) {
    return "";
  }
  switch (node.nodeName) {
    case "paragraph":
      return inline(node);
    case "heading": {
      const level = Number(node.getAttribute("level"));
      const hashes = "#".repeat(Number.isInteger(level) && level >= 1 && level <= 6 ? level : 1);
      return `${hashes} ${inline(node)}`;
    }
    case "bulletList":
    case "taskList":
      return listItems(node, false);
    case "orderedList":
      return listItems(node, true);
    case "blockquote":
      return indentLines(blocks(node).trimEnd(), "> ").replace(/^$/gm, ">");
    case "codeBlock": {
      const language = node.getAttribute("language");
      return `\`\`\`${typeof language === "string" ? language : ""}\n${inline(node, true)}\n\`\`\``;
    }
    case "horizontalRule":
      return "---";
    default:
      return hasBlockChildren(node) ? blocks(node).trimEnd() : inline(node);
  }
}

function blocks(node: Y.XmlElement | Y.XmlFragment): string {
  return children(node)
    .map(block)
    .filter((text) => text !== "")
    .join("\n\n");
}

export function noteToMarkdown(fragment: Y.XmlFragment): string {
  const text = blocks(fragment).trim();
  return text === "" ? "" : `${text}\n`;
}
