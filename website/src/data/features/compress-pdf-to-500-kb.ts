import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Exact-size landing page for "compress PDF to 500 KB": half a megabyte is the usual cap on
 * insurance, bank and job portals, and on attachments that must stay readable.
 */
export const compress_pdf_to_500_kb: FeaturePageData = {
  slug: 'compress-pdf-to-500-kb',
  title: 'Compress PDF to 500 KB — Local, No Upload',
  metaTitle: 'Compress PDF to 500 KB — No Upload, Free in Browser | LocalPDF',
  metaDescription:
    'Compress a PDF to 500 KB in your browser. 500 KB is enough for readable scans and multi-page text; the panel lowers quality step by step and says if the target was not reached.',
  intro:
    '500 KB is the cap many banks, insurers and job portals put on attachments. It is small enough to be rejected at the end of a form, yet generous enough to keep a text PDF or a modest scan readable. Set the target and compress locally.',
  canvasTool: FEATURE_PAGE_CANVAS_TOOLS['compress-pdf-to-500-kb'],
  appParams: { target: '500' },
  eyebrow: 'Compress to 500 KB',
  capabilities: [
    'Open Compress PDF with the 500 KB preset armed',
    'Shrink photos and scans while keeping the text layer intact',
    'Get a plain answer when the smallest local result is above 500 KB',
  ],
  whyLocal: [
    'Bank statements, insurance quotes and employment documents are the files that hit a 500 KB cap. They are also the files you should not paste into an unknown upload form.',
    'The PDF is read and re-encoded inside a Web Worker in the tab; there is no server round-trip.',
    'The compressor is part of Studio, so the same file can be edited, signed or split afterwards without downloading it in between.',
  ],
  howItWorks: [
    'Follow the link: Studio opens with Compress PDF and the 500 KB target selected.',
    'Load the PDF you want to send.',
    'Press Compress PDF and read the result: it fits 500 KB, or it did not reach the target.',
  ],
  useCases: [
    'Insurance or bank forms with a 500 KB cap',
    'Multi-page text PDFs that need to stay legible',
    'Scanned IDs where 200 KB makes the photo unreadable but 500 KB is fine',
  ],
  proofTitle: 'Readable and under 500 KB can coexist',
  proofBody:
    'A 500 KB budget usually leaves room for a readable scan. The compressor downsamples large images first and only tightens quality further if the file is still over the limit, so it does not overshoot on the first pass.',
  objectionTitle: 'When 500 KB is still not enough',
  objectionBody:
    'A full-colour multi-page scan can weigh several megabytes; 500 KB might only be reachable with low resolution. The result screen reports the smallest size the local compressor could produce. If that is still too heavy, split the document or convert pages to JPEG at a lower quality.',
  ctaNote:
    'Open Compress PDF with the 500 KB preset, load the document and run it.',
  sections: [
    {
      title: 'What 500 KB means in practice',
      paragraphs: [
        '500 KB is about half a megabyte. A clean 10-page text PDF usually sits well below it; a phone photo of a single page can already exceed it. Compression works on the heaviest part first — embedded images — so text and vector lines stay sharp.',
        'The preset sets an exact ceiling of 500 × 1024 bytes. The engine tries a few quality and resolution steps and stops at the first result under the ceiling.',
      ],
    },
    {
      title: 'Why the target is shown in the result',
      paragraphs: [
        'Not every PDF can be made arbitrarily small. When the engine reaches its floor and the file is still over the target, the result card says that the target was not reached and shows the achieved size. That honesty matters more than a green badge: you know before you submit the form.',
        'The same screen offers Download and ZIP actions, so a successful result goes straight to disk.',
      ],
    },
  ],
  intentSection: {
    title: 'Common 500 KB scenarios',
    intro: 'Half a megabyte is the limit most often set by institutions.',
    items: [
      {
        title: 'Insurance claims and quotes',
        body: 'Scan-and-upload claim forms frequently cap each document at 500 KB. Compressing locally before the form keeps the customer file private.',
      },
      {
        title: 'Bank and mortgage applications',
        body: 'Statements and salary slips arrive as scanned PDFs with photos. A 500 KB target keeps them readable while fitting the upload field.',
      },
      {
        title: 'Job portals with scanned certificates',
        body: 'Diplomas and certificates are usually scans. Half a megabyte is a workable balance between legibility and the portal’s limit.',
      },
    ],
  },
  quickAnswers: [
    {
      question: 'How do I compress a PDF to 500 KB?',
      answer:
        'Open the link on this page, which arms the 500 KB preset in Compress PDF, load the PDF and run it. The result card states whether the 500 KB target was met.',
    },
    {
      question: 'Can a 10-page PDF fit in 500 KB?',
      answer:
        'A text-heavy PDF often does. Scanned pages are images and may need a lower resolution; the compressor tries its ladder and reports the smallest size it could reach.',
    },
    {
      question: 'Does compression remove searchable text?',
      answer:
        'No. Compress re-encodes images and cleans structure; the text layer stays, so the result remains searchable in a PDF reader.',
    },
    {
      question: 'Is there a limit on how often I can compress?',
      answer:
        'Processing is unlimited and free. Exporting results counts toward the free plan’s 3 downloads per day; Pro is $9.50 once and removes that limit.',
    },
    {
      question: 'Does the file leave my computer?',
      answer:
        'No. Compression runs in a Web Worker in the browser tab, reading the file from disk and producing the smaller copy on the same machine.',
    },
  ],
  monetizationBlock: {
    eyebrow: 'Free vs Pro',
    title: 'Compress freely, export as you need',
    body: 'Compression itself is free with the 500 KB preset. The free plan includes 3 downloads a day; Pro is a one-time $9.50 with no download limit and larger file and page caps.',
    primaryCtaLabel: 'See Pro plans',
    secondaryCtaLabel: 'Open Compress PDF',
  },
  blogLinks: [
    { href: '/features/compress-pdf', title: 'Compress PDF locally — all target sizes' },
    { href: '/features/compress-pdf-to-200-kb', title: 'Compress PDF to 200 KB' },
    { href: '/features/compress-pdf-to-1-mb', title: 'Compress PDF to 1 MB' },
  ],
  relatedSlugs: ['compress-pdf', 'compress-pdf-to-200-kb', 'compress-pdf-to-1-mb'],
};
