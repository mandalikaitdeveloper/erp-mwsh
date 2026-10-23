# CODE review r1 — branch slice A (feature/recommendation-approval)

Reviewer: Codex CLI `gpt-6.1-sol`, effort medium, `codex exec -s read-only`. Builder: Claude Code (claude-opus-5.5). Reviewed commit: `5dbe58c5` (base `5451bd3a`). Diff: `/tmp/recommendation-approval/review-5dbe58c5-A.diff` (20 files: product code, tests, plan, module docs). Slice B (workflow docs) is in `2026-10-23-recommendation-approval-design-r1.md`.

Verdict: REVISE
Summary: [Certain] Dua finding medium: target dialog bertahan saat konteks berubah, dan strip warna tidak mengikuti kolom pertama yang terlihat. Mapping `purchase_category` serta permission Review cocok dengan backend.

Findings:

- id: F1
  severity: medium
  rule: FS09; requirement context change
  path: apps/web/src/features/forecast/rm/components/index.tsx:355
  evidence: `reviewSlug` hanya menyimpan slug. Reset pada baris 118–124 tidak membersihkannya, sementara periode dialog mengikuti query terbaru. Skenario: buka Review Agustus, isi koreksi, lalu browser Back menuju Juli yang sudah cached. Row Juli menggantikan row Agustus. `CandidateWorkOrderPanel` tidak mereset input berdasarkan month/year (`candidate-work-order-panel.tsx:57–60`), sehingga input Agustus dapat tersimpan ke Juli. Pergantian halaman juga dapat menutup lalu membuka kembali dialog otomatis saat slug muncul lagi.
  fix: Ikat target Review pada periode dan `selectionKey`. Tutup serta bersihkan target ketika konteks berubah. Tambahkan tes navigasi antarperiode cached, pergantian halaman, dan refetch pada konteks yang sama.

  Disposition: accepted. `index.tsx` resets `reviewSlug` in the `selectionKey` effect with the other dialogs, so a period, page, filter, or sort change closes the dialog, and the same slug in a later context does not reopen it. A refetch in the same context keeps it open and shows the live row. Test first: `index.test.tsx` "closes the Work Order review dialog when the period scope changes, and keeps it closed after" (RED: dialog stayed open; GREEN).

- id: F2
  severity: medium
  rule: Plan N3
  path: apps/web/src/features/forecast/rm/components/recommendation-columns.tsx:206
  evidence: `firstColumnId = columns[0]?.id` memakai urutan definisi. DataTable mendukung reorder, hiding, dan pinning. Setelah MOQ dipindahkan sebelum Material, strip tetap pada Material. Pada TESTER, menyembunyikan `anchor_group` menghilangkan strip seluruhnya. Tes baris 140–151 hanya memakai urutan awal.
  fix: Tentukan kolom data pertama berdasarkan urutan sel yang benar-benar terlihat. Tambahkan kasus reorder, hiding kolom TESTER, dan pinning.

  Disposition: accepted. The strip now goes on the first visible cell other than `select`, from `cell.row.getVisibleCells()`, so it follows reorder, hiding, and pinning. Test first: `recommendation-columns.test.tsx` "the strip follows the first visible data column after reorder, hiding, and the select column" (RED; GREEN).

- id: F3
  severity: low
  rule: frontend-security-review §Report; owasp.md
  path: docs/reviews/2026-10-23-recommendation-approval-security.md:49
  evidence: Coverage hanya mencantumkan delapan kategori ringkas. Blok wajib tidak lengkap; antara lain exceptional conditions, logging, API3, API4, API9, dan API10 tidak mendapat disposition.
  fix: Isi seluruh baris blok `owasp.md`. Gunakan `n/a` beserta alasan untuk bagian di luar perubahan.

  Disposition: accepted. The security evidence now has every line of the `owasp.md` report block.

- id: F4
  severity: low
  rule: AGENTS.md Workflow §4
  path: docs/plans/2026-10-23-recommendation-approval.md:81
  evidence: `Execution mode: PENDING`, tetapi ledger mencatat T1–T5 sudah diimplementasikan. Rekaman plan belum menunjukkan mode pelaksanaan yang dipilih.
  fix: Catat mode aktual dan referensi keputusan pengguna.

  Disposition: accepted. `Execution mode: 1` with the session reference.

Coverage: Seluruh 20 file Slice A dibaca, termasuk seluruh tes, plan, design note, N1–N4, ledger, module docs, dan security evidence. Checklist backend/frontend, frontend-auth, frontend-security-review, testing policy, serta DS diperiksa.

Mapping supplier dibandingkan dengan `assertCandidateScope`: satu preferred supplier aktif, fragrance mendahului source, TESTER tidak mengganti purchase bucket, dan fallback menghasilkan null. List dan detail meneruskan field melalui `applyRmPlanning`. Permission ketiga kategori cocok dengan `requirePerm`; panel tetap memagari setiap aksi. `CorrectionBadge` tidak memiliki caller tersisa. ID `workorder` dan `recommendation_correction` tetap diterima ekspor; `work_order_review` tersaring dari laporan.

Coverage (owasp.md):

- Idempotency: not found pada perubahan; endpoint lama memakai version checks, replay umumnya 409. Tidak ada `idempotency_key` baru.
- Race conditions: not found pada perubahan backend; RM/WO lock dan version checks diperiksa. Risiko konteks frontend: F1.
- N+1: not found; mapping memakai batch query yang ada, tanpa request per row. Pemeriksaan manual; tidak mengukur jumlah statement.
- A01 Access control / API1 / API5 / API7: not found; category scope, route permissions, `<Can>`, route guard, dan sidebar diperiksa. Tenant n/a: S09.
- A02 Misconfiguration / API8: n/a; konfigurasi deployment, CORS, dan headers tidak berubah.
- A03 Supply chain: n/a; dependency tidak berubah.
- A04 Cryptography: n/a; secret dan cryptography tidak berubah.
- A05 Injection: not found; SQL tetap tagged, correction reason berupa React text.
- A06 Insecure design / API6: found F1; konteks aksi dapat berganti tanpa membuka Review baru.
- A07 Authentication / API2: n/a; mekanisme autentikasi tidak berubah.
- A08 Data integrity: found F1; input dapat terbawa antarperiode. Transaction, history, dan version checks backend diperiksa.
- A09 Logging and alerting: not found pada jalur aksi; controller lama memanggil `logActivity`. Alerting tidak berubah.
- A10 Exceptional conditions: not found pada perubahan; error panel dan penanganan 409 diperiksa.
- API3 Object properties: not found; field baru enum/null, backend memeriksa kategori dan status.
- API4 Resource consumption: not found pada perubahan; tidak ada query tambahan atau fetch per row.
- API9 Inventory: not found; endpoint baru tidak ditambahkan, route aktual dibandingkan dengan service.
- API10 Third-party APIs: n/a; tidak ada konsumsi API eksternal baru.

Limitations: Tanpa git, tes, gate, atau browser sesuai instruksi. Hasil pass merupakan evidence author, bukan verifikasi ulang. Tint pinned memiliki jalur penangkapan `backgroundColor`; hasil visual belum dibuktikan. Tes APPROVED langsung memasok state akhir, belum membuktikan transisi melalui refetch. Field `purchase_category` pada detail diperiksa statis, tanpa assertion integrasi khusus. `RTK.md` tidak tersedia. Slice B di luar review.

Author re-check after the fixes: `bun run --cwd apps/web test:ui src/test/forecast/rm` → 18 files, 113 pass; `bunx tsc --noEmit` in `apps/web` → exit 0; `check:conventions` → 0 error, 1 pre-existing warn (F003, settings); `check:arch` → 9 pass.
