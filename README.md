<p align="center"><img src="assets/repository-banner.png" alt="GPUfy — Developer SDK" width="100%" /></p>

A standalone TypeScript client for GPUfy public data and direct core-contract reads. No private monorepo dependency is required.

[Website](https://gpufy.xyz) · [Documentation](https://github.com/GPUFY-RobinHood/gpufy-docs) · [Organization](https://github.com/GPUFY-RobinHood)

## Build locally

Node.js 20.19+ and pnpm 12 are required. This repository does not claim an npm release.

```sh
git clone https://github.com/GPUFY-RobinHood/gpufy-sdk.git
cd gpufy-sdk
pnpm install --frozen-lockfile
pnpm typecheck
pnpm build
pnpm test
pnpm example
```

The example performs read-only requests against public mainnet services. If there is no currently verified GPU, it prints that condition and skips node-specific reads. API and RPC availability can change independently of the SDK.

For an application, build this repository then install its local path, for example `pnpm add ../gpufy-sdk`. Imports use `@gpufy/sdk`. The package remains `private: true` until the operator reviews npm namespace ownership and release readiness.

## Query public data

```ts
import { GpufyClient } from "@gpufy/sdk";
const gpu = new GpufyClient({ apiUrl: "https://gpufy.xyz" });
const page = await gpu.getVerifiedGPUs({ limit: 10 });
const first = page.items[0];
if (first) {
  console.log(await gpu.getGPU(first.id));
  console.log(await gpu.getGPUReputation(first.id));
  console.log(await gpu.getGPUAttestations(first.id));
}
```

The API URL is the origin, not `/api/v1`; the client appends that prefix. An optional `apiKey` is sent through `x-api-key`. Do not put a secret key in browser code or a public repository.

## Direct chain validation

See the complete, typechecked [mainnet example](examples/read-mainnet.ts). Pass a viem chain, the four contracts and either `rpcUrl` or a caller-supplied public client. Methods `getRegistryNode` and `getOnchainReputation` require chain configuration. `validatePassport(nodeId)` and `verifyAttestation(attestationId)` use chain reads when configured, otherwise they use the API.

`verifyAttestation` checks the recorded contract state and compares the canonical report hash when the report is available. An unavailable report yields `reportHashMatches: null`; callers requiring report availability must enforce that separately. Direct chain validity still trusts the authorized verifier's signed claim and your RPC. It does not establish physical hardware identity.

## Exported methods

`getGPU`, `getGPUReputation`, `getGPUAttestations`, `getVerifiedGPUs`, `getProviderReputation`, `verifyGPU`, `getProtocolStats`, `getAssuranceLevels`, `getCompatibility`, `validatePassport`, `getRegistryNode`, `getOnchainReputation`, `verifyAttestation`.

Helpers: `contractsFromManifest`, `meetsAssurance`; assurance constants, names and descriptions are exported. Errors use `GpufyError` with HTTP status and API error code. The mining statistics wrapper is intentionally omitted from this core-only distribution. No transaction signing or submission helper is included.

## Security and license

GPUfy is experimental and unaudited. Compute verification does not prove physical GPU identity or ownership. HARDWARE_ATTESTED is unavailable. Compute mining and GPUFY reward earning are live on Robinhood Chain Mainnet (chain ID 4663). Public reward claims open only after on-chain activation; current status is shown at https://gpufy.xyz/mining. Legacy virtual mining is disabled.

[SECURITY.md](SECURITY.md) · [MIT LICENSE](LICENSE) · [Dependency notices](THIRD-PARTY-NOTICES.md)
