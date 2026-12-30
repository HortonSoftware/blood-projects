// Finds repositories that might use Blood. Nothing here is trusted: collect.ts checks each one's files.
import { gql, pool } from "./github";

const LAUNCH = "2026-12-12";
const SEED = "https://blood-watch.kit-langton.workers.dev/data/latest.json";

export type Seed = {
  name: string; lines: number; codeLines: number; testLines: number; sharedLines: number; sharedWithAnomaly: number;
  bloodShare: number; files: number; group: string; sharedWith: string | null; createdAt: string;
};

/** Blood Watch's published list (MIT), which also carries line counts we don't have to repeat. */
export async function fromBloodWatch(): Promise<{ capturedAt: string; repos: Seed[] }> {
  const res = await fetch(SEED);
  if (!res.ok) throw new Error(`Blood Watch: ${res.status}`);
  return res.json();
}

// The gh login can see private repos, so every step here and in fetch.ts and build.ts keeps public ones only.
// GitHub search stops at 1,000 results, so each search is cut by creation day.
export async function fromSearch(today: string): Promise<Map<string, string[]>> {
  const days = [`<${LAUNCH}`];
  for (let t = Date.parse(LAUNCH); t <= Date.parse(today) + 864e5; t += 864e5) days.push(new Date(t).toISOString().slice(0, 10));
  const terms = ["topic:blood-lang", "topic:bloodlang", "topic:blood-language", "topic:blood", "topic:bloodui",
    "blood-lang.org in:readme,description", '"blood lang" in:name,description,readme', '"package.blood" in:readme',
    '"written in blood" in:description,readme'];
  // Before launch, "blood" means medicine and games, so only the unmistakable terms go back that far.
  const old = new Set(["topic:blood-lang", "topic:bloodlang", "topic:blood-language"]);
  const jobs = terms.flatMap((t) => days.filter((d) => !d.startsWith("<") || old.has(t)).map((d) => ({ t, d })));
  const found = new Map<string, string[]>();
  /** `created` is a day, or a span of time once a day holds more than GitHub will hand over. */
  async function search(term: string, created: string, span?: [number, number]): Promise<void> {
    let after = "";
    for (;;) {
      const q = JSON.stringify(`${term} created:${created} fork:true is:public`);
      const r = await gql(`{search(type:REPOSITORY,first:100,query:${q}${after}){repositoryCount pageInfo{hasNextPage endCursor} nodes{... on Repository{nameWithOwner visibility}}} rateLimit{cost}}`);
      if (r.search.repositoryCount > 1000 && !after) {
        const [from, to] = span ?? [Date.parse(created), Date.parse(created) + 864e5 - 1000];
        if (to - from > 6e4) {
          const mid = Math.floor((from + to) / 2000) * 1000, iso = (t: number) => new Date(t).toISOString().slice(0, 19) + "Z";
          await search(term, `${iso(from)}..${iso(mid)}`, [from, mid]);
          return search(term, `${iso(mid + 1000)}..${iso(to)}`, [mid + 1000, to]);
        }
        console.warn(`  over 1,000: ${term} ${created} (${r.search.repositoryCount})`);
      }
      for (const n of r.search.nodes) if (n?.nameWithOwner && n.visibility === "PUBLIC") found.set(n.nameWithOwner, [...(found.get(n.nameWithOwner) ?? []), term]);
      if (!r.search.pageInfo.hasNextPage) break;
      after = `,after:"${r.search.pageInfo.endCursor}"`;
    }
  }
  await pool(jobs, 4, ({ t, d }) => search(t, d));
  return found;
}
