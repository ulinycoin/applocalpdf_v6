#!/usr/bin/env node
// Verify the LocalPDF lifetime price in LemonSqueezy without handing the API key
// to an agent: the script reads LEMON_SQUEEZY_API_KEY from .env itself and only
// performs GET requests. The public LS API cannot change catalog prices anymore
// (PATCH /v1/variants/:id answers 405; variants, prices and products expose
// retrieve/list only), so a mismatch is reported together with what to click in
// the dashboard. Usage: node scripts/ls-verify-lifetime-price.mjs

import fs from 'node:fs';
import path from 'node:path';

const STORE_ID = 285086;
const LIFETIME_PRODUCT_ID = 1371816;
const LIFETIME_VARIANT_ID = 2143549;
const EXPECTED_PRICE_CENTS = 950;
const ACTIVE_DISCOUNT_CODE = 'BFCM50';
const API = 'https://api.lemonsqueezy.com/v1';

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

function formatUsd(cents) {
  if (typeof cents !== 'number') return 'unknown';
  return `$${(cents / 100).toFixed(2)}`;
}

const env = loadEnv();
const key = env.LEMON_SQUEEZY_API_KEY || env.LEMONSQUEEZY_API_KEY;
if (!key) {
  console.error('LEMON_SQUEEZY_API_KEY not found in .env');
  process.exit(1);
}

async function api(pathname) {
  const res = await fetch(`${API}${pathname}`, {
    headers: {
      Accept: 'application/vnd.api+json',
      'Content-Type': 'application/vnd.api+json',
      Authorization: `Bearer ${key}`,
    },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.errors?.[0]?.detail ?? `HTTP ${res.status}`;
    throw new Error(`GET ${pathname} failed: ${detail}`);
  }
  return body;
}

const me = await api('/users/me');
console.log(`account: ${me.data.id} ${me.data.attributes.email}`);

const variantRes = await api(`/variants/${LIFETIME_VARIANT_ID}`);
const variant = variantRes.data.attributes;
if (variant.is_subscription) {
  console.error('aborting: variant is a subscription, not the lifetime product');
  process.exit(2);
}

const pricesRes = await api(`/prices?filter[variant_id]=${LIFETIME_VARIANT_ID}&sort=-created_at`);
const prices = pricesRes.data.map((p) => ({
  id: p.id,
  amount: p.attributes.unit_price ?? p.attributes.price,
  currency: p.attributes.currency ?? 'USD',
  createdAt: p.attributes.created_at,
}));
const current = prices[0];
const currentCents = current?.amount ?? variant.price;
console.log(`variant ${variantRes.data.id} "${variant.name}" — ${formatUsd(currentCents)} (${current?.currency ?? 'USD'})`);
for (const p of prices.slice(1)) {
  console.log(`  older price ${formatUsd(p.amount)} created ${p.createdAt}`);
}

const discountsRes = await api(`/discounts?filter[store_id]=${STORE_ID}&page[size]=100`);
const campaign = discountsRes.data.filter((d) => d.attributes.code === ACTIVE_DISCOUNT_CODE);
for (const d of campaign) {
  console.log(
    `discount ${d.attributes.code} (${d.id}): status=${d.attributes.status} ` +
      `amount=${d.attributes.amount} type=${d.attributes.amount_type} expires=${d.attributes.expires_at ?? 'never'}`,
  );
}
if (campaign.length === 0) console.log(`discount ${ACTIVE_DISCOUNT_CODE}: not found`);

const priceOk = currentCents === EXPECTED_PRICE_CENTS;
const now = Date.now();
const codeLive = campaign.some(
  (d) =>
    d.attributes.status === 'published' &&
    (!d.attributes.expires_at || Date.parse(d.attributes.expires_at) > now),
);

if (priceOk && !codeLive) {
  console.log(`OK: lifetime is ${formatUsd(EXPECTED_PRICE_CENTS)} and ${ACTIVE_DISCOUNT_CODE} is not live`);
  process.exit(0);
}

console.log('');
if (!priceOk) {
  console.log(`MISMATCH: lifetime checkout still charges ${formatUsd(currentCents)}, expected ${formatUsd(EXPECTED_PRICE_CENTS)}.`);
  console.log('The LS API is read-only for the catalog now, so change it in the dashboard:');
  console.log(`  1. open https://app.lemonsqueezy.com/products/${LIFETIME_PRODUCT_ID}`);
  console.log('  2. Edit the "Default" variant price: 19.00 -> 9.50, save');
  console.log('  3. rerun this script — it should print OK');
}
if (codeLive) {
  console.log(`ACTION: ${ACTIVE_DISCOUNT_CODE} is still published; deactivate it in Dashboard -> Discounts (API has no update).`);
}
process.exit(1);
