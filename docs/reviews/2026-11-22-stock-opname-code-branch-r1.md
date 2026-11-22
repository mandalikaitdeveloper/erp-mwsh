# Stock opname — CODE review whole branch r1

- Reviewed commit: `d85be787f69b7841563fdf00890ee92c1e6d60cf` (`feature/stock-opname-gudang`, base origin/main `339a1e2ed`)
- Reviewer: Codex CLI 0.169.0, model `gpt-6-luna`, effort `high`, `codex exec -s read-only`, six slices in parallel
- Scope: the parts no track review covered (contract lock T4, RBAC and T22, the `accuracy_pct` contract change and the merge seams, skills, lessons, module docs). Track code: `code-be-r2`, `code-fe-r2` APPROVED.

## Slice B1

Verdict: APPROVED  
Summary: Tidak ada temuan high atau medium pada slice B1 contract lock T4. Migrasi, kontrak shared, dokumen modul, dan baris plan T4/N1 konsisten pada bagian yang diperiksa.

Findings:
- None

Coverage: `apps/api/prisma/schema.prisma:145–170, 227–235, 3266–3358`; `apps/api/prisma/migrations/20261122150000_stock_opname/migration.sql:1–179`; `apps/api/src/test/migration/stock-opname.migration.test.ts:1–end`; `apps/api/src/test/migration/stock-condition.migration.test.ts:1–332`; `packages/shared/src/warehouse/stock-opname/stock-opname.schema.ts:1–256`; `packages/shared/src/warehouse/stock-opname/stock-opname.schema.test.ts:1–end`; `packages/shared/src/warehouse/warehouse.schema.ts:1–end`; `packages/shared/src/warehouse/warehouse.stock-role.schema.test.ts:1–end`; `packages/shared/src/enums.ts:105–225`; module docs `README.md:1–433`, `api.md:1–133`, `data.md:1–122`, `flow.md:1–155`, `ui.md:1–245`; plan `2026-11-22-stock-opname-gudang.md:49–50, 80–95`; saved diff sections for these files. Integrity: idempotency keys are required for create/post/approve; migration stores unique keys and request hashes. Active-opname uniqueness, quantity checks, and lock order are documented and covered by migration tests. Query and count inputs have caps; service-level race and N+1 behavior is outside this slice. OWASP: A01/API1/API5, A06/API6, A08, API3, and API4 were checked against the contract and migration; A02, A03, A04, A07/API2, A05, A09, A10, API7, API9, and API10 are not applicable to these files.
Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Implementasi route dan service, bukti keamanan, serta review track BE/FE yang sudah disetujui tidak diperiksa ulang.

## Slice B2

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada slice ini. Level dan prasyarat keempat key sesuai BR26; scope editor Stock Opname terpisah dari Gudang, dan pencarian referensi impor T22 tidak menemukan sisa pemakaian.

Findings:
- None

Coverage:
- `packages/shared/src/rbac/permissions.ts`: 110–120, 151–255
- `packages/shared/src/rbac/permission-levels.ts`: 1–201
- `packages/shared/src/rbac/permission-dependencies.ts`: 1–220
- `packages/shared/src/rbac/permissions.test.ts`: 1–404
- `packages/shared/src/rbac/permission-levels.test.ts`: 1–77
- `packages/shared/src/rbac/permission-dependencies.test.ts`: 1–205
- `packages/shared/src/rbac/warehouse-access.test.ts`: 1–200
- `apps/web/src/features/rbac/permission/permission-scopes.ts`: 1–134
- `apps/web/src/test/rbac/permission-scopes.test.ts`: 1–229
- Dokumen yang dicocokkan: plan T4, T18, T22, N3, N4; README BR26; `ui.md` bagian editor; kontrak RBAC BR1–BR7.
- T22: summary mencatat empat file skema dan tes dihapus. `rg` pada `apps/api/src`, `apps/web/src`, dan `packages/shared/src` tidak menemukan `stock/import` atau `StockImport`.
- Integritas: Idempotency n/a—tidak ada endpoint atau form mutasi dalam slice. Race conditions n/a—tidak ada transisi data atau lock yang diubah. N+1 tidak ditemukan—slice tidak menambah query atau panggilan API per baris.
- OWASP: A01 tidak ditemukan pada registry dan scope yang diperiksa; isolasi tenant n/a (S09). A02 n/a—tidak ada konfigurasi atau route berubah. A03 n/a—tidak ada dependency berubah. A04 n/a—tidak ada kode kriptografi atau secret berubah. A05 n/a—tidak ada SQL, render HTML, atau ekspor berubah. A06 tidak ditemukan pada pemetaan level/prasyarat; API6 n/a—tidak ada alur endpoint berubah. A07 n/a—tidak ada autentikasi atau sesi berubah. A08 n/a—tidak ada mutasi atau tabel riwayat berubah. A09 n/a—tidak ada logging berubah. A10 n/a—tidak ada jalur error berubah. API1 n/a—tidak ada akses objek endpoint berubah; tenant n/a (S09). API2 n/a—autentikasi tidak berubah. API3 n/a—tidak ada body atau DTO baru. API4 n/a—tidak ada endpoint atau batas resource berubah. API5 tidak ditemukan pada slice registry/editor; tidak ada route berubah. API7 n/a—tidak ada outbound request. API8 n/a—konfigurasi tidak berubah. API9 n/a—tidak ada route atau Postman yang berubah dalam slice. API10 n/a—tidak ada pemakaian API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Berkas T22 yang dihapus tidak dibuka; pemeriksaan memakai diff/summary tersimpan dan pencarian referensi yang tersisa.

## Slice B3

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan terbuka pada perubahan kontrak `accuracy_pct` atau seam merge. Agregasi memakai satu query per halaman, mengikuti BR10/BR16, dan baris cleanup serta registrasi worker/queue yang diperiksa tetap selaras dengan diff.

Findings:
- None

Coverage: `plan.service.ts` 1–269; `stock-opname.shared.ts` 1–300; `plan.service.test.ts` 1–450; `stock-opname.routes.test.ts` 1–450; `setup.ts` 1–300; `worker.ts` 1–150; `queue.ts` 1–150. Juga membaca diff branch pada bagian queue, setup, worker, dan perubahan `accuracy_pct`; diff kontrak `053534889`; BR10/BR16/AC40, baris API/UI terkait, urutan lock, serta baris ledger contract change dan merge.
Limitations: Tidak menjalankan git, tes, atau gate sesuai instruksi. Hasil runtime dan isi file di base commit tidak diverifikasi secara independen.

## Slice B4

Verdict: REVISE
Summary: **[Certain]** Ada benturan aturan kepemilikan schema pada team mode dan langkah `psql` yang tidak tersedia di allowlist Claude. Satu aturan baru juga menghapus pemeriksaan assertion yang sebelumnya diwajibkan.

Findings:
- id: F1
  severity: medium
  rule: -
  path: .agents/skills/feature-plan/SKILL.md:211
  evidence: Baris ini meminta penghapusan schema bersama dalam task `be`. Namun, baris 184–185 menyatakan bahwa pada team mode `ARC` tetap memiliki file contract setelah lock; flow §6.2 juga menetapkan `ARC` sebagai contract owner pada team mode (`docs/ai-development-flow.md:310`).
  fix: Tegaskan bahwa penghapusan schema dilakukan setelah kedua track merge, dengan task milik `ARC` pada team mode dan aturan owner yang sesuai pada solo mode.

- id: F2
  severity: medium
  rule: -
  path: docs/conventions/discovery.md:59
  evidence: Langkah baru mewajibkan pembacaan data dengan `psql`. Perintah itu tidak tercantum dalam `.claude/settings.json:15–25` maupun allowlist worker di `orchestrator/references/transports.md:117–124`. Bagian Permissions pada discovery menyatakan allowlist tersebut berlaku dan command yang ditolak tidak boleh melewati izin (`docs/conventions/discovery.md:75–77`).
  fix: Tambahkan jalur akses `psql` yang dibatasi ke query read-only pada allowlist terkait, atau jadikan langkah itu opsional saat izin tidak tersedia.

- id: F3
  severity: medium
  rule: -
  path: .agents/skills/feature-plan/SKILL.md:177
  evidence: Baris baru meminta `exact-list assertions` untuk shared constant object. Diff menunjukkan aturan sebelumnya meminta `exact-object assertions`; perubahan ini menghilangkan pemeriksaan yang sebelumnya diwajibkan untuk object.
  fix: Pisahkan pemeriksaan: gunakan exact-object assertions untuk shared constant object dan exact-list assertions untuk named DB constraint.

- id: F4
  severity: low
  rule: Writing standard
  path: .agents/skills/feature-plan/SKILL.md:177
  evidence: Kalimat prosedural “Before extending a shared constant object or adding a named DB constraint, find exact-list assertions and list each affected test file” berjumlah 21 kata tanpa menghitung `(L148)`, melebihi batas 20 kata.
  fix: Pecah menjadi kalimat terpisah untuk shared constant object dan named DB constraint.

Coverage: `.agents/skills/backend-auth/SKILL.md` 1–99; `.agents/skills/feature-plan/SKILL.md` 1–270; `.agents/skills/feature-plan/templates/plan.md` 1–120; `.agents/skills/import-pipeline/SKILL.md` 1–180; `.agents/skills/lessons-learned/references/review-lessons.md` 1–100; `.agents/skills/orchestrator/references/transports.md` 117–145 dan 210–270; `docs/conventions/discovery.md` 1–150; `docs/ai-development-flow.md` 301–342; `.claude/settings.json` 1–100; diff tersimpan 1–450.

Limitations: Saya tidak meninjau file di luar daftar slice. Saya tidak menjalankan tes, gate, atau Git.

## Slice B5

Verdict: REVISE  
Summary: Dua kalimat Rule memuat beberapa instruksi, bertentangan dengan aturan satu instruksi per kalimat. Baris Verification template T4 juga menumpuk banyak langkah prosedural dalam satu sel.

Findings:
- id: F1
  severity: low
  rule: Writing Standard §8
  path: docs/lessons/L238-access-from-rbac-registry.md:24
  evidence: “read … and propose …; never invent …” memuat tiga instruksi dalam satu kalimat.
  fix: Jadikan Rule satu instruksi tunggal yang merangkum penggunaan registry.
- id: F2
  severity: low
  rule: Writing Standard §8
  path: docs/lessons/L243-csv-row-identity-unique-not-null.md:18
  evidence: “Match …; add …” memuat dua instruksi dalam satu kalimat.
  fix: Tulis Rule sebagai satu instruksi; pindahkan syarat penambahan record ID ke Guard atau aturan terpisah.
- id: F3
  severity: low
  rule: Writing Standard §6, §8
  path: .agents/skills/feature-plan/templates/plan.md:40
  evidence: Sel Verification T4 memuat rangkaian perintah migrasi, gate, parity, dan typecheck dalam satu baris prosedural yang panjang.
  fix: Pecah Verification menjadi langkah-langkah terpisah dengan satu instruksi per kalimat.

Coverage: `docs/lessons/README.md` 1–273; L237 1–29; L238 1–35; L239 1–30; L240 1–27; L241 1–27; L242 1–26; L243 1–26; `docs/conventions/discovery.md` 49–60; `.agents/skills/feature-plan/SKILL.md` 208–214; `.agents/skills/feature-plan/templates/plan.md` 37–43; `.agents/skills/import-pipeline/SKILL.md` 142–148; saved diff 20475–20924.

Limitations: Saya tidak memvalidasi ulang riwayat insiden terhadap kode atau review terdahulu; pemeriksaan dibatasi pada slice lesson, guard yang disebut, dan diff tersimpan.

## Slice B6

Verdict: REVISE
Summary: Ada beberapa ketidaksesuaian kontrak UI dan API, serta status PRD yang bertentangan dengan aturan statusnya. Ada juga klaim activity log yang tidak cocok dengan perilaku preview CSV.

Findings:
- id: F1
  severity: medium
  rule: module-documentation rule 2
  path: docs/modules/warehouse/stock-opname/ui.md:132
  evidence: UI mencantumkan empat kolom template, tetapi `api.md:99` dan `count-csv.utils.ts:8-9` mencantumkan `item_id` sebagai kolom kelima. `ui.md:233` juga tidak mencantumkan `entity_type` pada baris simpan hitungan, padahal skema bersama mewajibkannya (`stock-opname.schema.ts:81-98`). Baris tanpa `entity_type` tidak memenuhi kontrak.
  fix: Cantumkan `item_id` pada template CSV dan `entity_type` pada baris hitungan di UI.
- id: F2
  severity: medium
  rule: module-documentation rule 10
  path: docs/modules/warehouse/stock-opname/api.md:28
  evidence: Tabel hanya menyebut `201` untuk pembuatan plan. `plan.controller.ts:39` mengembalikan `200` saat permintaan create diputar ulang, sesuai mekanisme idempotensi di `api.md:47-51`.
  fix: Cantumkan `200` untuk replay dan `201` untuk pembuatan baru.
- id: F3
  severity: medium
  rule: BR27
  path: docs/modules/warehouse/stock-opname/api.md:44
  evidence: Kalimat “Every POST, PUT, and DELETE writes the activity log” juga mencakup `POST /:slug/counts/preview` (`api.md:35`). Preview tidak mencatat activity log; `count.controller.ts:34-39` menyebutnya dry run tanpa log.
  fix: Batasi klaim activity log pada endpoint yang mengubah data; nyatakan pengecualian preview.
- id: F4
  severity: medium
  rule: docs/prd/README.md status values
  path: docs/prd/README.md:77
  evidence: Baris stock opname berstatus `implemented`, tetapi status itu berarti sudah digabung ke `main` dan QA lulus dengan sign-off (`docs/prd/README.md:30`). README modul mengikat pekerjaan ini ke branch `feature/stock-opname-gudang` (`docs/modules/warehouse/stock-opname/README.md:3`).
  fix: Gunakan status PRD sesuai tahap branch saat ini; ubah ke `implemented` setelah syarat rilisnya terpenuhi.
- id: F5
  severity: low
  rule: STE 7
  path: docs/modules/warehouse/stock-opname/README.md:12
  evidence: Kalimat pembuka bagian Purpose memiliki 29 kata, melampaui batas 25 kata. Contoh lain ada di `flow.md:64` dan `ui.md:184`.
  fix: Pecah kalimat deskriptif yang melebihi 25 kata di dokumen baru.

Coverage: `README.md` 1–430; `api.md` 1–133; `data.md` 1–122; `flow.md` 1–155; `ui.md` 1–245; `access-scope/ui.md` 1–201; `product-context.md` 1–184; `docs/prd/README.md` 1–113; plan T23; bagian Postman pada diff; route API, controller, skema bersama, helper CSV, dan pencarian komponen UI untuk mengonfirmasi temuan.
Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Postman diperiksa hanya melalui diff yang disediakan.

## Dispositions

- B4 F1 (medium): accepted. `feature-plan` SKILL.md: the removal task belongs to the contract owner (`ARC` in team mode, the `be` owner in solo mode).
- B4 F2 (medium): accepted. `discovery.md` §1 item 6: `psql` is on no allow list; the session that talks to the user runs it with an approved prompt; a worker or a denied prompt writes "development data: not read".
- B4 F3 (medium): accepted. The exact-object rule for shared constant objects is restored; the exact-list rule for named DB constraints is a separate sentence.
- B4 F4 (low): accepted with F3 (two sentences, each under 20 words).
- B5 F1, F2 (low): accepted. L238 and L243 rules are one instruction each (lesson files and index rows).
- B5 F3 (low): rejected. The T4 Verification cell of `feature-plan/templates/plan.md` was a command chain before this branch (`git show 339a1e2ed:.agents/skills/feature-plan/templates/plan.md`, line 40); the branch added one command. Task rules define Verification as a command list.
- B6 F1 (medium): accepted. `ui.md`: template columns include `item_id`; the counts form row includes `entity_type`.
- B6 F2 (medium): accepted. `api.md`: plan create answers 201, and 200 on a replay (`plan.controller.ts:39`).
- B6 F3 (medium): accepted. `api.md`: the preview is the activity-log exception (dry run).
- B6 F4 (medium): accepted. PRD row `qa` with `Next: QA` (`docs/prd/README.md` → Status values: `implemented` is set by `branch-finish` after the merge). `feature-plan` rule 5 said "solo: implemented" and contradicted that table; it now matches.
- B6 F5 (low): accepted. Three long sentences split (`README.md:12`, `flow.md:64`, `ui.md:184`).

Candidate lessons: none new; B6 F4 came from the `feature-plan` rule 5 contradiction, fixed at its source.
