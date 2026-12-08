/**
 * Verification assurance model v1 (docs/assurance.md) and calibrated performance profiles
 * (the public hardware coverage documentation). Numbers in profiles come from recorded runs, never from datasheets.
 */
export const ASSURANCE_MODEL_VERSION = 1;

export const ASSURANCE = {
  NONE: 0,
  /** node exists in GPURegistry */
  REGISTERED: 1,
  /** provider submitted hardware metadata (committed on-chain); nothing about it is verified */
  SELF_REPORTED: 2,
  /** the verifier recomputed spot-checked outputs of every stage and they were exactly right */
  COMPUTE_VALIDATED: 3,
  /** server-timed throughput met a calibrated profile; does NOT show the work ran on the claimed GPU */
  PERFORMANCE_VALIDATED: 4,
  /** hardware identity backed by a validated hardware root of trust. NOT IMPLEMENTED: never assigned */
  HARDWARE_ATTESTED: 5,
} as const;
export type AssuranceLevel = (typeof ASSURANCE)[keyof typeof ASSURANCE];
export const ASSURANCE_NAMES = ["NONE", "REGISTERED", "SELF_REPORTED", "COMPUTE_VALIDATED", "PERFORMANCE_VALIDATED", "HARDWARE_ATTESTED"] as const;
export type AssuranceName = (typeof ASSURANCE_NAMES)[number];
/** Highest level the verifier may sign and GPUAttestation accepts (contract constant MAX_SUPPORTED_ASSURANCE). */
export const MAX_SUPPORTED_ASSURANCE = ASSURANCE.PERFORMANCE_VALIDATED;

/** Evidence bitmask carried in the attestation (uint32). */
export const EVIDENCE = {
  GEMM_SPOT_CHECK: 1 << 0,
  ARX_SPOT_CHECK: 1 << 1,
  GATHER_SPOT_CHECK: 1 << 2,
  SERVER_TIMING: 1 << 3,
  PROFILE_MATCH: 1 << 4,
  HISTORY_CONSISTENT: 1 << 5,
  STABILITY_CLEAN: 1 << 6,
  HW_METADATA_CONSISTENT: 1 << 7,
  /** reserved for a future hardware root of trust; the contract rejects it while HARDWARE_ATTESTED is unsupported */
  HARDWARE_ROOT_OF_TRUST: 1 << 8,
} as const;
export type EvidenceKey = keyof typeof EVIDENCE;
export const evidenceList = (mask: number): EvidenceKey[] =>
  (Object.keys(EVIDENCE) as EvidenceKey[]).filter((k) => (mask & EVIDENCE[k]) !== 0);

/** What each level means, and what it does not. Shown by the API, SDK and UI. */
export const ASSURANCE_DESCRIPTIONS: Record<AssuranceName, { proves: string; doesNotProve: string }> = {
  NONE: { proves: "Nothing.", doesNotProve: "Anything." },
  REGISTERED: { proves: "The node exists in the on-chain registry.", doesNotProve: "Any hardware claim." },
  SELF_REPORTED: { proves: "The provider committed hardware metadata on-chain.", doesNotProve: "That the metadata is true." },
  COMPUTE_VALIDATED: {
    proves: "Spot-checked outputs of every challenge stage were exactly correct, recomputed by the verifier.",
    doesNotProve: "Which device did the work: a CPU, another GPU or an outsourced machine would pass too.",
  },
  PERFORMANCE_VALIDATED: {
    proves: "Verifier-timed throughput met a calibrated profile for the claimed hardware class, beyond what the profile's measured CPU attacker reached.",
    doesNotProve: "That the work ran on the claimed physical GPU. Faster CPUs or outsourced GPUs can meet the profile.",
  },
  HARDWARE_ATTESTED: {
    proves: "Not available: no hardware-backed attestation mechanism is implemented.",
    doesNotProve: "—",
  },
};

export const TRUST_ASSUMPTIONS = [
  "A single verifier operator holds the signing key (VERIFIER_ROLE); attestations are as trustworthy as that operator.",
  "Hardware model, VRAM and driver are self-reported by worker software that the provider controls.",
  "Stage timing is measured by the API server and includes network latency; it bounds speed, it does not identify a device.",
  "Profiles are calibrated on specific hardware; values for other hardware are not implied.",
] as const;
