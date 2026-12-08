import { hashTypedData, keccak256, toBytes, type Address, type Hex } from "viem";

export const ATTESTATION_DOMAIN_NAME = "GPUfyAttestation";
/** "2" since assurance levels: v1 signatures hash to a different digest and fail against v2 contracts. */
export const ATTESTATION_DOMAIN_VERSION = "2";
export const ATTESTATION_SCHEMA_VERSION = 2;

export const attestationTypes = {
  Attestation: [
    { name: "nodeId", type: "bytes32" },
    { name: "provider", type: "address" },
    { name: "challengeId", type: "bytes32" },
    { name: "suiteVersion", type: "uint32" },
    { name: "reportHash", type: "bytes32" },
    { name: "performanceScore", type: "uint16" },
    { name: "assuranceLevel", type: "uint8" },
    { name: "evidence", type: "uint32" },
    { name: "verifier", type: "address" },
    { name: "issuedAt", type: "uint64" },
    { name: "expiresAt", type: "uint64" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export interface AttestationMessage {
  nodeId: Hex;
  provider: Address;
  challengeId: Hex;
  suiteVersion: number;
  reportHash: Hex;
  performanceScore: number;
  assuranceLevel: number;
  evidence: number;
  verifier: Address;
  issuedAt: bigint;
  expiresAt: bigint;
  nonce: Hex;
}

export const attestationDomain = (chainId: number, verifyingContract: Address) => ({
  name: ATTESTATION_DOMAIN_NAME,
  version: ATTESTATION_DOMAIN_VERSION,
  chainId,
  verifyingContract,
});

/** attestationId == the EIP-712 digest (matches GPUAttestation.hashAttestation). */
export function attestationId(chainId: number, verifyingContract: Address, message: AttestationMessage): Hex {
  return hashTypedData({
    domain: attestationDomain(chainId, verifyingContract),
    types: attestationTypes,
    primaryType: "Attestation",
    message,
  });
}

/** Deterministic JSON: keys sorted recursively, no whitespace. Used for report hashing. */
export function canonicalJSON(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value)) throw new Error("non-finite number in report");
    if (typeof value === "bigint") return JSON.stringify(value.toString());
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJSON).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJSON(v)}`).join(",")}}`;
}

export const reportHash = (report: unknown): Hex => keccak256(toBytes(canonicalJSON(report)));
