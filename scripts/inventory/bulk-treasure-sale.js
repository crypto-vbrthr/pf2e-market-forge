/** Sale categories mirror the equipment catalog's item-type facets. */
export function saleCategoryOptions(entries) {
  return [...new Set(entries.map((entry) => entry.itemType))].sort();
}

export function filterSaleEntries(entries, category = "all") {
  return category === "all" ? entries : entries.filter((entry) => entry.itemType === category);
}

export function saleCartProduct(entry) {
  return {
    kind: "item", inventoryItemUuid: entry.uuid, name: entry.name,
    img: entry.img, level: entry.level, availableQuantity: entry.quantity
  };
}

/** Snapshot the entire inventory, not the filtered view. Coins are not merchandise. */
export function createTreasureReview(entries, pricing, profile) {
  const rows = entries.filter((entry) => entry.itemType === "treasure" &&
    !entry.availability?.reasons?.includes("currency")).map((entry) => ({
    entry,
    quote: entry.availability?.available === true ? pricing.quoteSale(entry, entry.quantity, profile) : null
  }));
  return { profileId: profile.id, rows, selected: new Set(rows.filter((row) => row.quote).map((row) => row.entry.uuid)) };
}

export function treasureSelectionTotal(review) {
  return review.rows.reduce((total, row) => total + (row.quote && review.selected.has(row.entry.uuid) ? row.quote.totalPrice : 0), 0);
}

/** Never silently increase a reviewed quantity or change a reviewed price. */
export function resolveTreasureSelection(review, entries, pricing, profile) {
  if (review.profileId !== profile.id) return null;
  const fresh = new Map(entries.map((entry) => [entry.uuid, entry]));
  const lines = [];
  for (const row of review.rows) {
    if (!review.selected.has(row.entry.uuid)) continue;
    const entry = fresh.get(row.entry.uuid);
    if (!row.quote || !entry || entry.itemType !== "treasure" || entry.availability?.available !== true ||
      entry.actorUuid !== row.entry.actorUuid || entry.quantity !== row.entry.quantity ||
      entry.name !== row.entry.name) return null;
    const quote = pricing.quoteSale(entry, entry.quantity, profile);
    if (quote.totalPrice !== row.quote.totalPrice) return null;
    lines.push({ product: saleCartProduct(entry), quantity: entry.quantity, quote });
  }
  return { scope: review.rows.map((row) => row.entry.uuid), lines };
}
