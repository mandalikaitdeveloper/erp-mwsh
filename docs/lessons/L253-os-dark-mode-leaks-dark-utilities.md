# L253 — Scope Tailwind dark utilities to a .dark class in a light-only UI

Date: 2026-11-23 · Area: frontend · Source: browser · Status: active
Keywords: dark, tailwind, custom-variant, prefers-color-scheme, textarea, grey, styles.css

## Symptom

On an OS in dark mode, `Textarea` and the date picker trigger turned grey inside the light shipment and arrival sheets.

## Cause

Tailwind 4 maps `dark:` to `prefers-color-scheme` by default. The shadcn primitives carry `dark:bg-input/30`, so the OS setting applied it.

## Rule

Keep the `dark` custom variant on the `.dark` class in `styles.css`, so OS dark mode never styles a light UI.

## Guard

`apps/web/src/styles.css` line 2: `@custom-variant dark (&:where(.dark, .dark *));`. No `.dark` class is set until the dark mode task.

## Evidence

Commit 43a6e23e9 (object page T2, note N1); browser check showed `getComputedStyle(textarea).backgroundColor` with alpha 0.3 before the fix.
