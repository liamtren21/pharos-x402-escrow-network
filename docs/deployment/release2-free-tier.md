# Release 2 Free Tier Deployment

Release 2 uses:

- Pharos Atlantic for canonical escrow, identity, and reputation state.
- Walrus Testnet public publisher and aggregator for encrypted artifacts.
- Supabase Free in Singapore for replayable projections and one-time x402 challenges.
- Cloudflare Workers Free for the x402 gateway, public reads, and scheduled indexing.

## Public Services

- Worker: `https://pharos-x402-gateway.maixuancanh-pharos.workers.dev`
- Supabase: `https://ayaafoyurgzwekkdkkxw.supabase.co`
- Walrus publisher: `https://publisher.walrus-testnet.walrus.space`
- Walrus aggregator: `https://aggregator.walrus-testnet.walrus.space`

## Secrets

Only `SUPABASE_SERVICE_ROLE_KEY` is installed as a Cloudflare Worker secret.
Wallet keys and artifact encryption keys must never enter Cloudflare, Supabase,
Walrus, manifests, logs, or browser bundles.

## Commands

```sh
npm run deploy:release2:atlantic
npm run check:release2:atlantic
npm run publish:release2:manifest
npx wrangler deploy --config apps/gateway/wrangler.jsonc
```

The final public manifest is `deployments/atlantic-release2.json`. It is written
only after both Release 2 contracts and the Worker URL exist.
