/** Quality tiers (PRD §6.1). The per-tier settings and tier resolution arrive in P1.6. */
export const QUALITY_TIERS = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];
