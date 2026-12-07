# Billing migration: LemonSqueezy → Stripe Managed Payments

Status: planned, not started. Owner decision required at the end of stage 1.
Trigger: LemonSqueezy (LS) stops processing payments on **2027-03-31** and does not extend.
LS migration email (2026-12-02, ID 1524 in localpdfpro@gmail.com) recommends starting in early January
because a guided migration takes 4–8 weeks.

## Why Stripe Managed Payments, not another MoR

- It is the only path where LS migrates products, discounts, checkout links, customers and most
  card subscriptions automatically. Paddle/Polar/Creem have no automatic subscription transfer.
- Latvia is a supported business location for Stripe Managed Payments (one of ~37).
- Downloadable software is an eligible product category.
- Managed Payments keeps Stripe as merchant of record, so VAT/GST/sales tax stay Stripe's job,
  exactly as with LS. Plain Stripe would make us the tax debtor in every country we sell to.
- Fees: LS charged 5% + $0.50. Stripe MP charges 3.5% + Stripe processing fees, with a promotional
  1.5% MP fee for LS migrants through 2027-12-01. On a $9.50 lifetime sale that is roughly
  $0.55–0.85 during the promo and $0.75–1.00 after, versus $0.98 with LS.

## What Stripe does not provide: licences

Managed Payments has no licence keys and no device activation. LS provided both. So the migration is
two projects: move checkout/webhooks, and own licensing.

Plan for licensing: a small licence service on Upstash Redis (already a dependency). The Stripe
webhook issues a key on `checkout.session.completed`; device activation, device limits and restore
live in our code. The JWT contract stays unchanged (`iss=localpdf-billing`, `aud=localpdf-v6`,
RS256, `JWT_PRIVATE_KEY`), so `/app` and `api/billing/*` clients do not change.

## Current coupling to LS (audited 2026-12-05)

| Area | File | Detail |
|---|---|---|
| Checkout links | `src/app/platform/checkout-offers.ts:16,19` | LS checkout URL fallbacks (product 1371816 / variant 2143549; product 917519 / variant 1442621) |
| Licence validation | `api/billing/restore.ts:353,434` | `https://api.lemonsqueezy.com/v1/licenses/validate` |
| Device activation | `api/billing/restore.ts:99` | `https://api.lemonsqueezy.com/v1/licenses/activate` |
| Device list/deactivate | `api/billing/devices.ts:16` | `LS_JSON_API = https://api.lemonsqueezy.com/v1` |
| Webhook | `api/billing/webhook.ts:229` | `handleLemonSqueezyWebhook` — currently only sends PostHog `purchase_completed`; issues no licence |
| Env | `.env.example:6-15` | `LEMON_SQUEEZY_API_KEY`, `LEMON_SQUEEZY_WEBHOOK_SECRET`, product/variant id lists |

## Stages

1. **Spike (December 2026), ~1 evening + owner login.**
   Open the LS Migration Hub, see exactly what transfers, export already-issued licence keys, their
   activations, customer list and subscription list. Output: a counts table and a decision note.
2. **Licence service (January 2027), 2–3 days.**
   Upstash-backed key store, key generation on Stripe `checkout.session.completed`, activation and
   device-limit endpoints, restore by key. Tests against Stripe test mode. Old LS keys imported.
3. **Cutover (February 2027), 1–2 days.**
   New sales through Stripe Payment Links, LS checkout links retired, both webhooks accepted while
   old keys finish migrating. Keep LS running in parallel until no active subscription depends on it.
4. **Shutdown (March 2027).**
   Disable LS products and checkout links after 2027-03-31; keep the exported key archive.

## Risks

- Stripe Managed Payments eligibility review can reject the business. Fallback: Paddle or Polar,
  decided only after an actual rejection, not in advance.
- Every LS licence key must be imported **before 2027-03-31**, otherwise lifetime buyers cannot
  restore Pro. This is the one irreversible step.
- PayPal subscriptions were never transferred by LS and are not part of our current offers.
- The `$9.50` lifetime price must already be set on the LS variant before migration, and the same
  price must exist in Stripe, or the migrated discount/product data will disagree with the site.

## Owner actions

- Log in to the LS Migration Hub and Stripe for the stage-1 spike.
- At cutover: switch production env vars (`VITE_LS_CHECKOUT_URL_PRO_LIFETIME`,
  `VITE_LS_CHECKOUT_URL_PRO_YEARLY`, Stripe/webhook keys) in Vercel and confirm.
