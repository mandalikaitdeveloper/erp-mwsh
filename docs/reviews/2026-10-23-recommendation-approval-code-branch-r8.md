# CODE review r8 — Status WO transport and race tests (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`, new session. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `0cc0ebbe` (round 7: `c6eec1b1`). Round 8 runs past the cap of 3 by user decision. Diff: `/tmp/recommendation-approval/review-0cc0ebbe-fix.diff`.

Verdict: REVISE
Summary: [Certain] F1 dan F2 closed secara statis pada `0cc0ebbe`. F3 open: race sudah menguji jalur produksi, tetapi cleanup lock tidak aman saat gagal. Satu finding low tambahan pada assertion service.

Findings:
- id: F3
  severity: medium
  rule: T07, G06
  path: apps/api/src/test/purchase/po/candidates/buckets.routes.test.ts:642
  evidence: Kedua race memanggil `held.release()` hanya setelah `waitUntil` berhasil, pada baris 643 dan 659. Jika polling melempar `"race setup timed out"`, release dan await `correction` terlewati. Holder baris 620–625 masih menunggu `released`, dengan timeout transaksi 20 detik. Cleanup `clean()` menghapus WO/RM yang terkunci, sehingga dapat ikut tertahan. Jika `inside(tx)` gagal, `taken()` tidak terpanggil dan `lockTaken` tidak menerima rejection.
  fix: Gunakan `try/finally` untuk selalu melepas holder dan menunggu settlement request sebelum cleanup fixture. Teruskan kegagalan holder ke promise kesiapan lock.

- id: F4
  severity: low
  rule: FQ07
  path: apps/web/src/test/forecast/rm/rm.service.test.ts:225
  evidence: Tes baru hanya memeriksa panggilan terakhir memakai `toHaveBeenLastCalledWith` dan `objectContaining`. Panggilan tambahan atau parameter tak diharapkan tetap lolos. Reset hanya memeriksa satu field pada baris 228.
  fix: Assert seluruh `apiFetchMock.mock.calls`, termasuk empat nilai filter dan reset, dengan parameter lengkap.

Coverage:
- Membaca rekaman r7, seluruh fix diff, tujuh file yang disentuh, dan konteks terkait dari diff r7.
- **F1 closed:** `rm.service.ts:45–68` memvalidasi lalu meneruskan `work_order_review` ke GET `/forecast/rm`. Reset menghasilkan `undefined`.
- **F2 closed:** CSV dan PDF memakai builder yang sama, `use.planning-report.ts:9–23`. Field dipertahankan oleh kontrak `rm-forecast.schema.ts:286`.
- CSV: builder → `rm.service.ts:227–228` → POST `/report/csv` → controller → `reportCsv()` → `reportRows()`.
- PDF: builder → `rm.service.ts:230–231` → POST `/report/print` → controller → `reportRows()` → renderer cetak.
- Kedua jalur mencapai `rm-forecast.service.ts:517–521`. `applyRecommendationSettings`, pada `internal/rm-recommendation-settings.shared.ts:22–25`, mempertahankan field melalui `...query`.
- **ALL:** `selected` kosong; `getForecastRm()` meneruskan filter ke `fetchRmPlanningScope()`. SQL menerapkan predicate sebelum count dan pengambilan baris.
- **SELECTED:** `selected_ids` diteruskan sebagai `report.selected`. SQL menggabungkan slug pilihan dan filter status.
- **SELECTED di luar filter:** count lebih kecil daripada jumlah pilihan. `internal/rm-planning.scope.shared.ts:210–214` melempar `ConflictError("Pilihan data berubah. Refresh dan pilih ulang.")`. Kedua format berhenti sebelum rendering.
- **F3 sebagian terpenuhi:** kedua koreksi melalui `app.request()` produksi. Approval/create lawan memakai transaksi Prisma nyata dengan RM lock. Polling memeriksa waiter PostgreSQL nyata. Assertion memeriksa correction/history atau quantity/DRAFT dalam DB.
- Cleanup month 9 tersedia pada baris 664–666. Hook global juga membersihkan WO, RM, correction, dan history. Jalur sukses bersih; jalur gagal bermasalah sesuai F3.
- Tidak menemukan masalah produksi baru pada transport filter, validasi kontrak, atau SQL dalam scope fix.

Limitations: Tidak menjalankan git, tes, gate, browser, atau menulis file. PASS dan mutation check berasal dari author. Binding commit mengikuti diff yang diberikan. `RTK.md` tidak ditemukan.
  Disposition F3: accepted. `raceBehindRmLock` replaces `holdRmLock`: it starts the call itself, waits for a real lock waiter, and in `finally` always releases the holder and waits for the call to settle, so a failed setup leaks no lock. A failure inside the holder rejects the lock-ready promise. The month 9 race cleans its rows in `finally`. Mutation check (L009), run alone on the test slot: with the RM row lock and the Work Order `FOR UPDATE` removed, the approval race failed and the other 31 tests passed; source restored, `git diff` empty for `apps/api/src/modules`, 0 lock waiters left.

  Disposition F4: accepted. `rm.service.test.ts` asserts every `apiFetch` call with the full parameter set for the four values and the reset.

Incident: a first mutation run overlapped the background full API suite on the same test slot and both reported false failures (setup unique constraint). Lesson L031. The full suite was rerun alone.

Author re-check: candidate routes 32 pass (alone); web `rm.service.test.ts` 20 pass.
