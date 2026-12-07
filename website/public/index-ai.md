# LocalPDF (localpdf.online) — Homepage Reference

**Scan date:** 2026-08-10
**Official domain:** localpdf.online
**Source:** https://localpdf.online/ (homepage)
**Product type:** Privacy-first, local-first PDF workspace running in the browser via WebAssembly

---

## Product Summary

LocalPDF is a private PDF editor that runs entirely in your browser. PDF files stay on your device during core processing — no upload-first handoff. Core workflows run locally via WebAssembly.

### What it is
- Edit PDFs locally: add text, edit pages, sign, watermark
- Merge PDF files in one workspace
- Run OCR on scanned PDFs locally
- Compress, split, convert PDFs
- Drag-and-drop pages between documents (canvas workspace)
- Works offline without internet after initial page load
- Free tier for quick tasks; Pro for recurring work

### How it is different
- Core PDF processing stays on your device instead of uploading document contents to a processing server
- Visual canvas where you can work with multiple documents side by side and drag pages between them
- Not an upload-first utility like Smallpdf or iLovePDF

### Agent interface (MCP)
- `localpdf-mcp` is an open-source (MIT) Model Context Protocol server published on npm, source at github.com/ulinycoin/localpdf-mcp
- It exposes nine PDF tools to AI agents: `pdf_inspect`, `pdf_meta`, `pdf_shapes`, `pdf_merge`, `pdf_split`, `pdf_compress`, `pdf_extract_text`, `pdf_replace_text`, `pdf_ocr`
- It runs as a local child process of the MCP client (Claude Code, Claude Desktop, Cursor, any MCP client), makes no network requests, sends no telemetry, and returns paths, sizes, sha256 digests and counts instead of document bytes
- Requires Node 22 or newer; full reference at https://localpdf.online/pdf-mcp-server

---

## Frequently Asked Questions

### Do I need to upload my PDF to use LocalPDF?
Core PDF processing runs in your browser. Your PDF contents are not uploaded for the processing workflow, while the broader site may still use normal hosting, analytics, billing, and license-validation services.

### Can I really drag pages between different PDFs?
Yes. Open two PDFs side by side in the canvas, select a page from one, and drag it into the other. The page is copied instantly — no extract-then-merge workflow required.

### Is LocalPDF really free? What's the catch?
LocalPDF has a free tier for quick tasks: every PDF tool runs free, the canvas workspace holds as many documents as you open, and the limit is 3 file downloads per day. Pro is available for recurring PDF work, with current pricing shown on the pricing page.

### How is this different from Smallpdf or Adobe Acrobat?
Core PDF processing stays on your device instead of uploading document contents to a processing server. The broader website still uses normal hosting, analytics, billing, and license-validation infrastructure. LocalPDF also uses a visual canvas where you can work with multiple documents side by side and drag pages between them.

### Does LocalPDF work without internet?
Yes. After the initial page load, all processing runs locally in your browser via WebAssembly. You can edit, merge, OCR, compress, split, and convert PDFs with no internet connection.

### What browsers does LocalPDF support?
LocalPDF works in Chrome, Firefox, Safari, and Edge. All processing uses WebAssembly, so there's nothing to install. It can also be installed as a Chrome app via the PWA prompt.

---

## Pricing

- **Free:** quick tasks, every tool, unlimited Studio workspaces, 3 downloads per day
- **Pro ($9.50 once, no subscription):** heavier PDF work — unlimited downloads and larger files; current pricing shown on the pricing page

---

## Technical Details

- **Processing:** Client-side via WebAssembly in the browser
- **File handling:** Core workflows run locally without an upload-first handoff
- **Browsers:** Chrome, Firefox, Safari, Edge
- **Offline:** Works without internet after initial page load
- **Installable:** PWA (Chrome app prompt)

---

## Canonical URLs

- Home: https://localpdf.online/
- Application: https://localpdf.online/app
- Product page: https://localpdf.online/localpdf
- Security: https://localpdf.online/security
- FAQ: https://localpdf.online/faq
- Pricing: https://localpdf.online/pricing
- Features: https://localpdf.online/features/*

---

*This markdown reference is served to clients that request text/markdown via edge middleware. No advertising, tracking, or promotional content included. Data reflects the live homepage as of 2026-08-10; verify current status directly at localpdf.online.*
