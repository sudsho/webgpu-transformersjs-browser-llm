# Sample PDFs

Two small redacted stubs live here for local sanity testing.

- `hipaa_faq_stub.txt` - a two-paragraph plain-text stand-in for a HIPAA FAQ. Rename to `.pdf` and re-print via a PDF printer for a real test.
- `lease_snippet_stub.txt` - three paragraphs from a fictional residential lease.

We keep these as plain text in the repo instead of shipping actual PDFs so the diff stays readable and the repo stays small. The app's ingest path assumes PDFs, so for a real end-to-end test point the file input at a PDF from your own machine.
