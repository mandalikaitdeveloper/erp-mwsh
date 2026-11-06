# DESIGN review r8 (scope: fix-only) — Prodev New Launching

- Reviewed commit: 50a56576 (diff bbc95c4b..50a56576 -- docs/modules/prodev)
- Reviewer: Codex CLI (codex-cli 0.163.0), model `gpt-6.1-sol`, effort medium, `codex exec -s read-only`
- Author: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: APPROVED
Summary: [Certain] F1–F6 tertutup pada desain commit `50a565762ffc112fa6baec94c02b2ce26d04c933`. Tidak ditemukan masalah high atau medium dalam fix diff. Satu ketidaksesuaian dokumentasi berseverity low masih terbuka.

Fix check:
- F1: closed — `docs/modules/prodev/api.md:21` menetapkan lookup RM untuk `prodev:manage`, filter validitas, pencarian, dan pagination.
- F2: closed — `api.md:18–20` menetapkan pagination anggota dan pembacaan BOM per FG; BR15 menolak BOM melebihi 200 baris.
- F3: closed — `README.md:129,159` mempertahankan BOM tersimpan saat edit dan navigasi kembali; penggantian BOM memerlukan konfirmasi.
- F4: closed — `api.md:18` kembali mencantumkan permission, success, errors, dan status endpoint.
- F5: closed — `ui.md:55,107` menggunakan label “Hitung per ukuran”.
- F6: closed — `README.md:158` menetapkan nama FG dan hasil normalisasinya; contoh sesuai fungsi normalisasi dan resolver role.

Findings:
- id: F7
  severity: low
  rule: "-"
  path: docs/modules/prodev/api.md:19
  evidence: Diff mengganti `/reference-groups/:id` dengan `/reference-groups/:id/members` dan endpoint BOM terpisah. Namun `docs/modules/prodev/flow.md:34` masih memanggil `GET /prodev/reference-groups/:id`, yang tidak lagi tercantum dalam kontrak.
  fix: Perbarui sequence diagram dengan endpoint anggota, pembacaan BOM referensi, dan lookup RM yang berlaku.

Coverage: Seluruh diff 67 baris dibaca dalam satu potongan, maksimal 150 baris. Pemeriksaan mencakup kelima dokumen Prodev, disposisi r7, schema Recipe, resolver role, aturan UI, dan penulis BOM terkait.

- Idempotency: not found — diff tidak menambah efek mutasi; aturan transaksi dan version tetap berlaku.
- Race conditions: not found — BR19 mencakup lock FG sebelum pemeriksaan membership untuk Recipe write, delete, dan import.
- N+1: not found — diff tidak mewajibkan pemanggilan dalam loop; pola pengambilan BOM aktual belum tersedia.
- A01 Access control / API1 / API5 / API7: not found — endpoint lookup memakai `prodev:manage`; scope seluruh data; tenant tidak berlaku.
- A02 Misconfiguration / API8: not found — batas body create/edit tetap 512 KiB.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — tidak ada perubahan kriptografi.
- A05 Injection: n/a — tidak ada SQL atau rendering baru.
- A06 Insecure design / API6: not found — pengisian awal, edit, dan penggantian BOM dibedakan.
- A07 Authentication / API2: n/a — autentikasi tidak berubah.
- A08 Data integrity: not found — kepemilikan BOM tetap mencakup Recipe upsert/delete dan import worker; builder membuat FG baru.
- A09 Logging and alerting: not found — kewajiban activity log mutasi tetap tercantum.
- A10 Exceptional conditions: not found — BOM melebihi batas ditolak dengan jumlah baris; tidak dipotong.
- API3 Object properties: not found — aturan item tetap mengikuti kontrak shared.
- API4 Resource consumption: not found — pagination dan batas BOM menggantikan pembacaan grup tanpa batas.
- API9 Inventory: found — F7, diagram masih memakai endpoint lama.
- API10 Third-party APIs: n/a — tidak ada integrasi baru.

Limitations: Review terbatas pada fix diff; teks lain hanya diperiksa untuk konflik dan caller terkait. Implementasi belum diverifikasi. Tidak ada berkas diubah; tes dan gate tidak dijalankan.
## Dispositions (author)

- F7 (low) — accepted. The sequence diagram in `flow.md` names the member, reference BOM, and RM
  lookup endpoints of `api.md`.
