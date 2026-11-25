# CODE review r2 — best-effort enqueue catch (#442)

Reviewed commit: 1533c168a307bf314e974f0d0453f3fa76e0246f · Delta: 0bf69b21c..1533c168a
Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only` (same answer as r1)
Verdict: REVISE. All accepted r1 findings were confirmed fixed.

## Reply

Verdict: REVISE  
Summary: **[Certain]** Temuan accepted pada putaran 1 sudah ditangani. R012 masih dapat meloloskan async callee yang memanggil fungsi sinkron yang melempar, sehingga `void` call tetap bisa menimbulkan unhandled rejection.

Findings:
- id: F1
  severity: medium
  rule: G06 (conv:R012)
  path: apps/api/scripts/conventions/r012-void-best-effort.ts:68
  evidence: `hazards` hanya mencatat `await`, `throw`, dan nilai `return`. Contoh `async function enqueue() { syncMayThrow(); }` tidak menghasilkan hazard, tetapi throw sinkron di dalam fungsi async menjadi rejection. `void enqueue()` dapat lolos R012 tanpa penangan.
  fix: Periksa call expression yang tidak di-`await` dalam async function untuk kemungkinan throw sinkron, termasuk fungsi lokal yang deklarasinya dapat di-resolve. Tambahkan tes yang memastikan kasus tersebut ditolak.

Coverage: Membaca file delta yang ditentukan: checker R012, tes R012, dokumentasi convention, lesson L284 dan baris README-nya, plan beserta `## Record`, review r1, dan laporan BE security. Memeriksa disposisi F1/F2 code dan docs dari r1; callback `.catch`/`.finally`, deteksi thenable pada nilai return, cakupan `try/catch`, kedalaman rekursi, serta pemanggilan `getType` dalam jalur checker.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Pemeriksaan hanya mencakup delta yang diberikan; tidak meninjau ulang target penuh.

## Dispositions

- F1 (medium) — **accepted in part.** In an async callee (and in a promise callback), a call that is not awaited or returned is now a hazard. A local sync callee with a resolvable body must not throw outside a `try` with `catch`, also through its own calls (`syncCallSafe`). Tests: "flags an async callee that calls a local sync function which throws, outside a try" (RED before) and "passes an async callee whose sync calls cannot throw or sit in a try".
  **Not taken:** a library call without a body and a property access stay unchecked. Any expression can throw in theory (a property of `undefined`, `toISOString` on an invalid date). Flagging each one would flag almost every callee, and the rule targets the rejection of the awaited I/O. The limit is documented in `docs/conventions/check-conventions.md`.

Probe after the fix: branch 0 error; with the two original queue files restored, 16 error. Gate green; affected tests 63 pass.

## Candidate lessons

- None new: the cause is the same as L284 (R012 coverage of rejection sources).
