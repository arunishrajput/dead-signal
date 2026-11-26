/** Who a protection keeps back (GDD §7.6; the creatures arrive in P13–P14). */
export type Warded = 'chudail' | 'pishach' | 'listener';

/** A protection's shape on the ground (x, z). */
export type WardShape =
  | { readonly kind: 'circle'; readonly x: number; readonly z: number; readonly radiusM: number }
  /** A line not to be crossed (salt; a nailed doorway's threshold). */
  | {
      readonly kind: 'line';
      readonly ax: number;
      readonly az: number;
      readonly bx: number;
      readonly bz: number;
    };

/** A protection in force. */
export type Ward = {
  readonly id: string;
  /** P17.2: a lit mashaal's circle moves with the player. */
  readonly source: 'diya' | 'nail' | 'salt' | 'mashaal';
  readonly shape: WardShape;
  readonly against: readonly Warded[];
  /** Sim time it ends (s); a diya's ends early if it goes out. */
  endsAtS: number;
};

/**
 * The protections in force (P11.9): diyas' safe circles, salt lines, nailed thresholds. P13–P14's
 * creatures ask `inside` (a circle holds them off) and `crosses` (a line they can't step over).
 * Pure: the owner adds, ends and expires them by sim time.
 */
export type Wards = {
  add(ward: Ward): void;
  end(id: string): Ward | null;
  /** Removes those whose time is up at `nowS`; returns them. */
  expire(nowS: number): Ward[];
  list(): readonly Ward[];
  /** Is (x, z) inside a circle that holds `who` back? */
  inside(x: number, z: number, who: Warded): boolean;
  /** Does the step (x0, z0) → (x1, z1) cross a line that holds `who` back? */
  crosses(x0: number, z0: number, x1: number, z1: number, who: Warded): boolean;
};

const cross = (ax: number, az: number, bx: number, bz: number): number => ax * bz - az * bx;

/** Do segments p0→p1 and a→b intersect (proper or touching)? */
export function segmentsCross(
  x0: number,
  z0: number,
  x1: number,
  z1: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): boolean {
  const d1 = cross(bx - ax, bz - az, x0 - ax, z0 - az);
  const d2 = cross(bx - ax, bz - az, x1 - ax, z1 - az);
  const d3 = cross(x1 - x0, z1 - z0, ax - x0, az - z0);
  const d4 = cross(x1 - x0, z1 - z0, bx - x0, bz - z0);
  return d1 * d2 <= 0 && d3 * d4 <= 0 && !(d1 === 0 && d2 === 0);
}

export function createWards(): Wards {
  const wards: Ward[] = [];
  return {
    add(ward) {
      wards.push(ward);
    },
    end(id) {
      const i = wards.findIndex((w) => w.id === id);
      if (i === -1) return null;
      return wards.splice(i, 1)[0] ?? null;
    },
    expire(nowS) {
      const out: Ward[] = [];
      for (let i = wards.length - 1; i >= 0; i--) {
        const w = wards[i] as Ward;
        if (w.endsAtS <= nowS) out.push(...wards.splice(i, 1));
      }
      return out;
    },
    list: () => wards,
    inside(x, z, who) {
      for (const w of wards) {
        if (w.shape.kind !== 'circle' || !w.against.includes(who)) continue;
        if (Math.hypot(x - w.shape.x, z - w.shape.z) <= w.shape.radiusM) return true;
      }
      return false;
    },
    crosses(x0, z0, x1, z1, who) {
      for (const w of wards) {
        const s = w.shape;
        if (s.kind !== 'line' || !w.against.includes(who)) continue;
        if (segmentsCross(x0, z0, x1, z1, s.ax, s.az, s.bx, s.bz)) return true;
      }
      return false;
    },
  };
}

/**
 * A salt line's ends (P11.9): `lengthM` long, centred on the aimed point, across the view
 * (perpendicular to the facing yaw: yaw 0 faces −z, so the line runs along x).
 */
export function saltLine(
  x: number,
  z: number,
  yawRad: number,
  lengthM: number,
): { ax: number; az: number; bx: number; bz: number } {
  const h = lengthM / 2;
  // The view's right: (cos yaw, −sin yaw).
  const rx = Math.cos(yawRad);
  const rz = -Math.sin(yawRad);
  return { ax: x - rx * h, az: z - rz * h, bx: x + rx * h, bz: z + rz * h };
}
