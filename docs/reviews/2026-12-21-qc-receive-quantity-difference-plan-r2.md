# PLAN review r2 — qc receive quantity difference

- Reviewed commit: `24d524a4a` (delta `7b588aba7..24d524a4a -- docs/plans`)
- Reviewer: Codex CLI, model gpt-6.3-astra, effort high, `codex exec -s read-only`
- Author: Claude Code (claude:claude-opus-5-5)

## Reply

Verdict: REVISE

Summary: [Certain] Delta `24d524a4a` memperbaiki kedua temuan high putaran pertama. F7, F11, F13, F14, dan F15 masih memerlukan penyesuaian. Delta juga menghilangkan verifikasi eksplisit AC13.

Findings:
- id: F1
  severity: medium
  rule: flow §6.2 langkah 5, feature-plan langkah 10, docs/team.md Hand-offs
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:49-51,136-137,159
  evidence: [Certain] T6 menghasilkan contract SHA. T8 menetapkan commit T7 sebagai hand-off SHA. Ownership, Fork SHA, T14, dan T19 menggunakan SHA T8. `docs/team.md:298,344` menetapkan contract SHA sebagai titik awal kedua track. `feature-plan/SKILL.md:99-102` menetapkan perubahan PRD `contract-locked` dalam commit tersebut.
  fix: Tetapkan T6 sebagai contract SHA dan hand-off SHA. Masukkan perubahan PRD dalam commit T6. Buat kedua track dari T6. Sinkronkan commit reset ARC sebelum BE menjalankan pengujian notifikasi. Gunakan SHA yang konsisten dalam seluruh referensi.

- id: F2
  severity: medium
  rule: docs/team.md Path ownership, flow §6.3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:50,135
  evidence: [Certain] T7 dan Ownership memberikan `apps/api/src/test/setup.reset.test.ts` kepada ARC. `docs/team.md:260,283-284` memberikan pengecualian ARC hanya kepada `setup.ts`. File tes tersebut mengikuti aturan `apps/api/**` milik BE.
  fix: Pertahankan `setup.ts` sebagai tugas ARC terpisah. Berikan `setup.reset.test.ts` kepada BE. Tentukan urutan koordinasi untuk membuktikan kegagalan FK sebelum perbaikan dan keberhasilan setelahnya.

- id: F3
  severity: medium
  rule: L091, flow §6.4
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:126-129
  evidence: [Certain] N8 meminta persiapan seluruh worktree sebelum T6. Ownership baris 136–137 menyatakan worktree BE dan FE berasal dari SHA T8. Kedua worktree belum tersedia sebelum T6. Migrasi T6 juga belum tersedia saat N8 meminta `migrate deploy`.
  fix: Siapkan worktree ARC sebelum T6. Siapkan setiap worktree track setelah pembuatannya dari hand-off SHA. Terapkan migrasi dan generate Prisma Client sebelum pengujian pada worktree tersebut.

- id: F4
  severity: medium
  rule: S11, T07, T08, AC12, AB1, L464
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:53-54,96-97
  evidence: [Certain] N2 menambahkan fixture hash lama tanpa flag. T11 memeriksa jumlah receipt, posting stok, dan notifikasi. Keduanya belum menyebut pengujian `confirm_over_tolerance: false` atau assertion `replayed` untuk penerimaan terkonfirmasi. T11 juga hanya mencantumkan suite service, sedangkan `README.md:159,183` menetapkan route test untuk AC12 dan AB1. Kasus retry lama pada `incoming.routes.test.ts:124-132` tidak memeriksa notifikasi.
  fix: Tambahkan replay hash lama dengan flag `false`. Tambahkan route test AC12 dan AB1 pada T11 setelah fan-out tersedia. Periksa receipt yang sama, respons 201 dan 200, nilai `replayed`, serta jumlah efek database.

- id: F5
  severity: medium
  rule: BR7, AC13, L007, L268
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:52-55,172
  evidence: [Certain] T9 mencantumkan AC10, AC11, dan AC22. T10–T12 juga tidak mencantumkan AC13. `README.md:160` meminta penerimaan 125 kg terhadap referensi 100 kg, kemudian hitung 125 kg tanpa notifikasi hitung. Tes lama `incoming.count-notification.test.ts:44-53,92-98` menerima jumlah yang sama dengan kiriman. Tes itu tidak membedakan kedua referensi.
  fix: Tambahkan service test AC13 setelah T11. Pastikan notifikasi penerimaan tetap satu dan `QC_COUNT_DIFFERENCE` tetap nol. Perbarui pemetaan ledger.

- id: F6
  severity: medium
  rule: docs/team.md Path ownership
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:65
  evidence: [Certain] T22 meminta ARC memperbarui `docs/modules/notification/ui.md` untuk tipe ketiga dan BR9. `docs/team.md:288-289` membatasi perubahan ARC pada `ui.md` dan README dalam tahap records hanya pada sel status. `docs/modules/notification/ui.md:21` masih menetapkan `purchase:tracking:write`. Perubahan aturan tersebut memerlukan perubahan isi.
  fix: Berikan perubahan isi `ui.md` kepada SA dengan tugas dan kepemilikan yang jelas. Pertahankan pembaruan status, API, data, PRD, dan Postman pada ARC.

- id: F7
  severity: medium
  rule: docs/team.md Review rules 4, .agents/prompt-review.md Team mode
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:67-71
  evidence: [Certain] T24 menjalankan CODE branch review sebelum laporan QA tersedia. T27 hanya melakukan self-review. T28 langsung menuju sign-off dan `branch-finish`. `.agents/prompt-review.md:215-228` menetapkan review final QA yang mencakup laporan QA, diff terintegrasi, dan seluruh review record. Pemegang QA juga membangun kedua track.
  fix: Tambahkan review final QA oleh reviewer independen setelah commit laporan QA. Catat hasil dalam `docs/reviews/2026-12-21-qc-receive-quantity-difference-qa-final-r<round>.md`. Jadikan `APPROVED` sebagai prasyarat `branch-finish`.

- id: F8
  severity: low
  rule: flow §1 prinsip 8, §7, POLICY.md Manual merge rule 3
  path: docs/plans/2026-12-21-qc-receive-quantity-difference.md:71
  evidence: [Certain] T28 mengizinkan penggunaan kembali hasil T24 ketika hanya “docs, ledger, or review records” berubah. `docs/ai-development-flow.md:52-55,434-438` membatasi pengecualian pada laporan QA, review record, dan tambahan baris ledger. Perubahan `docs/modules/` setelah approval tidak memenuhi pengecualian tersebut.
  fix: Sebutkan ketiga kategori metadata yang diizinkan secara tepat. Jalankan kembali gate dan review delta yang berlaku untuk perubahan lainnya.

Coverage: [Certain] Saya membaca seluruh 242 baris `/tmp/qc-receive-diff/plan-r2.diff` dan 151 baris review PLAN r1 dalam potongan maksimal 150 baris. Saya memeriksa seluruh disposisi F1–F16, perubahan T4–T28, N1–N8, Ownership, Execution Context, dan Ledger. F1–F6, F8–F10, F12, dan F16 putaran pertama sudah tertangani. Saya mencocokkan perubahan dengan bagian terkait README, API, data, UI, `docs/team.md`, flow §1 dan §6.2–§6.4 serta §7, PRD, kebijakan pengujian, dan aturan review. Pemeriksaan sumber mencakup helper notifikasi, classifier, receive service dan controller, kedua caller count, notification service, shared schema, reset database, tes migrasi, route, service, multipart, form, dialog, bell, topbar, dan konfigurasi Vitest. Saya mempertahankan `Track PR mode: PENDING` sebagai keputusan start bundle.

Limitations: [Certain] Review bersifat statis dan terbatas pada delta beserta sumber pendukungnya. Saya tidak menjalankan tes, gate, migrasi, atau browser. Saya tidak mengedit berkas proyek. Perintah awal `bun run team:whoami` menjalankan `git fetch` internal sesuai `scripts/team-config.ts:149-154`, sehingga metadata Git dapat berubah.
## Dispositions

All 8 findings were checked against `docs/team.md`, the flow, and the code, and accepted.

- F1: accepted. T6 is the contract SHA and the hand-off SHA; its commit sets the PRD row to `contract-locked`. Both
  track worktrees fork at T6. T8 names the T7 SHA that `BE` merges (N9). T14 and T19 diff from the T6 SHA.
- F2: accepted. T7 writes only `setup.ts`. The new `BE` task T29 owns `setup.reset.test.ts`: red at the T6 base, green
  after the T7 merge (N9). T9 depends on T29.
- F3: accepted. N8 sets up this worktree before T6, and each track worktree after its creation from the T6 SHA.
- F4: accepted. T10 replays the old hash with `confirm_over_tolerance: false`. T11 adds the AC12 and AB1 route tests
  with `replayed`, both statuses, and the effect counts (N10).
- F5: accepted. T11 adds AC13 in `incoming.count-notification.test.ts`; the ledger mapping names it.
- F6: accepted. The new `SA` group T30–T32 rewrites the requirement text after the tracks merge (N11). T22 keeps only
  `api.md`, `data.md`, status cells, the PRD, and Postman. `docs/modules/notification/ui.md:21` gets its planned marker
  now, as `SA` (ledger row).
- F7: accepted. T27 adds the QA final review by `codex` on the committed QA report, recorded as
  `-qa-final-r<round>.md`; T28 needs it `APPROVED`.
- F8: accepted. T28 names the three metadata kinds of flow §1 principle 8; any other change reruns the gate and a
  CODE review round on its delta.

Lessons: L601 (F1, F2, F3: the track fork and path ownership). F6 repeats L485; its file records the repeat.
