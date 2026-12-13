# Import test data

Tests never use the network. They replay the responses in `fixtures/doi-org/`.

Every file there says where it came from in its `source` field:

- `hand-written`: written by hand in the shape doi.org returns (Crossref CSL JSON for `nature14539`, DataCite CSL JSON for the arXiv records, the HTML pages doi.org sends for a missing DOI or a record without CSL). The development environment that wrote them could not reach doi.org.
- `recorded`: captured from the live service by `pnpm --filter @kowhai/importer record`.

To replace the hand-written files with real responses, run that command on a computer that can reach doi.org, check the diff, and commit it. The tests must still pass.

`fixtures/zotero/` holds a 20-paper Zotero export in both formats (`library.json` CSL JSON, `library.bib` BibTeX) in the layout Zotero 7 writes. Four papers are real (with their real DOIs or arXiv ids); the other sixteen are made up and use the `10.5555` test prefix. Ezard's own 20-paper export replaces them before phase 1 #2 is called done.
