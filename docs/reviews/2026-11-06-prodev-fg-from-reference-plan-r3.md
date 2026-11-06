# Prodev FG from reference — PLAN review r3

Date: 2026-11-06
Stage: PLAN
Reviewed commit: 4e0a9ce7 (branch `feature/prodev-fg-from-reference`, base `7c809e71`)
Author: Claude Code (claude-opus-5-5)
Reviewer: Codex CLI 0.167.0, `gpt-6-luna`, effort high, `codex exec -s read-only` (user choice)
Previous rounds: [r1](2026-11-06-prodev-fg-from-reference-plan-r1.md), [r2](2026-11-06-prodev-fg-from-reference-plan-r2.md). The reviewer accepted the r2 rejection (ownership moves at the contract SHA).

## Reply (verbatim)

```text
Verdict: REVISE  
Summary: [Certain] Ownership berpindah setelah contract SHA sesuai aturan feature-plan. Verifikasi belum mencakup seluruh serangan AB19 atau kegagalan enqueue saat FG Prodev dihapus.

Findings:
- id: F1
  severity: medium
  rule: T11, AB19
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:35
  evidence: T6 memverifikasi penolakan saat edit menghapus FG adopsi. T2 hanya menyebut atribut seperti `status`, `is_others`, `size`, `name`, dan forecast params. Keduanya tidak memverifikasi serangan AB19 yang mengirim `fg_created` untuk mengklaim FG lama sebagai buatan Prodev; kasus itu dinyatakan eksplisit di `docs/modules/prodev/README.md:264`.
  fix: Tambahkan verifikasi bahwa request yang memalsukan `fg_created` ditolak dan FG tidak terhapus.
- id: F2
  severity: medium
  rule: BR27, J02, A10
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:35
  evidence: BR27 mencakup enqueue untuk FG yang dibuat **atau** di-soft-delete. T5 menguji queue gagal saat membuat FG, sedangkan T6 hanya memverifikasi enqueue delete setelah commit. T6 belum memverifikasi bahwa kegagalan enqueue delete tetap menghasilkan respons sukses dan mencatat error.
  fix: Tambahkan skenario queue gagal saat edit atau delete men-soft-delete FG; pastikan perubahan tersimpan, respons sukses, dan error tercatat.
- id: F3
  severity: low
  rule: feature-plan task rules
  path: docs/plans/2026-11-06-prodev-fg-from-reference.md:33
  evidence: Verifikasi T4 merujuk `N10`, tetapi bagian Notes hanya mendefinisikan N1–N7.
  fix: Definisikan N10 atau hapus rujukan tersebut.

Coverage: Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, flow §6, plan lengkap, lima dokumen Prodev, feature-plan skill, prompt-review, laporan r1/r2, fix diff, katalog backend/frontend, dan testing policy. Memeriksa BR1, BR17, BR23–BR27; AC1, AC2, AC22–AC32; AB1, AB15–AB19; task verification, dependency order, skill, ownership, handoff contract SHA, path yang disebut task, pemanggil slug/sheet queue, dan fixture Projection. Memeriksa idempotency S11, race D12–D14/T07, N+1 D09/T09, serta catatan N1–N7 terhadap E03, D09, D12–D14, J02, A02, A08, H06.

- Idempotency: not found; create FG dan adopsi bukan posting stok, uang, atau dokumen. Upsert Work Order yang sudah ada tidak berubah.
- Race conditions: not found; rencana mencakup unique-code race AB16, adoption/status race AB18, lock grup/FG, dan invariant DB.
- N+1: not found; slug batch N3/N4, query per halaman T4, serta assertion panggilan API FE T7 tercantum.
- A01 Access control / API1 / API5 / API7: not found; permission `prodev:manage`, tes 401/403, group eligibility, dan tidak ada URL dari pengguna tercakup.
- A02 Misconfiguration / API8: not found; body limit dan validasi ketat tercantum; tidak ada perubahan CORS, header, atau route debug.
- A03 Supply chain: n/a; tidak ada perubahan dependensi.
- A04 Cryptography: n/a; tidak ada perubahan autentikasi, rahasia, atau kriptografi.
- A05 Injection: not found; SQL lock memakai tagged query dan pencarian kode memakai input tervalidasi.
- A06 Insecure design / API6: found — F1; verifikasi belum menguji pemalsuan `fg_created` pada AB19.
- A07 Authentication / API2: not found; autentikasi tidak berubah dan tes akses endpoint tercantum.
- A08 Data integrity: found — F2; kegagalan enqueue untuk FG yang di-soft-delete belum diverifikasi.
- A09 Logging and alerting: not found; log aktivitas dan logging kegagalan enqueue direncanakan; alerting tidak berubah.
- A10 Exceptional conditions: found — F2; perilaku saat enqueue delete gagal belum diverifikasi.
- API3 Object properties: found — F1; verifikasi strict body tidak menyebut atribut `fg_created`.
- API4 Resource consumption: not found; batas 20 anggota, pagination, batas body, dan N+1 tercakup.
- API9 Inventory: not found; T11 memperbarui Postman.
- API10 Third-party APIs: n/a; tidak ada konsumsi API pihak ketiga baru.

Limitations: Saya tidak menjalankan tes, gate, atau Git sesuai instruksi. Karena Git tidak dijalankan, saya tidak dapat memastikan working tree identik dengan commit `4e0a9ce7`.```

## Dispositions

| Finding | Decision | Evidence and fix |
|---|---|---|
| F1 (medium) | accepted | AB19 (`README.md` abuse cases) also names a body that marks an FG as created by Prodev. T2 now checks that the strict body refuses `fg_created` on any member; T6 checks the route returns 422 and soft deletes nothing. |
| F2 (medium) | accepted | BR27 covers created and soft-deleted FG. T6 now checks that with the queue down an edit and a delete that soft delete FG return 200, keep the change, and log each enqueue error. |
| F3 (low) | accepted | `N10` came from the 2026-11-05 plan; T4 now cites D09. |
