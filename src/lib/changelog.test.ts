import { expect, test } from "vitest";
import { releasesSince, type Release } from "@/lib/changelog";
import changelog from "@/changelog.json";

const r = (version: string): Release => ({ version, items: [] });
const releases = [r("1.10.0"), r("1.9.1"), r("1.9.0"), r("1.8.0")];
const versions = (seen: string | null, current: string) => releasesSince(seen, current, releases).map((x) => x.version);

test("muestra las versiones que se saltó, sin las ya vistas ni las futuras", () => {
  expect(versions("1.8.0", "1.10.0")).toEqual(["1.10.0", "1.9.1", "1.9.0"]);
  expect(versions("1.9.0", "1.9.1")).toEqual(["1.9.1"]);
  expect(versions("1.10.0", "1.10.0")).toEqual([]);
});

test("sin versión vista sólo muestra la actual", () => {
  expect(versions(null, "1.9.0")).toEqual(["1.9.0"]);
  expect(versions(null, "2.0.0")).toEqual([]);
});

test("el changelog va de la más nueva a la más vieja y cada versión trae novedades", () => {
  const list = changelog as Release[];
  for (let i = 1; i < list.length; i++) expect(releasesSince(list[i].version, list[i - 1].version, list)).toHaveLength(1);
  for (const release of list) expect(release.items.length).toBeGreaterThan(0);
});
