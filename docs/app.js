// The whole page: loads projects.json, keeps the filters in the address, and draws the list.
// Text from GitHub is only ever set as text, never as HTML.
const $ = (id) => document.getElementById(id);
const PAGE = 50;
const DAY = 864e5;
const fmt = new Intl.NumberFormat("en-US");
const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });
const ago = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const plural = (n, one, many = `${one}s`) => `${fmt.format(n)} ${n === 1 ? one : many}`;

const STARS = [["0", "Any"], ["10", "10+"], ["100", "100+"], ["1000", "1,000+"]];
const ACTIVE = [["0", "Any time"], ["1", "1 day"], ["3", "3 days"], ["7", "7 days"]];
const ONLY = [
  ["mostly", "Mostly Blood code", (p) => p.w >= 50],
  ["site", "Has a website", (p) => !!p.h],
  ["release", "Has a release", (p) => !!p.r],
  ["used", "Used by other projects", (p) => !!p.g],
];
// Hidden until asked for: they hardly use Blood, repeat someone else's work, or have stopped.
const ALSO = [
  ["forks", "Forks", (p) => !!p.y],
  ["barely", "Under 10% Blood", (p) => p.w !== undefined && p.w < 10],
  ["copies", "Copies of other projects", (p) => !!p.z && !p.y],
  ["archived", "Archived projects", (p) => !!p.a],
];
const SORTS = {
  stars: (a, b) => b.s - a.s,
  new: (a, b) => b.c.localeCompare(a.c) || b.s - a.s,
  updated: (a, b) => b.p.localeCompare(a.p),
  used: (a, b) => (b.g?.length ?? 0) - (a.g?.length ?? 0) || b.s - a.s,
  lines: (a, b) => (b.i ?? -1) - (a.i ?? -1) || b.s - a.s,
  name: (a, b) => a.short.localeCompare(b.short, "en", { sensitivity: "base" }),
};

let all = [], kinds = [], shown = [], drawn = 0, taken = 0;
const now = Date.now();
const fresh = () => ({ q: "", kind: new Set(), pkg: new Set(), stars: "0", active: "0", license: "", version: "", only: new Set(), also: new Set(), sort: "stars" });
let state = fresh();

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
    else if (k === "checked" || k === "disabled" || k === "value") node[k] = v;
    else node.setAttribute(k, v);
  }
  node.append(...children.filter((c) => c !== null && c !== undefined));
  return node;
}

// ── The address ───────────────────────────────────────────────────────────
const LISTS = ["kind", "pkg", "only", "also"], WORDS = ["q", "stars", "active", "license", "version", "sort"];
function readAddress() {
  const params = new URLSearchParams(location.search);
  state = fresh();
  for (const k of LISTS) state[k] = new Set((params.get(k) ?? "").split(",").filter(Boolean));
  for (const k of WORDS) if (params.has(k)) state[k] = params.get(k);
  const known = (list, v, or) => (list.some(([id]) => id === v) ? v : or);
  state.stars = known(STARS, state.stars, "0");
  state.active = known(ACTIVE, state.active, "0");
  if (!Object.hasOwn(SORTS, state.sort)) state.sort = "stars";
  for (const [key, list] of [["kind", kinds], ["only", ONLY], ["also", ALSO]]) state[key] = new Set([...state[key]].filter((v) => list.some(([id]) => id === v)));
  // A saved link can name a licence, version or package that has since left the list.
  for (const id of ["license", "version"]) if (![...$(id).options].some((o) => o.value === state[id])) state[id] = "";
  state.pkg = new Set([...state.pkg].filter((v) => [...$("packages").children].some((row) => row.dataset.id === v)));
}
function writeAddress() {
  const base = fresh(), params = new URLSearchParams();
  for (const k of WORDS) if (state[k] !== base[k]) params.set(k, state[k]);
  for (const k of LISTS) if (state[k].size) params.set(k, [...state[k]].join(","));
  const text = params.toString().replaceAll("%2C", ",");
  history.replaceState(null, "", text ? `?${text}` : location.pathname);
}

// ── Filtering ─────────────────────────────────────────────────────────────
const version = (v) => v.split(".").reduce((a, n) => a * 1000 + Number(n), 0);
function tests() {
  const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
  // Counted back from when the list was made, so these keep working as it ages.
  const since = taken - Number(state.active) * DAY, stars = Number(state.stars);
  return {
    q: words.length ? (p) => words.every((w) => p.text.includes(w)) : null,
    kind: state.kind.size ? (p) => (p.k ?? ["other"]).some((k) => state.kind.has(k)) : null,
    pkg: state.pkg.size ? (p) => [...state.pkg].every((k) => p.u?.includes(k)) : null,
    stars: stars ? (p) => p.s >= stars : null,
    active: state.active !== "0" ? (p) => p.when >= since : null,
    license: state.license ? (p) => (state.license === "none" ? !p.l : p.l === state.license) : null,
    version: state.version ? (p) => p.v && version(p.v) >= version(state.version) : null,
    only: state.only.size ? (p) => ONLY.every(([id, , is]) => !state.only.has(id) || is(p)) : null,
    also: (p) => ALSO.every(([id, , is]) => state.also.has(id) || !is(p)),
  };
}
/** Projects that pass every filter except `skip`, so a filter's own counts say what choosing it would give. */
function passing(t, skip) {
  const checks = Object.entries(t).filter(([k, f]) => f && k !== skip).map(([, f]) => f);
  return all.filter((p) => checks.every((f) => f(p)));
}
const tally = (list, of) => { const m = new Map(); for (const p of list) for (const k of of(p)) m.set(k, (m.get(k) ?? 0) + 1); return m; };

// ── Controls ──────────────────────────────────────────────────────────────
const toggle = (set, v) => (set.has(v) ? set.delete(v) : set.add(v));

function buildControls() {
  $("kinds").append(...kinds.map(([id, label]) => {
    const tube = el("button", { type: "button", class: "tube", "data-id": id, "aria-pressed": "false", onclick: () => { toggle(state.kind, id); update(); } },
      el("span", { class: "words" }, el("b", {}, "0"), el("span", {}, label)));
    if (id === "other") tube.classList.add("loose");
    else tube.append(el("span", { class: "lip" }), el("span", { class: "glass" }, el("span", { class: "blood" })));
    return tube;
  }));
  for (const [id, list] of [["stars", STARS], ["active", ACTIVE]]) {
    $(id).append(...list.map(([v, label]) => el("label", {}, el("input", { type: "radio", name: id, value: v, onchange: () => { state[id] = v; update(); } }), label)));
  }
  for (const [id, list] of [["only", ONLY], ["also", ALSO]]) $(id).append(...list.map(([v, label]) => check(id, v, label)));

  const packages = [...tally(all, (p) => p.u ?? [])].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  $("packages").append(...packages.map(([name]) => check("pkg", name, name)));
  const licenses = [...tally(all.filter((p) => p.l), (p) => [p.l])].sort((a, b) => b[1] - a[1]);
  $("license").append(el("option", { value: "" }, "Any"), ...licenses.map(([l]) => el("option", { value: l }, l)), el("option", { value: "none" }, "None given"));
  const versions = [...new Set(all.map((p) => p.v).filter(Boolean))].sort((a, b) => version(b) - version(a));
  $("version").append(el("option", { value: "" }, "Any"), ...versions.map((v, i) => el("option", { value: v }, i ? `${v} or newer` : v)));
}
function check(key, value, label) {
  return el("label", { class: "check", "data-id": value },
    el("input", { type: "checkbox", onchange: () => { toggle(state[key], value); update(); } }), el("span", {}, label), el("span", { class: "n" }));
}

function syncControls(t) {
  if ($("q").value.trim() !== state.q) $("q").value = state.q;
  $("sort").value = state.sort;
  for (const id of ["stars", "active"]) for (const input of $(id).querySelectorAll("input")) input.checked = input.value === state[id];
  for (const id of ["license", "version"]) $(id).value = state[id];

  const byKind = tally(passing(t, "kind"), (p) => p.k ?? ["other"]);
  const most = Math.max(1, ...kinds.filter(([id]) => id !== "other").map(([id]) => byKind.get(id) ?? 0));
  $("kinds").classList.toggle("picked", state.kind.size > 0);
  for (const tube of $("kinds").children) {
    const n = byKind.get(tube.dataset.id) ?? 0;
    tube.setAttribute("aria-pressed", state.kind.has(tube.dataset.id));
    tube.querySelector("b").textContent = fmt.format(n);
    // A sliver stays visible for anything above zero.
    tube.querySelector(".blood")?.style.setProperty("--fill", n ? Math.max(0.03, (n / most) * 0.94) : 0);
  }
  counts("packages", "pkg", tally(shown, (p) => p.u ?? []));
  const others = passing(t, "only").filter((p) => ONLY.every(([id, , is]) => !state.only.has(id) || is(p)));
  counts("only", "only", new Map(ONLY.map(([id, , is]) => [id, others.filter(is).length])));
  const hidden = passing(t, "also");
  counts("also", "also", new Map(ALSO.map(([id, , is]) => [id, hidden.filter((p) => is(p) && ALSO.every(([other, , too]) => other === id || state.also.has(other) || !too(p))).length])));

  const active = LISTS.reduce((n, k) => n + (k === "kind" ? 0 : state[k].size), 0) + ["stars", "active"].filter((k) => state[k] !== "0").length + ["license", "version"].filter((k) => state[k]).length;
  $("active-count").textContent = active ? ` (${active})` : "";
  $("clear").hidden = !(active || state.q || state.kind.size);
}
function counts(box, key, numbers) {
  for (const row of $(box).children) {
    const n = numbers.get(row.dataset.id) ?? 0, input = row.querySelector("input");
    input.checked = state[key].has(row.dataset.id);
    input.disabled = !n && !input.checked;
    row.querySelector(".n").textContent = fmt.format(n);
  }
}

// ── The list ──────────────────────────────────────────────────────────────
function since(ms) {
  const minutes = Math.round((ms - now) / 6e4);
  if (minutes > -60) return ago.format(Math.min(minutes, 0), "minute");
  if (minutes > -60 * 24) return ago.format(Math.round(minutes / 60), "hour");
  if (minutes > -60 * 24 * 60) return ago.format(Math.round(minutes / 1440), "day");
  return `in ${new Date(ms).toLocaleDateString("en-US", { month: "short", year: "numeric" })}`;
}
const link = (href, ...inside) => el("a", { href, rel: "noopener nofollow ugc" }, ...inside);
const repo = (name) => link(`https://github.com/${name}`, name);

function draw(p) {
  const [owner] = p.n.split("/");
  const facts = [
    (p.k ?? []).map((k) => kinds.find(([id]) => id === k)?.[1]).filter(Boolean).join(", "),
    p.i ? `${short.format(p.i)} lines of Blood` : "", p.w !== undefined && p.w < 50 ? `${p.w || "under 1"}% Blood` : "",
    p.l && p.l !== "Other" ? p.l : "", p.r?.t ?? "", p.y ? (p.e ? `Fork of ${p.e}` : "Fork") : p.z ? "Copy" : "", p.a ? "Archived" : "",
  ].filter(Boolean).map((f) => el("span", {}, f));
  if (p.h) facts.push(link(p.h, "Website"));
  return el("li", { class: p.o ? "project org" : "project" },
    el("img", { src: `https://github.com/${owner}.png?size=80`, alt: "", loading: "lazy", width: 40, height: 40, referrerpolicy: "no-referrer" }),
    el("div", {},
      el("h3", {}, link(`https://github.com/${p.n}`, el("span", { class: "owner" }, `${owner}/`), p.short)),
      p.d ? el("p", { class: "what" }, p.d) : null,
      el("div", { class: "facts" }, ...facts),
      p.u ? el("div", { class: "uses" }, "Uses ", ...p.u.map((u) => el("button", { type: "button", "data-pkg": u, "aria-pressed": String(state.pkg.has(u)), onclick: () => { toggle(state.pkg, u); update(); $("results").focus({ preventScroll: true }); } }, u))) : null,
      p.g ? el("details", {}, el("summary", {}, `Used by ${plural(p.g.length, "project")}`), el("ul", {}, ...p.g.map((g) => el("li", {}, repo(g))))) : null,
      p.x ? el("details", {}, el("summary", {}, `Builds on ${plural(p.x.length, "community package")}`), el("ul", {}, ...p.x.map((g) => el("li", {}, repo(g))))) : null),
    el("div", { class: "numbers" }, el("strong", {}, fmt.format(p.s)), p.s === 1 ? " star" : " stars", el("br"), el("span", { class: "when" }, `updated ${since(p.when)}`)));
}
function more() {
  $("list").append(...shown.slice(drawn, drawn + PAGE).map(draw));
  drawn = Math.min(shown.length, drawn + PAGE);
  $("more").hidden = drawn >= shown.length;
}

let announce;
function update({ address = true } = {}) {
  const t = tests();
  shown = passing(t).sort(SORTS[state.sort]);
  syncControls(t);
  if (address) writeAddress();
  drawn = 0;
  $("list").replaceChildren();
  $("found").textContent = plural(shown.length, "project");
  if (shown.length) more();
  else {
    $("more").hidden = true;
    $("list").append(el("li", { class: "none" }, "No project matches all of these filters. Remove one, or clear them to start again."));
  }
  $("done").textContent = `Show ${plural(shown.length, "project")}`;
  // The controls stay on screen while the list scrolls, so a new list starts from its top.
  if (address && $("results").getBoundingClientRect().top < 0) $("results").scrollIntoView();
  clearTimeout(announce);
  announce = setTimeout(() => { $("status").textContent = `${plural(shown.length, "project")}, sorted by ${$("sort").selectedOptions[0].text.toLowerCase()}`; }, 400);
}

// ── Edges that fade only where there is more to scroll ────────────────────
function edges() {
  const k = $("kinds");
  k.classList.toggle("more-left", k.scrollLeft > 4);
  k.classList.toggle("more-right", k.scrollLeft + k.clientWidth < k.scrollWidth - 4);
  for (const box of [$("packages"), $("filters-home")]) {
    box.classList.toggle("fade-top", box.scrollTop > 4);
    box.classList.toggle("fade-bottom", box.scrollTop + box.clientHeight < box.scrollHeight - 4);
  }
}

function listen() {
  let typing;
  $("q").addEventListener("input", (e) => { clearTimeout(typing); state.q = e.target.value.trim(); typing = setTimeout(() => update(), 120); });
  $("sort").addEventListener("change", (e) => { state.sort = e.target.value; update(); });
  for (const id of ["license", "version"]) $(id).addEventListener("change", (e) => { state[id] = e.target.value; update(); });
  const findPackage = () => {
    const want = $("find-package").value.trim().toLowerCase();
    for (const row of $("packages").children) row.hidden = !row.dataset.id.includes(want) && !state.pkg.has(row.dataset.id);
    edges();
  };
  $("find-package").addEventListener("input", findPackage);
  $("filters").addEventListener("submit", (e) => e.preventDefault());
  $("clear").addEventListener("click", () => { state = { ...fresh(), sort: state.sort }; $("find-package").value = ""; findPackage(); update(); $("q").focus(); });
  $("more").addEventListener("click", () => { const at = drawn; more(); $("list").children[at]?.querySelector("a")?.focus(); });
  addEventListener("keydown", (e) => {
    if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !e.target.closest?.("input, select, textarea") && !$("sheet").open) { e.preventDefault(); $("q").focus(); }
  });
  addEventListener("popstate", () => { readAddress(); update({ address: false }); });

  // The same form serves the side column and, on a narrow screen, the sheet.
  $("open-filters").addEventListener("click", () => { $("filters-away").append($("filters"), $("status")); $("sheet").showModal(); edges(); });
  const home = () => { $("filters-home").append($("filters")); $("results").prepend($("status")); };
  $("sheet").addEventListener("close", home);
  matchMedia("(min-width: 60.01rem)").addEventListener("change", (e) => { if (e.matches && $("sheet").open) $("sheet").close(); });
  for (const box of [$("kinds"), $("packages"), $("filters-home")]) box.addEventListener("scroll", edges, { passive: true });
  const sizes = new ResizeObserver(edges);
  for (const box of [document.body, $("filters-home")]) sizes.observe(box);
}

try {
  const res = await fetch("projects.json");
  if (!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  taken = Date.parse(data.capturedAt);
  kinds = [...data.kinds, ["other", "No clear type"]];
  all = data.projects.map((p) => {
    const name = p.n.slice(p.n.indexOf("/") + 1);
    return { ...p, short: name, when: Date.parse(p.p), text: `${p.n} ${p.d ?? ""} ${(p.t ?? []).join(" ")}`.toLowerCase() };
  });
  buildControls();
  listen();
  readAddress();
  update({ address: false });
  const own = passing({ also: (p) => ALSO.every(([, , is]) => !is(p)) }).length;
  $("tally").append(` ${plural(own, "project")} as of ${new Date(taken).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`);
  edges();
} catch (e) {
  console.error(e);
  $("found").textContent = $("status").textContent = "The project list didn't load. Check your connection and reload the page.";
}
