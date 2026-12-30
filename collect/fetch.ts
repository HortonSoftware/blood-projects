// Step 1: gather everything from GitHub into .cache/raw.json. Step 2 (build.ts) turns it into the site's data.
import { Throttled, chunk, gql, pool, spent, stage } from "./github";
import { fromBloodWatch, fromSearch } from "./discover";
import { readManifest } from "./manifest";

const started = Date.now();
const say = (s: string) => console.log(`${((Date.now() - started) / 1000).toFixed(0).padStart(4)}s  ${s}`);
const today = new Date().toISOString().slice(0, 10);

if (Bun.argv.includes("--fresh")) await Bun.$`rm -f .cache/stage-watch.json .cache/stage-search.json .cache/stage-facts.json .cache/stage-folders.json`;
const watch = await stage("watch", 0, fromBloodWatch);
const search = new Map(await stage("search", today, async () => [...(await fromSearch(today))]));
say(`Blood Watch lists ${watch.repos.length}; GitHub search found ${search.size}; ${spent} points used`);

const names = new Map<string, string>();
for (const n of [...watch.repos.map((r) => r.name), ...search.keys()]) names.set(n.toLowerCase(), n);
const seeds = new Map(watch.repos.map((r) => [r.name.toLowerCase(), r]));

const FIELDS = `nameWithOwner visibility description homepageUrl stargazerCount forkCount createdAt pushedAt isArchived isFork isTemplate isEmpty
  primaryLanguage{name} licenseInfo{spdxId} owner{__typename avatarUrl(size:64)} parent{nameWithOwner}
  repositoryTopics(first:20){nodes{topic{name}}} latestRelease{tagName publishedAt}
  pkg:object(expression:"HEAD:package.blood"){...T} ws:object(expression:"HEAD:workspace.blood"){...T} lock:object(expression:"HEAD:package.lock"){...T}`;
// Listing folders is by far the slowest thing to ask GitHub, so only repos whose root doesn't answer are asked.
const TREE = `tree:object(expression:"HEAD:"){... on Tree{entries{name type object{... on Tree{entries{name type}}}}}}`;
const TEXT = `fragment T on Blob{text isTruncated}`;
const ref = (full: string) => { const [o, n] = full.split("/"); return `repository(owner:${JSON.stringify(o)},name:${JSON.stringify(n)},followRenames:true)`; };

let repos = new Map<string, any>();
let failed: string[] = [];
async function load(batch: string[]): Promise<void> {
  try {
    const d = await gql(`{${batch.map((n, i) => `r${i}:${ref(n)}{${FIELDS}}`).join("\n")} rateLimit{cost}} ${TEXT}`, batch.length > 1 ? 2 : 3);
    batch.forEach((n, i) => { const r = d[`r${i}`]; if (r?.visibility === "PUBLIC") repos.set(r.nameWithOwner.toLowerCase(), { ...r, asked: n }); });
  } catch (e) {
    if (e instanceof Throttled) throw e;
    // A big repo can time the whole batch out: split it and try the halves.
    if (batch.length > 1) { const h = batch.length >> 1; await load(batch.slice(0, h)); await load(batch.slice(h)); }
    else failed.push(`${batch[0]}: ${e}`);
  }
}
let done = 0;
const facts = await stage("facts", [...names.keys()].sort(), async () => {
  const batches = chunk([...names.values()], 40);
  await pool(batches, 4, async (b) => { await load(b); if (++done % 25 === 0) say(`  ${done}/${batches.length} batches, ${repos.size} repos`); });
  return { repos: [...repos], failed };
});
repos = new Map(facts.repos);
failed = [];
// Ask once more for anything that didn't come back. Most are gone for good; the rest were only unlucky.
const got = new Set([...repos.values()].flatMap((r) => [r.nameWithOwner.toLowerCase(), r.asked.toLowerCase()]));
await pool(chunk([...names.values()].filter((n) => !got.has(n.toLowerCase())), 20), 3, load);
say(`${repos.size} repos read, ${failed.length} failed, ${spent} points used`);

const unclear = [...repos].filter(([, r]) => {
  if (r.isEmpty) return false;
  if (r.ws?.text) return readManifest(r.ws.text).members.some((m) => m.includes("*"));
  return !r.pkg?.text;
}).map(([key]) => key).sort(); // batches finish in any order
say(`${unclear.length} repos need their folders listed`);
const unlisted: string[] = [];
async function list(batch: string[]): Promise<void> {
  try {
    const d = await gql(`{${batch.map((k, i) => `r${i}:${ref(repos.get(k).nameWithOwner)}{${TREE}}`).join("\n")} rateLimit{cost}}`, batch.length > 1 ? 1 : 2);
    batch.forEach((k, i) => { repos.get(k).tree = d[`r${i}`]?.tree ?? null; });
  } catch (e) {
    if (e instanceof Throttled) throw e;
    if (batch.length > 1) { const h = batch.length >> 1; await list(batch.slice(0, h)); await list(batch.slice(h)); }
    else unlisted.push(batch[0]!);
  }
}
// Kept repo by repo, because this is the slow part: a restart lists only what is still missing.
const kept = Bun.file(".cache/stage-folders.json");
const before = (await kept.exists()) ? await kept.json() : null;
const trees = new Map<string, any>(before && Date.now() - before.at < 6 * 36e5 ? before.result.trees : []);
const saveTrees = (at: number) => Bun.write(kept, JSON.stringify({ at, result: { trees: [...trees] } }));
const since = trees.size ? before.at : Date.now();
const lists = chunk(unclear.filter((k) => !trees.has(k)), 15);
done = 0;
await pool(lists, 3, async (b) => {
  await list(b);
  for (const k of b) if (!unlisted.includes(k)) trees.set(k, repos.get(k).tree ?? null);
  if (++done % 25 === 0) { say(`  ${done}/${lists.length}`); await saveTrees(since); }
});
await saveTrees(since);
for (const k of unclear) repos.get(k).tree = trees.get(k) ?? null;
say(`folders listed; ${unlisted.length} could not be; ${spent} points used`);

// Manifests below the root: every one we can see two folders down, and every workspace member.
const wants: { key: string; path: string }[] = [];
for (const [key, r] of repos) {
  // A root lockfile already names every fetched package, and a fork's packages are its parent's.
  if (r.lock?.text || r.isFork) continue;
  const paths = new Set<string>();
  const dirs = (r.tree?.entries ?? []).filter((e: any) => e.type === "tree");
  for (const d of dirs) for (const f of d.object?.entries ?? []) if (f.name === "package.blood" || f.name === "workspace.blood") paths.add(`${d.name}/${f.name}`);
  for (const m of r.ws?.text ? readManifest(r.ws.text).members : []) {
    const p = m.replace(/^\.\//, "").replace(/\/$/, "");
    if (p === "." || p.includes("..")) continue;
    if (!p.includes("*")) paths.add(`${p}/package.blood`);
    else if (/^[^*/]+\/\*\*?$/.test(p)) {
      const d = dirs.find((x: any) => x.name === p.split("/")[0]);
      for (const c of d?.object?.entries ?? []) if (c.type === "tree") paths.add(`${d.name}/${c.name}/package.blood`);
    }
  }
  // The compiler's own repo and full copies of it have hundreds; the lockfile covers what they fetch.
  for (const path of [...paths].slice(0, 60)) wants.push({ key, path });
}
say(`${wants.length} more manifests to read`);
const nested = new Map<string, Record<string, string>>();
const missed: string[] = [];
async function loadPaths(batch: typeof wants): Promise<void> {
  try {
    const d = await gql(`{${batch.map((w, i) => `r${i}:${ref(repos.get(w.key).nameWithOwner)}{o:object(expression:${JSON.stringify(`HEAD:${w.path}`)}){...T}}`).join("\n")} rateLimit{cost}} ${TEXT}`, 2);
    batch.forEach((w, i) => { const t = d[`r${i}`]?.o?.text; if (t) nested.set(w.key, { ...nested.get(w.key), [w.path]: t }); });
  } catch (e) {
    if (e instanceof Throttled) throw e;
    if (batch.length > 1) { const h = batch.length >> 1; await loadPaths(batch.slice(0, h)); await loadPaths(batch.slice(h)); }
    else missed.push(`${batch[0]!.key} ${batch[0]!.path}`);
  }
}
await pool(chunk(wants, 80), 4, loadPaths);
say(`${nested.size} repos have manifests below the root; ${missed.length} unread; ${spent} points used`);

await Bun.write(".cache/raw.json", JSON.stringify({
  capturedAt: new Date().toISOString(), watchCapturedAt: watch.capturedAt, failed, missed, unlisted,
  repos: [...repos].map(([key, r]) => ({ ...r, nested: nested.get(key) ?? {}, seed: seeds.get(key) ?? seeds.get(r.asked.toLowerCase()) ?? null, found: search.get(r.asked) ?? [] })),
}));
say("wrote .cache/raw.json");
if (failed.length) console.log(failed.slice(0, 10).join("\n"));
