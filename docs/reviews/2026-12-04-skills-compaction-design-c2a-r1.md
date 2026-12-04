# DESIGN review c2a, round 1

Reviewed commit: 9826d9023678392a87af502f8c237de577b16a38 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5 with forks

Slice files:

- .agents/skills/backend-endpoint/SKILL.md
- .agents/skills/backend-jobs/SKILL.md
- .agents/skills/backend-jobs/references/module-jobs.md
- .agents/skills/backend-jobs/references/outbox.md
- .agents/skills/backend-jobs/references/schedules.md
- .agents/skills/backend-jobs/references/setup.md

## Reviewer reply

Verdict: REVISE
Summary: [Certain] Pengujian S01 dan aturan retensi D11 tetap tercakup. J02 kehilangan panduan penanganan kegagalan enqueue, dan J08 kehilangan direktif Redis `appendonly yes`.

Findings:

- id: F1
  severity: medium
  rule: J08
  path: .agents/skills/backend-jobs/references/setup.md:12
  evidence: Blok konfigurasi lama menetapkan `appendonly yes`. Teks pengganti menyebut AOF dan `appendfsync everysec`, tetapi J08 juga tidak mencantumkan direktif itu. `maxmemory-policy noeviction` masih tertulis di kedua file. Daftar pengguna Redis bersama di J08 juga kehilangan Redis locks.
  fix: Pindahkan ketiga direktif produksi ke J08. Tambahkan Redis locks ke daftar pengguna Redis bersama. Sisakan pointer J08 di `setup.md`.

- id: F2
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:29
  evidence: `outbox.md` lama meminta keputusan pengguna saat job harus dijamin berjalan dan alur tidak punya layar pemulihan. Tabel pengganti menyebut dua opsi. Daftar di baris 43–49 memberi tiga opsi, termasuk best effort dengan layar pemulihan. Daftar itu juga menghilangkan langkah sweeper memproses baris `PENDING_SYNC` yang dibacanya.
  fix: Tulis kondisi keputusan dan opsi lengkap di satu tempat. Nyatakan bahwa best effort memerlukan persetujuan pengguna atas jalur pemulihan. Sebutkan bahwa sweeper memproses baris `PENDING_SYNC`.

- id: F3
  severity: medium
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:27
  evidence: `outbox.md` lama menyatakan bahwa kegagalan enqueue langsung menggagalkan request, sehingga pengguna dapat mencoba lagi. J02 hanya menyuruh enqueue langsung. `activity-log.controller.ts:38` masih menunggu enqueue, dan baris 45–47 meneruskan error setelah melepas lock. J02 juga kehilangan penjelasan bahwa crash setelah commit dapat meninggalkan job tanpa catatan bahwa job itu diperlukan.
  fix: Pulihkan aturan kegagalan request dan alasan pengguna dapat mencoba lagi. Tambahkan kembali penjelasan tentang catatan yang hilang pada celah antara commit dan enqueue.

- id: F4
  severity: low
  rule: J02
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:33
  evidence: Pengantar contoh memberi kesan bahwa contoh supplier dan akhir import worker memakai `runBestEffort`. `suppliers/sheet/sheet.queue.ts:17` memakai `try/catch` langsung. `supplier-import.worker.ts:137` memanggil `enqueueSupplierSheetResyncAll().catch(...)`. Contoh yang memakai `runBestEffort` ada di `apps/api/src/queues/fg-sheet.queue.ts:22`.
  fix: Atribusikan `runBestEffort` ke contoh FG. Jelaskan pemanggilan resync-all di akhir import worker dalam kalimat terpisah.

- id: F5
  severity: low
  rule: "-"
  path: .agents/skills/backend-dev-flow/references/rules/jobs.md:44
  evidence: Kalimat pertama opsi outbox melampaui batas 20 kata untuk prosedur. Kalimat itu memuat empat tindakan berurutan, yaitu menyisipkan baris, membaca, enqueue, dan menandai sudah dikirim.
  fix: Tulis satu tindakan per kalimat. Pertahankan transaksi yang sama, `FOR UPDATE SKIP LOCKED`, dan `jobId` dari ID outbox.

- id: F6
  severity: low
  rule: T02, J05, J07
  path: .agents/skills/backend-endpoint/SKILL.md:90
  evidence: Pointer pengganti menyebut T02 tanpa nama file pemilik. Pola yang sama muncul untuk J05 di `backend-jobs/references/module-jobs.md:49` dan J07 di `backend-jobs/references/setup.md:38`. Ketiganya dapat ditelusuri, tetapi Design butir 1 meminta file dan bagian pada pointer pengganti.
  fix: Cantumkan `rules/testing.md` → T02 dan `rules/jobs.md` → J05 atau J07 dengan path relatif dari masing-masing file.

Coverage: Seluruh 180 baris diff c2a dan keenam file slice, termasuk `outbox.md` yang dihapus. Plan mini bagian Brief, Design, Decisions, dan Ledger serta audit §B C1–C30. Pemeriksaan silang mencakup Writing standard dan aturan backend di `AGENTS.md`, flow §§2.0–2.1 dan §6.4, S01, T02, D11, aturan J terkait, ADR 0003, panduan sheet sync dan import, serta sumber queue, worker, Redis, dan Q1–Q4.

Limitations: `team:whoami` tidak dapat membaca `origin/main`. Bukti untuk review commit `9826d9023678392a87af502f8c237de577b16a38` tersedia secara lokal. Tes dan gate tidak dijalankan sesuai instruksi.

## Dispositions

F1: accepted — J08 now lists Redis locks among the shared users and names `appendonly yes` and `appendfsync everysec`; `backend-jobs/references/setup.md` keeps only a pointer to J08 for production settings.
F2: accepted — J02 holds the decision condition and the three options in one place; option 3 needs the user's acceptance of a manual recovery path; option 2 says the sweeper processes the `PENDING_SYNC` rows.
F3: accepted — J02 restores "lost with no record that it was needed" and "let an enqueue error fail the request, so the user can retry".
F4: accepted — `runBestEffort` is attributed to `src/queues/fg-sheet.queue.ts`; the import worker's `enqueue<X>SheetResyncAll().catch(...)` is its own sentence.
F5: accepted — outbox option 1 split into one action per sentence; `FOR UPDATE SKIP LOCKED` and `jobId = outbox id` kept.
F6: accepted — pointers name the owner file: `backend-endpoint/SKILL.md` → `../backend-dev-flow/references/rules/testing.md` → T02; `module-jobs.md` → `rules/jobs.md` → J05; `setup.md` → `../../backend-dev-flow/references/rules/jobs.md` → J07.
