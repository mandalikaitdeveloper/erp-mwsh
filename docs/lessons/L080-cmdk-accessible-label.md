# L080 — Command menu accessible labels

Date: 2026-11-04 · Area: frontend · Source: execution · Status: active
Keywords: cmdk, accessibility, label, command

## Symptom

The menu search test could not find a combobox named "Cari menu".
The input had aria-label, but its computed accessible name was empty.

## Cause

cmdk supplies aria-labelledby from its command root label.
That empty label takes precedence over the input aria-label.
Its list also supplies a default English label unless the label prop is set.

## Rule

Set the command root and list labels through their label props; verify accessible names with real primitives.

## Guard

The menu search component tests query the real combobox and listbox by their Indonesian accessible names.
Keep these assertions when changing command primitives.

## Evidence

`apps/web/src/test/layout/menu-search.test.tsx` checks the input, list, dialog, and destination names.
`apps/web/node_modules/cmdk/dist/index.d.ts` declares the command and list label props.
