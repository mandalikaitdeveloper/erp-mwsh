# L391 — Discovery reads DS-P before print changes

Date: 2026-12-05 · Area: docs · Source: user · Status: active
Keywords: print, DS-P01, grayscale, design, discovery

## Symptom

The plan for Forecast FG top 6 groups said the print uses the gold tints. After the DESIGN+PLAN review round 1, `docs/DESIGN.md:851` showed DS-P01: "Output print tetap grayscale" and "Palet layar DILARANG dipakai di print". The user answered: "sepertinya ada kesalahan pada DESIGN.md karena di Forecast RM/Recommendation RM juga berwarna".

## Cause

Discovery read the screen rules (DS-C) and the print code, but not the DS-P section. DS-P01 (written 2026-10-14, `5922a953e`) also missed the colored Forecast RM prints of 2026-10-09 (`24190b438`), so rule and code disagreed.

## Rule

Before discovery of a print change, read the DS-P rules in docs/DESIGN.md and the existing print colors.

## Guard

none yet: fold candidate for `feature-discovery` step 2. DS-P01 now names the Forecast print exception (`docs/DESIGN.md`, commit `73c7d7ccc`).

## Evidence

`docs/modules/forecast/group-top6/README.md` → Clarifications (DS-P01 answer); `cfd08370f`; `73c7d7ccc`.
