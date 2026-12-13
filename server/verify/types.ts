import type { VerificationResult, VerificationSource, VerificationStatus } from '../../shared/types';

export type { VerificationResult, VerificationSource, VerificationStatus };

/** Raw result of one live search, before rarity is attached. */
export interface SearchOutcome {
  status: VerificationStatus;
  canonicalName?: string;
  evidence: string;
  sources: VerificationSource[];
  confidence?: number;
  notes?: string;
  /** Set when the caller could not run a live search at all. */
  failure?: string;
}
