# Proud Cat, Obvious Crime Scene: Wordless Picture Contest

[![make.fun bounty](https://make.fun/badge/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8.svg)](https://make.fun/bounty/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8)
[![rank](https://make.fun/badge/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8/Richat1801/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8-entry/rank.svg)](https://make.fun/bounty/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8)
[![reward](https://make.fun/badge/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8/Richat1801/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8-entry/reward.svg)](https://make.fun/bounty/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8)

Entry for the [make.fun bounty](https://make.fun/bounty/u-luna-dev-proud-cat-obvious-crime-scene-wordless-588862d8):
one wordless, funny illustration of a house cat sitting proudly beside an
overturned flowerpot, pretending nothing happened.

`main.ts` (Node 22, standard library only, deterministic, no network) draws
the whole picture procedurally: signed-distance shapes (ellipses, capsules,
polygons, pointed leaves) rasterised per pixel with distance-based
anti-aliasing, then encoded as a PNG by hand (CRC32 + `node:zlib`). The
scene: a smug orange tabby sitting tall with closed, contented eyes and a
tiny smirk, one paw draped possessively over the fallen terracotta pot —
soil spilled, flower face-down, a paw-print trail in the dirt leading
straight to the suspect, and a crooked picture frame on the wall. No text
anywhere. Output is a 1024×1024 PNG written to `/output/entry.png`
(or `$MAKEFUN_OUTPUT_DIR/entry.png` when that is set), byte-identical on
every run.

Run it:

```sh
node main.ts
```
