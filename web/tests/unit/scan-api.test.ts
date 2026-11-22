import { describe, expect, it } from "vitest";
import { scanApiBase } from "@/lib/scan-api";

describe("scanApiBase", () => {
  it("is null when the variable isn't set or is blank", () => {
    expect(scanApiBase(undefined)).toBeNull();
    expect(scanApiBase("")).toBeNull();
    expect(scanApiBase("   ")).toBeNull();
  });

  it("is the address without a trailing slash", () => {
    expect(scanApiBase("https://api.example.com/")).toBe("https://api.example.com");
    expect(scanApiBase(" https://api.example.com/probe// ")).toBe("https://api.example.com/probe");
    expect(scanApiBase("http://127.0.0.1:8080")).toBe("http://127.0.0.1:8080");
  });

  it("is null for anything that isn't an http or https address", () => {
    expect(scanApiBase("api.example.com")).toBeNull();
    expect(scanApiBase("javascript:alert(1)")).toBeNull();
    expect(scanApiBase("ftp://example.com/")).toBeNull();
  });
});
