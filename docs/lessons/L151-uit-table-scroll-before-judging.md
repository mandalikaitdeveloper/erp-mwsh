# L151 — Record the table scroll position before you judge a clipped column in a UIT screenshot

Date: 2026-11-13 · Area: frontend · Source: browser · Status: active
Keywords: uit, screenshot, scroll, scrollLeft, pinned, sticky, DataTable, clipped, browser

## Symptom

The FG trash UIT of 2026-11-11 reported that the pinned Kode and Nama columns render clipped for an account without `inventory:fg:write`, and blamed the permission. Issue #256 followed.

## Cause

Kode and Nama were not pinned; only `select` was. A click on **Aksi** in the last column scrolled the table 139 px sideways, so the columns moved under the pinned `select`. The screenshot was judged without the scroll position, and the two accounts ran different steps.

## Rule

Before you report clipped table columns, record scrollLeft, scrollWidth, and the pinned columns of the table.

## Guard

`frontend-testing` SKILL.md → Browser and E2E gate, step 6: a table layout finding records `scrollLeft`, `scrollWidth`, `clientWidth`, and the pinned column ids.

## Evidence

Issue #256 comment of 2026-11-13; `docs/testing/fg-trash-paired-rm-fe-uit.md` (Browser observations); fix commit `939eb284`.
