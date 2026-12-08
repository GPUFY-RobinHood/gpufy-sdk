import { defineChain, type Hex } from "viem";
import { GpufyClient, contractsFromManifest } from "../src/index.js";
const contracts = contractsFromManifest({"GPUAttestation": "0x4F2aB75ef8ADE257f73D9E9a27D0A53b2426F86e", "GPUPassport": "0x6C2feC772E2512A1eE9Ed19E0dDe9a409313AeAc", "GPURegistry": "0x8fB65F20e6fF8744c76809ef4ca4fCa2Cdd37f50", "GPUReputation": "0x72d32B19d86b46Bcd6D07d3D82D9F7eBdaa439FB", "attestationDomainVersion": "2", "attestationSchemaVersion": 2, "chainId": 4663, "deployBlock": 132514974}, 4663);
const chain = defineChain({ id: 4663, name: "Robinhood Chain", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://rpc.mainnet.chain.robinhood.com"] } } });
const client = new GpufyClient({ apiUrl: "https://gpufy.xyz", chain: { chain, contracts, rpcUrl: chain.rpcUrls.default.http[0] } });
const page = await client.getVerifiedGPUs({ limit: 5 });
console.log(await client.getProtocolStats());
const gpu = page.items[0];
if (gpu?.nodeId) {
  console.log(await client.getGPU(gpu.id));
  console.log(await client.getGPUReputation(gpu.id));
  console.log(await client.getRegistryNode(gpu.nodeId));
  console.log(await client.getOnchainReputation(gpu.nodeId));
  console.log(await client.validatePassport(gpu.nodeId));
  const id = gpu.verification.lastAttestationId;
  if (id) console.log(await client.verifyAttestation(id as Hex));
} else console.log("No currently verified node available; no node identifier is hard-coded.");
