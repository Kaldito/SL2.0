import type { AppView } from "@/components/app-shell";
import changelog from "@/changelog.json";

/** Las novedades de una versión, como están en `src/changelog.json` (la más nueva primero). */
export type Release = { version: string; items: { title: string; body: string; view?: AppView }[] };

export const allReleases = changelog as Release[];

const parts = (v: string) => v.split(".").map(Number);

/** Negativo si `a` es anterior a `b`, positivo si es posterior. */
function compare(a: string, b: string) {
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return (x[i] ?? 0) - (y[i] ?? 0);
  return 0;
}

/**
 * Las novedades que no ha visto quien pasó de `seen` a `current`, incluidas las de versiones que se saltó. Sin `seen`
 * (viene de una versión sin este aviso) sólo las de `current`.
 */
export function releasesSince(seen: string | null, current: string, releases = allReleases) {
  return releases.filter((r) =>
    seen ? compare(r.version, seen) > 0 && compare(r.version, current) <= 0 : r.version === current,
  );
}
