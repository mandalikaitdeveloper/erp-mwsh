# CODE review r1 — Recommendation approval, basis fix 1 (N19)

- Reviewed commit: 2c8c29a84a (diff 635ad3cbfe...2c8c29a84a)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5)
- Verdict: APPROVED (5 low)
- Round: 1
- Review checkout: detached scratch checkout at 2c8c29a84a; `git status --short` empty before and after

## Slice S

Verdict: APPROVED
Summary: [Certain] Keempat fungsi memeriksa izin, memeriksa status rilis, lalu mengambil lock dan mengklasifikasikan unit. Untuk operasi tulis pada unit legacy sebelum rilis, 503 `RECOMMENDATION_NOT_RELEASED` selaras dengan BR20, A20, dan acuan cutover. Jalur baca sign-off tetap terbuka.

Findings:
- id: BF1-R1-F1
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/po.allocation-gate.test.ts:165
  evidence: Tes balapan lama memanggil `approverRevoke` tanpa `useApprovalRelease()`. Panggilan menerima 503 sebelum mengambil lock, sehingga `waitForLockWaiters(1)` kehabisan waktu pada database tes prarilis.
  fix: Pasang `useApprovalRelease()` pada blok tes balapan tersebut. Pertahankan asersi lock dan hasil revoke.
- id: BF1-R1-F2
  severity: low
  rule: S05, T02
  path: apps/api/src/test/forecast/sign-off/sign-off.release-guard.test.ts:82
  evidence: Token `FINALIZE` ditolak oleh `requireAnyPerm` di route. Kedua asersi 403 tetap lulus jika guard rilis keliru dipindah ke atas `assertApproverKey`.
  fix: Uji kedua endpoint FP_LOCAL dengan token yang hanya memiliki izin candidate-approve kategori IMPORT.
- id: BF1-R1-F3
  severity: low
  rule: T02, S02
  path: apps/api/src/test/forecast/sign-off/sign-off.release-guard.test.ts:69
  evidence: Keempat kasus 503 membandingkan baris sign-off sebelum dan sesudah permintaan. Asersi tersebut tidak mendeteksi penulisan log aktivitas pada permintaan yang ditolak.
  fix: Bandingkan juga baris log aktivitas untuk aktor tes sebelum dan sesudah setiap permintaan 503.
- id: BF1-R1-F4
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/forecast/internal/sign-off/sign-off.approver.shared.ts:51
  evidence: Komentar urutan penolakan masih berpindah langsung dari 403 ke guard penutupan legacy. Baris 64 kini dapat mengembalikan 503 sebelum lock.
  fix: Cantumkan 503 di antara pemeriksaan izin dan pengambilan lock.
- id: BF1-R1-F5
  severity: low
  rule: AGENTS.md, Coding guidelines 6
  path: apps/api/src/test/prodev/sign-off/sign-off.routes.test.ts:45
  evidence: Diff mengubah `const base = (` menjadi `const base =(`. Perubahan spasi ini tidak terkait dengan fixture rilis.
  fix: Pulihkan spasi setelah `=`.

Coverage: Diff `635ad3cbfe...2c8c29a84a`, L1-R2-F1, N9 dan N19, kontrak cutover, 12 route tulis RM, Discontinue, dan Prodev, serta jalur baca sign-off. Asersi di 13 berkas tes lama tetap utuh. Tes baru memeriksa kode 503 dan baris sign-off pada keempat operasi, keberhasilan setelah rilis, dan GET 200 sebelum rilis. Bukti keamanan penulis mencatat PASS.

Limitations: Tinjauan statis berdasarkan diff dan bukti penulis. Tes, gate, dan verifikasi SHA lewat Git tidak dijalankan. Tes balapan alokasi PO di BF1-R1-F1 berada di luar cakupan eksekusi yang dicatat penulis.

## Dispositions (orchestrator, ARC)

Decision "Lewati ronde low-only" (2026-12-25) applies: the lows are fixed without another round.
BF1-R1-F1 is a test that now times out on a database before the release, so it is fixed first and its file runs green before the merge.
BF1-R1-F2 to F5: accepted as their fix lines say.
