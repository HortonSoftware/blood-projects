// Turns .cache/raw.json into docs/projects.json, the only data the site loads.
import { KINDS, kindsOf } from "./kinds";
import { type Dep, readLock, readManifest } from "./manifest";

const raw = await Bun.file(".cache/raw.json").json();
const OFFICIAL = "anomalyco/blood";
const clean = (s?: string | null) => (s ?? "").replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2060-\u2069]+/g, " ").replace(/\s+/g, " ").trim();
const web = (s?: string | null) => { try { const u = new URL(/^https?:\/\//i.test(s ?? "") ? s! : `https://${s}`); return s && /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href : ""; } catch { return ""; } };
const semver = (v: string) => v.split(".").reduce((a, n) => a * 1000 + (parseInt(n) || 0), 0);

const real = new Map<string, string>(raw.repos.map((r: any) => [r.nameWithOwner.toLowerCase(), r.nameWithOwner]));
// A renamed repo is still asked for by its old name in other people's manifests.
for (const r of raw.repos) real.set(r.asked.toLowerCase(), r.nameWithOwner);

// A copy is the younger of two repos that share most of their lines. Blood Watch's number runs both ways.
const born = new Map<string, string>(raw.repos.filter((r: any) => r.seed).map((r: any) => [r.seed.name.toLowerCase(), r.seed.createdAt]));
function isCopy(seed: any): boolean {
  if (!seed || seed.sharedLines / Math.max(1, seed.lines) <= 0.6) return false;
  const other = seed.sharedWith?.toLowerCase();
  return other === OFFICIAL || (born.has(other) && born.get(other)! < seed.createdAt);
}

const why: Record<string, number> = { "manifest at the root": 0, "manifest in a folder": 0, "Blood files counted by Blood Watch": 0, "Blood files in the tree": 0, "left out: no Blood found": 0, "left out: folders could not be read": 0, "left out: the compiler itself": 0 };
const unlisted = new Set<string>(raw.unlisted);
const usedBy = new Map<string, Set<string>>();
const rows: any[] = [];

for (const r of raw.repos) {
  if (r.visibility !== "PUBLIC") continue;
  const full: string = r.nameWithOwner;
  if (full.toLowerCase() === OFFICIAL) { why["left out: the compiler itself"]!++; continue; }

  const texts: string[] = [r.pkg?.text, r.ws?.text, ...Object.values(r.nested as Record<string, string>)].filter(Boolean);
  const manifests = texts.map(readManifest);
  const files = (r.tree?.entries ?? []).flatMap((e: any) => [e.type === "blob" ? e.name : "", ...(e.object?.entries ?? []).map((x: any) => (x.type === "blob" ? x.name : ""))]);
  if (r.pkg?.text || r.ws?.text) why["manifest at the root"]!++;
  else if (texts.length) why["manifest in a folder"]!++;
  else if (r.seed?.files > 0) why["Blood files counted by Blood Watch"]!++;
  else if (files.some((f: string) => f.endsWith(".blood"))) why["Blood files in the tree"]!++;
  else { why[unlisted.has(full.toLowerCase()) ? "left out: folders could not be read" : "left out: no Blood found"]!++; continue; }

  const deps: Dep[] = [...manifests.flatMap((m) => m.deps), ...(r.lock?.text ? readLock(r.lock.text) : [])];
  // "ui" and "tls.io" live in the ui and tls packages.
  const packages = [...new Set(deps.filter((d) => d.from === "blood").map((d) => d.name.split(".")[0]!.toLowerCase()))].sort();
  const copy = isCopy(r.seed);
  const community = [...new Set(deps.filter((d) => d.from === "git" && d.repo).map((d) => real.get(d.repo!.toLowerCase()) ?? d.repo!))].filter((x) => x.toLowerCase() !== full.toLowerCase()).sort();
  if (!r.isFork && !copy) for (const c of community) usedBy.set(c, (usedBy.get(c) ?? new Set()).add(full));

  const locked = [...(r.lock?.text ?? "").matchAll(/anomalyco\/blood(?:\.git)?"[\s\S]{0,120}?refs\/tags\/v(\d+\.\d+\.\d+)"/g)].map((m) => m[1]!);
  const versions = [...manifests.map((m) => m.toolchain).filter((v): v is string => /^\d+\.\d+\.\d+$/.test(v ?? "")), ...locked].sort((a, b) => semver(b) - semver(a));

  const topics: string[] = (r.repositoryTopics?.nodes ?? []).map((n: any) => n.topic.name);
  const description = clean(r.description);
  rows.push({
    n: full, d: description, s: r.stargazerCount, f: r.forkCount, c: r.createdAt.slice(0, 10), p: r.pushedAt?.slice(0, 16) + "Z",
    l: r.licenseInfo?.spdxId && r.licenseInfo.spdxId !== "NOASSERTION" ? r.licenseInfo.spdxId : r.licenseInfo ? "Other" : "",
    t: topics.filter((t) => !/^(blood|blood-?lang|blood-language|bloodlang)$/.test(t)), h: web(r.homepageUrl),
    k: kindsOf({ name: full.split("/")[1]!, topics, description, packages }), u: packages, x: community,
    v: versions[0] ?? "", w: r.seed ? Math.round(r.seed.bloodShare * 100) : null, i: r.seed?.codeLines ?? null,
    r: r.latestRelease ? { t: clean(r.latestRelease.tagName), d: r.latestRelease.publishedAt?.slice(0, 10) } : null,
    o: r.owner.__typename === "Organization" ? 1 : 0, a: r.isArchived ? 1 : 0, y: r.isFork ? 1 : 0, z: copy ? 1 : 0, e: r.parent?.nameWithOwner ?? "",
  });
}
for (const row of rows) row.g = [...(usedBy.get(row.n) ?? [])].sort();
rows.sort((a, b) => b.s - a.s || a.n.localeCompare(b.n));
// Leave out what is empty, so the file stays small.
const slim = rows.map((row) => Object.fromEntries(Object.entries(row).filter(([k, v]) => v !== null && v !== "" && (v !== 0 || k === "s" || k === "w") && !(Array.isArray(v) && !v.length))));

// Never swap a good list for one with holes in it.
const lost = raw.failed.length + raw.missed.length + raw.unlisted.length;
console.log(`could not read: ${raw.failed.length} repos, ${raw.unlisted.length} folder lists, ${raw.missed.length} manifests`);
const before = (await Bun.file("docs/projects.json").exists()) ? (await Bun.file("docs/projects.json").json()).projects.length : 0;
if ((lost > raw.repos.length * 0.01 || rows.length < before * 0.9) && !Bun.argv.includes("--force")) {
  console.error(`Not written: ${lost} reads failed, and this run has ${rows.length} projects against ${before} before. Run it again, or pass --force.`);
  process.exit(1);
}

await Bun.write("docs/projects.json", JSON.stringify({ capturedAt: raw.capturedAt, kinds: KINDS.map((k) => [k.id, k.label]), projects: slim }));
const size = (await Bun.file("docs/projects.json").arrayBuffer());
console.log(why, `\n${rows.length} projects, ${(size.byteLength / 1e6).toFixed(2)} MB, ${(Bun.gzipSync(size).byteLength / 1e3).toFixed(0)} KB gzipped`);
if (Bun.argv.includes("--report")) {
  const own = rows.filter((r) => !r.y && !r.z);
  console.log(`own work: ${own.length}, forks ${rows.filter((r) => r.y).length}, copies ${rows.filter((r) => r.z).length}, no kind ${own.filter((r) => !r.k.length).length}, no description ${own.filter((r) => !r.d).length}`);
  for (const k of [...KINDS.map((k) => k.id)]) console.log(k.padEnd(10), own.filter((r) => r.k.includes(k)).length);
  const top = (f: (r: any) => string[], n = 40) => Object.entries(own.flatMap(f).reduce((a: any, x) => ((a[x] = (a[x] ?? 0) + 1), a), {})).sort((a: any, b: any) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${k} ${v}`).join(", ");
  console.log("packages:", top((r) => r.u)); console.log("versions:", top((r) => [r.v || "none"])); console.log("licences:", top((r) => [r.l || "none"], 12));
  console.log("used by:", own.filter((r) => r.g.length).sort((a, b) => b.g.length - a.g.length).slice(0, 25).map((r) => `${r.n} ${r.g.length}`).join(", "));
}
