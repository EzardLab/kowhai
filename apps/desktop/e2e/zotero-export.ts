import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export function onePagePdf(text: string): Buffer {
  const stream = `BT /F1 24 Tf 72 700 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${String(stream.length)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${String(index + 1)} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  body += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

export interface ExportPlan {
  readonly papers: number;
  readonly missing: ReadonlySet<number>;
  readonly twoPdfs: ReadonlySet<number>;
  readonly snapshots: ReadonlySet<number>;
  readonly topFolders: number;
  readonly subfoldersEach: number;
}

export const paperTitle = (index: number): string => `Kowhai test paper ${String(index).padStart(3, "0")}`;

const header = `<rdf:RDF
 xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"
 xmlns:z="http://www.zotero.org/namespaces/export#"
 xmlns:dcterms="http://purl.org/dc/terms/"
 xmlns:bib="http://purl.org/net/biblio#"
 xmlns:foaf="http://xmlns.com/foaf/0.1/"
 xmlns:link="http://purl.org/rss/1.0/modules/link/"
 xmlns:dc="http://purl.org/dc/elements/1.1/"
 xmlns:prism="http://prismstandard.org/namespaces/1.2/basic/">
`;

function attachment(id: string, path: string, type: string): string {
  return `    <z:Attachment rdf:about="#${id}">
        <z:itemType>attachment</z:itemType>
        <rdf:resource rdf:resource="${path}"/>
        <dc:title>${type === "application/pdf" ? "Full Text PDF" : "Snapshot"}</dc:title>
        <link:type>${type}</link:type>
    </z:Attachment>
`;
}

export function writeZoteroExport(root: string, plan: ExportPlan): string {
  const folder = join(root, "Exported Items");
  mkdirSync(folder, { recursive: true });
  let rdf = header;
  for (let index = 1; index <= plan.papers; index += 1) {
    const links: string[] = [];
    const pdfName = `files/${String(index)}/${paperTitle(index)}.pdf`;
    links.push(`pdf_${String(index)}`);
    rdf += attachment(`pdf_${String(index)}`, pdfName, "application/pdf");
    if (!plan.missing.has(index)) {
      mkdirSync(join(folder, "files", String(index)), { recursive: true });
      writeFileSync(join(folder, pdfName), onePagePdf(paperTitle(index)));
    }
    if (plan.snapshots.has(index)) {
      links.unshift(`html_${String(index)}`);
      rdf += attachment(`html_${String(index)}`, `files/${String(index)}/page.html`, "text/html");
    }
    if (plan.twoPdfs.has(index)) {
      links.push(`extra_${String(index)}`);
      const extra = `files/${String(index)}/Supplement ${String(index)}.pdf`;
      rdf += attachment(`extra_${String(index)}`, extra, "application/pdf");
      mkdirSync(join(folder, "files", String(index)), { recursive: true });
      writeFileSync(join(folder, extra), onePagePdf(`Supplement ${String(index)}`));
    }
    rdf += `    <bib:Article rdf:about="#item_${String(index)}">
        <z:itemType>journalArticle</z:itemType>
        <dc:title>${paperTitle(index)}</dc:title>
        <dc:date>2026</dc:date>
${links.map((link) => `        <link:link rdf:resource="#${link}"/>\n`).join("")}    </bib:Article>
`;
  }
  const perFolder = Math.ceil(plan.papers / (plan.topFolders * (plan.subfoldersEach + 1)));
  let paper = 1;
  const parts = (): string => {
    const refs: string[] = [];
    for (let count = 0; count < perFolder && paper <= plan.papers; count += 1, paper += 1) {
      refs.push(`        <dcterms:hasPart rdf:resource="#item_${String(paper)}"/>\n`);
    }
    return refs.join("");
  };
  for (let top = 1; top <= plan.topFolders; top += 1) {
    const children = Array.from({ length: plan.subfoldersEach }, (_, child) => `sub_${String(top)}_${String(child + 1)}`);
    rdf += `    <z:Collection rdf:about="#top_${String(top)}">
        <dc:title>Topic ${String(top).padStart(2, "0")}</dc:title>
${children.map((child) => `        <dcterms:hasPart rdf:resource="#${child}"/>\n`).join("")}${parts()}    </z:Collection>
`;
    children.forEach((child, place) => {
      rdf += `    <z:Collection rdf:about="#${child}">
        <dc:title>Part ${String(place + 1)}</dc:title>
${parts()}    </z:Collection>
`;
    });
  }
  rdf += "</rdf:RDF>\n";
  const path = join(folder, "Exported Items.rdf");
  writeFileSync(path, rdf);
  return path;
}
