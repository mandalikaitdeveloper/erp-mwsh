# L682 — Align sticky toolbars with the scroll container edge

Date: 2026-12-28 · Area: frontend · Source: user · Status: active
Keywords: sticky, toolbar, padding, scroll, search

## Symptom

RM rows appeared between the app header and the search toolbar after scrolling on phones and desktops.

## Cause

The sticky toolbar used `top-0` inside the padded application main. The padding left 16 or 24 pixels of the list visible.

## Rule

Check sticky toolbar alignment against the scroll container edge after scrolling at each responsive padding breakpoint.

## Guard

Follow [DS-L07](../DESIGN.md). Check search and selection modes against the visible top of the main scroll container.

## Evidence

The RM index test `the sticky toolbar compensates for the main padding in search and selection mode` failed with `top-0`.
Chrome measured zero gap at 390, 768 and 1536 pixels after the fix.
