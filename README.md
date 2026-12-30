# Blood projects

A browsable list of the public GitHub projects that use the [Blood](https://blood-lang.org/) programming language:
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

## Refresh the data

Needs [Blood](https://blood-lang.org/) 0.0.28 and a signed-in [GitHub CLI](https://cli.github.com). Run these from the
root of the repo:

```sh
blood run collect.main -- refresh   # reads GitHub, then writes docs/projects.json
blood test
```

Commit `docs/projects.json` and push: GitHub Pages serves `docs/` from `main`. The refresh slows itself down when GitHub
asks. If too much could not be read, the old list is kept.

`refresh` is two steps, which also run by themselves:

- `fetch` reads GitHub into `.cache/raw.json`. It goes on from the last finished stage of the past six hours; `--fresh`
  starts over. `--only owner/name,owner/name` reads just those repositories, into `.cache/only`.
- `build` writes the list from what was read. `--report` prints what to look over by eye, `--force` writes the list even
  when much could not be read, and `--only` builds what `fetch --only` read, next to it.

`blood run collect.main -- compare old.json new.json` prints what differs between two lists.

GitHub is asked through `gh`, so no token passes through this program. Blood Watch's list is downloaded with `curl`, which
macOS, Windows and most Linux systems have. The GitHub login may be able to see private repositories:
`discover.blood`, `fetch.blood` and `build.blood` each keep public ones only.

## Credits

Line counts, the share of Blood in each project, and part of the list come from Blood Watch (MIT). The typeface is Atkinson
Hyperlegible Next (SIL Open Font License, `docs/fonts/OFL.txt`).
