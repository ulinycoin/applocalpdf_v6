import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Content for /features/ocr-pdf.
 * One file per page so the sitemap can date each URL from the file that actually changed.
 */
export const ocr_pdf: FeaturePageData = {
    slug: 'ocr-pdf',
    title: 'OCR PDF Locally — Extract Text from Scans Without Upload',
    metaTitle: 'OCR PDF Locally — Free, No Upload, Extract Text | LocalPDF',
    metaDescription: 'Extract text from scanned PDFs locally — no upload, no server. Free OCR runs in your browser via WebAssembly. Make scans searchable in seconds, works offline.',
    intro: 'OCR is a trust-heavy workflow because scanned PDFs often contain legal, medical, or financial information. LocalPDF makes it private and fast.',
    canvasTool: FEATURE_PAGE_CANVAS_TOOLS['ocr-pdf'],
    eyebrow: 'OCR PDF',
    capabilities: [
      'Extract text from scanned PDFs',
      'Produce searchable document output',
      'Keep OCR work close to the original file source',
    ],
    whyLocal: [
      'Scanned records are often the documents users least want to upload. OCR in the browser means the scan is never sent to a server to be read.',
      'OCR already takes time; removing the network handoff saves critical seconds per file.',
      'A local-first OCR workflow processes scans directly in the browser via WebAssembly, typically extracting text at 1-2 seconds per page.',
    ],
    howItWorks: [
      'Open OCR PDF in LocalPDF.',
      'Load a scanned PDF.',
      'Run OCR and export the searchable result.',
    ],
    useCases: [
      'Make a scanned agreement searchable',
      'Extract text from archive documents',
      'Prepare image-heavy PDFs for internal search and reuse',
    ],
    proofTitle: 'Turn scans into searchable PDFs with less exposure',
    proofBody: 'OCR is a trust-heavy workflow because scanned documents often contain sensitive information. Users need a clear path from scan to searchable output.',
    objectionTitle: 'What users are worried about',
    objectionBody: 'Scanned PDFs are often the files users most hesitate to upload. That concern needs a direct answer, without decorative language.',
    ctaNote: 'Open OCR PDF when a scanned document needs to become usable, searchable, and easier to work with.',
    quickAnswers: [
      {
        question: 'Can I run OCR on a scanned PDF without uploading it?',
        answer: 'Yes. OCR runs entirely in your browser using WebAssembly. Your scanned document is never uploaded to any server.',
      },
      {
        question: 'What languages does OCR support?',
        answer: 'LocalPDF supports OCR for English, Japanese, Chinese, Korean, German, French, Spanish, Italian, Portuguese, Arabic, Hindi, and Ukrainian.',
      },
      {
        question: 'How long does OCR take per page?',
        answer: 'OCR typically processes one page in 1–2 seconds, depending on the document complexity and your device speed.',
      },
      {
        question: 'Is PDF OCR free?',
        answer: 'Yes. OCR is free on every LocalPDF plan; the free tier includes 3 downloads per day. Pro is a one-time $9.50 purchase that removes the download limit.',
      },
      {
        question: 'Which PDF tools do OCR locally?',
        answer: 'A local OCR tool reads the scan without sending it to a server. LocalPDF runs OCR in the browser tab via WebAssembly; after the page loads, you can disconnect the network and the OCR still works.',
      },
    ],
    intentSection: {
      title: 'OCR jobs',
      intro: 'OCR fits whenever a document is an image of text: a scan, a photographed page, or an export with no text layer.',
      items: [
        {
          title: 'Turn scanned PDFs into searchable documents',
          body: 'Use this workflow when a scan, photographed document, or image-based PDF needs a text layer so users can search, copy, and reuse the contents.',
        },
        {
          title: 'Extract text from image-based PDFs for editing or reuse',
          body: 'A scan with no text layer cannot be searched, copied, or edited. OCR adds that layer so the text can move into the next document workflow without retyping.',
        },
        {
          title: 'Prepare sensitive scans for review, archive, or accessibility',
          body: 'Open OCR PDF when the job is making archive files, records, contracts, or forms more usable before later review, search, or compliance work.',
        },
      ],
    },
    sections: [
      {
        title: 'OCR PDF locally — free, no upload',
        paragraphs: [
          'LocalPDF runs OCR in the browser on your device using WebAssembly and a worker, so a scanned PDF does not need to be uploaded to a server. OCR is free on every plan; the free tier includes 3 downloads per day, and Pro is a one-time $9.50 purchase that removes the download cap.',
          'Open a scan, run OCR, and export the searchable result. Supported OCR languages include English, Japanese, Chinese, Korean, German, French, Spanish, Italian, Portuguese, Arabic, Hindi, and Ukrainian; typical pages take 1–2 seconds each, depending on the scan and device.',
          'A quick test for any “local OCR” claim: load the page, disconnect the network, and run OCR. LocalPDF keeps working because the engine is already in the tab.',
        ],
      },
    ],
    blogLinks: [
      { href: '/security', title: 'Security & privacy model' },
      { href: '/blog/shrink-scanned-client-packet-before-sending', title: 'Shrink a scanned client packet' },
      { href: '/features/compress-pdf', title: 'Compress PDF locally' },
    ],
    monetizationBlock: {
      eyebrow: 'Free vs Pro',
      title: 'Free for quick tasks. Pro for recurring PDF work.',
      body: 'Use OCR PDF when you need a searchable scan fast. OCR is free on every plan; the free tier includes 3 downloads per day. Studio workspaces are unlimited on every plan; Pro removes the download limit for recurring document handling.',
      primaryCtaLabel: 'See Pro plans',
      secondaryCtaLabel: 'Open OCR PDF',
    },
  };
