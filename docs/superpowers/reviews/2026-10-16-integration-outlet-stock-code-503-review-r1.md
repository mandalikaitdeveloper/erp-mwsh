# Code review (fix #134) r1 — integration outlet stock

- Reviewed commit: `5ae0eb9c` (diff `d8ba9467..5ae0eb9c`)
- Reviewer CLI: `codex exec -s read-only` (codex-cli 0.163.0)
- Model: `gpt-6-luna`
- Builders: Claude Opus (Task 15), AGY (Task 16)

## Reviewer reply (verbatim)

Verdict: REVISE  
Ringkasan: Pemetaan P2028 pada endpoint stok dan header `Retry-After` sesuai spec. Namun, helper baru menganggap semua P2028 sebagai kegagalan memulai transaksi, padahal kode yang sama juga muncul saat transaksi gagal di tahap lain.

Findings:
- id: F1
  severity: medium
  path: apps/api/src/lib/prisma-errors.ts:42-45
  evidence: `isPrismaTransactionStartTimeout` mengembalikan `true` hanya berdasarkan `err.code === "P2028"`. P2028 juga digunakan untuk transaksi yang kedaluwarsa saat commit, sebagaimana ditunjukkan oleh `apps/api/src/test/purchase/po/candidates/candidates.service.test.ts:242-257`. Akibatnya, kegagalan transaksi stok pada tahap selain menunggu koneksi pool akan dipetakan menjadi 503 `INTEGRATION_BUSY` dengan `Retry-After: 1`, walaupun bukan kondisi pool penuh yang ditetapkan spec §13.
  fix: Batasi pemetaan pada metadata atau konteks yang membedakan timeout saat memulai transaksi dari timeout saat commit. Tambahkan kasus P2028 saat commit yang memastikan error tersebut tidak menjadi `INTEGRATION_BUSY`.

Coverage: Membaca instruksi repo yang diminta; spec penuh dan plan penuh, termasuk Addendum Task 15–16; seluruh 13 file dalam diff; kode pemetaan P2028, error handler dan test-nya, pemakaian `ServiceUnavailableError` yang ada, OpenAPI beserta JSON hasil generate, README, halaman dokumentasi FE dan test; aturan SOP backend/frontend, testing policy, writing standard, DESIGN; checklist skill backend/frontend code review, backend/frontend security review, backend/frontend type safety, dan RBAC.

Limitations: Tidak menjalankan test atau gate sesuai instruksi. Verifikasi browser halaman dokumentasi belum dilakukan; kredensial tidak tersedia menurut catatan yang diberikan.
## Disposition (coordinator, `receiving-code-review`)

- **F1 — accepted.** Evidence: P2028 for an expired interactive transaction carries `meta.operation: "commit"` (`apps/api/src/test/purchase/po/candidates/candidates.service.test.ts:242-257`). The pool-timeout P2028 from the probe has `meta: {}` and the message "Transaction API error: Unable to start a transaction in the given time.". Fix: `isPrismaTransactionStartTimeout` returns true only when code is P2028, `meta.operation` is absent, and the message contains "Unable to start a transaction". Add a test for the commit-expiry P2028 (not busy → stays 500 path). Dispatched to the Task 15 implementer.
