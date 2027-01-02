# Capital Flow site deployment

The static site is built locally from `index.html` and `callback.html` into
`dist/`. Netlify is the primary static origin. Cloudflare remains the public
edge and serves the bundled Worker Static Assets copy if Netlify returns a
server error or cannot be reached.

## Netlify primary

The repository's `netlify.toml` runs `node build.mjs` and publishes `dist/`.
Deploy the contents of `dist/` to the Netlify site, then set the Worker
`NETLIFY_ORIGIN` variable to that site's HTTPS `*.netlify.app` hostname. Do not
set it to `capitalflowai.com`, which would send requests back through Cloudflare.

## Cloudflare backup and routing

`wrangler.toml` configures the same `dist/` output as Worker Static Assets and
sets `run_worker_first = true`. `worker.js` forwards only GET and HEAD requests
to the configured Netlify origin, forwarding only the `Accept` and
`Accept-Language` headers. A Netlify 5xx response or connection failure uses
the Cloudflare static copy; a Netlify 4xx response is returned as-is. The
`x-site-origin` response header reports `netlify` or `cloudflare-static`.

Cloudflare continues to own the `capitalflowai.com` and `www.capitalflowai.com`
routes. The separate verifier Worker retains `/market` and `/api/market/*`.
The member CTA uses the existing New Hitter sign-up/sign-in flow.

## GoodCoin testnet shop

`goodcoin.html` sells GC for Sepolia test ETH only; there are no real-money
sales. It reads the sale contract address from `goodcoin-config.json`. While
`saleAddress` is empty, it shows `startingPriceUsd` marked as not open yet, and
buying is disabled. `testEthPerUsd` converts the model's dollar price to test
ETH; the deploy page's starting price must equal
`startingPriceUsd × testEthPerUsd`. Once live, the displayed price refreshes every 15 minutes;
the purchase quote is read fresh from the contract. Deploy the
contracts with `npm run deploy:ui` in the `goodcoin_hardhat` project, set
`saleAddress`, then rebuild and redeploy both Netlify and the Worker.

## Build and validate

```sh
npm install
node build.mjs
node --test worker.test.mjs
wrangler deploy --dry-run
```

Deploy Netlify first and verify its `*.netlify.app` URL. Then set
`NETLIFY_ORIGIN` in the Wrangler configuration and deploy the Worker. Verify
the public site with `x-site-origin: netlify`; simulate a Netlify failure in a
non-production test to verify Cloudflare static fallback before relying on it.
