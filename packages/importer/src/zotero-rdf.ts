import { attributeKey, parseXml, type XmlElement } from "./boundaries/xml";

const rdf = "http://www.w3.org/1999/02/22-rdf-syntax-ns#";
const zotero = "http://www.zotero.org/namespaces/export#";
const dc = "http://purl.org/dc/elements/1.1/";
const dcterms = "http://purl.org/dc/terms/";
const biblio = "http://purl.org/net/biblio#";
const foaf = "http://xmlns.com/foaf/0.1/";
const prism = "http://prismstandard.org/namespaces/1.2/basic/";
const vcard = "http://nwalsh.com/rdf/vCard#";
const link = "http://purl.org/rss/1.0/modules/link/";

export interface RdfItem {
  readonly key: string;
  readonly csl: Readonly<Record<string, unknown>>;
  readonly files: readonly string[];
}

export interface RdfCollection {
  readonly key: string;
  readonly name: string;
  readonly parentKey?: string;
  readonly itemKeys: readonly string[];
}

export type RdfResult =
  | { readonly ok: true; readonly items: readonly RdfItem[]; readonly collections: readonly RdfCollection[] }
  | { readonly ok: false; readonly message: string };

const skippedItemTypes: ReadonlySet<string> = new Set(["attachment", "note", "annotation"]);

const cslTypeOf: ReadonlyMap<string, string> = new Map([
  ["journalArticle", "article-journal"],
  ["magazineArticle", "article-magazine"],
  ["newspaperArticle", "article-newspaper"],
  ["book", "book"],
  ["bookSection", "chapter"],
  ["conferencePaper", "paper-conference"],
  ["thesis", "thesis"],
  ["report", "report"],
  ["preprint", "article"],
  ["webpage", "webpage"],
  ["blogPost", "post-weblog"],
  ["manuscript", "manuscript"],
  ["patent", "patent"],
  ["dataset", "dataset"],
  ["computerProgram", "software"],
  ["presentation", "speech"],
  ["encyclopediaArticle", "entry-encyclopedia"],
  ["dictionaryEntry", "entry-dictionary"],
  ["standard", "standard"],
]);

const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function is(element: XmlElement, namespace: string, name: string): boolean {
  return element.namespace === namespace && element.name === name;
}

function childrenNamed(element: XmlElement, namespace: string, name: string): XmlElement[] {
  return element.children.filter((child) => is(child, namespace, name));
}

function texts(element: XmlElement, namespace: string, name: string): string[] {
  return childrenNamed(element, namespace, name)
    .map((child) => child.text.replace(/\s+/g, " ").trim())
    .filter((text) => text !== "");
}

function firstText(element: XmlElement, namespace: string, name: string): string | undefined {
  return texts(element, namespace, name)[0];
}

function about(element: XmlElement): string | undefined {
  const named = element.attributes.get(attributeKey(rdf, "about"));
  if (named !== undefined) {
    return named;
  }
  const node = element.attributes.get(attributeKey(rdf, "nodeID"));
  return node === undefined ? undefined : `_:${node}`;
}

function reference(element: XmlElement): string | undefined {
  const named = element.attributes.get(attributeKey(rdf, "resource"));
  if (named !== undefined) {
    return named;
  }
  const node = element.attributes.get(attributeKey(rdf, "nodeID"));
  return node === undefined ? undefined : `_:${node}`;
}

function single(values: readonly string[]): string | undefined {
  const distinct = new Set(values);
  return distinct.size === 1 ? values[0] : undefined;
}

function people(element: XmlElement, namespace: string, name: string): Record<string, string>[] {
  const found: Record<string, string>[] = [];
  for (const list of childrenNamed(element, namespace, name)) {
    for (const sequence of list.children) {
      for (const entry of childrenNamed(sequence, rdf, "li")) {
        for (const person of entry.children) {
          const family = firstText(person, foaf, "surname");
          const given = firstText(person, foaf, "givenName");
          const whole = firstText(person, foaf, "name");
          if (family !== undefined) {
            found.push(given === undefined ? { family } : { family, given });
          } else if (whole !== undefined) {
            found.push({ literal: whole });
          } else if (given !== undefined) {
            found.push({ literal: given });
          }
        }
      }
    }
  }
  return found;
}

function prefixed(values: readonly string[], prefix: string): string[] {
  return values.filter((value) => value.toUpperCase().startsWith(`${prefix} `)).map((value) => value.slice(prefix.length + 1).trim());
}

function urls(element: XmlElement): string[] {
  return childrenNamed(element, dc, "identifier").flatMap((identifier) =>
    childrenNamed(identifier, dcterms, "URI").flatMap((uri) => texts(uri, rdf, "value")),
  );
}

function issued(text: string): Record<string, unknown> {
  const iso = /^(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?/.exec(text);
  if (iso !== null) {
    const parts = [iso[1], iso[2], iso[3]].filter((part) => part !== undefined).map(Number);
    return { "date-parts": [parts] };
  }
  const year = /\b(\d{4})\b/.exec(text)?.[1];
  if (year === undefined) {
    return { raw: text };
  }
  const month = months.findIndex((name) => new RegExp(`\\b${name}`, "i").test(text));
  return { "date-parts": [month === -1 ? [Number(year)] : [Number(year), month + 1]] };
}

function publisher(element: XmlElement): { name?: string; place?: string } {
  for (const holder of childrenNamed(element, dc, "publisher")) {
    for (const organization of holder.children) {
      const name = firstText(organization, foaf, "name");
      const place = childrenNamed(organization, vcard, "adr")
        .flatMap((address) => address.children)
        .map((address) => firstText(address, vcard, "locality"))
        .find((found) => found !== undefined);
      return { ...(name === undefined ? {} : { name }), ...(place === undefined ? {} : { place }) };
    }
  }
  return {};
}

function keywords(element: XmlElement): string[] {
  return childrenNamed(element, dc, "subject").flatMap((subject) => {
    const own = subject.text.replace(/\s+/g, " ").trim();
    return own !== "" ? [own] : subject.children.flatMap((tag) => texts(tag, rdf, "value"));
  });
}

interface Container {
  readonly element: XmlElement;
  readonly shared: boolean;
}

function containerOf(item: XmlElement, nodes: ReadonlyMap<string, readonly XmlElement[]>, uses: ReadonlyMap<string, number>): Container | undefined {
  for (const part of childrenNamed(item, dcterms, "isPartOf")) {
    const inline = part.children[0];
    if (inline !== undefined) {
      return { element: inline, shared: false };
    }
    const target = reference(part);
    const found = target === undefined ? [] : (nodes.get(target) ?? []);
    const first = found[0];
    if (target !== undefined && first !== undefined) {
      const merged: XmlElement = { ...first, children: found.flatMap((node) => node.children) };
      return { element: merged, shared: (uses.get(target) ?? 0) > 1 || found.length > 1 };
    }
  }
  return undefined;
}

function itemCsl(item: XmlElement, itemType: string, container: Container | undefined): Record<string, unknown> {
  const csl: Record<string, unknown> = { type: cslTypeOf.get(itemType) ?? "document" };
  const set = (key: string, value: string | undefined) => {
    if (value !== undefined && value !== "") {
      csl[key] = value;
    }
  };
  set("title", firstText(item, dc, "title"));
  const authors = people(item, biblio, "authors");
  if (authors.length > 0) {
    csl["author"] = authors;
  }
  const editors = people(item, biblio, "editors");
  if (editors.length > 0) {
    csl["editor"] = editors;
  }
  const date = firstText(item, dc, "date");
  if (date !== undefined) {
    csl["issued"] = issued(date);
  }
  set("abstract", firstText(item, dcterms, "abstract"));
  set("page", firstText(item, biblio, "pages"));
  set("number", firstText(item, prism, "number"));
  set("volume", firstText(item, prism, "volume"));
  set("language", firstText(item, zotero, "language"));
  set("URL", urls(item)[0]);
  const keywordList = keywords(item);
  if (keywordList.length > 0) {
    csl["keyword"] = keywordList;
  }
  const { name, place } = publisher(item);
  set("publisher", name);
  set("publisher-place", place);
  const ownIdentifiers = texts(item, dc, "identifier");
  set("DOI", single(prefixed(ownIdentifiers, "DOI")));
  set("ISBN", single(prefixed(ownIdentifiers, "ISBN")));
  if (container !== undefined) {
    const holder = container.element;
    set("container-title", single(texts(holder, dc, "title")));
    if (csl["volume"] === undefined) {
      set("volume", single(texts(holder, prism, "volume")));
    }
    set("issue", single(texts(holder, prism, "number")));
    const held = texts(holder, dc, "identifier");
    set("ISSN", single(prefixed(held, "ISSN")));
    if (csl["ISBN"] === undefined) {
      set("ISBN", single(prefixed(held, "ISBN")));
    }
    if (csl["DOI"] === undefined && !container.shared) {
      set("DOI", single(prefixed(held, "DOI")));
    }
  }
  return csl;
}

function pdfPath(attachment: XmlElement): string | undefined {
  const path = [...childrenNamed(attachment, zotero, "path"), ...childrenNamed(attachment, rdf, "resource")].map(reference).find((value) => value !== undefined && value.trim() !== "");
  if (path === undefined) {
    return undefined;
  }
  const type = firstText(attachment, link, "type");
  const isPdf = type === undefined ? path.toLowerCase().endsWith(".pdf") : type.toLowerCase() === "application/pdf";
  return isPdf ? path : undefined;
}

function filesOf(item: XmlElement, nodes: ReadonlyMap<string, readonly XmlElement[]>): string[] {
  const paths = childrenNamed(item, link, "link")
    .map(reference)
    .flatMap((ref) => (ref === undefined ? [] : (nodes.get(ref) ?? [])))
    .map(pdfPath)
    .filter((path) => path !== undefined);
  return [...new Set(paths)];
}

export function readZoteroRdf(text: string): RdfResult {
  const parsed = parseXml(text);
  if (!parsed.ok) {
    return { ok: false, message: `This Zotero RDF file could not be read: ${parsed.message}` };
  }
  if (!is(parsed.root, rdf, "RDF")) {
    return { ok: false, message: "This file is not a Zotero RDF export." };
  }
  const nodes = new Map<string, XmlElement[]>();
  const uses = new Map<string, number>();
  for (const node of parsed.root.children) {
    const key = about(node);
    if (key !== undefined) {
      nodes.set(key, [...(nodes.get(key) ?? []), node]);
    }
    for (const part of childrenNamed(node, dcterms, "isPartOf")) {
      const target = reference(part);
      if (target !== undefined) {
        uses.set(target, (uses.get(target) ?? 0) + 1);
      }
    }
  }
  const items: RdfItem[] = [];
  const collections: { key: string; name: string; refs: string[] }[] = [];
  parsed.root.children.forEach((node, index) => {
    const key = about(node) ?? `#node_${index}`;
    if (is(node, zotero, "Collection")) {
      const refs = childrenNamed(node, dcterms, "hasPart")
        .map(reference)
        .filter((ref) => ref !== undefined);
      collections.push({ key, name: firstText(node, dc, "title") ?? "", refs });
      return;
    }
    const itemType = firstText(node, zotero, "itemType");
    if (itemType === undefined || skippedItemTypes.has(itemType)) {
      return;
    }
    items.push({ key, csl: itemCsl(node, itemType, containerOf(node, nodes, uses)), files: filesOf(node, nodes) });
  });
  const collectionKeys = new Set(collections.map((found) => found.key));
  const itemKeys = new Set(items.map((item) => item.key));
  const parents = new Map<string, string>();
  for (const found of collections) {
    for (const ref of found.refs) {
      if (collectionKeys.has(ref) && ref !== found.key && !parents.has(ref)) {
        parents.set(ref, found.key);
      }
    }
  }
  return {
    ok: true,
    items,
    collections: collections.map((found) => {
      const parentKey = parents.get(found.key);
      return {
        key: found.key,
        name: found.name,
        ...(parentKey === undefined ? {} : { parentKey }),
        itemKeys: [...new Set(found.refs.filter((ref) => itemKeys.has(ref)))],
      };
    }),
  };
}
