/**
 * Changelog entries, newest first. Dates are ship dates, not build numbers:
 * LocalPDF is a website, so every visitor is already on the newest version.
 * Keep each entry short and in user language — this page is read by people
 * deciding whether the product is alive and by models citing what changed.
 */
export type ChangelogEntry = {
  date: string;
  title: string;
  summary: string;
  items: string[];
  links?: { label: string; href: string }[];
};

export const changelog: ChangelogEntry[] = [
  {
    date: '2027-01-02',
    title: 'Fewer clicks from file to finished PDF',
    summary:
      'The Studio download button now saves the active workspace in one click, the Merge PDF page merges two picked files right away, and the editor has a Save & close button.',
    items: [
      'Download in the Studio header exports the active workspace immediately; rename, share to phone and the redaction certificate are under the adjacent export options button.',
      'Opening Studio from the Merge PDF page with two PDFs selected merges them into one document without an extra Merge click; three or more files still wait for you to pick.',
      'While editing, Save & close applies pending changes and returns to the canvas in one step instead of Save followed by Back to canvas.',
      'Saving a PDF whose name already ends in .pdf keeps the name as is instead of turning invoice.pdf into invoice.pdf.pdf.',
    ],
    links: [
      { label: 'Merge PDF', href: '/features/merge-pdf' },
      { label: 'Edit PDF', href: '/features/edit-pdf' },
    ],
  },
  {
    date: '2026-12-29',
    title: 'Official LocalPDF Chrome extension now has its own page',
    summary:
      'The site now names the one Chrome extension published by LocalPDF.online — “LocalPDF - Private PDF Companion” — and explains what it does, what access it asks for, and where it hands your file.',
    items: [
      'New /chrome-extension page: the PDF button in Chrome, the side panel of tools, one-click handoff to LocalPDF Studio, and the permissions the listing requests.',
      'The homepage, the official LocalPDF page, the footer and the AI-readable site notes now state the official extension name instead of saying no official extension exists.',
      'Every feature page links to the extension; local PDFs work after enabling “Allow access to file URLs” in Chrome.',
    ],
    links: [
      { label: 'Chrome extension', href: '/chrome-extension' },
      { label: 'Official LocalPDF page', href: '/localpdf' },
    ],
  },
  {
    date: '2026-12-22',
    title: 'Privacy Check now catches text hidden in PDF bookmarks',
    summary:
      'Bookmark titles live in the PDF outline, outside page content, so a whiteout or a cleaned file could still show the removed heading in the reader’s bookmarks panel.',
    items: [
      'Privacy Check and the redaction check now report bookmark titles as hidden structure and show them in the report.',
      'Cleaning removes the whole /Outlines tree from the PDF, so the removed text is gone from the saved file and from its raw bytes too.',
      'Whiteout verification fails when a bookmark title still contains a redacted string.',
    ],
  },
  {
    date: '2026-12-18',
    title: 'Clearer brand: LocalPDF.online is the official site',
    summary:
      'The homepage and official-site page now state plainly that LocalPDF.online is the site and that browser extensions named LocalPDF Studio are third-party products.',
    items: [
      'Homepage title, H1 and Organization/WebSite structured data now name LocalPDF.online.',
      'A brand fact block and FAQ answer clarify that “LocalPDF Studio” browser extensions are not published or operated by LocalPDF.online.',
      'The disambiguation page lists third-party extensions, and the AI-readable site notes carry the same fact.',
    ],
  },
  {
    date: '2026-12-18',
    title: 'Downloading an edited multi-page PDF no longer bloats the file',
    summary:
      'The canvas export now copies all pages from a source document in one batch, so pictures and fonts shared by many pages are stored once instead of being cloned for every page.',
    items: [
      'A 71-page 20 MB collection that used shared images on most pages was coming out as a 286 MB download; after the fix it stays around 20 MB (about 24 MB with one edited page).',
      'Page order, rotations, merging pages from different files and duplicated pages work exactly as before.',
    ],
  },
  {
    date: '2026-12-17',
    title: 'Whiteout no longer touches neighbouring lines on tight headings',
    summary:
      'The cover behind an edited line is now sized to the actual ink of that line, so display headings with tight line spacing keep the line above and below intact.',
    items: [
      'Picking up a line measures the real glyph extents of the text instead of assuming a fixed 1.2em box.',
      'Large headings whose line pitch is smaller than their font size no longer have the next line clipped by the white background.',
    ],
  },
  {
    date: '2026-12-17',
    title: 'Edit a multi-page document without leaving the tool',
    summary:
      'The Edit workspace now has page controls, so you can flip through pages, make changes on several of them and save them together.',
    items: [
      'Previous/Next page buttons and a Page X / Y indicator in the editor header; PageUp and PageDown also flip pages.',
      'Unsaved edits stay on their page while you move around; Save applies every changed page in one go and Undo Save reverts the whole batch.',
      'Leaving the editor with unsaved changes on any page still asks before discarding.',
    ],
  },
  {
    date: '2026-12-17',
    title: 'Auto-TOC finds headings in Russian and other non-Latin documents',
    summary:
      'The heading filter only accepted a Latin capital as the start of a heading, so documents in Russian, Greek and other non-Latin scripts came back with zero headings and no page numbers.',
    items: [
      'Heading detection now accepts an uppercase first letter in any script, so titles like «Приготовление» are found together with their page numbers.',
      'All-caps detection now works for non-Latin alphabets and no longer mistakes uncased scripts such as CJK for all-caps text.',
      'Generating the TOC page no longer fails on stray control characters from PDF text extraction, and headings in scripts the TOC font lacks fall back to placeholders instead of breaking the whole export.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Edited text keeps the document font and stays on its line',
    summary:
      'Clicking a line in Text edit now shows it in the typeface the PDF actually uses, and saving writes the edit back in that same font instead of redrawing it in a heavier substitute face.',
    items: [
      'The inline preview uses the font embedded in the document, so the picked-up line is not thicker than the text around it.',
      'The white background behind an edited line no longer covers the line above or clips the line below; the text stays on its original baseline.',
      'Saving now edits a line in place even when its font declares a few extra character mappings for codes the text does not use — the original weight and colour are kept.',
      'If a font remaps a character the edit does write, the editor still avoids drawing the wrong glyph.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Text editing stays readable on small-format PDF pages',
    summary:
      'Clicking a line in Text edit no longer shrinks it to a few pixels on small PDF pages, and word spaces between text runs survive the edit.',
    items: [
      'The inline preview now scales text to the rendered page, so a 4.5 pt line stays readable instead of collapsing when picked up.',
      'Word spaces between separate text runs are kept when a line is edited, so saving does not glue words together.',
    ],
  },
  {
    date: '2026-12-15',
    title: 'Compress PDF to a target size — 200 KB, 500 KB or 1 MB',
    summary:
      'The Compress panel now has one-click size presets and exact target pages for the limits portals and email gateways enforce.',
    items: [
      'Pick 200 KB, 500 KB or 1 MB in Compress PDF, or type a custom size in MB. The engine lowers image quality step by step and stops as soon as the file fits.',
      'The panel states that the last passes reduce color images to grayscale to meet the target.',
      'The result card says honestly when the target was not reached and shows the smallest local result instead of claiming a fit.',
      'Three landing pages open Studio with the matching preset armed: compress PDF to 200 KB, to 500 KB, and to 1 MB.',
    ],
    links: [
      { label: 'Compress to 200 KB', href: '/features/compress-pdf-to-200-kb' },
      { label: 'Compress to 500 KB', href: '/features/compress-pdf-to-500-kb' },
      { label: 'Compress to 1 MB', href: '/features/compress-pdf-to-1-mb' },
    ],
  },
  {
    date: '2026-12-14',
    title: 'Auto-TOC works on free documents of any length',
    summary:
      'The 5-page free limit on Auto-TOC is gone. Tools are free on every plan; only taking a file out counts against the daily download limit.',
    items: [
      'Auto-TOC now parses and builds a table of contents for a document of any page count on the free plan.',
      'The old wall contradicted the pricing model: processing is free, and the free plan limits downloads to 3 a day (Pro $9.50 once removes the limit).',
    ],
    links: [{ label: 'Auto-TOC', href: '/features/auto-toc-pdf' }],
  },
  {
    date: '2026-12-07',
    title: 'The MCP server can now show what hides inside a PDF',
    summary:
      'Two read-only tools joined localpdf-mcp: one returns the full metadata picture, the other reports text that still copies from under a filled box or an image.',
    items: [
      'pdf_meta returns the whole info dictionary, XMP presence, attachments with sizes, annotations, form fields and how many times the file was saved.',
      'pdf_shapes walks each page in paint order and lists fills and images with their rectangles, plus the text runs sitting under a shape drawn later.',
      'Both are read-only and metadata-only, so the agent learns what is wrong without the document body entering its context.',
    ],
    links: [{ label: 'PDF MCP server', href: '/pdf-mcp-server' }],
  },
  {
    date: '2026-12-07',
    title: 'Connect your own agent from inside Studio',
    summary:
      'Claude Code, Cursor and other MCP clients can work with your PDFs through a server that runs on your machine. Studio now shows the command, a starting prompt and what the agent may touch.',
    items: [
      'A new Agent panel in the Studio rail: copy the install command, copy a ready prompt, read the list of tools.',
      'The panel states the privacy model in plain words: the server starts on your computer, there is no account and no API key, and your file never reaches our servers.',
      'The same panel works before you upload anything, so setting up an agent is not tied to a document.',
    ],
    links: [{ label: 'PDF MCP server', href: '/pdf-mcp-server' }],
  },
  {
    date: '2026-12-07',
    title: 'Privacy Check now tells you whether covered text still copies',
    summary:
      'Text under a black box usually stays in the file. Privacy Check now finds it, names the page and the words, and cleaning removes it before the file goes on.',
    items: [
      'Privacy Check reports text that a later fill or image covers, with the page and the words that still copy.',
      'Cleaning removes that text too, then reads the file again before reporting the result.',
      'The number of incremental saves is listed: an older revision of the file can still hold the original text.',
      'New page: /features/check-redacted-pdf, for files somebody else sent you.',
    ],
    links: [{ label: 'Check a redacted PDF', href: '/features/check-redacted-pdf' }],
  },
  {
    date: '2026-12-07',
    title: 'A German landing page, and merge answers the upload question',
    summary:
      'LocalPDF now has a German start page, and the merge page explains in plain words why nothing is uploaded, what the limit actually is, and how to verify it yourself.',
    items: [
      'Deutsch: die neue Seite /de erklärt lokale PDF-Bearbeitung ohne Upload und ohne Konto.',
      'The merge page now has sections on merging without uploading, the real download limit and a Network-tab check.',
      'Localization links (hreflang) cover English, German, Japanese and Chinese, and the language menu includes Deutsch.',
    ],
    links: [
      { label: 'Deutsch', href: '/de' },
      { label: 'Merge PDF', href: '/features/merge-pdf' },
    ],
  },
  {
    date: '2026-12-07',
    title: 'The yearly plan is gone — one price, $9.50, forever',
    summary:
      'Pro is a single one-time purchase now. The yearly $39.99 subscription was retired, so there is exactly one paid offer and nothing renews.',
    items: [
      'The pricing page offers one plan: Pro Lifetime for $9.50, paid once.',
      'Older yearly subscriptions bought before December 2026 keep working; only new yearly sales stopped.',
      'License keys still restore Pro on any device.',
    ],
    links: [{ label: 'Pricing', href: '/pricing' }],
  },
  {
    date: '2026-12-05',
    title: 'Pro Lifetime is now $9.50',
    summary:
      'The one-time Pro licence costs $9.50 with no code and no campaign window. The old $19 list price and the Black Friday discount code are gone for good.',
    items: [
      'Pro Lifetime is a flat $9.50 one-time payment: no discount code, no countdown, nothing to apply at checkout.',
      'Every price on the site now says $9.50 — the pricing page, the FAQ, the comparison pages and the in-app upgrade prompts.',
      'If you bought Pro earlier at a higher price, your licence does not change.',
    ],
    links: [{ label: 'Pricing', href: '/pricing' }],
  },
  {
    date: '2026-12-01',
    title: 'OCR reads a tilted phone photo of a page',
    summary:
      'OCR now straightens a page before reading it and stops erasing the grey detail the reader needs, so a photo taken at a slight angle no longer turns into noise.',
    items: [
      'Each page is checked for tilt before OCR and rotated back to level. A 2–7° lean is enough for the reader to lose the text: on the benchmark a 6° page went from 58.6% character errors to 5.5%, and an invoice from 57.5% to 6.3%.',
      'The normal pass now keeps grey levels instead of flattening the page to pure black and white. Flattening turned a readable invoice into 97.9% errors because thin photo strokes break apart at the threshold; the retry pass, which only runs after a failed read, still thresholds and despeckles.',
      'Contrast stretching only runs when the page actually has dark ink. On a sparse invoice the old stretch mapped paper to black, which was the same failure from the other side.',
      'Fast mode is unchanged: it already skips preprocessing to keep the first quick pass quick.',
    ],
  },
  {
    date: '2026-11-30',
    title: 'One click to copy the MCP install command',
    summary:
      'The PDF MCP server page now has Copy buttons next to the install command and the JSON config, so an agent setup does not start with a hand-selected line.',
    items: [
      'Each command block has a Copy button: one for "claude mcp add localpdf -- npx -y localpdf-mcp" and one for the JSON mcpServers config.',
      'The button shows "Copied" for a moment and then returns, with no alert.',
      'It works on a phone and from the keyboard, and the code block itself is unchanged.',
      'A click records the same install-intent signal as copying the text by hand, so install interest is visible without reading anything from the clipboard.',
    ],
    links: [{ label: 'PDF MCP server', href: '/pdf-mcp-server' }],
  },
  {
    date: '2026-11-28',
    title: 'A cleaned file keeps the words around each match',
    summary:
      'The privacy cleaner now removes only the text it found: covers are white gaps instead of black bars, and the line next to a match stays untouched.',
    items: [
      'Covers are painted white, not black. The text under a match is removed from the file, so a white gap reads as a blank space instead of a heavy black bar.',
      'A cover stays inside its own line again: it is shorter than the line box, so it no longer touches the line above.',
      'Text widths come from the font itself. The previous estimate counted both bytes of every character in the embedded two-byte font and almost doubled a word, so words outside the match were swept in and removed — the line "kontrolbraucienu ar vieglo automobili, valsts" lost half of itself next to a redacted personal code.',
      'When a rect only covers part of a line, cleaning now takes just the lines whose baseline is inside the rect; the nearest line above is never pulled in as a fallback.',
      'Filled form fields are still flattened, and every match is still cleaned in its own pass. The certificate is still withheld until the re-check finds nothing.',
      'The result screen keeps the "Back to canvas" button and the readable certificate button.',
      'The findings list now has real layout rules: on a phone the label and the value no longer run together ("Email addressesanna.k@example.com"), and long values wrap inside the panel instead of pushing it off screen.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-28',
    title: 'The privacy check can hand you a certificate',
    summary:
      'When every check on the cleaned file passes, Pro saves a JSON certificate with the before and after hashes and the result of each check.',
    items: [
      'The metadata check reads the file for real: Author, Title, Subject, the XMP packet, JavaScript actions and attachments have to be gone before a file counts as clean.',
      'That check used to be a stub that always reported pass. It now parses the Info dictionary, so a leftover author name fails the redaction check instead of being reported as clean.',
      'The privacy check offers "Download certificate (Pro)": localpdf-certificate.json names the file hashes, the removed findings (as SHA-256, never plain text), the checks and the counts.',
      'The redaction certificate stays free — the Pro gate applies only to the privacy check certificate.',
      'Certificate downloads report through the same download metric as every other file leaving the app.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-28',
    title: 'A privacy check before you send a file on',
    summary:
      'Studio inspects the document on screen for contact details, payment numbers and hidden structure, and cleans a copy — all in the browser.',
    items: [
      'New Privacy Check in the tool rail: emails, phone numbers, IBANs, card numbers, ID and passport numbers, and CONFIDENTIAL / NDA markings.',
      'Hidden structure is listed too: author and title metadata, XMP packet, JavaScript, embedded files, annotations and filled form fields.',
      'The text check runs on the document as uploaded, so flattening cannot hide the metadata it is looking for.',
      'Cleaning removes the text under the match, strips that structure and then re-checks the result before the copy lands on the canvas.',
      'Scanned pages without a text layer are counted and named — they are not searched for words.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-27',
    title: 'Whiteout removes text even when a line is one text run',
    summary:
      'A redaction box now finds the text it covers in PDFs that draw a whole line as a single run.',
    items: [
      'The matcher compared only where a run starts, so a run beginning left of the box was left in the file while the black rectangle was painted over it.',
      'Runs are now matched by their horizontal extent, so the text under the box is removed from the stream — and stays gone when someone extracts text.',
      'A run that covers more than the box is removed as a whole, which is the safe direction for redaction.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-27',
    title: 'Redaction checks are described exactly as they run',
    summary:
      'The redaction page no longer claims a metadata check that has not been implemented yet.',
    items: [
      'Checked today, and said so: the removed strings, annotations and raw bytes.',
      'Metadata joined the check list in the code as a stub that always passed; it is now named in the page only when the pre-send privacy audit ships with real stripping.',
      'Nothing changes in what a passing redaction offers: the PDF download and the certificate stay free.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-27',
    title: 'Studio workspaces are unlimited on every plan',
    summary:
      'The wall now lives where the business model says it should: at the download, not at the fourth document you open.',
    items: [
      'Free opens as many documents as you want in the canvas — the three-workspace cap is gone.',
      'Free still includes three downloads per day; Pro removes that limit and allows larger files.',
      'The workspace upsell modal no longer interrupts file import, new workspaces or exports.',
      'Pricing, FAQ, comparison pages and the in-app copy were updated to say exactly that.',
    ],
    links: [{ label: 'Pricing', href: '/pricing' }],
  },
  {
    date: '2026-11-27',
    title: 'localpdf-mcp 0.1.4 and a page for AI agents',
    summary:
      'The offline PDF engine for AI agents is public on npm and in the official MCP Registry, with a Dockerfile for self-hosters.',
    items: [
      'Seven tools: inspect, merge, split, compress, extract text, replace text, OCR — all local.',
      'Results are metadata (paths, sizes, checksums, counts), never document bytes or text, so an agent cannot leak your file.',
      'Nodes 20 or older now stop with a clear message instead of crashing inside pdf.js.',
      'The MCP page is available to models as markdown via Accept: text/markdown.',
    ],
    links: [
      { label: 'PDF MCP Server', href: '/pdf-mcp-server' },
      { label: 'npm package', href: 'https://www.npmjs.com/package/localpdf-mcp' },
    ],
  },
  {
    date: '2026-11-26',
    title: 'Redaction you can verify',
    summary:
      'Whiteout deletes the text under the box and the saved file is checked afterwards — the page now explains that workflow.',
    items: [
      'Redaction removes the text operators under the box before the cover is drawn.',
      'The saved file is re-opened and checked for extractable text, metadata, annotations and raw byte leftovers.',
      'A certificate with input/output SHA-256 and hashes of the removed strings is offered only when every check passes.',
      'The converter page stopped promising PDF to Word: Word, Excel and images convert into PDF, not back.',
    ],
    links: [{ label: 'Redact PDF', href: '/features/redact-pdf' }],
  },
  {
    date: '2026-11-25',
    title: 'OCR stops returning garbage on PDFs with embedded text',
    summary:
      'Some PDFs produced text shifted by a constant offset because the browser engine was not started; now the real engine runs or the text is rejected and OCR takes over.',
    items: [
      'The pdf.js worker is configured inside the tool worker, so the browser path reads the real text layer.',
      'Mis-decoded text (control characters, one-letter tokens) is rejected instead of passed off as OCR output.',
      'A regression test uses the file that reported the bug.',
    ],
    links: [{ label: 'OCR PDF', href: '/features/ocr-pdf' }],
  },
  {
    date: '2026-11-25',
    title: 'Share to phone works again',
    summary:
      'The share host started wrapping downloads in an HTML page, which broke the encrypted share link. The receiver now resolves the real file first.',
    items: [
      'Shared links open the download page, follow the signed direct link and decrypt only the real file.',
      'An HTML page is no longer fed to the decryptor, so the "E2EE decryption failed" error is gone.',
    ],
  },
  {
    date: '2026-11-23',
    title: 'Arabic and Hebrew edits are no longer mirrored',
    summary:
      'RTL text is now painted from the browser canvas instead of writing logical-order codes into a visual-order stream, which used to reverse the line.',
    items: [
      'Editing right-to-left text keeps the words in the right order and joins the letters correctly.',
      'The source font is no longer reused for RTL runs; a rasterised line replaces it.',
      'Latin, Cyrillic, Greek and CJK runs still use the original font where it can be reused.',
    ],
    links: [{ label: 'Edit PDF', href: '/features/edit-pdf' }],
  },
  {
    date: '2026-11-23',
    title: 'Edits in CJK PDFs stay searchable',
    summary:
      'Lines re-rendered from the page image now carry an invisible text layer built from a glyph-less font, so the result can still be found and copied.',
    items: [
      'Each rasterised run gets its own hidden font with /ToUnicode, sized from measured per-character advances.',
      'Text extraction from the saved PDF returns the edited line.',
      'Arabic and Hebrew keep the visual raster without a fake search layer, because bidi reordering is not stable there yet.',
    ],
  },
  {
    date: '2026-11-22',
    title: 'Text edits reuse the document’s own font',
    summary:
      'Composite runs in CFF/OpenType fonts (common in Japanese and Chinese exports) are patched in place instead of being substituted or rasterised.',
    items: [
      'CIDFontType0 fonts with FontFile3 are read and patched with the same CIDs.',
      'Empty /W arrays fall back to /DW; widths are checked per CID before a character is accepted.',
      'The overlay cover colour is sampled from the page itself, so a white box no longer appears on tinted or dark backgrounds.',
    ],
    links: [{ label: 'Edit PDF', href: '/features/edit-pdf' }],
  },
];
