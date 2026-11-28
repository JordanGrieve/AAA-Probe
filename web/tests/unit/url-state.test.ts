import { describe, expect, it } from "vitest";
import { NO_FILTERS } from "@/lib/findings";
import {
  DEFAULT_VIEW,
  REPORT_TABS,
  fragmentOf,
  impliedTab,
  isFindingsTab,
  parseViewState,
  serializeViewState,
  tabForFragment,
  type ViewState,
} from "@/lib/url-state";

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
    expect(parseViewState("?tab=passed&level=AAA&owner=legal&probe=lighthouse&cstatus=done&clevel=B")).toEqual(
      DEFAULT_VIEW,
    );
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

describe("the report's tabs in the address", () => {
  it("opens on the overview, and names every other tab", () => {
    expect(DEFAULT_VIEW.tab).toBe("overview");
    expect(REPORT_TABS).toEqual([
      "overview",
      "fix-first",
      "failed",
      "needs-human",
      "not-tested",
      "structure",
      "keyboard",
      "reflow",
      "coverage",
    ]);
    for (const tab of REPORT_TABS.filter((t) => t !== "overview")) {
      const query = serializeViewState({ ...DEFAULT_VIEW, tab });
      expect(query).toBe(`?tab=${tab}`);
      expect(parseViewState(query).tab).toBe(tab);
    }
  });

  it("keeps links from before the tabs: findings filters open Failed, coverage filters open Coverage", () => {
    expect(parseViewState("?owner=content&level=A").tab).toBe("failed");
    expect(parseViewState("?cstatus=obsolete").tab).toBe("coverage");
    expect(parseViewState("?tab=needs-human&owner=design").tab).toBe("needs-human");
    expect(impliedTab(NO_FILTERS, { status: null, level: null })).toBe("overview");
  });

  it("writes the tab whenever the filters alone wouldn't choose it, so every view reads back the same", () => {
    const filtered = { ...DEFAULT_VIEW, filters: { ...DEFAULT_VIEW.filters, owner: "design" as const } };
    expect(serializeViewState({ ...filtered, tab: "failed" })).toBe("?owner=design");
    expect(serializeViewState({ ...filtered, tab: "overview" })).toBe("?tab=overview&owner=design");
    for (const tab of REPORT_TABS) {
      const state = { ...filtered, tab, coverage: { status: "checked" as const, level: null } };
      expect(parseViewState(serializeViewState(state))).toEqual(state);
    }
  });

  it("sends the old report navigation's fragments to their tab", () => {
    expect(tabForFragment("coverage-heading", "overview")).toBe("coverage");
    expect(tabForFragment("fix-first-heading", "failed")).toBe("fix-first");
    expect(tabForFragment("findings-heading", "overview")).toBe("failed");
    expect(tabForFragment("findings-heading", "not-tested")).toBe("not-tested");
    expect(tabForFragment("report-heading", "coverage")).toBe("overview");
    expect(tabForFragment("finding-text-contrast%7Cp", "overview")).toBeNull();
    expect(tabForFragment(null, "overview")).toBeNull();
  });

  it("tells the findings tabs from the others", () => {
    expect(REPORT_TABS.filter(isFindingsTab)).toEqual(["failed", "needs-human", "not-tested"]);
  });
});

describe("fragmentOf", () => {
  it("drops the #, and is null when there is no fragment", () => {
    expect(fragmentOf("#finding-x")).toBe("finding-x");
    expect(fragmentOf("")).toBeNull();
    expect(fragmentOf("#")).toBeNull();
  });
});
