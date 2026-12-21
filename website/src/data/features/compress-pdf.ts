import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Content for /features/compress-pdf.
 * One file per page so the sitemap can date each URL from the file that actually changed.
 */
export const compress_pdf: FeaturePageData = {
    slug: 'compress-pdf',
    title: 'Compress PDF Locally — Reduce File Size Without Upload',
    metaTitle: 'Compress PDF Locally — Reduce Size, No Upload | LocalPDF',
    metaDescription: 'Compress PDF locally — reduce file size by up to 75% without uploading. No server, works offline. Ideal for email and sensitive docs.',
    intro: 'Compression is a practical workflow. It should be fast, predictable, and not require an upload loop before you can send a file.',
    demoVideos: [
      {
        src: '/demo/localpdf-compress-pdf.mp4',
        poster: '/demo/localpdf-compress-pdf-poster.webp',
        alt: 'Selecting Strong on the Compress PDF screen for a 6-page, 5.0 MB scanned invoice and downloading the 688.8 KB result in the LocalPDF canvas',
        caption: 'Pick Strong, press Compress, download the smaller copy. Recorded from the running app.',
        title: 'Compress a 5 MB scanned PDF to 689 KB in the browser',
        description:
          'A 6-page, 5.0 MB scanned invoice PDF is compressed on the LocalPDF canvas with the Strong preset. Zero bytes sent to a server; the result is a 688.8 KB copy. Recorded from the running app.',
        transcript:
          'An opening title reads "Compress a 5 MB PDF without uploading" and the chip "No upload — the files stay in this tab" is visible; both fade out when the Compress PDF tool opens. The canvas holds a scanned 6-page invoice file, invoices-scan-2026.pdf (6 pages · 5.0 MB). The pointer clicks Compress in the tool rail and the Compress PDF screen opens with Compression level (Light / Balanced / Strong) and Target size (200 KB / 500 KB / 1 MB). The pointer slowly selects Strong, scrolls down, and presses Compress PDF. A progress screen reads "Compressing PDF…" with "Worker executing in private sandbox · 0 bytes sent to server". The result screen shows "Done" and "Saved 4.33 MB (87%) · 5.01 MB → 688.8 KB" and lists invoices-scan-2026-compressed.pdf (688.8 KB). The pointer clicks Download; the clip then crossfades back to the canvas for the loop.',
      },
    ],
    canvasTool: FEATURE_PAGE_CANVAS_TOOLS['compress-pdf'],
    eyebrow: 'Compress PDF',
    capabilities: [
      'Reduce PDF size before sharing',
      'Handle bulky documents in a local workflow',
      'Prepare PDFs for email, form portals, and archives',
    ],
    whyLocal: [
      'A lot of compression jobs happen right before a user needs to send the file somewhere else.',
      'If the source document is sensitive, upload-first compression adds friction and risk.',
      'Compression is easier to trust when the product reduces file sizes by up to 75% entirely on your local device.',
    ],
    howItWorks: [
      'Open Compress PDF.',
      'Load the source document.',
      'Run compression and export the smaller version.',
    ],
    useCases: [
      'Reduce attachment size for email',
      'Prepare documents for strict upload portals',
      'Trim archive copies before storing them internally',
    ],
    proofTitle: 'Make PDFs smaller before the next handoff',
    proofBody: 'Users care about a smaller file that is easier to send, upload, or archive without adding another waiting loop.',
    objectionTitle: 'Why users open Compress PDF',
    objectionBody: 'The value is practical: reduce file size, keep the workflow moving, and prepare the document for the next step.',
    ctaNote: 'Open Compress PDF when the document is ready but still too heavy for the next step in the workflow.',
    quickAnswers: [
      {
        question: 'How much can I reduce a PDF file size?',
        answer: 'LocalPDF can reduce PDF file sizes by up to 75%, depending on the content. Image-heavy documents benefit the most from compression.',
      },
      {
        question: 'Does compression affect PDF quality?',
        answer: 'You control the DPI and JPEG quality settings. Starting at 110–150 DPI and ~80% quality gives a good balance between file size and readability.',
      },
      {
        question: 'Can I compress a PDF before emailing it?',
        answer: 'Yes. Compression is designed for exactly this — make the file smaller before sending it via email, uploading to a portal, or archiving it.',
      },
      {
        question: 'What if a portal has a 200 KB limit and the file is still larger?',
        answer: 'Choose the 200 KB target and the engine re-encodes images in steps until the file fits. If the smallest result it can produce is still larger, the result screen reports the achieved size instead of claiming the target was met; lower the image quality or split the packet before sending.',
      },
    ],
    intentSection: {
      title: 'Compression jobs',
      intro: 'Compression is usually the last step before a handoff: the document is finished, but it is too heavy to email, upload, or store as it is.',
      items: [
        {
          title: 'Reduce PDF size for email and upload limits',
          body: 'Use this workflow when a PDF is finished but too large for email, customer portals, procurement systems, or other strict upload steps.',
        },
        {
          title: 'Optimize bulky scans and image-heavy PDFs',
          body: 'Scans, embedded images, and archive exports are what usually make a PDF heavy. Compression targets those images and leaves the text layer intact.',
        },
        {
          title: 'Prepare smaller PDFs for sharing or storage',
          body: 'Open Compress PDF when the outcome is operational: faster sending, easier uploading, or cleaner long-term storage without broad claims about impossible reductions.',
        },
      ],
    },
    sections: [
      {
        title: 'Compress a PDF to a size limit (200 KB / 500 KB / 1 MB)',
        paragraphs: [
          'Many portals and email gateways refuse a file above a fixed limit. The Compress panel takes a target size: pick the 200 KB, 500 KB or 1 MB preset, or type any size in megabytes. With a target set, the engine re-encodes images in steps and stops as soon as the file fits.',
          'A target is a ceiling, not a guarantee. If the smallest result the local engine can produce is still larger, the result screen says the target was not reached and shows the achieved size instead of claiming a fit.',
          'It works on Windows, Mac, Linux, and Android — in your browser.',
        ],
      },
      {
        title: 'How to compress a PDF locally',
        paragraphs: [
          '1. Open LocalPDF and choose Compress PDF from the tool rail, then load the PDF from your device.',
          '2. Pick a compression level — Light, Balanced, or Strong — or set a target size such as 200 KB, 500 KB, or 1 MB.',
          '3. Press Compress PDF and download the smaller copy. To check the local handling, open the browser Network tab while you work: no request carries your document.',
        ],
      },
      {
        title: 'How to shrink a scanned client packet locally',
        paragraphs: [
          'A scanned client packet is usually several image-heavy PDFs that are too large for an email limit or a client portal. The local order that works: merge the scans into one packet, OCR them if they have no text layer, compress to the limit you were given, then check what leaves the device.',
          'Open the scans in Merge PDF and drag the pages into one packet. If the scans are images without a text layer, run OCR on the packet in OCR PDF. Then open Compress PDF, choose the smallest target size the recipient accepts — 200 KB, 500 KB, or 1 MB — and download the result.',
          'On a test packet, the same local flow compressed a 6-page scan from 5.01 MB to 688.8 KB with the Strong preset. The full walkthrough is in the guide “How to Shrink a Scanned Client Packet Before Sending It”.',
        ],
      },
    ],
    blogLinks: [
      { href: '/security', title: 'Security & privacy model' },
      { href: '/features/merge-pdf', title: 'Merge PDF locally' },
      { href: '/blog/shrink-scanned-client-packet-before-sending', title: 'Shrink a scanned client packet' },
      { href: '/features/compress-pdf-to-200-kb', title: 'Compress PDF to 200 KB' },
      { href: '/features/compress-pdf-to-500-kb', title: 'Compress PDF to 500 KB' },
      { href: '/features/compress-pdf-to-1-mb', title: 'Compress PDF to 1 MB' },
    ],
    monetizationBlock: {
      eyebrow: 'Free vs Pro',
      title: 'Free for quick tasks. Pro for recurring PDF work.',
      body: 'Use Compress PDF for quick size reduction before a send, upload, or archive step. Compression is free on every plan; the free tier includes 3 downloads per day. Studio workspaces are unlimited on every plan, so you can split one archive across as many workspaces as you like. Pro removes the download limit for recurring work.',
      primaryCtaLabel: 'See Pro plans',
      secondaryCtaLabel: 'Open Compress PDF',
    },
  };
