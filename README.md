# AERION VISTA GP

A golden-hour pseudo-3D hover racer above a sea of clouds. Race 11 rival
craft over a reflective glass ribbon past floating islands, waterfalls,
crystal spires, ring gates and a distant sky-city — 3 laps, slipstream
boost, no external assets.

## Controls

- **W / ↑** — accelerate
- **S / ↓** — brake
- **A D / ← →** — steer
- **SPACE** — slipstream boost (tuck in behind a rival to charge it)
- **Enter** — start
- **R** — restart

## Run

Open `game/index.html` in a desktop browser, or serve the folder:

```sh
npx serve game
```

Screenshot staging: `game/index.html#shot=cover|gate|islands|finish`
freezes a deterministic scene for captures.

The entry program `main.ts` copies `game/` and `screenshots/` into
`MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` with
the vendored make.fun library.
