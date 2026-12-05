# L397 — Edit Postman raw strings in place

Date: 2026-12-05 · Area: tooling · Source: execution · Status: active
Keywords: postman, json.dumps, re-serialize, ensure_ascii, escape, collection

## Symptom

A Python fix of three Postman bodies used `json.loads` and `json.dumps(..., ensure_ascii=False)`. `git diff --stat` showed 104 changed lines: 100 unrelated `\u2192` and `\u00d7` escapes became literal characters.

## Cause

Re-serializing the whole collection changes the escape style of every string that the original file kept escaped.

## Rule

Edit Postman request bodies as raw string lines; never rewrite the collection with json.dump.

## Guard

Edit only the raw request lines as strings and check `git diff --stat` before the commit; the redo changed 3 lines (`5d168d994`). Guard: none yet.

## Evidence

Commit `5d168d994` (3 insertions, 3 deletions) after reverting the 104-line rewrite.
