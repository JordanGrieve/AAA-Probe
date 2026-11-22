import { describe, expect, it } from "vitest";
import { DEFAULT_VIEW, fragmentOf, parseViewState, serializeViewState, type ViewState } from "@/lib/url-state";

describe("view state in the address", () => {
  it("is empty for the default view", () => {
    expect(serializeViewState(DEFAULT_VIEW)).toBe("");
    expect(parseViewState("")).toEqual(DEFAULT_VIEW);
  });

  it("writes every filter, in a fixed order, and reads it back", () => {
    const state: ViewState = {
      tab: "needs-human",
      filters: { level: "AA", owner: "design", rule: "image-alt", probe: "axe" },
      coverage: { status: "not-checked", level: "A" },
    };
    const query = serializeViewState(state);
    expect(query).toBe("?tab=needs-human&level=AA&owner=design&rule=image-alt&probe=axe&cstatus=not-checked&clevel=A");
    expect(parseViewState(query)).toEqual(state);
  });

  it("restores a filtered view from a shared link", () => {
    expect(parseViewState("?owner=content&tab=not-tested")).toEqual({
      ...DEFAULT_VIEW,
      tab: "not-tested",
      filters: { ...DEFAULT_VIEW.filters, owner: "content" },
    });
  });

  it("ignores values it doesn't know, rather than guessing", () => {
    expect(parseViewState("?tab=passed&level=AAA&owner=legal&probe=lighthouse&cstatus=done&clevel=B")).toEqual(DEFAULT_VIEW);
  });

  it("keeps any rule id, encoded", () => {
    const state = { ...DEFAULT_VIEW, filters: { ...DEFAULT_VIEW.filters, rule: "a rule&with=odd/chars" } };
    expect(parseViewState(serializeViewState(state))).toEqual(state);
    expect(parseViewState("?rule=").filters.rule).toBeNull();
  });

  it("keeps the parameters it is told to keep, first, even for the default view (a hosted scan's id)", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(serializeViewState(DEFAULT_VIEW, [["id", id]])).toBe(`?id=${id}`);
    expect(serializeViewState({ ...DEFAULT_VIEW, tab: "not-tested" }, [["id", id]])).toBe(`?id=${id}&tab=not-tested`);
    expect(parseViewState(`?id=${id}&tab=not-tested`).tab).toBe("not-tested");
  });
});

describe("fragmentOf", () => {
  it("drops the #, and is null when there is no fragment", () => {
    expect(fragmentOf("#finding-x")).toBe("finding-x");
    expect(fragmentOf("")).toBeNull();
    expect(fragmentOf("#")).toBeNull();
  });
});
