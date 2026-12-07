import { describe, test } from 'node:test';
import * as assert from 'node:assert';
import {
  PRO_LIFETIME_PRICE_LABEL,
  PRO_LIFETIME_PRICE_USD,
  getPrimaryPaidOffer,
  hasDiscountCode,
  resolvePrimaryOffer,
} from './checkout-offers';

const LIFETIME_URL = 'https://localpdf.lemonsqueezy.com/checkout/buy/lifetime-variant-slug';

describe('checkout-offers', () => {
  test('offers the one-time lifetime purchase', () => {
    const offer = resolvePrimaryOffer(LIFETIME_URL);
    assert.strictEqual(offer?.variant, 'lifetime');
    assert.strictEqual(offer?.url, LIFETIME_URL);
    assert.match(offer?.label ?? '', /\$9\.50/);
  });

  test('returns null when the lifetime URL is missing', () => {
    assert.strictEqual(resolvePrimaryOffer(''), null);
    assert.strictEqual(resolvePrimaryOffer(undefined), null);
    assert.strictEqual(resolvePrimaryOffer('   '), null);
  });

  test('prices match the live LemonSqueezy product', () => {
    assert.strictEqual(PRO_LIFETIME_PRICE_USD, 9.5);
    assert.strictEqual(PRO_LIFETIME_PRICE_LABEL, '9.50');
  });

  test('no recurring offer is advertised any more', () => {
    const offer = resolvePrimaryOffer(LIFETIME_URL);
    assert.doesNotMatch(offer?.label ?? '', /year|month|subscription|\/mo\b/i);
  });

  test('the primary offer is the lifetime anchor with the printed price', () => {
    const offer = getPrimaryPaidOffer();
    assert.strictEqual(offer?.variant, 'lifetime');
    assert.match(offer?.label ?? '', /\$9\.50 once/);
  });
});

describe('hasDiscountCode', () => {
  test('detects raw and percent-encoded discount codes', () => {
    assert.strictEqual(hasDiscountCode(`${LIFETIME_URL}?checkout[discount_code]=SAVE10`), true);
    assert.strictEqual(hasDiscountCode(`${LIFETIME_URL}?checkout%5Bdiscount_code%5D=SAVE10`), true);
    assert.strictEqual(hasDiscountCode(LIFETIME_URL), false);
  });
});
