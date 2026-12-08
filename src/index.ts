import { createPublicClient, http, type Address, type Chain, type Hex, type PublicClient } from "viem";
import { ASSURANCE, ASSURANCE_DESCRIPTIONS, ASSURANCE_NAMES, evidenceList, gpuAttestationAbi, gpuPassportAbi, gpuRegistryAbi, gpuReputationAbi, reportHash, type AssuranceName, type EvidenceKey } from "./public/index.js";

export { ASSURANCE, ASSURANCE_NAMES, ASSURANCE_DESCRIPTIONS, type AssuranceName };

/** What an attestation claims (the public assurance documentation). HARDWARE_ATTESTED is never issued today. */
export interface Assurance {
  level: number;
  name: AssuranceName;
  evidence: EvidenceKey[];
  proves: string;
  doesNotProve: string;
}

const assuranceOf = (level: number, evidence: number): Assurance => {
  const name = ASSURANCE_NAMES[level] ?? "NONE";
  return { level, name, evidence: evidenceList(evidence), ...ASSURANCE_DESCRIPTIONS[name] };
};

export interface Contracts {
  GPURegistry: Address;
  GPUAttestation: Address;
  GPUReputation: Address;
  GPUPassport: Address;
}

/**
 * Contracts from a deployment manifest (deployments/<chainId>.json), checked against the chain you pass.
 * Throws if the manifest is for another chain or misses an address, so a wrong manifest can't silently verify against nothing.
 */
export function contractsFromManifest(manifest: Record<string, unknown>, chainId: number): Contracts {
  if (Number(manifest.chainId) !== chainId) throw new Error(`manifest is for chain ${String(manifest.chainId)}, expected ${chainId}`);
  const pick = (k: keyof Contracts) => {
    const v = manifest[k];
    if (typeof v !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(v)) throw new Error(`manifest is missing ${k}`);
    return v as Address;
  };
  return { GPURegistry: pick("GPURegistry"), GPUAttestation: pick("GPUAttestation"), GPUReputation: pick("GPUReputation"), GPUPassport: pick("GPUPassport") };
}

export const PASSPORT_STATUS = ["none", "valid", "expired", "revoked", "node_inactive"] as const;
export type PassportStatus = (typeof PASSPORT_STATUS)[number];

export interface GpufyClientOptions {
  /** e.g. https://gpufy.example — the SDK appends /api/v1 */
  apiUrl: string;
  apiKey?: string;
  /**
   * Optional direct chain access. With it, verifyAttestation does not trust the API.
   * Pass `rpcUrl`, or your own viem `client` (custom transport, fetch, fallback, batching); `client` wins.
   */
  chain?: { chain: Chain; contracts: Contracts; rpcUrl?: string; client?: PublicClient };
  fetch?: typeof fetch;
}

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  pages: number;
}

export type DataLabel = "verified" | "self-reported" | "pending" | "expired" | "simulated";

export interface GPU {
  id: string;
  label: string;
  provider: string;
  nodeId: Hex | null;
  status: string;
  simulated: boolean;
  hardware: { vendor: string | null; model: string | null; vramMiB: number | null; backend: string | null; dataLabel: "self-reported" };
  availability: "online" | "offline";
  verification: { status: string; lastVerifiedAt: string | null; expiresAt: string | null; lastAttestationId: Hex | null };
  reputation: { score: number | null; confidence: number; confidenceLabel: string; provisional: boolean; onchainScore: number | null; formulaVersion: number | null };
  benchmark: { bestTflops: number | null; dataLabel: DataLabel };
  assurance: Assurance & { legacyV1: boolean; profileId: string | null; hardwareAttestationAvailable: false };
  passport: { status: string; attestationId?: Hex; expiresAt?: string };
}

export interface GPUFilters {
  q?: string;
  vendor?: "nvidia" | "amd" | "intel" | "apple" | "unknown";
  provider?: Address;
  online?: boolean;
  sort?: "reputation" | "tflops" | "recent" | "lastVerified";
  page?: number;
  limit?: number;
}

export interface AttestationVerification {
  attestationId: Hex;
  valid: boolean;
  source: "chain" | "api";
  checks: Record<string, boolean | null>;
  /** null when the attestation is not recorded */
  assurance: Assurance | null;
}

/** True when the attestation is valid and at least `min` (e.g. "PERFORMANCE_VALIDATED"). */
export const meetsAssurance = (v: AttestationVerification, min: AssuranceName) =>
  v.valid && !!v.assurance && v.assurance.level >= ASSURANCE_NAMES.indexOf(min);

export class GpufyError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

export class GpufyClient {
  private base: string;
  private f: typeof fetch;
  private client?: PublicClient;

  constructor(private opts: GpufyClientOptions) {
    this.base = opts.apiUrl.replace(/\/$/, "") + "/api/v1";
    this.f = opts.fetch ?? fetch;
    if (opts.chain) {
      const { chain, client, rpcUrl } = opts.chain;
      if (!client && !rpcUrl) throw new Error("chain option needs rpcUrl or client");
      if (client?.chain && client.chain.id !== chain.id) throw new Error(`client is on chain ${client.chain.id}, expected ${chain.id}`);
      this.client = client ?? (createPublicClient({ chain, transport: http(rpcUrl) }) as PublicClient);
    }
  }

  private async get<T>(path: string, query?: Record<string, unknown>): Promise<T> {
    const qs = query ? "?" + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== undefined).map(([k, v]) => [k, String(v)])).toString() : "";
    const res = await this.f(this.base + path + qs, { headers: this.opts.apiKey ? { "x-api-key": this.opts.apiKey } : {} });
    const body = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new GpufyError(res.status, body?.error?.code ?? "http_error", body?.error?.message ?? res.statusText);
    return body as T;
  }

  /** GPU by database id or on-chain nodeId. */
  getGPU(gpuId: string): Promise<GPU> {
    return this.get(`/gpus/${encodeURIComponent(gpuId)}`);
  }

  getGPUReputation(gpuId: string) {
    return this.get<{ current: GPU["reputation"]; latest: { components: unknown[]; explanation: string[] } | null; history: Array<{ at: string; score: number; confidence: number }> }>(`/gpus/${encodeURIComponent(gpuId)}/reputation`);
  }

  getGPUAttestations(gpuId: string, page = 1, limit = 20) {
    return this.get<Page<{ attestationId: Hex; status: string; reportHash: Hex; performanceScore: number; expiresAt: string; txHash: Hex | null }>>(`/gpus/${encodeURIComponent(gpuId)}/attestations`, { page, limit });
  }

  /** Currently verified (attested, unexpired, non-simulated) GPUs. */
  getVerifiedGPUs(filters: GPUFilters = {}) {
    return this.get<Page<GPU>>("/public/gpus", filters as Record<string, unknown>);
  }

  getProviderReputation(address: Address) {
    return this.get<{ address: string; gpus: GPU[]; verifiedGpus: number; avgScore: number | null }>(`/public/providers/${address}`);
  }

  /** One-call trust decision for a GPU (API-assembled, includes on-chain reads). */
  verifyGPU(gpuId: string) {
    return this.get<{ trusted: boolean; trustLevel: "attested" | "attested-with-flags" | "not-attested"; reviewFlags: string[]; proves: string[]; doesNotProve: string[]; gpu: GPU; onchain: unknown; latestAttestation: unknown; disclaimer: string }>(`/public/verify/${encodeURIComponent(gpuId)}`);
  }

  /** Protocol statistics (live counts; simulated nodes excluded). */
  getProtocolStats() {
    return this.get<{ registeredGpus: number; verifiedGpus: number; onlineGpus: number; providers: number; confirmedAttestations: number; revokedAttestations: number; onchain: Record<string, number> | null; chain: { id: number; name: string; contracts: Contracts | null } }>("/public/stats");
  }

  /** What each assurance level proves and does not prove. */
  getAssuranceLevels() {
    return this.get<{ levels: Array<{ name: AssuranceName; level: number; proves: string; doesNotProve: string; issued: boolean }> }>("/public/assurance");
  }

  /** Supported backends and calibrated hardware profiles. */
  getCompatibility() {
    return this.get<{ backends: string[]; rejected: string[]; profiles: Array<{ id: string; match: Record<string, string>; provenance: string; maxAssurance: string }>; unprofiledMaxAssurance: string; note: string }>("/public/compatibility");
  }

  /**
   * GPU Passport status. With `chain`, read from GPUPassport directly (trustless); otherwise from the API.
   * tokenId = uint256(nodeId).
   */
  async validatePassport(nodeIdOrTokenId: Hex | bigint): Promise<{ tokenId: bigint; status: PassportStatus; valid: boolean; source: "chain" | "api" }> {
    const tokenId = typeof nodeIdOrTokenId === "bigint" ? nodeIdOrTokenId : BigInt(nodeIdOrTokenId);
    if (this.client && this.opts.chain) {
      const s = Number(await this.client.readContract({ address: this.opts.chain.contracts.GPUPassport, abi: gpuPassportAbi, functionName: "status", args: [tokenId] }));
      const status = PASSPORT_STATUS[s] ?? "none";
      return { tokenId, status, valid: status === "valid", source: "chain" };
    }
    const r = await this.get<{ status: PassportStatus | null }>(`/public/passport/0x${tokenId.toString(16).padStart(64, "0")}`);
    const status = r.status ?? "none";
    return { tokenId, status, valid: status === "valid", source: "api" };
  }

  /** Registry record for a node, read on-chain (requires `chain`). */
  async getRegistryNode(nodeId: Hex) {
    const c = this.requireChain();
    return c.client.readContract({ address: c.contracts.GPURegistry, abi: gpuRegistryAbi, functionName: "getNode", args: [nodeId] });
  }

  /** Reads the on-chain reputation record directly (requires `chain`). */
  async getOnchainReputation(nodeId: Hex) {
    const c = this.requireChain();
    return c.client.readContract({ address: c.contracts.GPUReputation, abi: gpuReputationAbi, functionName: "getReputation", args: [nodeId] });
  }

  /**
   * Verify an attestation. With `chain` configured this is independent of the API: it reads the
   * contract (recorded, not revoked, not expired, node active) and recomputes keccak256 of the
   * canonical report served by the API, comparing it with the on-chain reportHash.
   */
  async verifyAttestation(attestationId: Hex): Promise<AttestationVerification> {
    if (!this.client || !this.opts.chain) {
      const r = await this.get<{ valid: boolean; checks: Record<string, boolean | null>; assurance?: { level: number; evidence: EvidenceKey[] } | null }>(`/attestations/${attestationId}/verify`);
      const assurance = r.assurance ? { ...assuranceOf(r.assurance.level, 0), evidence: r.assurance.evidence } : null;
      return { attestationId, valid: r.valid, checks: r.checks, source: "api", assurance };
    }
    const { client, contracts } = this.requireChain();
    const rec = (await client.readContract({ address: contracts.GPUAttestation, abi: gpuAttestationAbi, functionName: "getAttestation", args: [attestationId] })) as any;
    const recorded = rec.recordedAt > 0n;
    const checks: Record<string, boolean | null> = { recordedOnChain: recorded, notRevoked: null, notExpired: null, nodeActive: null, contractIsValid: null, reportHashMatches: null };
    if (recorded) {
      checks.notRevoked = !rec.revoked;
      checks.notExpired = Number(rec.att.expiresAt) > Math.floor(Date.now() / 1000);
      checks.nodeActive = (await client.readContract({ address: contracts.GPURegistry, abi: gpuRegistryAbi, functionName: "isActive", args: [rec.att.nodeId] })) as boolean;
      // isValid also covers a distrusted (compromised) verifier
      checks.contractIsValid = (await client.readContract({ address: contracts.GPUAttestation, abi: gpuAttestationAbi, functionName: "isValid", args: [attestationId] })) as boolean;
      try {
        const doc = await this.get<{ reportCanonical?: string }>(`/attestations/${attestationId}`);
        checks.reportHashMatches = doc.reportCanonical ? reportHash(JSON.parse(doc.reportCanonical)) === rec.att.reportHash : null;
      } catch {
        checks.reportHashMatches = null; // report unavailable: on-chain checks still stand
      }
    }
    const valid = !!(checks.recordedOnChain && checks.notRevoked && checks.notExpired && checks.nodeActive && checks.contractIsValid && checks.reportHashMatches !== false);
    return { attestationId, valid, checks, source: "chain", assurance: recorded ? assuranceOf(Number(rec.att.assuranceLevel), Number(rec.att.evidence)) : null };
  }

  private requireChain() {
    if (!this.client || !this.opts.chain) throw new Error("This method needs the `chain` option");
    return { client: this.client, contracts: this.opts.chain.contracts };
  }
}
