# CODE review be r3 — po-number-format

- Reviewed commit: `c79393bfa` (delta `8d13d19c2..c79393bfa`)
- Stage: CODE, track `be`, round 3 of cap 5; earlier: `2026-12-02-po-number-format-code-be-r1-{a,b,c}.md`, `-code-be-r2.md`
- Reviewer: Codex CLI through Orca 1.4.286 (`worker-start --agent codex --model gpt-6.2-sol --effort high`, detached review worktree `po-number-format-review-be`), fallback code reviewer (user, 2026-12-02); the be builder is Claude. The reviewer answered in Indonesian (AGENTS.md language rule)
- Orchestrator: Claude Code `claude-opus-5-5`
- Orca: run `run_58e7ed838c7f`, task `task_9cd033a3e28a`, dispatch `ctx_1c6cc2fc6e09`, message `msg_3678077331c4`
- Delta files: `apps/api/src/modules/application/purchase/po/amend/amend.service.ts`, `apps/api/src/test/purchase/po/amend/amend.number.test.ts`, `apps/api/src/test/purchase/po/po.number-locks.test.ts`

## Reviewer reply (verbatim)

```text
Verdict: APPROVED
Summary: [Certain] Delta `8d13d19c2..c79393bfa` menutup dua temuan yang diterima pada ronde 2. Pemeriksaan statis tidak menemukan cacat baru pada delta.

Findings:
Tidak ada.

Round 2 check:
- R2B-1 — fixed. `setUTCHours` mempertahankan hari UTC `0099-12-31` dari `0100-01-01T00:00:00+01:00`. Amend menolaknya sebelum penulisan dengan 422 “Tanggal tidak valid” pada field terkait. Regresi mencakup `po_date` dan `expected_delivery_date`.
- R2B-2 — rejected. Disposisi mencatat bahwa hanya skrip reset operator yang menghapus baris sequence. Sesuai ADR 0015 dan N9, 409 generik mempertahankan status kirim ulang yang belum pasti.
- R2B-3 — fixed. Tes BB-2 menunggu transaksi Prisma di dalam `finally` setelah melepas lock. Rejection saat menutup koneksi tetap ditangani sebelum penantian itu.

Verify after merge: Jalankan typecheck dan tes logika PO di `apps/web` setelah T16. Periksa pesan 422 pada kedua field saat kirim pertama. Cocokkan perilaku kirim ulang amend, approve, dan submit dengan N9, termasuk 422 generik yang mempertahankan status belum pasti.

Coverage: Tiga file delta (`amend.service.ts`, `amend.number.test.ts`, `po.number-locks.test.ts`), disposisi ronde 2, keputusan ledger, BR9–BR15, AB8, flow amend, serta T7/T8/N3/N4/N9.
- Idempotency — tidak ada temuan (S11/T08). Permintaan dengan key dan payload yang sama tetap membaca respons tersimpan sebelum validasi tanggal. Permintaan baru bertanggal UTC yang ditolak berhenti sebelum penyimpanan replay.
- Race conditions — tidak ada temuan (D12–D14/T07). Dua amend pada PO yang sama tetap diserialkan oleh lock PO, dan urutan lock sequence serta guard registry tetap berlaku. Tes BB-2 kini menunggu transaksi sebelum cleanup.
- N+1 — tidak ada temuan (D09). Kedua validasi tanggal berjalan di memori. Jumlah kueri tambahan tetap nol untuk satu maupun banyak item.
- A01 / API1 / API5 / API7 — tidak ada temuan pada urutan cek izin dan scope replay. SSRF dan isolasi tenant tidak berlaku karena delta tanpa URL dan ERP tanpa tenant.
- A02 / API8 — tidak berlaku. Delta tanpa konfigurasi server, middleware, atau deployment.
- A03 — tidak berlaku. Delta tanpa perubahan dependensi.
- A04 — tidak berlaku. Delta tanpa perubahan kriptografi atau penyimpanan rahasia.
- A05 — tidak ada temuan. Delta tanpa SQL baru di service dan pesan penolakan memakai teks tetap.
- A06 / API6 — tidak ada temuan. Server tetap menentukan nomor, termasuk pada skenario AB8.
- A07 / API2 — tidak berlaku. Delta tanpa perubahan autentikasi.
- A08 — tidak ada temuan. Penolakan tanggal mendahului mutasi PO, sequence, audit, dan replay.
- A09 — tidak ada temuan. Pencatatan amend berhasil tetap di dalam transaksi dan replay tidak mengulang log.
- A10 — tidak ada temuan. Input yang ditinjau menghasilkan `ValidationError` 422. Tes menunggu penyelesaian transaksi saat cleanup.
- API3 — tidak ada temuan. Validasi rute tetap memakai kontrak bersama dan nomor tetap dibangun di server.
- API4 — tidak ada temuan. Validasi tanggal tidak menambah I/O atau pekerjaan per item.
- API9 — tidak berlaku. Delta tanpa perubahan rute.
- API10 — tidak berlaku. Delta tanpa perubahan panggilan pihak ketiga.

Limitations: Review baca-saja dan terbatas pada delta. Hasil runtime berasal dari ledger builder dan koordinator. Tes, gate, dan perilaku `apps/web` tidak dijalankan dalam ronde ini.
```

## Dispositions (orchestrator, `claude:claude-opus-5-5`)

Verdict APPROVED with no finding. The be track CODE review loop ends at round 3. The "verify after merge" items go to the whole-branch review (O7) and T16.
