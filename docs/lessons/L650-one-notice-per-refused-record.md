# L650 — Keep one notice per refused record

Date: 2026-12-22 · Area: frontend · Source: review · Status: active
Keywords: notice, refusal, STALE_VERSION, FS12, DS-M07, lot, Muat Ulang, upload

## Symptom

CODE review rounds 2 and 3 of the fe track: after a refused upload of lot A, an upload or an opening of lot B removed the notice of A. "Unggah BA" of A stayed off, and the page had no "Muat Ulang".

## Cause

The hook kept one refusal for the page and a separate map of refused versions per lot. The notice and the lock had different lifetimes.

## Rule

Keep the refused or failed state per record; one shared notice loses the retry of the other record.

## Guard

The case with two refused lots in `apps/web/src/test/qc/incoming/incoming-detail-ba.test.tsx` covers one notice per lot. The refused version of a lot is a separate state that outlives its notice.

## Evidence

Findings `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r2.md` R2-4 and `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r3.md` R3-3; fixes `cae2bc7b9` and `9cfaa2ffa`.
