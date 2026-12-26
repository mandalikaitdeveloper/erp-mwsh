# CODE review r3 — Recommendation approval, track be-approve

- Reviewed commit: 47d99499c0 (delta a72dc85945..47d99499c0, apps and packages)
- Reviewer: Codex CLI, model gpt-6.2-sol, effort high, `codex exec -s read-only`, 1 slice, delta-only
- Codex account: `CODEX_HOME=~/.codex` (promax), as the user chose (L658)
- Author: Claude Code (claude-sonnet-5-5), Orca worker ctx_38a8ccbbd55b
- Verdict: APPROVED (0 high, 0 medium, 5 low)
- Round: 3
- Review checkout: detached scratch checkout at 47d99499c0; `git status --short` empty before and after

## Slice R3

Verdict: APPROVED
Summary: [Certain] Delta memperbaiki prioritas `SUPPLIER_CHANGED` terhadap `RATE_MISSING` dan menolak alasan hapus yang hanya berisi karakter kontrol Unicode. Tidak ada temuan high atau medium. Temuan low mencakup ketepatan tes, pembacaan ulang pada replace yang ditolak, dan duplikasi sanitasi.

Findings:
- id: R3-F1
  severity: low
  rule: N9
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-guard.routes.test.ts:235
  evidence: Setelah membuang string, tes masih mencari nama guard di seluruh argumen. `route.post('/y', (c) => c.json({ requireApprovalReleased: false }))` lolos meski guard tidak dipasang.
  fix: Periksa bahwa salah satu argumen middleware pada tingkat terluar adalah identifier `requireApprovalReleased`. Tambahkan kasus negatif untuk penyebutan nama di dalam handler.
- id: R3-F2
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.fixtures.ts:160
  evidence: `start()` dipanggil sebelum `try`, dan `Promise.allSettled` baru dipasang setelah polling. Jika `start()` melempar sinkron, lock tertahan sampai timeout. Jika promise ditolak sebelum polling selesai, runner dapat melihat penolakan yang belum ditangani.
  fix: Bungkus `start()` dalam promise dan pasang `Promise.allSettled` sebelum polling. Pertahankan pelepasan lock di `finally`.
- id: R3-F3
  severity: low
  rule: T07
  path: apps/api/src/test/purchase/po/recommendation-approval/recommendation-approval.approve.r1.test.ts:114
  evidence: Cleanup baris 31 hanya menghapus snapshot tanpa referensi. Jika ada snapshot valid yang masih dirujuk WO atau PO, tes ini dapat lulus dengan implementasi lama karena `RATE_MISSING` tidak terpicu.
  fix: Tegaskan bahwa `findApprovalRateSnapshot` mengembalikan `null` sebelum menjalankan skenario pergantian supplier.
- id: R3-F4
  severity: low
  rule: "-"
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1727
  evidence: Jika WO legacy dengan kuantitas 100 sudah teralokasi 100 dan BR28 lolos, `resolveUnitFlows` menghitung penutupan pada baris 1722. `assertLegacyUnitsOpen` mengulang agregasi sebelum mengembalikan `RECOMMENDATION_LEGACY_CLOSED`.
  fix: Gunakan hasil `resolveUnitFlows` untuk kedua pemeriksaan dan pertahankan urutan `FLOW_UNIT`, BR28, lalu `LEGACY_CLOSED`.
- id: R3-F5
  severity: low
  rule: "-"
  path: packages/shared/src/purchase/po/po.schema.ts:284
  evidence: Skema dan `recommendation-approval.label.shared.ts:17` mendefinisikan regex Unicode yang sama. Perubahan pada salah satunya dapat membuat validasi dan sanitasi log berbeda.
  fix: Gunakan satu fungsi sanitasi dari `@erp/shared` pada kedua pemanggil.

Round 1 status:
- A1-R2-F1 — fixed. `recommendation-approval.classify.shared.ts:289` membandingkan supplier sebelum menghitung sisa dan memeriksa kurs.
- A1-R2-F2 — fixed. `recommendation-approval.fixtures.ts:163–169` melepas lock di `finally` dan menunggu kedua transaksi saat polling gagal.
- A2-R2-F1 — fixed. `recommendation-approval.approve.r1.test.ts:114–142` menambahkan skenario A ke B dalam USD dan memeriksa 409 pada request satu unit.
- A2-R2-F2 — partly fixed. `recommendation-guard.routes.test.ts:259–260` mencakup nama guard di path, tetapi pemeriksaan masih menerima penyebutan nama di dalam handler.
- A3-R2-F1 — fixed. `po.schema.ts:283–286` dan `recommendation-approval.label.shared.ts:17` membuang `\p{Cc}`, U+2028, dan U+2029. Tes delete mencakup alasan U+0085 dan sanitasi label.
- A3-R2-F2 — fixed. `amend.recommendation.test.ts:174` memakai `whileHeld`, yang memfilter lock menurut PID pemegangnya dan melepas lock di `finally`.
- A3-R2-F3 — partly fixed. Replace yang lolos menjalankan satu agregasi. Replace yang ditolak karena legacy selesai masih mengulang agregasi.

Coverage: Seluruh 15 file dalam delta `a72dc85945..47d99499c0`, ketujuh temuan putaran 2, dan konteks terkait untuk klasifikasi approve, lock amend, replace, serta validasi dan audit delete.

Limitations: Review statis tanpa perubahan file, tes, atau gate. Perintah awal `bun run team:whoami` memanggil Git secara tidak langsung dan gagal membaca `origin/staging`. SHA diperiksa berdasarkan delta yang diberikan.

## Dispositions (orchestrator, ARC)

APPROVED. Per the user decision of 2026-12-25 ("Lewati ronde low-only"), the lows are fixed without another per-track round; the whole-branch CODE review (O7) covers the head.

- R3-F1 to R3-F5 (low): accepted as their fix lines say. For R3-F5 keep one Unicode control regex and import it in both places.
