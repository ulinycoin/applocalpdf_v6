import type { FeaturePageData } from '../featurePages';

/**
 * Landing page for people who received a "redacted" PDF and want to know whether the hidden text
 * still copies. The check itself lives in the Studio Privacy Check panel, so the CTA carries
 * `appTool: 'privacy-audit'` instead of a canvas tool.
 */
export const check_redacted_pdf: FeaturePageData = {
  slug: 'check-redacted-pdf',
  title: 'Check a Redacted PDF — Is the Hidden Text Really Gone?',
  metaTitle: 'Check If a PDF Is Really Redacted — Free Local Test | LocalPDF',
  metaDescription:
    'Someone sent you a PDF with black boxes. Check whether the text under them still copies, and clean the file before you pass it on. Runs in your browser, no upload.',
  canvasTool: null,
  appTool: 'privacy-audit',
  intro:
    'A black rectangle is a promise, not a proof. Before you send a marked-up contract, an invoice or a court filing onward, check whether the words under the box still copy out of the file.',
  eyebrow: 'Redaction check',
  capabilities: [
    'Find text runs that a later fill or image covers',
    'Show which page and which words are still copyable',
    'Report author metadata, XMP, scripts, attachments, annotations, form values and bookmark titles',
    'Clean the file locally and check it again after cleaning',
  ],
  whyLocal: [
    'The file you are checking is often the one with bank details, ID numbers or a client name in it. Uploading it to a checker hands the leak to a third party.',
    'The check runs in a Web Worker inside the tab: the PDF is read from disk, parsed there and never posted anywhere.',
    'The cleaned copy is written on your device, so the certificate describes a file that never left it.',
  ],
  howItWorks: [
    'Open the checker and drop in the PDF you received.',
    'Read the verdict: text under a cover, hidden structure (including bookmark titles), or clean.',
    'Optionally clean the file, which removes the text and re-checks the result.',
  ],
  useCases: [
    'A contract arrived with black boxes over the salary table',
    'An invoice has client IDs covered with white rectangles',
    'A scanned exhibit has an image pasted over part of the page',
  ],
  proofTitle: 'A cover is not a deletion',
  proofBody:
    'Most redaction tools paint a rectangle on top of the page. The text stays in the content stream and copies out — that is how redacted court filings and leaked contracts reach the news.',
  objectionTitle: 'What the check cannot see',
  objectionBody:
    'If the words were already deleted from the file, there is nothing left to find: the checker reports clean. If the hidden text is part of an image (a scan with a box drawn over it), the text is not in the text layer at all, so the checker cannot promise pixels are gone — it reports the image, not its contents.',
  ctaNote: 'Open the checker, load the file and read the verdict before you forward it.',
  sections: [
    {
      title: 'How a redacted PDF can still leak text',
      paragraphs: [
        'A PDF page is a stack of instructions: draw this text, then draw this rectangle over it. A redaction app that only adds the rectangle leaves the text instruction in the file. Select-all and copy, or a text extraction tool, still returns the covered words.',
        'The checker reads the page instructions in order and looks for text that appears before a fill or an image that covers it. It reports the page, the words and whether a shape or an image is on top.',
      ],
    },
    {
      title: 'Text under a cover, or a truly clean file',
      paragraphs: [
        'A real redaction removes the characters from the content stream and repaints the page. When that happened, the checker finds nothing under the cover and reports clean.',
        'When the text is still there, cleaning in LocalPDF deletes the run and paints the cover white, then runs the whole check again on the result — the same verification path the Pro certificate is built from.',
      ],
    },
    {
      title: 'Hidden structure travels with the file',
      paragraphs: [
        'Redaction is not only about the visible page. Author and title metadata, the XMP packet, JavaScript, attached files, annotations, filled form fields and bookmark titles in the PDF outline all survive a simple cover-up and are easy to pull out of the file.',
        'The check lists each of them, and the cleaner removes them together with the covered text.',
      ],
    },
  ],
  intentSection: {
    title: 'Who needs this check',
    intro: 'The moment a file with covered content leaves your hands, the question stops being theoretical.',
    items: [
      {
        title: 'Legal and HR teams',
        body: 'Contracts, settlement drafts and personnel files arrive with boxes over names and salaries. Verify before the file goes to the other side.',
      },
      {
        title: 'Accounting',
        body: 'Bank details, VAT numbers and client IDs are routinely covered rather than deleted. One copy-paste proves whether the cover worked.',
      },
      {
        title: 'Anyone forwarding a redacted scan',
        body: 'A screenshot pasted over a scan hides pixels, not text in the layer underneath — and the check tells you which of the two you are looking at.',
      },
    ],
  },
  quickAnswers: [
    {
      question: 'How can I tell if a PDF is properly redacted?',
      answer:
        'Open it in LocalPDF and run Privacy Check. It reports text that still sits under a fill or an image, plus author metadata, scripts, attachments, annotations, form values and bookmark titles from the PDF outline. A properly redacted file comes back clean.',
    },
    {
      question: 'Is it safe to check a confidential PDF here?',
      answer:
        'Yes. The file is read from your disk and parsed in a Web Worker in the browser tab. It is not uploaded, and nothing about its contents leaves the device.',
    },
    {
      question: 'Does the check work on scans?',
      answer:
        'Partly. A scan has no text layer, so covered words are pixels and cannot be extracted — the checker reports the image rather than its contents. Run OCR first if you need the text itself.',
    },
    {
      question: 'Can I fix the file after the check?',
      answer:
        'Yes. Cleaning removes the text under covers, strips the hidden structure and checks the result again. The cleaned copy lands on the canvas, where you can export it as usual.',
    },
    {
      question: 'Is the check free?',
      answer:
        'The check and the cleaning are free. Exporting files counts toward the free plan of 3 downloads a day; Pro is a one-time $9.50 and removes that limit.',
    },
  ],
  monetizationBlock: {
    eyebrow: 'After the check',
    title: 'Clean the file, then prove it',
    body: 'Cleaning is free. Export the cleaned PDF from the canvas, and on Pro download the verification certificate with the SHA-256 of the file before and after the clean.',
    primaryCtaLabel: 'Check a PDF now',
    secondaryCtaLabel: 'How the certificate works',
  },
  blogLinks: [
    { href: '/features/redact-pdf', title: 'Redact a PDF so the text is really gone' },
    { href: '/blog/pdf-privacy-checklist-before-sharing-contracts-or-invoices', title: 'A privacy checklist before sharing a contract or invoice' },
  ],
};
