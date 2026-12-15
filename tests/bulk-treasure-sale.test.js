import assert from "node:assert/strict";
import { test } from "node:test";
import { CartService } from "../scripts/cart/cart-service.js";
import { PriceService } from "../scripts/pricing/price-service.js";
import { createDefaultMarketProfile } from "../scripts/market/profile-defaults.js";
import { createTreasureReview, filterSaleEntries, resolveTreasureSelection, saleCartProduct, saleCategoryOptions, treasureSelectionTotal } from "../scripts/inventory/bulk-treasure-sale.js";

const pricing = new PriceService();
const profile = createDefaultMarketProfile();
const entry = (uuid, extra = {}) => ({ uuid, actorUuid: "Actor.party", itemType: "treasure", name: uuid, img: "item.png", level: 0,
  quantity: 3, treasureCategory: "gem", baseUnitPrice: 100, stackPrice: 100, pricePer: 1,
  availability: { available: true, reasons: [] }, ...extra });
const gem = entry("gem");
const art = entry("art", { treasureCategory: "art-object", quantity: 2, baseUnitPrice: 500, stackPrice: 500 });
const sword = entry("sword", { itemType: "weapon", treasureCategory: null, quantity: 1 });
const blocked = entry("blocked", { availability: { available: false, reasons: ["in-container"] } });
const coin = entry("coin", { availability: { available: false, reasons: ["currency"] } });
const inventory = [gem, art, sword, blocked, coin];
const addSale = (cart, e, quantity) => cart.add({ direction: "sell", product: saleCartProduct(e), quantity, quote: pricing.quoteSale(e, quantity, profile) });

test("sale categories mirror buy item types, without filtering away blocked entries", () => {
  assert.deepEqual(saleCategoryOptions(inventory), ["treasure", "weapon"]);
  assert.deepEqual(filterSaleEntries(inventory, "weapon"), [sword]);
  assert.deepEqual(filterSaleEntries(inventory, "treasure"), [gem, art, blocked, coin]);
  assert.deepEqual(filterSaleEntries(inventory), inventory);
});
test("bulk review uses full stacks, excludes currency and shows blocked treasures unchecked", () => {
  const review = createTreasureReview(inventory, pricing, profile);
  assert.deepEqual(review.rows.map(r => r.entry.uuid), ["gem", "art", "blocked"]);
  assert.deepEqual([...review.selected], ["gem", "art"]);
  assert.equal(treasureSelectionTotal(review), 1300);
  review.selected.delete("art");
  assert.equal(treasureSelectionTotal(review), 300);
  review.selected.clear();
  assert.equal(treasureSelectionTotal(review), 0);
});
test("bulk review uses configured sale prices and grouped PF2e prices", () => {
  const custom = structuredClone(profile);
  custom.pricing.fullValueTreasure.gems = false;
  custom.pricing.sellMultiplier = 0.5;
  const review = createTreasureReview([entry("tiny", { quantity: 4, baseUnitPrice: 1, stackPrice: 5, pricePer: 3 })], pricing, custom);
  assert.equal(treasureSelectionTotal(review), 3);
});
test("applying replaces existing treasure quantities, removes unchecked treasures and preserves other sales and purchases", () => {
  const cart = new CartService();
  addSale(cart, gem, 1); addSale(cart, art, 1); addSale(cart, sword, 1);
  cart.add({ direction: "buy", product: { kind: "item", sourceUuid: "Item.buy" }, quantity: 1, quote: { unitPrice: 50, totalPrice: 50 } });
  const review = createTreasureReview(inventory, pricing, profile);
  review.selected.delete("art");
  const selection = resolveTreasureSelection(review, inventory, pricing, profile);
  cart.replaceReviewedSales(selection.scope, selection.lines);
  const state = cart.getState();
  assert.deepEqual(state.sellLines.map(l => [l.product.inventoryItemUuid, l.quantity]), [["sword", 1], ["gem", 3]]);
  assert.equal(cart.getQuotedTotal("sell"), 350);
  assert.equal(state.buyLines.length, 1);
  cart.replaceReviewedSales(selection.scope, selection.lines);
  assert.equal(cart.getState().sellLines.length, 2);
});
test("changed, removed, blocked, or repriced selected treasure aborts before cart mutation", () => {
  const review = createTreasureReview([gem], pricing, profile);
  for (const entries of [[], [entry("gem", { quantity: 4 })], [entry("gem", { quantity: 2 })], [entry("gem", { availability: { available: false } })], [entry("gem", { stackPrice: 200 })], [entry("gem", { actorUuid: "Actor.other" })]]) {
    assert.equal(resolveTreasureSelection(review, entries, pricing, profile), null);
  }
  assert.equal(resolveTreasureSelection(review, [gem], pricing, { ...profile, id: "other" }), null);
  assert.equal(resolveTreasureSelection(review, [gem, art], pricing, profile).lines.length, 1);
});
test("invalid bulk replacement leaves the entire original cart intact", () => {
  const cart = new CartService();
  addSale(cart, gem, 1);
  const before = cart.getState();
  assert.throws(() => cart.replaceReviewedSales([gem.uuid], [{ product: saleCartProduct(gem), quantity: 3, quote: pricing.quoteSale(gem, 3, profile) }, { product: saleCartProduct(art), quantity: 2, quote: pricing.quoteSale(art, 2, profile) }]));
  assert.deepEqual(cart.getState(), before);
});
