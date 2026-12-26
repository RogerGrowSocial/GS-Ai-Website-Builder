# Ovelli Form — isolated storefront concept
Work name, not a cleared trademark. Price EUR 599 incl VAT and stock 10 are synthetic. Product image AI-generated illustrative concept, not supplier photograph. All checkout actions are local and simulated; no tracking, no real customer data, no production endpoints.

## Reuse and separation
KAP Kitchen static site currently deploys from preview/kap-kitchen-20261109 (kap-preview). KAP Studio deploys from fix/kap-db-retention-20261204 (kap-ops). Keep both untouched. This branch adds only ovelli-preview; publish only that directory. Existing kap-ops can be reused as a code template only, with separate database, sender and credentials. Its current Medusa adapter is read-only; it is not a working commerce system. Never submit production Medusa orders to KAP local order webhook (duplicate inventory authority). Supplier API not confirmed; start with manual fulfillment, separate local stock and dropship lead times. No live checkout without independently tested payment, inventory, fulfillment, returns and compliance.

## Launch gate
- Supplier final DDP prices for 1 and 10; actual model, dimensions/weight, materials and load limit; verify safety documentation and sample inspection; confirmed photo rights and warranty procedure.
- Trademark similarity checks BOIP/TMview, trade name check and domain availability. No registration made.
- Confirm actual stock and fulfillment; legal seller identity, import responsibilities, returns and consumer terms; independently test payment webhooks, idempotency, privacy and storage.
- Test storefront: noindex, no network dependencies, no production writes. Local test: serve ovelli-preview with a static server or open index.html; add, adjust quantity up to 10, simulate checkout. No card fields.
