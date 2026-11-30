import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";

const modules = import.meta.glob("./**/*.ts");

async function setup() {
  const t = convexTest(schema, modules);
  const { alice, bob, productId } = await t.run(async (ctx) => {
    const alice = await ctx.db.insert("users", { email: "alice@example.com" });
    const bob = await ctx.db.insert("users", { email: "bob@example.com" });
    const categoryId = await ctx.db.insert("categories", { name: "Men", slug: "men", order: 1, isActive: true });
    const productId = await ctx.db.insert("products", {
      name: "Oxford Shirt",
      slug: "oxford-shirt",
      description: "Cotton oxford",
      price: 5000,
      categoryId,
      images: [],
      isFeatured: false,
      isActive: true,
      createdAt: 0,
      updatedAt: 0,
    });
    await ctx.db.insert("inventory", { productId, quantity: 3, reservedQuantity: 0, lowStockThreshold: 1, updatedAt: 0 });
    return { alice, bob, productId };
  });
  return {
    t,
    productId,
    asAlice: t.withIdentity({ subject: `${alice}|session` }),
    asBob: t.withIdentity({ subject: `${bob}|session` }),
  };
}

test("adding the same product twice merges quantities and totals the price", async () => {
  const { asAlice, productId } = await setup();
  await asAlice.mutation(api.cart.add, { productId, quantity: 1 });
  await asAlice.mutation(api.cart.add, { productId, quantity: 2 });

  const cart = await asAlice.query(api.cart.get, {});

  expect(cart.items).toHaveLength(1);
  expect(cart.items[0].quantity).toBe(3);
  expect(cart.items[0].inStock).toBe(true);
  expect(cart.total).toBe(15000);
});

test("a signed-out visitor sees an empty cart and cannot add to it", async () => {
  const { t, productId } = await setup();

  expect(await t.query(api.cart.get, {})).toEqual({ items: [], total: 0 });
  await expect(t.mutation(api.cart.add, { productId, quantity: 1 })).rejects.toThrow("Authentication required");
});

test("a user cannot change or remove another user's cart item", async () => {
  const { asAlice, asBob, productId } = await setup();
  const itemId = await asAlice.mutation(api.cart.add, { productId, quantity: 1 });

  await expect(asBob.mutation(api.cart.updateQuantity, { cartItemId: itemId, quantity: 5 })).rejects.toThrow("Cart item not found");
  await expect(asBob.mutation(api.cart.remove, { cartItemId: itemId })).rejects.toThrow("Cart item not found");
  expect((await asAlice.query(api.cart.get, {})).items[0].quantity).toBe(1);
});

test("setting a quantity to zero removes the item", async () => {
  const { asAlice, productId } = await setup();
  const itemId = await asAlice.mutation(api.cart.add, { productId, quantity: 2 });

  await asAlice.mutation(api.cart.updateQuantity, { cartItemId: itemId, quantity: 0 });

  expect(await asAlice.query(api.cart.get, {})).toEqual({ items: [], total: 0 });
});
