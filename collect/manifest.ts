// Reads the parts of package.blood, workspace.blood and package.lock that the site shows.
// These are Blood literals. We need names, sources and versions, so this scans; it does not evaluate.

export type Dep = { name: string; from: "blood" | "git" | "local"; repo?: string };
export type Manifest = { name?: string; version?: string; toolchain?: string; entry: boolean; ffi: boolean; deps: Dep[]; members: string[] };

/** Drops // comments without touching the // inside "https://…". */
export function stripComments(src: string): string {
  return src.replace(/"(?:\\.|[^"\\])*"|\/\/[^\n]*/g, (m) => (m[0] === '"' ? m : ""));
}

/** The text between the bracket at `open` and its partner, ignoring brackets in strings. */
function inside(src: string, open: number): string {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i]!;
    if (c === '"') { for (i++; i < src.length && src[i] !== '"'; i++) if (src[i] === "\\") i++; }
    else if ("{[(".includes(c)) depth++;
    else if ("}])".includes(c) && --depth === 0) return src.slice(open + 1, i);
  }
  return src.slice(open + 1);
}

function blocks(src: string, word: string): string[] {
  const out: string[] = [];
  for (const m of src.matchAll(new RegExp(`\\b${word}\\s*\\{`, "g"))) out.push(inside(src, m.index! + m[0].length - 1));
  return out;
}

/** `src` with every nested bracket emptied, so a field found in it belongs to the top level. */
function top(src: string): string {
  let out = "", depth = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (c === '"') {
      const s = i;
      for (i++; i < src.length && src[i] !== '"'; i++) if (src[i] === "\\") i++;
      if (!depth) out += src.slice(s, i + 1);
    } else if ("{[(".includes(c)) { if (!depth++) out += c; }
    else if ("}])".includes(c)) { if (!--depth) out += c; }
    else if (!depth) out += c;
  }
  return out;
}

const field = (src: string, name: string) => src.match(new RegExp(`(?:^|[\\s,{])${name}\\s*:\\s*"([^"]*)"`))?.[1];

/** owner/name for a GitHub address, whichever way it is written. */
export function repoOf(url: string): string | undefined {
  const m = url.match(/github\.com[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

// The longest real manifest is far shorter. This only stops a broken or hostile file from taking minutes.
const LONGEST = 100_000;

/** Blood's own packages live at pkg/NAME, whatever a project chooses to call them. */
const official = (name: string, path?: string) => path?.match(/^pkg\/(.+?)\/?$/)?.[1]?.replaceAll("/", ".") ?? name;

export function readManifest(text: string): Manifest {
  const src = text.length > LONGEST ? "" : stripComments(text);
  const body = blocks(src, "Package")[0] ?? blocks(src, "Workspace")[0] ?? "";
  const flat = top(body);
  const deps: Dep[] = [];
  for (const d of blocks(body, "Dep")) {
    const name = field(top(d), "name");
    if (!name) continue;
    const git = blocks(d, "Git")[0];
    if (git !== undefined) {
      const repo = repoOf(field(git, "url") ?? "");
      deps.push(repo?.toLowerCase() === "anomalyco/blood" ? { name: official(name, field(git, "path")), from: "blood" } : { name, from: "git", repo });
    } else deps.push({ name, from: /source\s*:\s*\.Blood\b/.test(d) ? "blood" : "local" });
  }
  const members = body.match(/\bmembers\s*:\s*\[([^\]]*)\]/)?.[1] ?? "";
  return {
    name: field(flat, "name"), version: field(flat, "version"), toolchain: field(flat, "toolchain"),
    entry: /\bentry\s*:/.test(flat), ffi: /\bffi\s*:/.test(flat), deps,
    members: [...members.matchAll(/"([^"]+)"/g)].map((m) => m[1]!),
  };
}

/** The packages in a lockfile that no other package in it asked for: the ones the project chose itself. */
export function readLock(text: string): Dep[] {
  const all = blocks(stripComments(text), "LockedDep");
  const asked = new Set(all.flatMap((d) => [...(d.match(/\bdeps\s*:\s*\[([^\]]*)\]/)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1])));
  return all.flatMap((d): Dep[] => {
    const flat = top(d), name = field(flat, "name"), repo = repoOf(field(flat, "url") ?? "");
    if (!name || asked.has(name)) return [];
    return [repo?.toLowerCase() === "anomalyco/blood" ? { name: official(name, field(flat, "path")), from: "blood" } : { name, from: "git", repo }];
  });
}
