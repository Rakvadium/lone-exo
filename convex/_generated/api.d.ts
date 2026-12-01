/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as ResendOTPPasswordReset from "../ResendOTPPasswordReset.js";
import type * as admin from "../admin.js";
import type * as auth from "../auth.js";
import type * as cart from "../cart.js";
import type * as categories from "../categories.js";
import type * as flashSales from "../flashSales.js";
import type * as heroSlides from "../heroSlides.js";
import type * as http from "../http.js";
import type * as lib_authorization from "../lib/authorization.js";
import type * as newsletter from "../newsletter.js";
import type * as orders from "../orders.js";
import type * as payments from "../payments.js";
import type * as paymentsHelpers from "../paymentsHelpers.js";
import type * as products from "../products.js";
import type * as reviews from "../reviews.js";
import type * as seed from "../seed.js";
import type * as stripe from "../stripe.js";
import type * as stripeWebhook from "../stripeWebhook.js";
import type * as stripeWebhookHandler from "../stripeWebhookHandler.js";
import type * as users from "../users.js";
import type * as wishlist from "../wishlist.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  ResendOTPPasswordReset: typeof ResendOTPPasswordReset;
  admin: typeof admin;
  auth: typeof auth;
  cart: typeof cart;
  categories: typeof categories;
  flashSales: typeof flashSales;
  heroSlides: typeof heroSlides;
  http: typeof http;
  "lib/authorization": typeof lib_authorization;
  newsletter: typeof newsletter;
  orders: typeof orders;
  payments: typeof payments;
  paymentsHelpers: typeof paymentsHelpers;
  products: typeof products;
  reviews: typeof reviews;
  seed: typeof seed;
  stripe: typeof stripe;
  stripeWebhook: typeof stripeWebhook;
  stripeWebhookHandler: typeof stripeWebhookHandler;
  users: typeof users;
  wishlist: typeof wishlist;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  stripe: import("@convex-dev/stripe/_generated/component.js").ComponentApi<"stripe">;
};
