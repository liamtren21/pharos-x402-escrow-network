# Release 3A Atlantic Deployment

Release 3A dispute settlement is deployed and accepted on Pharos Atlantic
(chain ID `688689`).

## Contracts

- Deployment block: `24234817`
- Manifest: `deployments/atlantic-release3a.json`
- Acceptance report: `deployments/atlantic-release3a-acceptance.json`
- JobManager: [`0x70749FD21FE101C63d276FCf1D3ffC0141Cc5383`](https://atlantic.pharosscan.xyz/address/0x70749FD21FE101C63d276FCf1D3ffC0141Cc5383)
- JobRegistry: [`0x4dc5323BACc8aA26A257975D13e71F8762F22820`](https://atlantic.pharosscan.xyz/address/0x4dc5323BACc8aA26A257975D13e71F8762F22820)
- EscrowVault: [`0x457A978992b40430E4D2De04a2ecfbB6e55B3b51`](https://atlantic.pharosscan.xyz/address/0x457A978992b40430E4D2De04a2ecfbB6e55B3b51)
- ReceiptRegistry: [`0xDf939023A54269027f684d180f272e22dAa33e79`](https://atlantic.pharosscan.xyz/address/0xDf939023A54269027f684d180f272e22dAa33e79)
- MultisigDispute: [`0x628668751b7CDD577770Ff61db0826D491B09051`](https://atlantic.pharosscan.xyz/address/0x628668751b7CDD577770Ff61db0826D491B09051)
- Testnet arbitrator executor: [`0x2CF2BE8716bF36182292ae8998bAC6c837C27e90`](https://atlantic.pharosscan.xyz/address/0x2CF2BE8716bF36182292ae8998bAC6c837C27e90)
- Mock token: [`0xDA2618A7CBAAeD44aee0Bf45AfEb20080E31621e`](https://atlantic.pharosscan.xyz/address/0xDA2618A7CBAAeD44aee0Bf45AfEb20080E31621e)

The testnet arbitrator is a single-owner contract executor used to prove the
contract-arbitrator path. It is not a production governance multisig.

## Acceptance Evidence

| Scenario | Job | Receipt hash | Terminal transaction |
| --- | --- | --- | --- |
| Worker 100% | `0xaf496d19664179df122dd7c2f86a9c3f241109a3311c67daea005095b4558faf` | `0x7d70b80faee778cb1df4d4d38437556950dbc57f80bd3ee9471d15d484285d2c` | [`0x9cee182e4ca913bbc53801a44238c50014cd679ec957280d1624c827c398c8ea`](https://atlantic.pharosscan.xyz/tx/0x9cee182e4ca913bbc53801a44238c50014cd679ec957280d1624c827c398c8ea) |
| Client 100% | `0x49235d4c4b234f74f6944b92018d3dae5b5fbfdd7d002ab2409b3f3b47bc3994` | `0xf193b2f64b99ef69d18dfbdf56d95b07e667d7687e662332999f91ab0f0a18ce` | [`0x450fab27d84e0f963a664573b9562bd5e57dc89ae36be80b76ed3361a1532959`](https://atlantic.pharosscan.xyz/tx/0x450fab27d84e0f963a664573b9562bd5e57dc89ae36be80b76ed3361a1532959) |
| Split 60/40 | `0x83adbd134c00b0444beb8952c6fdf588653b8818687b6b66faa4529d775b9af0` | `0x5c6d529f57bf9c9a5c82bce7b12022fae7f7ed584db2032607a573784cb45c3c` | [`0x497a198a82c8c9b5073ba61148221d90edb5a697fe66a00a419a71934aa26d70`](https://atlantic.pharosscan.xyz/tx/0x497a198a82c8c9b5073ba61148221d90edb5a697fe66a00a419a71934aa26d70) |
| Timeout refund | `0x19f0f4a08dd1e8bc4798f6ffa4f7b6305d2c414940adcc99c5fbcdd6e64e50c2` | `0xa4834f04588ae52eda0e2f20ce318137abf92fbce7872476dc60221089dc6709` | [`0x1259cdbb731b47768e734ec153b5a86545ca237b1af2e80da52a698d2f93f39c`](https://atlantic.pharosscan.xyz/tx/0x1259cdbb731b47768e734ec153b5a86545ca237b1af2e80da52a698d2f93f39c) |

All four scenarios passed independent receipt, commitment, transaction-target,
balance, vault-finalization, and outstanding-liability checks. Final vault
liability for the acceptance token is zero.

## Public Surfaces

- Gateway: `https://pharos-x402-gateway.maixuancanh-pharos.workers.dev`
- Disputes: `https://pharos-x402-gateway.maixuancanh-pharos.workers.dev/v1/disputes`
- Demo: `https://pharos-x402-escrow-demo.pages.dev`

The Worker maintains separate `release2` and `release3a` checkpoints. Release 3A
starts at block `24234817` and scans the canonical JobManager and dispute module.

## Verification

```sh
npm run check:release3a:atlantic
npm run acceptance:release3a:atlantic -- --verify
```

No private key, admin token, or service-role credential is stored in the
manifest, acceptance report, or this document.
