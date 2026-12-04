import type { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules, ProductStatus } from "@medusajs/framework/utils"
import { createWorkflow, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import {
  createApiKeysWorkflow, createInventoryLevelsWorkflow, createProductsWorkflow,
  createRegionsWorkflow, createSalesChannelsWorkflow, createShippingOptionsWorkflow,
  createShippingProfilesWorkflow, createStockLocationsWorkflow, createTaxRegionsWorkflow,
  linkSalesChannelsToApiKeyWorkflow, linkSalesChannelsToStockLocationWorkflow, updateStoresStep,
} from "@medusajs/medusa/core-flows"
import { writeFileSync } from "node:fs"
import assert from "node:assert/strict"

// This fixture is intentionally not an approved KAP product or live provider.
const configureStore = createWorkflow("kap-ci-configure-store", (input: any) => {
  const result = updateStoresStep(input)
  return new WorkflowResponse(result)
})

export default async function seed({ container }: ExecArgs) {
  const db = new URL(process.env.DATABASE_URL || "")
  assert.ok(process.env.CI === "true" && process.env.KAP_CI_CHECKOUT_ONLY === "yes" &&
    process.env.NODE_ENV === "development" && db.hostname === "127.0.0.1" &&
    db.pathname === "/kap_commerce_ci", "Refusing to seed a non-disposable database")
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const link = container.resolve(ContainerRegistrationKeys.LINK)
  const storeService = container.resolve(Modules.STORE)
  const fulfillment = container.resolve(Modules.FULFILLMENT)
  const { data: existing } = await query.graph({ entity: "product", fields: ["id"] })
  assert.equal(existing.length, 0, "Fixture requires an empty catalog")
  const { result: [channel] } = await createSalesChannelsWorkflow(container).run({
    input: { salesChannelsData: [{ name: "KAP CI isolated checkout" }] },
  })
  const { result: [region] } = await createRegionsWorkflow(container).run({
    input: { regions: [{ name: "KAP CI Netherlands", currency_code: "eur", countries: ["nl"], payment_providers: ["pp_system_default"] }] },
  })
  await createTaxRegionsWorkflow(container).run({ input: [{ country_code: "nl", provider_id: "tp_system" }] })
  const { result: [location] } = await createStockLocationsWorkflow(container).run({
    input: { locations: [{ name: "KAP CI simulated warehouse", address: { country_code: "NL", city: "Test", address_1: "Synthetic only" } }] },
  })
  const [store] = await storeService.listStores()
  await configureStore(container).run({ input: { selector: { id: store.id }, update: {
    default_sales_channel_id: channel.id, default_region_id: region.id, default_location_id: location.id,
    supported_currencies: [{ currency_code: "eur", is_default: true }],
  } } })
  await link.create({ [Modules.STOCK_LOCATION]: { stock_location_id: location.id }, [Modules.FULFILLMENT]: { fulfillment_provider_id: "manual_manual" } })
  const existingProfiles = await fulfillment.listShippingProfiles({ type: "default" })
  const profile = existingProfiles[0] || (await createShippingProfilesWorkflow(container).run({
    input: { data: [{ name: "KAP CI shipping", type: "default" }] },
  })).result[0]
  const set = await fulfillment.createFulfillmentSets({
    name: "KAP CI Netherlands delivery", type: "shipping",
    service_zones: [{ name: "NL test zone", geo_zones: [{ country_code: "nl", type: "country" }] }],
  })
  await link.create({ [Modules.STOCK_LOCATION]: { stock_location_id: location.id }, [Modules.FULFILLMENT]: { fulfillment_set_id: set.id } })
  await linkSalesChannelsToStockLocationWorkflow(container).run({ input: { id: location.id, add: [channel.id] } })
  const { result: [option] } = await createShippingOptionsWorkflow(container).run({ input: [{
    name: "CI simulated shipping", price_type: "flat", provider_id: "manual_manual",
    service_zone_id: set.service_zones[0].id, shipping_profile_id: profile.id,
    type: { label: "CI delivery", description: "Not real shipping", code: "kap-ci-delivery" },
    prices: [{ currency_code: "eur", amount: 5 }],
    rules: [{ attribute: "enabled_in_store", value: "true", operator: "eq" }, { attribute: "is_return", value: "false", operator: "eq" }],
  }] })
  const { result: [key] } = await createApiKeysWorkflow(container).run({ input: { api_keys: [{ title: "CI-only storefront", type: "publishable", created_by: "" }] } })
  await linkSalesChannelsToApiKeyWorkflow(container).run({ input: { id: key.id, add: [channel.id] } })
  const { result: [product] } = await createProductsWorkflow(container).run({ input: { products: [{
    title: "SANDBOX ONLY - KAP 60", handle: "kap-ci-only-60", status: ProductStatus.PUBLISHED,
    description: "Synthetic product; not for commercial sale", shipping_profile_id: profile.id,
    options: [{ title: "Colour", values: ["Black"] }],
    variants: [{ title: "Black", sku: "KAP-CI-ONLY-60", manage_inventory: true, options: { Colour: "Black" }, prices: [{ currency_code: "eur", amount: 100 }] }],
    sales_channels: [{ id: channel.id }],
  }] } })
  const { data: items } = await query.graph({ entity: "inventory_item", fields: ["id"] })
  assert.equal(items.length, 1)
  await createInventoryLevelsWorkflow(container).run({ input: { inventory_levels: [{ inventory_item_id: items[0].id, location_id: location.id, stocked_quantity: 1 }] } })
  const { data: variants } = await query.graph({ entity: "product_variant", fields: ["id", "sku"], filters: { product_id: product.id } })
  assert.equal(variants.length, 1)
  writeFileSync("/tmp/kap-ci-checkout.json", JSON.stringify({ region: region.id, channel: channel.id, variant: variants[0].id, key: key.token, shipping: option.id }), { mode: 0o600 })
  console.log("Created isolated checkout fixture; no real supplier, payment or customer")
}
