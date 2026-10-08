# Outlet Sales/BARDAT JSON Upload — Frontend UIT

Status: planned matrix, not executed. Browser verification was asked; no explicit
yes received, so skipped under frontend-testing. No browser/server lifecycle or
runtime acceptance is claimed. Shared handoff611724ab is verified; FE is implemented
and automated checks passed.

## Scope and environment

Routes: `/outlet/sales/upload`, `/outlet/bardat/upload`.
API: `/api/app/outlet/{sales,bardat}/upload/{preview,execute}` and
`/preview/:upload_id` for paginated invalid rows. No raw-file/list/Forecast scope.

Use the approved isolated UIT environment at frontend port3001 through existing
proxy/auth flow. Credentials stay external. Existing master fixture codes must be
confirmed in that environment before uploading. OpenCode supplies one live Outlet
code and one live FinishGood code, plus a deleted/unavailable reference for invalid
cases. Codex must not create or mutate backend/master fixtures without authorization.

Use disposable period January2001, with isolated storage directory and dedicated
Redis/DB pair. This period is a planned fixture, not an assumption that a real
environment is empty: inspect and back up any existing file first. Record exact
codes, account permissions, root/period baseline and cleanup owner before any write.
Use two API accounts for foreign-owner sessions and one non-system account without
upload keys. Both upload keys are tested independently; master outlet:read is not
a prerequisite for accessing an upload page.

## Fixture definitions

Prepare JSON with confirmed live codes and these exact row variations:

- Valid A: January1 qty2, January8 qty3, January15 qty0.
- Valid replacement B: January1 qty5 only. Old January8/15 rows must disappear.
- Duplicate: January1 qty2 and January1 qty3 -> one stored row qty5.
- Mixed invalid: valid January1 qty2, January2 qty-1, January3 qty"4",
  invalid calendar2001-02-30, unknown/deleted code. Source indices retained.
- Mixed period: valid January1 qty2 plus February1 qty-1 -> reject whole file.
- All invalid: only negative quantities/unknown codes -> reject whole file.
- Malformed JSON, root object, empty array, missing file, unsupported extension.
- Oversize: actual bytes >10MiB; row limit:50,001 syntactically valid rows below
  file byte limit. Isolate file size and row count cases rather than conflating them.
- Legacy extras: numeric/null product_id/outlet_id/errors properties -> stripped.
- Display safety: filename/unknown code containing HTML-like text -> plain text.

## Case matrix

| ID | Actor/precondition | Actions | Observable UI/API expectation | Mutation/cleanup |
| --- | --- | --- | --- | --- |
| OJU-01 | Valid account, Sales upload key | Open Sales, choose Valid A, preview | Correct heading/type/period/counts; POST201; no file replacement before Simpan | Preview Redis only, session TTL |
| OJU-02 | Valid account, BARDAT upload key | Repeat Valid A on BARDAT | Type isolated from Sales; matching BARDAT paths and key | Preview Redis only |
| OJU-03 | Prepared preview | Simpan; attempt rapid second click | POST200 result; pending action disabled; no duplicate write; accurate saved summary | Disposable kind/period file, restore baseline |
| OJU-04 | Existing Valid A file | Preview B then cancel; preview B and save | Cancel leaves A; replacement warning visible; save replaces whole month with B | Restore baseline |
| OJU-05 | Live master + mixed-invalid fixture | Preview; inspect invalid pages; save | Exact source-row reasons/counts, valid subset only, no full-valid payload returned | Restore baseline |
| OJU-06 | Duplicate + zero + legacy-extra fixtures | Preview/save | Stored count differs from valid count; merged qty5; zero preserved; extras absent | Restore baseline |
| OJU-07 | All-invalid/mixed/malformed/root/empty fixtures | Upload each | HTTP400, clear actionable error, no saveable preview and active file unchanged | Preview rejection only |
| OJU-08 | >10MiB/>50k fixtures | Select/upload directly to API where FE guard blocks | FE size feedback; actual API413; no successful preview or file replacement | No active write |
| OJU-09 | Session expired/missing | GET and save | HTTP404, explicit upload ulang; stale save disabled; no success message | Expire only task-owned Redis session |
| OJU-10 | Two previews same current revision | Save first then second | Second409, clear preview ulang; newer file preserved | Restore baseline |
| OJU-11 | Two accounts/kinds | GET/execute foreign or wrong-kind session | HTTP404; no invalid report leakage, no protected commit | Task-owned sessions only |
| OJU-12 | No auth / non-system missing key | Navigate and call every endpoint | Existing login/permission UX; actual401/403; key separation; no hidden-action bypass | Read-only |
| OJU-13 | Upload permission but no outlet:read | Navigate sidebar/upload | Upload entry/route usable; master Outlet entry retains separate gate | Read-only |
| OJU-14 | Controlled API/storage failure | Preview/save; retry | Error visible, never false success; retryable preview retained if valid; old file preserved for pre-rename failure | OpenCode-controlled fault fixture; restore |
| OJU-15 | New file after preview/save | Choose another file or Upload berikutnya | Old preview/result cleared; no execution of old upload_id; form usable again | Preview only |
| OJU-16 | Display-safety fixture | Preview invalid filename/code | Text rendered literally, no injected HTML/script; no path/secret exposure | Preview only |
| OJU-17 | Desktop1440 and mobile390, keyboard | File choose/drop, preview table pagination, Simpan/Batal | Accessible labels/focus, busy/live error, readable overwrite/expiry, no clipped actions | Reuse owned fixtures |
| OJU-18 | Existing unrelated kind/period file | Save one disposable period | Other kind/month unchanged; no raw public URL introduced | Verify/restore owned files |

## Execution protocol

Before browser use, obtain the frontend-testing yes/no authorization, prepare the
complete flow and exact fixture bindings, confirm auth/accounts/storage and cleanup
ownership. Cases with missing prerequisites remain blocked rather than fabricated.

Use one server/browser lifecycle. Capture current route/viewport, request method,
URL/status and sanitized body, visible state, console/page errors, before/after
file hashes supplied by backend owner and cleanup result. Stop on setup failure,
diagnose then rerun only invalidated cases. No real user JSON files are overwritten.

## Sign-off

| Evidence | State |
| --- | --- |
| Spec/plan | Approved |
| Shared contract handoff |611724ab;11 shared tests and shared check PASS |
| Existing FE Outlet baseline | PASS:2 files,26 tests |
| Upload logic tests |24 focused tests PASS; final FE gate989 logic tests PASS |
| Existing UI suite / production build |862 UI tests PASS; build PASS |
| Browser/visual matrix | Skipped — no explicit yes received |
| Runtime business acceptance | Not claimed |
