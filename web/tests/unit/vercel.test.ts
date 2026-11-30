// The security headers Vercel sends with every page of the site (web/vercel.json). The local
// test server doesn't read vercel.json, so this checks the file itself. Also when Vercel builds.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const config = JSON.parse(readFileSync(new URL("../../vercel.json", import.meta.url), "utf-8")) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
  ignoreCommand?: string;
  redirects?: { source: string; has?: { type: string; value: string }[]; destination: string; permanent: boolean }[];
};

describe("vercel.json's ignored build step", () => {
  // A repository shaped like this one: the site in web/ (Vercel's root directory), other parts
  // beside it. Vercel runs the command in web/ on the commit it would build: exit 0 skips the
  // build, anything else builds.
  const repo = mkdtempSync(join(tmpdir(), "probe-ignore-"));
  // Without git's own variables: inside a git hook (the pre-push check runs these tests) git sets
  // GIT_DIR and others, which would point these commands at the real repository instead.
  const env = { ...process.env };
  for (const key of Object.keys(env)) if (key.startsWith("GIT_")) delete env[key];
  const git = (...args: string[]) => {
    const run = spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
      cwd: repo,
      env,
    });
    if (run.status !== 0) throw new Error(`git ${args.join(" ")}: ${run.stderr}`);
  };
  const commit = (path: string, text: string) => {
    mkdirSync(join(repo, path, ".."), { recursive: true });
    writeFileSync(join(repo, path), text);
    git("add", "-A");
    git("commit", "-q", "-m", path);
  };
  const builds = (vercelEnv: string) => {
    const run = spawnSync("bash", ["-c", config.ignoreCommand ?? "exit 1"], {
      cwd: join(repo, "web"),
      env: { ...env, VERCEL_ENV: vercelEnv },
    });
    return run.status !== 0;
  };
  git("init", "-q");
  commit("web/page.txt", "one");
  commit("service/App.java", "one");
  afterAll(() => rmSync(repo, { recursive: true, force: true }));

  it("skips a production build when the commit leaves the site unchanged", () => {
    expect(builds("production")).toBe(false);
  });

  it("builds production when the commit changes the site", () => {
    commit("web/page.txt", "two");
    expect(builds("production")).toBe(true);
  });

  it("never builds previews, even of site changes", () => {
    commit("web/page.txt", "three");
    expect(builds("preview")).toBe(false);
  });
});

describe("vercel.json's redirects", () => {
  it("sends every page of the old vercel.app address to the same page on www.wcagchecker.dev, for good", () => {
    expect(config.redirects).toEqual([
      {
        source: "/:path*",
        has: [{ type: "host", value: "probe-viewer.vercel.app" }],
        destination: "https://www.wcagchecker.dev/:path*",
        permanent: true,
      },
      // The report viewer is gone: its old address, and anything under it, goes to the home page.
      { source: "/view/:path*", destination: "/", permanent: true },
    ]);
  });
});

describe("vercel.json", () => {
  const everyPage = config.headers.find((rule) => rule.source === "/(.*)");
  const header = (key: string) => everyPage?.headers.find((h) => h.key === key)?.value;

  it("sends the security headers with every page", () => {
    expect(everyPage).toBeDefined();
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Permissions-Policy")).toContain("camera=()");
  });

  it("never lets another site show the pages in a frame", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Content-Security-Policy")).toContain("frame-ancestors 'none'");
  });

  it("doesn't restrict scripts or frames the pages load themselves (Turnstile's included)", () => {
    const csp = header("Content-Security-Policy") ?? "";
    expect(csp).not.toMatch(/\b(default-src|script-src|frame-src|connect-src)\b/);
  });
});
