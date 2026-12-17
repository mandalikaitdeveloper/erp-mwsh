# Item S12a — CODE review be-gate r1

Reviewed SHA: 43b7c5526 (track feature/item-s12-release-be-gate) · Reviewer: codex exec -s read-only, gpt-6-luna · Diff: git diff 503f9e60d..43b7c5526 -- apps/, chunks of at most 140 lines · 3 slices

Attempt 1 at effort medium: all three slices BLOCKED (they read every chunk in one command and the output was cut; L557). Their replies are kept in the scratch folder and count as unread. Attempt 2 at effort high with one chunk file per command:

## Slice c1 (CLI, allow list, API client, export)

Verdict: REVISE  
Summary: [Certain] Dua celah dapat membuat hasil gate tidak akurat atau membuat perintah menggantung tanpa batas. Tes yang dibaca mencakup transaksi read-only, hasil per SKU, allow list, dan pemanggilan API palsu; tes tidak dijalankan.

Findings:
- id: F1
  severity: medium
  rule: S21
  path: apps/api/scripts/item-gate/index.ts:64
  evidence: Database dan API divalidasi terhadap allow list secara terpisah, tanpa mencocokkan keduanya dengan `--side`. Contohnya, `--side A` dengan API `localhost:3102` lolos, lalu hasil dari build staging diberi label sisi A. Membandingkan dua ekspor yang memakai port 3102 dapat menyembunyikan perbedaan build main.
  fix: Ikat sisi A ke database `flamboyan_s12_gate_a` dan port 3101, serta sisi B ke database `flamboyan_s12_gate_b` dan port 3102. Tolak kombinasi lain sebelum membuka koneksi.

- id: F2
  severity: medium
  rule: C04
  path: apps/api/scripts/item-gate/api-client.ts:34
  evidence: Panggilan `fetch` tidak memiliki timeout. Batas polling hanya berlaku setelah permintaan selesai; koneksi atau respons yang macet membuat ekspor menunggu tanpa batas.
  fix: Beri setiap permintaan sinyal timeout, lalu tambahkan kasus tes untuk permintaan yang melewati batas waktu.

Coverage: AGENTS.md (aturan backend dan testing); `.agents/skills/backend-dev-flow/references/rules.md`; checklist `backend-code-review` dan `backend-security-review`; plan T12–T14 dan N5; `flow.md` §4; README BR20, BR21, AC30, AC31, AB6; `data.md` §8; ADR 0031 Gate endpoints; bukti keamanan; kelima chunk `c1-part-aa` sampai `c1-part-ae`; tes allow-list, export-data, dan export-results. Idempotency: tidak ada celah yang teridentifikasi pada ekspor; forecast run ditangani endpoint yang ada. Race: endpoint run menolak run global yang sedang berjalan. N+1: ekspor memakai jumlah query tetap per grup dan permintaan per halaman.

Limitations: Tidak menjalankan tes sesuai instruksi. File compare dan potongan diff lain di luar slice c1 tidak ditinjau.

Disposition c1-F1: **accepted.** Bind side A to `flamboyan_s12_gate_a` and port 3101, side B to `flamboyan_s12_gate_b` and port 3102.
Disposition c1-F2: **accepted.** A timeout signal on every request, with a test.
Extra (from the unread attempt 1, c1): `readSkuMap` in `index.ts:43` may overwrite a repeated source code. Sent to the fix owner to verify against `parseMappingFile`; refuse duplicates if the parser does not.

## Slice c2 (compare, intended, report)

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan cacat pada perbandingan, pencocokan perbedaan yang disengaja, atau laporan GAP dalam slice c2. Pemeriksaan idempotensi, race condition, dan N+1 tidak menemukan skenario bermasalah pada kode yang ditinjau.

Findings:
- Tidak ada.

Coverage: AGENTS.md (Backend rules, Testing policy); backend-dev-flow rules; checklist backend-code-review dan backend-security-review; plan T12–T14 dan N5; flow.md §4; README (BR20, BR21, AC30, AC31, AB6); data.md §8; ADR 0031 item 6 dan Gate endpoints; security evidence; seluruh chunk diff c2-part-aa, c2-part-ab, c2-part-ac; `compare.ts`, `intended.ts`, `intended-s12.json`, `index.ts`, `export-data.ts`, `export-results.ts`, dan `compare.test.ts`.

Limitations: Tes tidak dijalankan sesuai instruksi. Saya tidak memeriksa perilaku runtime terhadap database atau API.

## Slice c3 (tests)

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan pada slice c3. Tes mencakup ekspor SQL read-only, perbedaan baris yang hilang di salah satu sisi, pembulatan hasil, dan pencocokan perbedaan yang dimaksud.

Findings:
- None

Coverage: AGENTS.md (Backend rules, Testing policy); rules.md; checklist backend-code-review dan backend-security-review; plan T12–T14 dan N5; flow.md §4; data.md §8; ADR 0031 item 6 dan Gate endpoints; berkas security evidence; seluruh chunk c3-part-aa sampai c3-part-ag; implementasi `compare.ts`, `intended.ts`, `export-data.ts`, dan `export-results.ts`. Idempotency: ekspor SQL bersifat read-only; penghitungan forecast memang dijalankan ulang. Race: transaksi Repeatable Read memberi satu snapshot ekspor; satu proses menunggu run sebelum membaca hasil. N+1: tujuh kueri data berjalan untuk grup tetap, tanpa kueri per baris.

Limitations: Tes tidak dijalankan sesuai instruksi. Saya tidak membaca slice lain atau menjalankan ulang security scan; status PASS pada evidence hanya dibaca, bukan diverifikasi ulang.

## Candidate lessons

- A CODE slice at Codex effort medium read all chunks in one command and stopped with a cut output (L557 repeats). Run CODE slices at effort high and say "one chunk file per command" in the spec.
