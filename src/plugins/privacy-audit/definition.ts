import type { IToolDefinition } from '../../core/types/contracts';

export const privacyAuditDefinition: IToolDefinition = {
  id: 'privacy-audit',
  name: 'Privacy Check',
  description: 'Find emails, card numbers, IBANs, marked document ids and hidden PDF structure before you send the file.',
  entitlements: [],
  limits: {
    featureTier: 'basic',
    maxFileSize: { free: 50 * 1024 * 1024, pro: 500 * 1024 * 1024 },
    maxPagesPerFile: { free: 500, pro: 5000 },
  },
  uiLoader: () => import('./ui'),
  logicLoader: () => import('./logic'),
};
