import { FEATURE_PAGE_CANVAS_TOOLS } from '../../../../shared/seo-app-targets';
import type { FeaturePageData } from '../featurePages';

/**
 * Exact-size landing page for "compress PDF to 200 KB". The CTA deep-links into the Compress
 * panel with the 200 KB preset armed, so the promised ceiling is what the panel actually uses.
 */
export const compress_pdf_to_200_kb: FeaturePageData = {
  slug: 'compress-pdf-to-200-kb',
  title: 'Compress PDF to 200 KB — Locally, Without Upload',
  metaTitle: 'Compress PDF to 200 KB — No Upload, Runs in Browser | LocalPDF',
  metaDescription:
    'Shrink a PDF to a 200 KB upload limit in your browser. The Compress panel lowers image quality step by step and tells you honestly if 200 KB is not reachable.',
  intro:
    'Many application forms, email gateways and public portals reject anything above 200 KB. Set that ceiling and let the Compress panel work down to it — on your device, without sending the file to a server.',
  canvasTool: FEATURE_PAGE_CANVAS_TOOLS['compress-pdf-to-200-kb'],
  appParams: { target: '200' },
  eyebrow: 'Compress to 200 KB',
  capabilities: [
    'Open the Compress panel with the 200 KB preset already armed',
    'Lower image resolution and quality step by step until the file fits',
    'See in plain words whether the 200 KB target was reached',
  ],
  whyLocal: [
    'The document you are shrinking is often an application attachment — an ID, a payslip, a contract. Uploading it to a random compressor hands it to a stranger.',
    'The compression runs in a Web Worker inside the browser tab. The original and the result stay on this device.',
    'Compression is free on every plan; only taking the finished file out counts toward the free daily download limit.',
  ],
  howItWorks: [
    'Open the link on this page: Studio loads with Compress PDF and the 200 KB preset selected.',
    'Load the PDF you need to shrink.',
    'Run Compress PDF and check that the result says it fits the 200 KB target.',
  ],
  useCases: [
    'Visa or residence portals with a 200 KB attachment limit',
    'Job applications that reject a CV above 200 KB',
    'Small scanned receipts attached to an expense claim',
  ],
  proofTitle: 'A target size is a ceiling, not a promise',
  proofBody:
    'Re-encoding images can only remove so much. The panel tries increasingly smaller settings and stops at a floor: if the smallest result is still over 200 KB, it says the target was not reached instead of showing a green checkmark.',
  objectionTitle: 'What if the PDF cannot reach 200 KB?',
  objectionBody:
    'Text-only PDFs and large scans react very differently. If the smallest result is still above 200 KB, the result screen says the target was not reached and shows the smallest size achieved locally. You can then split the file, remove pages, or scan again at a lower resolution.',
  ctaNote:
    'Open Compress PDF with the 200 KB preset, load the file and run it — the result screen tells you whether 200 KB was met.',
  sections: [
    {
      title: 'How the 200 KB preset works',
      paragraphs: [
        'A PDF carries fonts, text, images and sometimes embedded duplicates. The compressor drops redundant objects and re-encodes images at a lower resolution and quality. When a target is set, it walks a ladder of increasingly smaller settings and stops as soon as the output fits.',
        'The 200 KB preset sets an exact ceiling of 200 × 1024 bytes. If the PDF is already smaller, compression keeps it small instead of padding it toward the target.',
      ],
    },
    {
      title: 'Why 200 KB limits exist',
      paragraphs: [
        'Portals impose flat limits because they store and index millions of attachments. A 200 KB cap is common on government forms, airline attachments and HR systems, and people usually discover it when the form rejects a finished PDF at the very end.',
        'Shrinking the file locally avoids one more upload: the portal already demands the file, and there is no reason to send the same document to another service first.',
      ],
    },
  ],
  intentSection: {
    title: 'Who hits a 200 KB limit',
    intro: 'These are the jobs where 200 KB is the number on the form.',
    items: [
      {
        title: 'Applications and public forms',
        body: 'Residence permits, benefits and university portals often cap each attachment at 200 KB. Set the ceiling and see immediately whether the PDF fits.',
      },
      {
        title: 'HR and recruiting systems',
        body: 'CVs with photos, certificates and scanned references grow quickly. Compressing locally keeps candidate data on the candidate’s machine.',
      },
      {
        title: 'Email and expense tools',
        body: 'Some expense tools enforce tiny attachment limits. A 200 KB invoice scan can be attached without a second upload.',
      },
    ],
  },
  quickAnswers: [
    {
      question: 'How do I compress a PDF to 200 KB?',
      answer:
        'Open the link on this page, which arms Compress PDF with the 200 KB target, load the file and run it. The panel reduces image quality step by step and reports whether the result fits.',
    },
    {
      question: 'Will the PDF still be readable at 200 KB?',
      answer:
        'Usually yes for text and normal forms. For photo-heavy scans the ladder lowers resolution and quality, so check the result before sending it to a strict portal.',
    },
    {
      question: 'What if the result is still bigger than 200 KB?',
      answer:
        'The result screen says the smallest local result was larger than the target and shows its size. The compressor never fakes a fit. Split the PDF, remove pages, or scan again at a lower resolution.',
    },
    {
      question: 'Is compressing to 200 KB free?',
      answer:
        'Compression is free on every plan. Exporting counts toward the free plan of 3 downloads a day; Pro is $9.50 once and removes that limit.',
    },
    {
      question: 'Is the PDF uploaded anywhere to compress it?',
      answer:
        'No. The PDF is read from disk and re-encoded in a Web Worker inside the browser tab. There is no upload step and no account required.',
    },
  ],
  monetizationBlock: {
    eyebrow: 'Free vs Pro',
    title: 'Free for a quick application, Pro for weekly forms',
    body: 'Everything that happens inside Studio — including compression and the 200 KB preset — is free. The free plan includes 3 downloads per day. Pro is a one-time $9.50 and removes the download limit plus raises file and page caps.',
    primaryCtaLabel: 'See Pro plans',
    secondaryCtaLabel: 'Open Compress PDF',
  },
  blogLinks: [
    { href: '/features/compress-pdf', title: 'Compress PDF locally — all target sizes' },
    { href: '/features/compress-pdf-to-500-kb', title: 'Compress PDF to 500 KB' },
    { href: '/features/compress-pdf-to-1-mb', title: 'Compress PDF to 1 MB' },
  ],
  relatedSlugs: ['compress-pdf', 'compress-pdf-to-500-kb', 'compress-pdf-to-1-mb'],
};
