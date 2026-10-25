/**
 * Whether solid ground exists under a point yet (a collider was built there). The player holds
 * still while it doesn't, so a spawn or teleport into a chunk whose collider is still streaming
 * never falls through (ARCHITECTURE §12). Owned by GameRoot; the open world's terrain installs
 * `ready` while it runs, hand-built levels leave the default (always solid).
 */
export type GroundGate = { ready: (x: number, z: number) => boolean };

const always = (): boolean => true;

export function createGroundGate(): GroundGate {
  return { ready: always };
}

/** Restores the default (always solid), e.g. when the terrain unmounts. */
export function resetGroundGate(gate: GroundGate): void {
  gate.ready = always;
}
