import { describe, expect, it } from "vitest";
import { createPublicClient, custom } from "viem";
import { GpufyClient, GpufyError, meetsAssurance } from "../src/index.js";

function fakeFetch(routes: Record<string, unknown>, seen: string[] = []) {
  return (async (url: string, init?: RequestInit) => {
    seen.push(`${url} ${JSON.stringify(init?.headers ?? {})}`);
    const path = new URL(url).pathname.replace("/api/v1", "");
    if (path in routes) return new Response(JSON.stringify(routes[path]), { status: 200 });
    return new Response(JSON.stringify({ error: { code: "not_found", message: "nope" } }), { status: 404 });
  }) as typeof fetch;
}

describe("GpufyClient", () => {
  it("builds URLs, sends api key, passes filters", async () => {
    const seen: string[] = [];
    const c = new GpufyClient({ apiUrl: "https://x.test/", apiKey: "gpk_1", fetch: fakeFetch({ "/public/gpus": { items: [], total: 0 } }, seen) });
    await c.getVerifiedGPUs({ vendor: "amd", limit: 5 });
    expect(seen[0]).toContain("https://x.test/api/v1/public/gpus?vendor=amd&limit=5");
    expect(seen[0]).toContain("gpk_1");
  });

  it("raises typed errors", async () => {
    const c = new GpufyClient({ apiUrl: "https://x.test", fetch: fakeFetch({}) });
    await expect(c.getGPU("abc")).rejects.toMatchObject({ status: 404, code: "not_found" });
    await expect(c.getGPU("abc")).rejects.toBeInstanceOf(GpufyError);
  });

  it("falls back to API verification without a chain", async () => {
    const id = "0x" + "aa".repeat(32);
    const c = new GpufyClient({ apiUrl: "https://x.test", fetch: fakeFetch({ [`/attestations/${id}/verify`]: { valid: true, checks: { recordedOnChain: true } } }) });
    expect(await c.verifyAttestation(id as `0x${string}`)).toMatchObject({ valid: true, source: "api" });
  });

  it("exposes the assurance level and never treats a lower level as sufficient", async () => {
    const id = "0x" + "bb".repeat(32);
    const c = new GpufyClient({ apiUrl: "https://x.test", fetch: fakeFetch({ [`/attestations/${id}/verify`]: { valid: true, checks: {}, assurance: { level: 3, evidence: ["GEMM_SPOT_CHECK"] } } }) });
    const v = await c.verifyAttestation(id as `0x${string}`);
    expect(v.assurance).toMatchObject({ name: "COMPUTE_VALIDATED", evidence: ["GEMM_SPOT_CHECK"] });
    expect(v.assurance!.doesNotProve).toMatch(/CPU/);
    expect(meetsAssurance(v, "COMPUTE_VALIDATED")).toBe(true);
    expect(meetsAssurance(v, "PERFORMANCE_VALIDATED")).toBe(false);
    expect(meetsAssurance(v, "HARDWARE_ATTESTED")).toBe(false);
  });

  it("uses a caller-supplied RPC client for on-chain reads", async () => {
    const calls: string[] = [];
    const chain = { id: 46630, name: "t", nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: ["https://unused"] } } } as const;
    const client = createPublicClient({ chain, transport: custom({ request: async ({ method }: { method: string }) => { calls.push(method); return "0x" + "00".repeat(32 * 8); } }) });
    const z = "0x0000000000000000000000000000000000000001" as const;
    const c = new GpufyClient({ apiUrl: "https://x.test", fetch: fakeFetch({}), chain: { chain, client: client as any, contracts: { GPURegistry: z, GPUAttestation: z, GPUReputation: z, GPUPassport: z } } });
    await c.verifyAttestation(("0x" + "cc".repeat(32)) as `0x${string}`).catch(() => {});
    expect(calls).toContain("eth_call");
    expect(() => new GpufyClient({ apiUrl: "https://x.test", chain: { chain, contracts: { GPURegistry: z, GPUAttestation: z, GPUReputation: z, GPUPassport: z } } })).toThrow(/rpcUrl or client/);
    expect(() => new GpufyClient({ apiUrl: "https://x.test", chain: { chain: { ...chain, id: 1 }, client: client as any, contracts: { GPURegistry: z, GPUAttestation: z, GPUReputation: z, GPUPassport: z } } })).toThrow(/expected 1/);
  });

  it("loads contracts from a manifest and refuses a manifest for another chain", async () => {
    const { contractsFromManifest } = await import("../src/index.js");
    const m = { chainId: 46630, GPURegistry: "0x7938d977B13219CDF7700258166171c4F2C2DF6D", GPUAttestation: "0x40BDAE14Bd63005F3a5Ba9a81C24EFcc9A93ab31", GPUReputation: "0x50955c4508B9Aa48857a25437BBC8A2f00ACBeB2", GPUPassport: "0xe7F819C037A6aF4622C69160c1E320E3c2029790" };
    expect(contractsFromManifest(m, 46630).GPUPassport).toBe(m.GPUPassport);
    expect(() => contractsFromManifest(m, 4663)).toThrow(/expected 4663/);
    expect(() => contractsFromManifest({ ...m, GPURegistry: "nope" }, 46630)).toThrow(/GPURegistry/);
  });

  it("validates a passport via the API using the hex token id", async () => {
    const seen: string[] = [];
    const id = ("0x" + "0".repeat(63) + "7") as `0x${string}`;
    const c = new GpufyClient({ apiUrl: "https://x.test", fetch: fakeFetch({ [`/public/passport/${id}`]: { status: "valid" } }, seen) });
    expect(await c.validatePassport(id)).toMatchObject({ tokenId: 7n, status: "valid", valid: true, source: "api" });
  });
});
