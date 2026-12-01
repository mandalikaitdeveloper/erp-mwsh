# CODE review branch slice S1 r1 — forecast-model-switch-margin

- Reviewed commit: `4c9c11273` (diff `248b98294..4c9c11273`, slice S1)
- Reviewer: codex (Orca 1.4.283), model `gpt-6.1-sol`, effort `medium`; review worktree clean before and after

Verdict: APPROVED
Summary: [Certain] Review statis S1 pada commit 4c9c11273 tidak menemukan cacat integrasi baru atau temuan high/medium terbuka. Kontrak shared, pemetaan backend, payload frontend, snapshot, dan invalidasi riwayat setelah run sesuai.

Findings:
- Tidak ada temuan baru.

Coverage:
- SHA pertama cocok: 4c9c11273. Membaca diff S1 terhadap 248b98294 dan membuka seluruh sepuluh berkas target.
- Contract: packages/shared/src/forecast/rm/rm-model-history.schema.ts; forecast/settings/settings.schema.ts; forecast/settings/history.schema.ts; packages/shared/src/enums.ts.
- Backend: apps/api/src/modules/application/forecast/rm/rm-forecast.route.ts; rm/model-history/model-history.service.ts; forecast/settings/settings.service.ts. Pada service settings, pemeriksaan berfokus pada mapper, update global, dan snapshot yang disentuh.
- Frontend: apps/web/src/features/forecast/rm/rm.service.ts; forecast/settings/components/global-settings-panel.tsx; forecast/rm/components/model-history-dialog.tsx.
- Membaca AGENTS.md, CLAUDE.md, product-context, lima module docs, plan beserta Ledger, review per-track, dan disposisi security. Menerapkan katalog backend/frontend, H04/H06, FT02/FA02, serta aturan module-documentation pada seam S1.
- Endpoint cocok: route /:rm_slug/model-history memakai forecast:rm:read sebelum validate. Service web memanggil /forecast/rm/<encoded slug>/model-history melalui apiFetch. Controller mengembalikan sendSuccess 200.
- Model history memakai DTO shared pada kedua sisi. Backend mengubah seluruh Decimal menjadi number, mempertahankan null, dan memparse ResponseRmModelHistorySchema. updated_at memakai zDate; UI menerima angka dan model konkret.
- Tujuh reason enum cocok dengan Prisma dan label frontend. AUTO dan PERCENTAGE tidak diterima sebagai model keputusan.
- BR8/AC25: request margin opsional tanpa default. settings.service.ts:218 menghilangkan kolom dari update ketika field absen. Form selalu mengirim nilai, termasuk 0, melalui fallback tersimpan/default.
- H04/H06: mapper mengubah margin menjadi number dan menghapus model_decisions_since. Field response dan snapshot tetap opsional untuk kompatibilitas. Disposisi lama mengenai kolom settings tambahan tetap berlaku.
- AC26: snapshot sebelum/sesudah menyimpan auto_switch_margin numerik dalam transaksi update. SnapshotDiff membaca field yang sama dan menampilkan placeholder untuk snapshot lama.
- N5/BR10: modelHistory memakai key di bawah forecastRmKeys.all dan staleTime 30_000. Predicate invalidasi mencakup model-history; status completed memicu invalidasi dengan type all.
- Memeriksa komponen pemicu riwayat, kondisi Master RM/FG Forecast, izin forecast:rm:read, label, format angka/null, serta loading/empty/error/404.
- Membaca tes service frontend terkait path, encoding, jumlah satu request, dan parsing shared. Membaca bukti contract test dan Ledger sebagai laporan builder.

Coverage (owasp.md):
- Idempotency: n/a S11/T08/FS10; seam menambah GET dan field PUT konfigurasi, tanpa posting stok, uang, atau dokumen. Pengulangan PUT dengan nilai sama tidak menambah snapshot berbeda.
- Race conditions: not found pada perubahan seam; field absen tidak ditulis kembali dari hasil read. Update dan snapshot menggunakan transaksi yang sama. Konkurensi engine/chunk merupakan cakupan review track dan slice lain.
- N+1: not found; satu request web memuat riwayat RM. Backend memakai satu lookup RM dan satu query keputusan, lalu mapping tanpa IO. Gap helper statement-count T09 tetap tercatat.
- A01 Access control / API1 / API5 / API7: not found; izin route dan kontrol UI sama, unknown/deleted RM ditolak. Tenant n/a S09; tidak ada URL keluar baru.
- A02 Misconfiguration / API8: n/a; seam tidak mengubah CORS, header, cookie, atau konfigurasi keamanan.
- A03 Supply chain: n/a; sepuluh berkas target tidak mengubah dependensi.
- A04 Cryptography: n/a; seam tidak mengubah kredensial atau kriptografi.
- A05 Injection: not found; lookup memakai filter Prisma, sort tetap, dan UI merender teks React.
- A06 Insecure design / API6: not found pada seam; margin divalidasi shared, keputusan berasal dari server, dan permission terdokumentasi cocok route.
- A07 Authentication / API2: n/a perubahan mekanisme autentikasi; route tetap memakai middleware izin existing. Bukti 401/403 dibaca dari review track.
- A08 Data integrity: not found pada seam baru; perubahan margin dan snapshot transaksional. Dialog bersifat read-only; tidak ada mutasi keputusan baru dari client.
- A09 Logging and alerting: not found pada perubahan; controller settings mempertahankan logActivity setelah service berhasil. Alerting tidak berubah.
- A10 Exceptional conditions: not found pada seam; unknown/deleted RM menghasilkan NotFoundError, sedangkan dialog membedakan 404 dan kegagalan umum.
- API3 Object properties: tidak ada temuan baru; response history dipilih dan diparse. Margin bukan string Decimal; field internal baru disaring. Follow-up mapper settings lama tidak dibuka kembali.
- API4 Resource consumption: not found pada endpoint baru; take dibatasi 36 dengan urutan year/month unik dan stabil. Gap statement_timeout existing bukan perubahan seam.
- API9 Inventory: endpoint, metode, izin, dan status sesuai api.md serta consumer UI. Validasi Postman berasal dari Ledger.
- API10 Third-party APIs: n/a; seam tidak mengonsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes, gate, browser, EXPLAIN, atau query database sesuai instruksi. Hasil runtime dan migrasi berasal dari bukti builder, bukan verifikasi ulang. Persetujuan mencakup S1 pada commit ini; algoritme, write chunk, dan QA keseluruhan tetap mengikuti slice serta tahap masing-masing. Follow-up security lama tetap memiliki disposisi tercatat.

## Dispositions (orchestrator, 2026-11-30)

APPROVED, no findings.
