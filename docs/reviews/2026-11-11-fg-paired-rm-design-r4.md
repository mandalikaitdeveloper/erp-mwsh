# FG paired RM link — DESIGN review r4

- Reviewed commit: 2ef95b2e
- Reviewer: Codex CLI 0.167.0, gpt-6-luna, effort high, `codex exec -s read-only`
- Author: Claude Code (claude-opus-5-5)

## Reviewer reply

Verdict: REVISE

Summary: [Certain] Perbaikan r1–r3 sudah masuk, tetapi invariant pasangan belum mencakup satu jalur RM lain dan trigger tidak memeriksa pasangan lama. UI juga dapat menawarkan pembuatan RM saat barcode FG sudah dipakai.

Findings:
- id: F1
  severity: high
  rule: D14, D13
  path: docs/modules/inventory/fg/README.md:89
  evidence: P11 melarang RM pasangan menjadi `is_others`, tetapi P13 hanya mencantumkan pairing, edit FG/RM, dan import FG/RM. `rm.service.ts:258-276` juga mengubah `is_others` lewat aksi forecast eligibility: aksi itu mengunci RM dulu, lalu memperbarui banyak RM. Dengan trigger P14 yang mengambil share lock pada FG pasangan, skenario bulk update dan edit FG paralel dapat mengunci RM→FG berhadapan dengan FG→RM, lalu deadlock. P10 hanya menjelaskan pemetaan deadlock untuk pairing.
  fix: Tambahkan aksi forecast eligibility ke cakupan P13. Tetapkan lock order, hasil per baris atau seluruh batch, dan pemetaan deadlock untuk aksi tersebut; atau kecualikan RM pasangan dengan hasil yang jelas.
- id: F2
  severity: high
  rule: D13
  path: docs/modules/inventory/fg/data.md:35
  evidence: P11 berlaku untuk semua pasangan, termasuk pasangan builder dan RM di Trash (`README.md:87`). Namun trigger hanya memeriksa penulisan baru; data.md menyatakan pasangan lama yang melanggar P11 tetap tidak berubah. Dokumen hanya meminta menghitung pasangan produksi sebelum deploy, tanpa keputusan jika hitungan tidak nol. Skenario: satu pasangan produksi berbeda unit tetap dipakai QC handover 1:1 setelah deploy.
  fix: Tetapkan prasyarat rollout dan langkah untuk memperbaiki setiap pasangan lama yang melanggar P11 sebelum aturan dinyatakan berlaku.
- id: F3
  severity: medium
  rule: -
  path: docs/modules/inventory/fg/ui.md:72
  evidence: UI menampilkan **Buat RM dari FG** saat tidak ada “RM proposal”. Namun proposal hanya untuk RM yang memenuhi syarat (`ui.md:70–71`), sedangkan P5 menolak pembuatan jika barcode FG sudah dipakai RM live atau di Trash (`README.md:81`). Skenario: RM dengan barcode yang sama sudah berpasangan, di Trash, atau `is_others`; proposal tidak muncul, tombol buat tetap muncul, lalu API menolak. Tanpa `inventory:rm:read`, respons juga tidak memberi identitas RM (`api.md:54`).
  fix: Bedakan “tidak ada RM dengan barcode ini” dari “RM ada tetapi tidak memenuhi syarat”. Jangan tawarkan pembuatan saat barcode sudah dipakai; tetapkan pesan dan pilihan yang tersedia untuk tiap keadaan.

Coverage: Membaca AGENTS.md, CLAUDE.md, product context, diff r4, kelima dokumen FG, review r1–r3 dan disposisinya, anchor-group BR8, DESIGN.md, katalog aturan backend/frontend, checklist backend-code-review, backend-security-review, backend-auth, frontend-code-review, frontend-security-review, frontend-auth, serta seluruh baris OWASP. Meninjau bagian relevan schema Prisma, FG builder, RM write helper, Prodev helper, recipe service, FG/RM service dan route, shared schemas, Edit FG, RM picker, serta FG/RM import dan bulk upsert. Memeriksa klaim codebase findings, SOP decisions, keputusan pengguna, acceptance criteria, idempotency, race, N+1, dan caller yang terdampak.

### Coverage (owasp.md)
- Idempotency: n/a — pairing mengubah master data, bukan stok, uang, atau dokumen; replay dan race pairing tercakup di AB12–AB13.
- Race conditions: found — F1; aksi bulk `is_others` tidak tercakup P13 dan dapat mengambil lock RM→FG berhadapan dengan FG→RM.
- N+1: not found — endpoint bekerja pada satu FG; RM picker memakai daftar berpaginasi dan batas `take`.
- A01 Access control / API1 / API5 / API7: not found — permission route dan gate UI disebutkan; tidak ada scope tenant atau URL dari pengguna. Tenant n/a sesuai S09.
- A02 Misconfiguration / API8: n/a — tidak ada konfigurasi, CORS, atau security headers yang ditargetkan.
- A03 Supply chain: n/a — tidak ada dependency baru.
- A04 Cryptography: n/a — tidak ada perubahan token, secret, atau kriptografi.
- A05 Injection: not found — skema request ketat; filter barcode tepat, dan desain mensyaratkan sanitasi karakter kontrol pada activity log.
- A06 Insecure design / API6: found — F1–F3; jalur bulk dapat mengganggu lock invariant, pasangan lama bisa tetap tidak valid, dan UI dapat menawarkan create yang pasti ditolak.
- A07 Authentication / API2: not found — desain memakai autentikasi aplikasi; login dan refresh tidak berubah.
- A08 Data integrity: found — F1–F2; aksi bulk dan data pasangan lama belum ditangani agar konsisten dengan P11.
- A09 Logging and alerting: not found — desain meminta activity log dan sanitasi karakter kontrol; tidak menetapkan perubahan alerting.
- A10 Exceptional conditions: found — F1; pemetaan deadlock untuk aksi bulk terdampak trigger belum ditentukan.
- API3 Object properties: not found — detail RM pada `RM_BARCODE_TAKEN` dibatasi untuk pemegang `inventory:rm:read`.
- API4 Resource consumption: not found — daftar RM berpaginasi dengan batas `take`; pairing dibatasi satu FG.
- API9 Inventory: n/a — tidak ada route publik atau integration route baru.
- API10 Third-party APIs: n/a — sinkronisasi Sheets memakai jalur yang ada; tidak ada konsumsi API baru.

Limitations: Tidak memeriksa keadaan database produksi, sehingga jumlah pasangan lama yang melanggar P11 belum diketahui. Tidak menjalankan tes, gate, atau git sesuai instruksi.
## Dispositions

- F1 (high): accepted. Verified `rm.service.ts:258-276` sets `is_others` in bulk after an RM-first lock. Also checked the other writers: Prodev inserts FG with a unit and no pair (`projection.service.ts:326`); no other FG update writes `unit_id`. P13 now covers the RM Others bulk action: it keeps its RM lock and refuses the whole batch with 422 when it would set Others on a paired RM, and never locks the FG. P14: the trigger takes the FG share lock only for a unit change. AB21 and the api.md row added.
- F2 (high): accepted. P15: the migration counts the pairs that break P11 and raises, so it applies nothing until they are fixed; the edit dialogs can fix them because a save that makes the pair consistent passes P12 and P14. AB22 (migration test) and data.md updated.
- F3 (medium): accepted. ui.md now has three states from the exact barcode query (no RM, eligible RM, ineligible RM with a reason); **Buat RM dari FG** shows only when no RM has the barcode, or without `inventory:rm:read`. The exact `barcode` filter also returns an RM in Trash (api.md). AC16 added.
