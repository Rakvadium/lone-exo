---
name: verify-lone-exo
description: "Drive the Lone Exo storefront end to end the way a shopper does: a throwaway local Convex backend, the production web build, and headless Chrome signing up, adding a product to the cart and seeing it in the cart. Use before calling a change to convex/, web/ or their shared types done."
---

# Verify Lone Exo

Lone Exo is a Next.js storefront (`web/`) on a Convex backend (`convex/`). A shopper browses products that stream from Convex, signs up with email and password through Convex Auth, adds a product to the cart and opens the cart. This skill runs that whole path against real services and keeps screenshots as proof.

## Run

From the repo root, after `npm ci`:

```bash
npm run verify
```

It exits 0 only when every line it prints starts with `pass`, and prints the evidence directory last.

## What it does

`scripts/verify.mjs`:

1. Copies `convex/` into a fresh temp project and starts `convex dev` there with `CONVEX_AGENT_MODE=anonymous`. That runs a local Convex backend with its own state in the temp project. It never reads or writes the repo's `.env.local`, so a developer's configured cloud deployment is never touched. The first run downloads the backend binary into the Convex cache.
2. Sets the deployment's env vars: fresh Convex Auth keys (`JWT_PRIVATE_KEY`, `JWKS`), `SITE_URL`, `NEXT_CONVEX_SITE_URL`, and a dummy `STRIPE_SECRET_KEY`, which `convex/stripeWebhookHandler.ts` needs at module load. No real secret is used.
3. Waits for the push, then runs `seed:seedDatabase`.
4. Runs `next build` in `web/` against that backend and serves it with `next start` on a free port at `http://localhost:<port>`. Use `localhost`, not `127.0.0.1`: Convex Auth's middleware redirects to `localhost`, and from `127.0.0.1` the browser blocks that as cross-origin.
5. Drives headless Chrome through `playwright-core`:
   - `/` shows the seeded product `Midnight Silk Blazer`
   - `/auth/signup` creates a fresh `verify-<time>@example.com` account and lands on `/`
   - `/products/midnight-silk-blazer` → `Add to Cart` puts `1` on the header cart badge
   - `/cart` links to `Midnight Silk Blazer`
   - no uncaught page errors
6. Stops every process it started and deletes the temp project.

## Evidence

The evidence directory is `VERIFY_EVIDENCE_DIR` if set, else `<os tmpdir>/lone-exo-verify/<timestamp>/`. It holds `1-home.png`, `2-signed-up.png`, `3-added.png`, `4-cart.png`, `console.log` with every browser console message, and `failure.png` from the step that failed. On a harness failure the tail of the `convex dev` and `next start` logs is printed.

## Requirements

- Chrome. It looks at `CHROME`, then the default Windows, macOS and Linux paths.
- Port 3210 free for the local backend, or Convex picks another and the script follows it. Run one verify at a time per machine.
- `web/.next` is overwritten by the build.

## Extending

Add a `step(...)` in `scripts/verify.mjs` for a new shopper path. Wait on what the shopper sees, a role, text or the cart badge, not on toasts: the product page's toasts don't render.
