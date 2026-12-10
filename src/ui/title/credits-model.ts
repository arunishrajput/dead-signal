import { z } from 'zod';

/**
 * The credits' asset list (P12.5): `public/credits.json`, written by `pnpm assets:build` from the
 * asset manifest (ASSETS.md §7), read at runtime and grouped by license for the roll.
 */

const AssetCreditSchema = z.object({
  id: z.string(),
  title: z.string(),
  author: z.string(),
  license: z.string(),
  url: z.string().nullable().optional(),
  attribution: z.string().optional(),
});

const CreditsFileSchema = z.object({ assets: z.array(AssetCreditSchema) });

export type AssetCredit = z.output<typeof AssetCreditSchema>;

export type CreditGroup = {
  readonly license: string;
  readonly heading: string;
  readonly items: readonly AssetCredit[];
};

/** The file's assets, or null when it isn't the shape the build writes. */
export function parseCredits(raw: unknown): readonly AssetCredit[] | null {
  const parsed = CreditsFileSchema.safeParse(raw);
  return parsed.success ? parsed.data.assets : null;
}

/**
 * Assets grouped by license: the licenses in `order` first (with their headings), any other after
 * them alphabetically under its own name; each group's items by title, then author.
 */
export function groupCredits(
  assets: readonly AssetCredit[],
  headings: Readonly<Record<string, string>>,
  order: readonly string[],
): CreditGroup[] {
  const byLicense = new Map<string, AssetCredit[]>();
  for (const asset of assets) {
    const list = byLicense.get(asset.license);
    if (list) list.push(asset);
    else byLicense.set(asset.license, [asset]);
  }
  const rank = (license: string): number => {
    const i = order.indexOf(license);
    return i < 0 ? order.length : i;
  };
  return [...byLicense.keys()]
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    .map((license) => ({
      license,
      heading: headings[license] ?? license,
      items: (byLicense.get(license) ?? []).toSorted(
        (a, b) => a.title.localeCompare(b.title) || a.author.localeCompare(b.author),
      ),
    }));
}

/** How long the roll takes to carry `contentPx` of credits up through a `viewportPx` screen (s). */
export function rollSeconds(contentPx: number, viewportPx: number, pxPerS: number): number {
  return Math.max(1, (Math.max(0, contentPx) + Math.max(0, viewportPx)) / pxPerS);
}

/** `__APP_VERSION__` (`<version>+<commit>`) as the credits print it: `1.0.0 (build 1a2b3c4)`. */
export function formatVersion(raw: string): string {
  const [version, build] = raw.split('+');
  return build ? `${version} (build ${build})` : (version ?? raw);
}
