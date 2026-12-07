#!/usr/bin/env node
// One-off: set the LocalPDF lifetime variant price to 9.50 USD and retire the
// BFCM50 discount in LemonSqueezy. Reads LEMON_SQUEEZY_API_KEY from .env so the
// key never leaves the machine. Usage: node scripts/ls-set-lifetime-price.mjs [--dry]

import fs from 'node:fs';
import path from 'node:path';

const STORE_ID = 285086;
const LIFETIME_VARIANT_ID = 2143549;
const NEW_PRICE_CENTS = 950;
const DISCOUNT_CODE = 'BFCM50';
const API = 'https://api.lemonsqueezy.com/v1';
const dry = process.argv.includes('--dry');

function loadEnv() {
  const file = path.resolve(process.cwd(), '.env');
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const raw of fs.readFileSync(file, 'utf8').split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const env = loadEnv();
const key = env.LEMON_SQUEEZY_API_KEY || env.LEMONSQUEEZY_API_KEY;
if (!key) {
  console.error('LEMON_SQUEEZY_API_KEY not found in .env');
  process.exit(1);
}

async function api(pathname, init = {}) {
  const res = await fetch(`${API}${pathname}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      Authorization: `Bearer ${key}`,
      ...(init.headers ?? {}),
    },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.errors?.[0]?.detail ?? `HTTP ${res.status}`;
    throw new Error(`${init.method ?? 'GET'} ${pathname} failed: ${detail}`);
  }
  return body;
}

const me = await api('/users/me');
console.log(`account: ${me.data.id} ${me.data.attributes.email}`);

const variantRes = await api(`/variants/${LIFETIME_VARIANT_ID}`);
const v = variantRes.data;
console.log(
  `variant ${v.id} "${v.attributes.name}": price=${v.attributes.price} ${v.attributes.currency} ` +
    `subscription=${v.attributes.is_subscription} status=${v.attributes.status}`,
);
if (v.attributes.is_subscription) {
  console.error('aborting: variant is a subscription, not the lifetime product');
  process.exit(2);
}

if (v.attributes.price === NEW_PRICE_CENTS) {
  console.log('price already 9.50, nothing to change');
} else if (dry) {
  console.log(`[dry] would set price ${v.attributes.price} -> ${NEW_PRICE_CENTS}`);
} else {
  const patched = await api(`/variants/${LIFETIME_VARIANT_ID}`, {
    method: 'PATCH',
    body: JSON.stringify({
      data: { type: 'variants', id: String(LIFETIME_VARIANT_ID), attributes: { price: NEW_PRICE_CENTS } },
    }),
  });
  console.log(`price updated: ${v.attributes.price} -> ${patched.data.attributes.price}`);
}

const discounts = await api(`/discounts?filter[store_id]=${STORE_ID}&page[size]=100`);
const bfcm = discounts.data.filter((d) => d.attributes.code === DISCOUNT_CODE);
if (bfcm.length === 0) {
  console.log(`discount ${DISCOUNT_CODE}: not found`);
}
for (const d of bfcm) {
  console.log(
    `discount ${d.attributes.code} (${d.id}): status=${d.attributes.status} ` +
      `amount=${d.attributes.amount} type=${d.attributes.amount_type}`,
  );
  if (d.attributes.status !== 'published') continue;
  if (dry) {
    console.log('[dry] would set discount status -> draft');
    continue;
  }
  const patched = await api(`/discounts/${d.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ data: { type: 'discounts', id: String(d.id), attributes: { status: 'draft' } } }),
  });
  console.log(`discount ${patched.data.attributes.code}: status=${patched.data.attributes.status}`);
}

const after = await api(`/variants/${LIFETIME_VARIANT_ID}`);
console.log(`final price: ${after.data.attributes.price} ${after.data.attributes.currency}`);
