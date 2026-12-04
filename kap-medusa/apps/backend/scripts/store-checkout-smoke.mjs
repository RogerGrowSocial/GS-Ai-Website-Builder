import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { medusaAdminRead } from "../../../../kap-ops/medusa-client.js"

assert.ok(process.env.CI === "true" && process.env.KAP_CI_CHECKOUT_ONLY === "yes")
const base = "http://127.0.0.1:9000"
const f = JSON.parse(readFileSync("/tmp/kap-ci-checkout.json", "utf8"))
assert.ok(f.key && f.variant && f.region && f.shipping)
const headers = { "Content-Type": "application/json", "x-publishable-api-key": f.key }
async function call(path, body) {
  const r = await fetch(base + path, { method: body === undefined ? "GET" : "POST", headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) })
  const payload = await r.json()
  return { ok: r.ok, status: r.status, data: payload }
}
async function success(path, body) {
  const r = await call(path, body)
  if (!r.ok) throw new Error(path.replace(/cart_[a-zA-Z0-9]+/g, "cart_TEST") + " failed: HTTP " + r.status + " " + String(r.data?.type || ""))
  return r.data
}
const address = { first_name: "Sandbox", last_name: "Customer", address_1: "Test Street 1", city: "Test", postal_code: "1000AA", country_code: "nl" }
async function cart() {
  const { cart } = await success("/store/carts", { region_id: f.region, sales_channel_id: f.channel, email: "checkout@kap.invalid", shipping_address: address, billing_address: address })
  return cart.id
}
const id = await cart()
// A single unit is available. The storefront must reject an over-stock line.
const oversell = await call("/store/carts/" + id + "/line-items", { variant_id: f.variant, quantity: 2 })
assert.ok(!oversell.ok, "Overselling should fail")
await success("/store/carts/" + id + "/line-items", { variant_id: f.variant, quantity: 1 })
const options = await success("/store/shipping-options?cart_id=" + id)
assert.ok(options.shipping_options.some(o => o.id === f.shipping), "Expected sandbox shipping option")
await success("/store/carts/" + id + "/shipping-methods", { option_id: f.shipping })
const { cart: priced } = await success("/store/carts/" + id)
assert.equal(priced.currency_code, "eur")
assert.equal(Number(priced.total), 105, "Unexpected synthetic checkout amount")
const { payment_collection: collection } = await success("/store/payment-collections", { cart_id: id })
await success("/store/payment-collections/" + collection.id + "/payment-sessions", { provider_id: "pp_system_default" })
const completed = await success("/store/carts/" + id + "/complete", {})
assert.equal(completed.type, "order")
const orderId = completed.order.id
const repeated = await call("/store/carts/" + id + "/complete", {})
if (repeated.ok && repeated.data.type === "order") assert.equal(repeated.data.order.id, orderId, "Duplicate completion returned another order")
const login = await fetch(base + "/auth/user/emailpass", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: process.env.CI_MEDUSA_ADMIN_EMAIL, password: process.env.CI_MEDUSA_ADMIN_PASSWORD }) })
assert.ok(login.ok)
const { token } = await login.json()
const createKey = await fetch(base + "/admin/api-keys", { method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify({ title: "CI checkout readback", type: "secret" }) })
assert.ok(createKey.ok)
const { api_key } = await createKey.json()
const readback = await medusaAdminRead("orders", { env: { KAP_MEDUSA_URL: base, KAP_MEDUSA_SECRET_API_KEY: api_key.token } })
assert.equal(readback.count, 1, "Exactly one order must exist")
assert.equal(readback.orders[0].id, orderId)
const another = await cart()
const blocked = await call("/store/carts/" + another + "/line-items", { variant_id: f.variant, quantity: 1 })
assert.ok(!blocked.ok, "Reserved inventory must not be sold again")
console.log("PASS: real isolated Medusa Store API cart, stock rejection, shipping, amount, system payment, order, duplicate completion, Studio adapter readback, reserved stock")
console.log("Manual system provider only: no iDEAL, live payment, supplier transmission, delivery or refund was tested.")
