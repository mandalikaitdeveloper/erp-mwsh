# CODE review r1 — best-effort enqueue catch (#442)

Reviewed commit: 0bf69b21c027ae06eb4a38f422ba55099c0ecd46 · Base: 14d52876e
Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only` (probe pass 2026-11-25)
Reviewer choice: the approved plan mini names `codex:gpt-6-luna medium` (roster answer, `.agents/prompt-review.md` → Ask the reviewer first)
Slices: `code` (8 files under `apps/api`), `docs` (10 files under `docs` and `.agents`). Both: Verdict REVISE.

## Slice code — reply

Verdict: REVISE
Summary: **[Certain]** Perbaikan enqueue menelan dan mencatat kegagalan `queue.add`, dan tes yang ditambahkan mereproduksi penolakan tersebut. R012 masih meloloskan `.catch(...)` yang handler-nya melempar atau mengembalikan Promise yang ditolak, sehingga sebagian `void` call tetap dapat menghasilkan unhandled rejection.

Findings:
- id: F1
  severity: medium
  rule: G06 (conv:R012)
  path: apps/api/scripts/conventions/r012-void-best-effort.ts:33
  evidence: `endsInCatch` menganggap setiap call yang berakhir dengan `.catch(...)` aman tanpa memeriksa handler-nya. Contoh `void enqueue().catch(() => { throw new Error("failed"); })` tetap menghasilkan rejection yang tidak ditangani, tetapi lolos pemeriksaan ini.
  fix: Periksa handler rejection pada `.catch(...)` dan pastikan handler tidak dapat melempar atau mengembalikan Promise yang ditolak; tambahkan kasus tersebut ke tes R012.

- id: F2
  severity: low
  rule: G06 (conv:R012)
  path: apps/api/scripts/conventions/r012-void-best-effort.ts:34
  evidence: Checker hanya menganggap call paling luar sebagai aman jika namanya `catch`. Contoh `void enqueue().catch(logFailure).finally(() => undefined)` ditolak meskipun rantai tersebut menangani rejection dan callback `finally` tidak melempar.
  fix: Kenali rantai `.catch(...).finally(...)` bila callback `finally` terbukti aman, atau dokumentasikan batasan ini dan tambahkan contoh agar false positive terukur.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan mini beserta `## Record`, seluruh delapan file dalam slice, dan empat file referensi yang disebutkan. Meninjau G06, G08, A08, T rules, R012 terhadap method/property calls, alias simbol, overload declaration, arrow body, re-export, `.then`, `.finally`, serta potensi crash; memeriksa integrity class idempotency, race conditions, N+1, dan setiap baris OWASP Top 10:2025/API Top 10:2023. Idempotency: n/a—tidak ada endpoint posting stok/dokumen. Race conditions: n/a—perubahan hanya membungkus enqueue, tanpa perubahan data atau transaksi. N+1: n/a—tidak ada query atau loop per baris. A01/API1/API5/API7: n/a—tidak ada route, otorisasi, scope, atau URL fetch. A02/API8: tidak ditemukan—tidak ada perubahan konfigurasi atau route. A03: tidak ditemukan—tidak ada perubahan dependensi. A04/API2/API7: tidak ditemukan—tidak ada perubahan secret, autentikasi, atau kriptografi. A05: tidak ditemukan—tidak ada SQL/input; metadata log berupa field. A06/API6: tidak ditemukan—tidak ada perubahan alur bisnis sensitif. A07: tidak ditemukan—tidak ada perubahan autentikasi. A08: ditemukan—Risiko kehilangan enqueue setelah commit tetap dicatat sebagai risiko terkait; outbox dinyatakan di luar cakupan. A09: ditemukan—kegagalan enqueue dicatat melalui `logger.error`; isu handler `.catch` pada F1 dapat tetap melepas rejection. A10: ditemukan—fungsi baru menelan kegagalan enqueue yang diuji; checker R012 belum memastikan handler `.catch` aman. API3: n/a—tidak ada body atau DTO. API4: n/a—tidak ada perubahan batas sumber daya. API9: n/a—tidak ada route atau perubahan dokumentasi API. API10: n/a—tidak ada pemanggilan API pihak ketiga. Security line menyatakan tidak ada perubahan route/permission/input/SQL/contract; kesimpulan cakupan tersebut sesuai diff slice.

Limitations: Tidak menjalankan tes atau gate, sesuai instruksi review. Karena itu reproduksi dan hasil verifikasi dalam plan hanya diperiksa sebagai catatan, bukan dijalankan ulang.

## Slice docs — reply

Verdict: REVISE  
Summary: [Certain] R012 dapat meloloskan fungsi async yang mengembalikan variabel promise tanpa menangani rejection. Dokumentasi baru menjelaskan cakupan checker, tetapi belum mencakup pola tersebut.

Findings:
- id: F1
  severity: medium
  rule: G06 (conv:R012), T03
  path: apps/api/scripts/conventions/r012-void-best-effort.ts:86
  evidence: Checker mencatat ekspresi `return` sebagai tidak awaited (baris 88), lalu menganggap ekspresi non-call aman (baris 112). Contoh: `async function enqueue() { const pending = queue.add(...); return pending; }`; `void enqueue()` lolos meski `queue.add` dapat reject.
  fix: Periksa identifier yang dikembalikan melalui type checker atau analisis aliran data. Tolak promise yang belum ditangani, lalu dokumentasikan cakupan pemeriksaan tersebut di R012.

- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-25-best-effort-enqueue-catch.md:14
  evidence: Kalimat gejala melebihi batas 25 kata untuk kalimat deskriptif dalam `docs/conventions/writing-standard.md` §Sentences.
  fix: Pecah kalimat gejala menjadi beberapa kalimat yang masing-masing maksimal 25 kata.

Coverage: File yang dibuka: `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, seluruh file dalam slice, `apps/api/scripts/conventions/r012-void-best-effort.ts`, `docs/conventions/writing-standard.md`, dan `rules/owasp.md`. Aturan: G06, G08, A08, T01–T12, R012; R012 diperiksa untuk pemanggilan metode, akses properti, overload, `.then`, `.finally` setelah `.catch`, arrow body, re-export, dan pola promise yang dikembalikan. Integritas — idempotency: n/a, tidak ada perubahan endpoint atau mutasi; race: n/a, tidak ada perubahan status atau transaksi; N+1: n/a, tidak ada perubahan query atau daftar. OWASP — A01/API1/API5/API7: not found, tidak ada route, scope, atau URL baru; A02/API8: not found, tidak ada perubahan konfigurasi; A03: n/a, tidak ada dependensi; A04/API2/A07: not found, tidak ada perubahan kredensial atau autentikasi; A05: not found, tidak ada SQL, input log baru, atau output HTML; A06/API6: not found, tidak ada alur bisnis baru; A08: not found pada perubahan data; A09: not found, log hanya konteks enqueue; A10: found, F1; API3: n/a, tidak ada schema atau DTO; API4: not found, tidak ada perubahan batas resource; API9: n/a, tidak ada route; API10: n/a, tidak ada konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Hasil tes, gate, dan security scan hanya diperiksa dari catatan pada plan dan file evidence; tidak diverifikasi ulang.

## Dispositions

- code F1 (medium) — **accepted.** `.catch(h)` now passes only when `h` resolves to function bodies that cannot throw or return a rejection (`callbackSafe`); `.catch()` with no callback is a violation. Test: "flags a .catch handler that throws, and a .catch with no handler" (RED before the fix).
- code F2 (low) — **accepted.** `.catch(h).finally(f)` passes when both callbacks are safe (`handledChain`). Test: "passes .catch(handler).finally(cleanup) …" (RED before). `.then(ok, fail)` stays unrecognized and is documented in `docs/conventions/check-conventions.md`.
- docs F1 (medium) — **accepted.** A returned value is now judged by type: a non-thenable value is safe; a thenable non-call (a promise variable) is not. Test: "flags an async callee that returns an unhandled promise variable" (RED before). A returned sync library call is safe ("passes a .catch handler that returns a sync library call").
- docs F2 (low) — **accepted.** The symptom line of the plan is split into four sentences.

Probe after the fix: R012 on the branch 0 error; with the two original queue files from `origin/main` restored in place, 16 error (then restored).

## Candidate lessons

- A rule that accepts `.catch(...)` by name trusts the handler. Check the callback too. Folded into the R012 lesson of this branch.
