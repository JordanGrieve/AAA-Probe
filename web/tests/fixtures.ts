// Reads the engine's real example reports from web/fixtures/ for tests. Never hand-write a
// fake report when one of these will do.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { Report } from "../src/lib/report";

export const FIXTURE_NAMES = [
  "audit",
  "axe",
  "fix-groups",
  "reveal",
  "interaction",
  "reflow",
  "structure",
  "alt",
] as const;
export type FixtureName = (typeof FIXTURE_NAMES)[number];

export function fixturePath(file: string): string {
  return fileURLToPath(new URL(`../fixtures/${file}`, import.meta.url));
}

export function fixtureBytes(file: string): Uint8Array {
  return new Uint8Array(readFileSync(fixturePath(file)));
}

export function fixtureText(name: FixtureName): string {
  return readFileSync(fixturePath(`${name}.json`), "utf-8");
}

/** The fixture parsed as plain JSON, without the viewer's checks: tests compare against it. */
export function fixtureJson(name: FixtureName): Report {
  return JSON.parse(fixtureText(name)) as Report;
}
