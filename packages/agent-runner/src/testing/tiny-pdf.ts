export interface TinyLine {
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

function escapePdf(text: string): string {
  return text.replaceAll("\\", "\\\\").replaceAll("(", "\\(").replaceAll(")", "\\)");
}

function stream(lines: readonly TinyLine[]): string {
  return lines.map((line) => `BT /F1 12 Tf ${String(line.x)} ${String(line.y)} Td (${escapePdf(line.text)}) Tj ET`).join("\n");
}

export interface TinyInfo {
  readonly title?: string;
  readonly producer?: string;
  readonly creator?: string;
  readonly xmpTitle?: string;
}

function infoDictionary(info: TinyInfo): string {
  const entries = [
    info.title === undefined ? "" : `/Title (${escapePdf(info.title)})`,
    info.producer === undefined ? "" : `/Producer (${escapePdf(info.producer)})`,
    info.creator === undefined ? "" : `/Creator (${escapePdf(info.creator)})`,
  ];
  return `<< ${entries.filter((entry) => entry !== "").join(" ")} >>`;
}

function xmpPacket(title: string): string {
  return [
    '<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>',
    '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
    '<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
    '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">',
    `<dc:title><rdf:Alt><rdf:li xml:lang="x-default">${title.replaceAll("&", "&amp;").replaceAll("<", "&lt;")}</rdf:li></rdf:Alt></dc:title>`,
    "</rdf:Description>",
    "</rdf:RDF>",
    "</x:xmpmeta>",
    '<?xpacket end="w"?>',
  ].join("\n");
}

export function tinyPdf(pages: readonly (readonly TinyLine[])[], info: TinyInfo = {}): Uint8Array {
  const objects: string[] = [];
  const pageIds = pages.map((_, index) => 4 + index * 2);
  const infoId = 4 + pages.length * 2;
  const metadataId = infoId + 1;
  objects[1] = info.xmpTitle === undefined ? "<< /Type /Catalog /Pages 2 0 R >>" : `<< /Type /Catalog /Pages 2 0 R /Metadata ${String(metadataId)} 0 R >>`;
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${String(id)} 0 R`).join(" ")}] /Count ${String(pages.length)} >>`;
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  pages.forEach((lines, index) => {
    const pageId = 4 + index * 2;
    const content = stream(lines);
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${String(pageId + 1)} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${String(content.length)} >>\nstream\n${content}\nendstream`;
  });
  objects[infoId] = infoDictionary(info);
  if (info.xmpTitle !== undefined) {
    const packet = xmpPacket(info.xmpTitle);
    objects[metadataId] = `<< /Type /Metadata /Subtype /XML /Length ${String(packet.length)} >>\nstream\n${packet}\nendstream`;
  }
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = body.length;
    body += `${String(id)} 0 obj\n${objects[id] ?? ""}\nendobj\n`;
  }
  const xref = body.length;
  body += `xref\n0 ${String(objects.length)}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) {
    body += `${String(offsets[id] ?? 0).padStart(10, "0")} 00000 n \n`;
  }
  body += `trailer\n<< /Size ${String(objects.length)} /Root 1 0 R /Info ${String(infoId)} 0 R >>\nstartxref\n${String(xref)}\n%%EOF\n`;
  return new TextEncoder().encode(body);
}
