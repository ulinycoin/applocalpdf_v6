/**
 * Paid-offer checkout links.
 *
 * The one-time "Pro Lifetime" purchase is the only offer. The yearly and monthly subscriptions were
 * retired (the yearly product was deleted in Dec 2026); the backend still maps legacy `pro_yearly`
 * and `pro_monthly` licences so existing subscribers can restore access.
 *
 * The URL comes from a build-time env var, with a literal fallback so production keeps working when
 * the Vercel env var is missing — this is a public buy link, never a secret.
 */

export const PRO_LIFETIME_PRICE_USD = 9.5;
/** Two decimals so every printed price reads "$9.50", never "$9.5". */
export const PRO_LIFETIME_PRICE_LABEL = PRO_LIFETIME_PRICE_USD.toFixed(2);

/** One-time "LocalPDF Pro" product 1371816, variant 2143549 ($9.50, license keys, never expires). */
const LIFETIME_CHECKOUT_URL_FALLBACK = 'https://localpdf.lemonsqueezy.com/checkout/buy/e42c57ec-d7a3-4bd9-9595-3f38f6f2a8f5';


type EnvRecord = Record<string, string | undefined>;

function readEnv(key: string): string {
  const raw = (import.meta.env as EnvRecord | undefined)?.[key];
  const value = typeof raw === 'string' ? raw.trim() : '';
  return /^https?:\/\//i.test(value) ? value : '';
}

export function getLifetimeCheckoutUrl(): string | null {
  return readEnv('VITE_LS_CHECKOUT_URL_PRO_LIFETIME') || LIFETIME_CHECKOUT_URL_FALLBACK || null;
}

/** Whether a buy link already carries a discount code, in either raw or percent-encoded form. */
export function hasDiscountCode(url: string): boolean {
  return /[?&]checkout(?:%5B|\[)discount_code/i.test(typeof url === 'string' ? url : '');
}

export type PaidOffer = {
  url: string;
  variant: 'lifetime';
  label: string;
};

/** Pure resolver so the offer can be tested without build-time env vars. */
export function resolvePrimaryOffer(lifetimeUrl: string | null | undefined): PaidOffer | null {
  const lifetime = typeof lifetimeUrl === 'string' ? lifetimeUrl.trim() : '';
  if (!lifetime) return null;
  return {
    url: lifetime,
    variant: 'lifetime',
    label: `Get Pro Lifetime — $${PRO_LIFETIME_PRICE_LABEL} once`,
  };
}

/** The offer shown to free users. */
export function getPrimaryPaidOffer(): PaidOffer | null {
  return resolvePrimaryOffer(getLifetimeCheckoutUrl());
}
