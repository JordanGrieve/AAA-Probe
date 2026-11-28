// The zip code (fflate) is loaded only when a .zip is opened, so the viewer's own code is
// smaller and reports opened on their own never wait for it. Its own file, because the mock
// below counts every load of fflate in this file.
import { describe, expect, it, vi } from "vitest";
import { buildSet } from "@/lib/files";
import { fixtureBytes } from "../fixtures";

const loads = vi.hoisted(() => ({ count: 0 }));

vi.mock("fflate", async (importOriginal) => {
  loads.count += 1;
  return importOriginal();
});

describe("opening files", () => {
  it("doesn't load the zip code for reports opened on their own", async () => {
    const set = await buildSet([{ path: "audit.json", data: fixtureBytes("audit.json") }]);
    expect(set.pages).toHaveLength(1);
    expect(loads.count).toBe(0);
  });

  it("loads it for the first .zip, and opens the zip without blocking (a promise)", async () => {
    const { strToU8, zipSync } = await vi.importActual<typeof import("fflate")>("fflate");
    const zip = zipSync({ "reveal.json": fixtureBytes("reveal.json"), "notes.txt": strToU8("not a report") });
    const opening = buildSet([{ path: "probe-reports.zip", data: zip }]);
    expect(opening).toBeInstanceOf(Promise);
    const set = await opening;
    expect(set.pages.map((p) => p.key)).toEqual(["reveal"]);
    expect(loads.count).toBe(1);
  });
});
