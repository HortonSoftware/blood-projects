import { expect, test } from "bun:test";
import { readLock, readManifest, repoOf } from "./manifest";

test("reads names, sources and the toolchain, not a dependency's own fields", () => {
  const m = readManifest(`/// A driver.
Package {
    deps: [
        Dep { name: "bson", source: .Git { url: "https://github.com/a/bson.blood", tag: "v0.1.4" } } // Dep { name: "no" }
        Dep { name: "tls", source: .Blood, caps: [.Fs] },
        Dep { name: "http", source: .Git { url: "https://github.com/anomalyco/blood.git", rev: "ab", path: "pkg/http" } }
        Dep { name: "shared", source: .Path { path: "../shared" } }
    ]
    name: "mongo"
    toolchain: "0.0.28"
}`);
  expect(m.name).toBe("mongo");
  expect(m.toolchain).toBe("0.0.28");
  expect(m.entry).toBe(false);
  expect(m.deps).toEqual([
    { name: "bson", from: "git", repo: "a/bson.blood" }, { name: "tls", from: "blood" },
    { name: "http", from: "blood" }, { name: "shared", from: "local" },
  ]);
});

test("knows a Blood package by its path when a project renames it", () => {
  const url = "https://github.com/anomalyco/blood.git";
  expect(readManifest(`Package { name: "a" deps: [Dep { name: "web2", source: .Git { url: "${url}", path: "pkg/http" } }] }`).deps).toEqual([{ name: "http", from: "blood" }]);
  expect(readLock(`Lock { deps: [LockedDep { name: "io" url: "${url}" path: "pkg/tls/io" }] }`)).toEqual([{ name: "tls.io", from: "blood" }]);
});

test("a file of unclosed brackets is quick to give up on", () => {
  const t = performance.now();
  readManifest("Package {" + "Dep {".repeat(100_000));
  expect(performance.now() - t).toBeLessThan(200);
});

test("reads a workspace", () => {
  const m = readManifest(`Workspace { members: ["pkg/*", "cli"] toolchain: "0.0.25" grants: [] }`);
  expect(m.members).toEqual(["pkg/*", "cli"]);
  expect(m.toolchain).toBe("0.0.25");
});

test("reads a lockfile", () => {
  expect(readLock(`Lock { deps: [ LockedDep { name: "bson" url: "https://github.com/a/bson.blood" deps: ["pool"] }
    LockedDep { name: "pool" url: "https://github.com/anomalyco/blood.git" path: "pkg/pool" }
    LockedDep { name: "tls" url: "https://github.com/anomalyco/blood.git" path: "pkg/tls" } ] }`)).toEqual([
    { name: "bson", from: "git", repo: "a/bson.blood" }, { name: "tls", from: "blood" }]);
});

test("reads GitHub addresses", () => {
  expect(repoOf("git@github.com:a/b.blood.git")).toBe("a/b.blood");
  expect(repoOf("https://github.com/a/b/")).toBe("a/b");
  expect(repoOf("https://example.com/a/b")).toBeUndefined();
});
