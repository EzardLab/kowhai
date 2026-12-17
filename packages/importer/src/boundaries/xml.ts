import { DOMParser } from "@xmldom/xmldom";

export interface XmlElement {
  readonly namespace: string;
  readonly name: string;
  readonly attributes: ReadonlyMap<string, string>;
  readonly children: readonly XmlElement[];
  readonly text: string;
}

export type XmlResult = { readonly ok: true; readonly root: XmlElement } | { readonly ok: false; readonly message: string };

export function attributeKey(namespace: string, name: string): string {
  return `${namespace} ${name}`;
}

const elementNode = 1;
const textNodes = new Set([3, 4]);

function convert(element: Element): XmlElement {
  const attributes = new Map<string, string>();
  for (let index = 0; index < element.attributes.length; index += 1) {
    const attribute = element.attributes.item(index);
    if (attribute !== null) {
      attributes.set(attributeKey(attribute.namespaceURI ?? "", attribute.localName), attribute.value);
    }
  }
  const children: XmlElement[] = [];
  let text = "";
  for (let index = 0; index < element.childNodes.length; index += 1) {
    const child = element.childNodes.item(index) as ChildNode | null;
    if (child === null) {
      continue;
    }
    if (child.nodeType === elementNode) {
      children.push(convert(child as Element));
    } else if (textNodes.has(child.nodeType)) {
      text += child.nodeValue ?? "";
    }
  }
  return { namespace: element.namespaceURI ?? "", name: element.localName, attributes, children, text };
}

function elementOrNothing(value: unknown): Element | undefined {
  return typeof value === "object" && value !== null && "localName" in value ? (value as Element) : undefined;
}

export function parseXml(text: string): XmlResult {
  const errors: string[] = [];
  const parser = new DOMParser({
    errorHandler: {
      warning: () => undefined,
      error: (message: string) => {
        errors.push(message);
      },
      fatalError: (message: string) => {
        errors.push(message);
      },
    },
  });
  let root: Element | undefined;
  try {
    root = elementOrNothing(parser.parseFromString(text, "text/xml").documentElement);
  } catch (reason) {
    return { ok: false, message: String(reason) };
  }
  if (errors.length > 0 || root === undefined) {
    return { ok: false, message: errors[0] ?? "The file has no XML root element." };
  }
  return { ok: true, root: convert(root) };
}
