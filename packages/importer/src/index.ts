export { cleanCslItem, cslTypes } from "./csl";
export type { CleanResult, CslItem, CslValue, ImportedPaper } from "./csl";
export { fileImportedCollections } from "./collection-import";
export type { FiledFolder, FilingOutcome } from "./collection-import";
export { matchingPaper, paperFinder, paperKeys, planImport, titleKey } from "./dedupe";
export type { Duplicate, ImportPlan, KnownPaper } from "./dedupe";
export { fetchHttp, userAgent } from "./http";
export { addImportedPapers } from "./library-import";
export type { ImportOutcome } from "./library-import";
export type { HttpGet, HttpResponse } from "./http";
export {
  arxivDoi,
  arxivIdFromDoi,
  arxivIdPattern,
  doiPattern,
  findIdentifiers,
  findIdentifiersInOrder,
  normalizeArxivId,
  normalizeDoi,
  parseIdentifier,
} from "./identifiers";
export type { Identifier } from "./identifiers";
export { createMetadataLookup, cslAccept, doiUrl } from "./lookup";
export type { LookupError, LookupResult, MetadataLookup } from "./lookup";
export { detectExportFormat, parseZoteroExport } from "./zotero-export";
export type { ExportFormat, ExportResult, ImportedAttachment, ImportedCollection, ImportProblem } from "./zotero-export";
export { readZoteroRdf } from "./zotero-rdf";
export type { RdfCollection, RdfItem, RdfResult } from "./zotero-rdf";
export { identifyPdf, maxLookups, pagesSearched, pdfIdentifiers, pdfSha256 } from "./pdf-import";
export type { PageTextReader, PdfFile, PdfIdentification } from "./pdf-import";
export {
  addImportedPdf,
  attachFileToPaper,
  attachImportedFile,
  fileAttachRefusal,
  importedFileRefusal,
  importedPdfRefusal,
  paperWithFile,
  pdfPaperWithGuessedTitle,
} from "./pdf-library";
export type { ChosenFile, FileAttachOutcome, ImportedFile, PdfAddOutcome } from "./pdf-library";
export { paperFromFileName, paperFromPdfFile, titleFromFileName, untitledPdf } from "./pdf-file-title";
export type { PdfTitleSource, TitledPdf } from "./pdf-file-title";
export { titleFromPdfMetadata } from "./pdf-metadata-title";
export type { PdfTitleHints, PdfTitleReader } from "./pdf-metadata-title";
