# Blood projects

A map and a list of the public GitHub projects that use the [Blood](https://blood-lang.org/) programming language:
**https://hortonsoftware.github.io/blood-projects/**

Unofficial. Not connected with Anomaly.

## What gets listed

A repository is listed when it is public and at least one of these is true:

- it has a `package.blood` or `workspace.blood`, at the root or in a folder
- [Blood Watch](https://github.com/anomalyco/blood-watch) counted `.blood` files in it
- it has a `.blood` file in its top two levels of folders

The compiler itself, `anomalyco/blood`, is left out. Forks, copies (the younger of two projects that share over
60% of their lines), archived projects and
projects that are under 10% Blood are in the data and hidden until you tick them under "Also show".

Packages are the ones a project asks for itself: its root manifest, plus the entries of its `package.lock` that no other
package pulled in. Without a lockfile, the manifests in its folders are read too. "Used by" counts the listed projects whose manifest or lockfile
names that repository, without forks and copies. The type of project is worked out from its name, topics, description and
packages by the word lists in `collect/kinds.blood`, so it is sometimes wrong.

## The map

The page opens on a map. Each dot is a project, larger with more stars, and projects about the same thing lie together in named
regions. Search, type and filters are the same for the map and the list, and the address keeps what is open, so it can be shared.

- Drag to move. Wheel, pinch or `+` and `-` zoom, `0` shows the whole map.
- Click a project to see what it is joined to and why. White and grey lines are facts: one uses the other, they have the same owner,
  or they share rare packages. Red dotted ones are guesses, "about the same thing?", with the words they have in common.
- "compare" puts two or more side by side: what they share, what only one has, and what lies between them.
- "Openings" are pairs of regions that no project listed here, or hardly any, says it does both of. It doesn't mean that nobody does, or
  that it is a good idea.

What to know about its limits:

- Regions, their names and the guessed links come from the words, topics and packages of the projects, so some are wrong, and some
  regions hold more than one subject.
- A project that says little about itself, or that few others are like, lies outside every region, and many have no links.
- A distance on the map means little. Only the region and the links do.
- `docs/map.json` belongs to one `docs/projects.json`. If it is missing or was made from another list, the page says that the map
  didn't load, and the list still works.

## How it is made

All of it is written in Blood 0.0.30, in seven parts:

- `collect/` reads GitHub and writes the list, `docs/projects.json`
- `graph/` works out the map from that list, which the collector writes to `docs/map.json`: links, regions, their names and where
  each project lies
- `site/` is the page: it filters, sorts, counts and draws. Its look, fonts and icons are in `site/files/`
- `map/` draws the map: regions, projects, links and names, from `docs/map.json`
- `rack/` draws the test tubes, one for each type of project
- `masthead/` draws the header, a stamp of red ink with BUILT WITH BLOOD cut out of it in Anton's letters: `docs/masthead*.png`,
  seven sizes in one line and four in two lines for phones
- `start/` puts the header above the page and builds both into `docs/`, which GitHub Pages serves from `main`

The page runs as WebAssembly on [blood-web](https://github.com/anomalyco/blood-web). The JavaScript in `site/files/js/` and
`docs/js/` is blood-web's own loader, unchanged.

## Build the page

Needs [Blood](https://blood-lang.org/) 0.0.30 and `wasm-ld`, which comes with LLVM's linker (`brew install lld` on a Mac).
From the root of the repo:

```sh
blood run start.main             # writes everything in docs/ except projects.json and map.json; -- --dev is faster and larger
python3 -m http.server -d docs   # any web server will do; then open http://localhost:8000
```

The build stops, and names the fault, when a link on the page leads nowhere, a picture has no words or size, a script would be blocked by the
page's own policy, or `page.wasm` has grown too large (`start/main.blood`).

Edit `site/`, `map/`, `rack/`, `masthead/` and `start/`, not `docs/`. `blood run start.masthead.main` draws only the header. After a change there, build and commit `docs/` too. New data needs no build.

Before a commit:

```sh
blood check
blood lint
blood test
```

If a build says `dlopen refused .../libLLVM.dylib`, put `BLOOD_CC=/usr/bin/clang` before the command.

## Refresh the data

Needs Blood 0.0.30 and a signed-in [GitHub CLI](https://cli.github.com). From the root of the repo:

```sh
blood run collect.main -- refresh   # reads GitHub, then writes docs/projects.json and docs/map.json
```

Commit both files and push. The refresh slows itself down when GitHub
asks. If too much could not be read, the old list is kept.

`refresh` is two steps, which also run by themselves:

- `fetch` reads GitHub into `.cache/raw.json`. It goes on from the last finished stage of the past six hours; `--fresh`
  starts over. `--only owner/name,owner/name` reads just those repositories, into `.cache/only`.
- `build` writes the list from what was read. `--report` prints what to look over by eye, `--force` writes the list even
  when much could not be read, and `--only` builds what `fetch --only` read, next to it.

`blood run collect.main -- compare old.json new.json` prints what differs between two lists.

The map starts from the one before, so everybody stays where they were and only new projects look for a place. It is made from
nothing when the list has grown or shrunk by about a third since the last time. `blood run collect.main -- map` makes it again from
`docs/projects.json`; delete `docs/map.json` first to get a new one from nothing. That takes about two minutes, or fifteen seconds with
`blood run --release collect.main -- map`.

`graph/notes.blood` is where a person corrects the map: the name of a region, by its `slug` in `docs/map.json`, and the openings
that somebody has read. An opening that isn't in there is never shown. Two more lists there put a small region into another large one,
and a project into another small one, where the words led astray. After a map from nothing, look both lists over.

GitHub is asked through `gh`, so no token passes through this program. Blood Watch's list is downloaded with `curl`, which
macOS, Windows and most Linux systems have. The GitHub login may be able to see private repositories:
`discover.blood`, `fetch.blood` and `build.blood` each keep public ones only.

## Credits

Line counts, the share of Blood in each project, and part of the list come from Blood Watch (MIT). The page is built with
blood-web (MIT) and set in OpenMono and Anton (SIL Open Font License). The licences are in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
