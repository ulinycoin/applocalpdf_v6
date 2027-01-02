import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Content for /features/merge-pdf.
 * One file per page so the sitemap can date each URL from the file that actually changed.
 */
export const merge_pdf: FeaturePageData = {
    slug: 'merge-pdf',
    title: 'Merge PDF Files Locally — Drag, Drop, and Combine Instantly',
    metaTitle: 'Merge PDF Locally Without Uploading | LocalPDF',
    metaDescription: 'Merge PDF locally without uploading — combine scans, certificates and packet pages in your browser. No account; works offline.',
    intro: 'Merge should feel visual. Grab pages, drag them into place, reorder the packet, and export one clean PDF without fighting menus or waiting on upload loops.',
    demoVideos: [
      {
        src: '/demo/localpdf-merge-pdf-pages.mp4',
        poster: '/demo/localpdf-merge-pdf-pages-poster.webp',
        alt: 'Selecting two pages in one PDF workspace and merging them into a second workspace in the LocalPDF canvas',
        caption: 'Select pages, click Merge, pick the workspace. Recorded from the running app.',
        title: 'Merge two PDFs by dragging pages into a third workspace',
        description: 'Selected pages moved out of two open PDFs and rebuilt into a new document on the canvas. Recorded from the running app.',
        transcript: 'workspace-a.pdf and workspace-b.pdf are open on the LocalPDF canvas. Pages are selected in the first workspace, the badge shows two selected, and the Merge action is chosen from the tool rail. The selected pages are moved across and workspace-c.pdf is created to receive them. By the end of the clip the new document holds the pages pulled from both sources, in the order they were added. The packet is assembled in the browser from files already on the device.',
      },
    ],
    canvasTool: FEATURE_PAGE_CANVAS_TOOLS['merge-pdf'],
    // Two files picked together become one document without a separate Merge click.
    appTool: 'merge-pdf',
    eyebrow: 'Merge PDF',
    capabilities: [
      'Merge PDFs by dragging pages into one output',
      'Move pages between documents and reorder visually',
      'Keep page movement inside one LocalPDF workspace',
    ],
    whyLocal: [
      'Drag-and-drop packet building is faster when the files start on your device. Local workflow removes an average of 45 seconds of upload/download wait time per document.',
      'Teams often merge contracts, invoices, scans, and appendices that are sensitive by default. The merged packet is assembled on your device and never uploaded to assemble it.',
      'A local-first merge flow feels more direct, more tactile, and easier to trust.',
    ],
    howItWorks: [
      'Open Merge PDF.',
      'Load the source files from your device.',
      'Drag pages into the order you want, then export the merged PDF.',
    ],
    useCases: [
      'Drag contract appendices into one final packet',
      'Pull pages from different PDFs into a client handoff file',
      'Merge scan batches by moving pages visually instead of rebuilding them manually',
    ],
    proofTitle: 'Move pages between PDFs like it should always have worked',
    proofBody: 'This flow wins because it is visual and immediate: grab a page, move it, drop it into place, and finish the packet without extra waiting.',
    objectionTitle: 'Why users choose LocalPDF for merge',
    objectionBody: 'People do not want merge to feel like form-filling. They want to move pages with drag and drop and see the result take shape instantly.',
    ctaNote: 'Open Merge PDF when the task is to pull pages together, reorder them visually, and export one clean document in seconds.',
    quickAnswers: [
      {
        question: 'How do I merge multiple PDF files?',
        answer: 'Open Merge PDF, load your files from your device, then drag pages from different documents into one pile. Export the result when the order looks right.',
      },
      {
        question: 'Can I reorder pages while merging?',
        answer: 'Yes. Once pages from multiple PDFs are loaded, you can drag them into any order before exporting the final merged document.',
      },
      {
        question: 'Do the original files get uploaded anywhere?',
        answer: 'No. Everything stays in your browser. Files are loaded from your device and merged locally — nothing is sent to a server.',
      },
      {
        question: 'Can I merge PDFs locally without uploading them?',
        answer: 'Yes. LocalPDF reads the files from your device and merges pages in the browser; no document is sent to a server. After the page loads, the merge also works with the network disconnected.',
      },
    ],
    sections: [
      {
        title: 'Merge without uploading',
        paragraphs: [
          'Drop the files into Merge PDF and the browser reads them from your disk, then a Web Worker merges them in the same tab. No request leaves the page with your document inside it.',
          'Upload-based tools work the other way round: the file travels to a server, the result comes back, and a copy of your packet lives on that server until someone deletes it. Here the merged PDF is assembled from bytes that are already in memory.',
        ],
      },
      {
        title: 'Is there a limit?',
        paragraphs: [
          'Merging is not capped: no limit on the number of merges, no page counter, no account, no watermark. The limit sits on exporting files — the free plan includes 3 downloads per day.',
          'Pro costs $9.50 once and removes the download cap; it also raises the per-file ceiling from 25 MB to 200 MB and from 200 to 2000 pages per file. There is no subscription, no renewal and nothing to cancel.',
        ],
      },
      {
        title: 'Check it yourself in the Network tab',
        paragraphs: [
          'Open your browser developer tools, switch to Network, then merge two PDFs. The list fills with the page\'s own assets, but no request carries your document — the file never shows up in a request body.',
          'For a harder test: load LocalPDF once, disconnect the network, and merge again. The tool keeps working because the engine already runs on your device.',
        ],
      },
      {
        title: 'Join PDFs offline',
        paragraphs: [
          'Join PDFs offline in the same tab: after LocalPDF has loaded once, the merge keeps working with no network connection. Open the files, drag the pages into one workspace, and export — the join runs in the browser, not on a server.',
          'A dropped connection does not interrupt the packet, and the files never wait in an upload queue. That is the practical difference between a local joiner and a page that sends your documents somewhere to combine them.',
        ],
      },
      {
        title: 'Merging intake scans and client packets',
        paragraphs: [
          'Use Merge PDF to turn a stack of intake scans, signed certificates, appendices, and client packet pages into one document. Drag the scans into the order the recipient expects, then export the packet.',
          'The merge runs locally in the browser, so intake forms and client data do not leave the tab. If the packet is too large because the scans are heavy, compress it after merging; if the scans have no text layer, run OCR first.',
        ],
      },
    ],
    intentSection: {
      title: 'Merge jobs',
      intro: 'Merging is the job of rebuilding a packet: pull pages from several files, put them in the order you want, and export one PDF.',
      items: [
        {
          title: 'Combine PDF files into one handoff-ready document',
          body: 'Use this workflow when the job is to bundle reports, contracts, appendices, scans, or attachments into one clean output without breaking the document order.',
        },
        {
          title: 'Move pages between documents with drag and drop',
          body: 'Pull pages from different PDFs, drop them into a new packet, and see the structure take shape immediately instead of rebuilding the file by hand.',
        },
        {
          title: 'Prepare merged packets for sharing, review, or archive',
          body: 'Open Merge PDF when the goal is one dependable output for delivery, filing, or internal review instead of juggling several loosely related files.',
        },
      ],
    },
    blogLinks: [
      { href: '/features/compress-pdf', title: 'Compress the merged packet' },
      { href: '/features/split-pdf', title: 'Split pages back out' },
      { href: '/blog/shrink-scanned-client-packet-before-sending', title: 'Shrink a scanned client packet' },
      { href: '/use-cases/lawyers', title: 'PDF workflows for lawyers' },
      { href: '/use-cases/accountants', title: 'PDF workflows for accountants' },
    ],
    monetizationBlock: {
      eyebrow: 'Free vs Pro',
      title: 'Free for quick tasks. Pro for recurring PDF work.',
      body: 'Use Merge PDF for fast one-off packet assembly. Merging is free on every plan; the free tier includes 3 downloads per day. Studio workspaces are unlimited on every plan; Pro removes the download limit when merging becomes a recurring workflow.',
      primaryCtaLabel: 'See Pro plans',
      secondaryCtaLabel: 'Open Merge PDF',
    },
  };
