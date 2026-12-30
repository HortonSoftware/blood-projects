// Talks to GitHub through the signed-in gh CLI, so no token is ever written down here.
const token = (await Bun.$`gh auth token`.quiet().text()).trim();

export let spent = 0;

// GitHub limits bursts as well as hourly totals, and other tools share this login.
// When it says to slow down, every request here waits, not only the one that was refused.
let resumeAt = 0;
const ready = async () => { while (Date.now() < resumeAt) await Bun.sleep(resumeAt - Date.now() + Math.random() * 1500); };
function slowDown(seconds: number) {
  const until = Date.now() + seconds * 1000;
  if (until > resumeAt + 5000) console.log(`      GitHub asked for a pause: ${seconds}s`);
  resumeAt = Math.max(resumeAt, until);
}

/** GitHub is refusing everything for now. Asking for less would not help, so callers must not split and retry. */
export class Throttled extends Error {}

export async function gql<T = any>(query: string, tries = 4): Promise<T> {
  let last = "", pauses = 0;
  for (let i = 0; i < tries; i++) {
    await ready();
    try {
      const res = await fetch("https://api.github.com/graphql", {
        method: "POST",
        headers: { authorization: `bearer ${token}`, "user-agent": "blood-projects" },
        body: JSON.stringify({ query }),
        signal: AbortSignal.timeout(45_000),
      });
      const text = await res.text();
      if (res.status === 403 || res.status === 429 || /RATE_LIMITED|secondary rate limit/.test(text.slice(0, 600))) {
        if (++pauses > 12) throw new Throttled("GitHub kept asking for a pause");
        const reset = res.headers.get("x-ratelimit-remaining") === "0" ? Number(res.headers.get("x-ratelimit-reset")) - Date.now() / 1000 : 0;
        slowDown(Number(res.headers.get("retry-after")) || Math.max(60, Math.ceil(reset) + 5));
        i--; // being asked to wait is not a failed try
        continue;
      }
      if (res.ok) {
        const body = JSON.parse(text);
        // A repo that was deleted or made private comes back as null beside an error. That is fine.
        // Any other error means part of the answer is missing.
        const partial = (body.errors ?? []).filter((e: any) => e.type !== "NOT_FOUND" && e.type !== "FORBIDDEN");
        if (body.data && !partial.length) {
          spent += body.data.rateLimit?.cost ?? 0;
          return body.data;
        }
        last = JSON.stringify(body.errors).slice(0, 300);
      } else last = `${res.status} ${text.slice(0, 200)}`;
      await Bun.sleep(1500 * 2 ** i);
    } catch (e) {
      if (e instanceof Throttled) throw e;
      last = String(e);
      await Bun.sleep(1500 * 2 ** i);
    }
  }
  throw new Error(`GitHub: ${last}`);
}

/** Runs `work` over `items`, `width` at a time. */
export async function pool<A, B>(items: A[], width: number, work: (item: A, i: number) => Promise<B>): Promise<B[]> {
  const out: B[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(width, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await work(items[i]!, i);
      }
    }),
  );
  return out;
}

export const chunk = <T>(list: T[], size: number) =>
  Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

/**
 * Runs a stage once and keeps its result in .cache for six hours, so a restart picks up where it stopped.
 * `input` is what the stage was given: when that changes, the kept result no longer answers the question.
 */
export async function stage<T>(name: string, input: unknown, work: () => Promise<T>): Promise<T> {
  const file = Bun.file(`.cache/stage-${name}.json`), key = String(Bun.hash(JSON.stringify(input)));
  if (await file.exists()) {
    const kept = await file.json();
    if (kept.key === key && Date.now() - kept.at < 6 * 36e5) return kept.result;
  }
  const result = await work();
  await Bun.write(file, JSON.stringify({ key, at: Date.now(), result }));
  return result;
}
