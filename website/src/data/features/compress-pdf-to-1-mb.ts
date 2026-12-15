import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Exact-size landing page for "compress PDF to 1 MB". A 1 MB cap is common on university
 * portals and email attachment limits, and it leaves enough detail for multi-page scans.
 */
export const compress_pdf_to_1_mb: FeaturePageData = {
  slug: 'compress-pdf-to-1-mb',
  title: 'Compress PDF to 1 MB — Without Uploading It',
  metaTitle: 'Compress PDF to 1 MB — Free, Local, No Upload | LocalPDF',
  metaDescription:
    'Compress a PDF under 1 MB in your browser. The 1 MB preset keeps scans detailed while fitting email and portal limits; if 1 MB cannot be reached, the panel says so.',
  intro:
    'A 1 MB attachment limit is common in email and on university and HR portals. That much room usually keeps a scan detailed. Pick the 1 MB preset and compress the file right in the browser.',
  canvasTool: FEATURE_PAGE_CANVAS_TOOLS['compress-pdf-to-1-mb'],
  appParams: { target: '1024' },
  eyebrow: 'Compress to 1 MB',
  capabilities: [
    'Open Compress PDF with the 1 MB preset armed',
    'Keep multi-page scans legible while staying under the cap',
    'See the real size when the target could not be reached',
  ],
  whyLocal: [
    'Theses, transcripts and research scans often carry a name, an ID number or unpublished work. Compressing them on a stranger’s server is an avoidable exposure.',
    'Compression runs in the tab through a Web Worker; the original and the smaller copy stay on the device.',
    'Because the file never goes through a server step, offline work is possible: compression works without a network connection.',
  ],
  howItWorks: [
    'Open the link: Studio loads with Compress PDF and the 1 MB target selected.',
    'Load the PDF, thesis chapter or scan you need to send.',
    'Run Compress PDF and check the result card for the achieved size.',
  ],
  useCases: [
    'University portals with a 1 MB PDF cap',
    'Email attachments when the provider refuses large files',
    'Grant and HR portals that ask for one PDF under 1 MB',
  ],
  proofTitle: 'A real ceiling, not a quality switch',
  proofBody:
    'The 1 MB preset is a size budget: the engine keeps image quality as high as it can while fitting the budget, and it stops once the file is under it. The result shows the achieved size, so there are no surprises.',
  objectionTitle: 'What if the scan is larger than 1 MB even after compression?',
  objectionBody:
    'A long colour scan can remain above 1 MB after the lowest local settings. The result card then says the smallest result did not reach the target and shows its size. Split the scan into smaller files, or rescan pages as black-and-white or at 150 DPI, which shrinks text scans dramatically.',
  ctaNote:
    'Open Compress PDF with the 1 MB preset, load the document and run it.',
  sections: [
    {
      title: 'How the 1 MB preset compresses',
      paragraphs: [
        'The 1 MB target equals 1024 KB. At this size the compressor can usually keep the original page dimensions and a comfortable image quality, which matters for multi-page documents with charts, signatures or handwritten notes.',
        'If the first pass already fits, the engine keeps the file as it is rather than degrading images unnecessarily. If it does not fit, it steps down resolution and quality until the output is under the ceiling or the ladder ends.',
      ],
    },
    {
      title: 'Why portals and email insist on 1 MB',
      paragraphs: [
        'A 1 MB cap is a compromise between storage cost and usability. Email providers and applicant portals use it to keep inboxes and databases predictable. For a document with several scanned pages, it is often the lowest limit that still preserves detail.',
        'Local compression keeps this routine step inside your own browser: no registration, no queue, and no copy of an application or thesis on another company’s disk.',
      ],
    },
  ],
  intentSection: {
    title: 'When 1 MB is the limit',
    intro: 'These files are large enough to keep detail and still need to fit a fixed cap.',
    items: [
      {
        title: 'University applications',
        body: 'Transcripts, essays and portfolios on admissions portals are frequently capped at 1 MB. A compressed scan keeps requirements readable while fitting the form.',
      },
      {
        title: 'Grant and scholarship submissions',
        body: 'Funding portals often ask for a single PDF under 1 MB. Compressing locally keeps unpublished proposals off third-party servers.',
      },
      {
        title: 'Email attachments',
        body: 'When an inbox refuses a large attachment, the 1 MB preset gives a deliverable copy without switching to a cloud upload link.',
      },
    ],
  },
  quickAnswers: [
    {
      question: 'How do I compress a PDF to 1 MB?',
      answer:
        'Use the link on this page: Studio opens with Compress PDF and the 1 MB target armed. Load the file and run compression; the result card shows the size and whether the target was met.',
    },
    {
      question: 'Is 1 MB the same as 1000 KB?',
      answer:
        'The preset sets 1024 KB, which is 1 MB in binary units. A file under that ceiling also passes limits written as 1 MB or 1,048,576 bytes.',
    },
    {
      question: 'Will a 1 MB PDF keep handwritten notes and signatures?',
      answer:
        'At 1 MB the compressor usually keeps page resolution high enough for charts and handwriting. Check the result preview if the source is a dense scan.',
    },
    {
      question: 'What happens if the PDF cannot get under 1 MB?',
      answer:
        'The result card says the smallest local result was larger than the target. It never pretends the file fits. Split the document or reduce colour and resolution in the scan.',
    },
    {
      question: 'Does the compression use my internet connection?',
      answer:
        'No. The PDF is re-encoded by code running in the browser tab, so compression keeps working even with the network disabled.',
    },
  ],
  monetizationBlock: {
    eyebrow: 'Free vs Pro',
    title: 'Free for one submission, Pro for a semester',
    body: 'Compression with the 1 MB preset is free on every plan. The free plan allows 3 downloads a day; Pro is a one-time $9.50 and removes the download limit, with larger file and page caps.',
    primaryCtaLabel: 'See Pro plans',
    secondaryCtaLabel: 'Open Compress PDF',
  },
  blogLinks: [
    { href: '/features/compress-pdf', title: 'Compress PDF locally — all target sizes' },
    { href: '/features/compress-pdf-to-200-kb', title: 'Compress PDF to 200 KB' },
    { href: '/features/compress-pdf-to-500-kb', title: 'Compress PDF to 500 KB' },
  ],
  relatedSlugs: ['compress-pdf', 'compress-pdf-to-200-kb', 'compress-pdf-to-500-kb'],
};
