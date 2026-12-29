# CODE review r1 — purchase transaction control, be-return-revise track

- Reviewed commit: `35fd1b49c8` (diff `8bed03f2a6..35fd1b49c8`, T24 amendment and T39–T45)
- Reviewer: codex `gpt-6-luna`, effort high, read-only cli; 9 slices of 271–887 diff lines; the read audit shows every range read
- Verdict: REVISE (t1-s4, t1-s5a, t1-s7); open high: 0; medium: 2 accepted and fixed (r2), 1 rejected

## t1-s1

Verdict: APPROVED  
Summary: [Certain] Tidak ditemukan temuan high atau medium pada slice ini. Migrasi mempertahankan aturan sumber notifikasi lama, dan pembacaan tipe baru mengikuti aturan akses yang didokumentasikan.

Findings:
- None

Coverage: AGENTS.md (skim); `.agents/prompt-review.md`; diff lengkap `/tmp/purchase-revision/PU3/review/t1-s1.diff`, rentang 1–200, 201–400, 401–606; task rows T24 dan T39; `docs/modules/purchase/transaction-control/README.md` (BR11, BR18, BR32, keputusan notifikasi), `data.md` (migrasi dan CHECK), `api.md` (§Notifications), `flow.md` (notifikasi); `apps/api/prisma/schema.prisma`; migrasi notifikasi terkait dan migrasi baru; implementasi lengkap `apps/api/src/lib/notification.ts` dan `apps/api/src/modules/application/me/notification/notification.service.ts`; schema kontrak `packages/shared/src/me/notification/notification.schema.ts`; tes migrasi, helper, dan reader yang berubah. Pemeriksaan aturan backend mencakup D01–D03, D09, D13, A08, S05, S09, H04, T01–T11 yang relevan; checklist code/security dan integrity: idempotensi memiliki unique source serta tes replay; race tidak mengubah status atau saldo; N+1 projection names dibaca sekali per halaman. OWASP coverage: Idempotency—diperiksa, replay helper diuji; Race conditions—n/a, slice tidak menambah transisi status/stock/money; N+1—diperiksa, projection dibatch; A01/API1/API5/API7—diperiksa, reader dibatasi account dan permission, tanpa URL eksternal; A02/API8—n/a, tidak mengubah konfigurasi atau route; A03—n/a, tanpa dependensi; A04/API2—n/a, tanpa kriptografi atau autentikasi; A05—diperiksa, SQL migrasi statis dan terikat; A06/API6—diperiksa, source CHECK serta cakupan akses diuji; A07—n/a, tidak mengubah login; A08—diperiksa, unique source, FK Restrict, sumber lama dipertahankan; A09—diperiksa, log hanya mencatat slug notifikasi pada guard mapper; A10—diperiksa, row tanpa PO/event dilewati dan dicatat; API3—diperiksa, DTO terpetakan; API4—diperiksa, list tetap berpaginasi dan query nama projection dibatasi ke halaman; API9—n/a, tidak menambah route; API10—n/a, tidak ada API pihak ketiga.  
Limitations: Tes dan gate tidak dijalankan sesuai instruksi review; bukti eksekusinya tidak dinilai dalam review ini.

## t1-s2

Verdict: APPROVED  
Summary: **[Likely]** Tidak ada temuan high atau medium pada slice ini. Jalur return, pemeriksaan izin, log aktivitas, mode `RETURN`, idempotensi, dan guard jumlah WO sesuai aturan yang dirujuk.

Findings:
- none

Coverage: Membaca diff lengkap: baris 1–200, 201–400, dan 401–530. Membaca AGENTS.md, `.agents/prompt-review.md`, checklist backend code/security review, katalog aturan backend, perubahan service, route, controller, schema, lock helper, serta bagian relevan dari `README.md`, `flow.md`, `api.md`, dan `data.md`. Membaca baris plan T40 dan T41 beserta catatan ledger terkait. Memeriksa aturan BR9–BR11, BR17, BR27, AC13–AC17, serta keputusan izin dan alokasi yang diberikan.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memverifikasi artefak hasil security gate; bukti tes hanya berasal dari catatan worker pada plan.

## t1-s3

Verdict: APPROVED  
Summary: [Certain] Saya tidak menemukan temuan high atau medium pada slice ini. Tes mencakup batas akses, replay dan konflik idempotensi, lock race, serta perubahan `allocations[]` pada detail Draft PO.

Findings:
- Tidak ada.

Coverage: Membaca seluruh diff: baris 1–200, 201–400, 401–600, 601–800, 801–847. Membaca penuh baris plan T40 dan T41, beserta catatan T40 dan T41; `AGENTS.md` (skim), `.agents/prompt-review.md`, seluruh lima dokumen `docs/modules/purchase/transaction-control/`, backend rules, checklist backend code review, security review, testing, dan seluruh report block OWASP. Memeriksa kelima file yang berubah dalam diff, service, route, controller, schema, serta kontrak shared terkait. Integritas: idempotency dan race diperiksa melalui skenario replay, konflik, paralel, dan held-lock; N+1 diperiksa pada query detail dan perubahan alokasi. OWASP: A01/API1/API5/API7 diperiksa pada route dan scope kategori; A02/API8, A03, A04/API2/A07, A05, A06/API6, A08, A09, A10, API3, API4, API9, dan API10 diperiksa terhadap perubahan slice; kategori yang tidak disentuh dinyatakan n/a, termasuk supply chain, kriptografi, SSRF, inventaris API, dan konsumsi API pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi; hasil verifikasi worker tidak disediakan untuk pemeriksaan.

## t1-s4

Verdict: REVISE  
Summary: [Certain] Query penanda `RETURNED` dapat mengabaikan urutan `PO_ALLOCATED` dan `PO_RETURNED` ketika timestamp sama. Dalam kondisi itu, detail totals dapat menampilkan status yang keliru.

Findings:
- id: t1-s4-F1
  severity: medium
  rule: D12, D14
  path: apps/api/src/modules/application/forecast/recommendation/recommendation.purchase-totals.shared.ts:58
  evidence: `NOT EXISTS` hanya mencari `PO_ALLOCATED` dengan `created_at > c.created_at`. Jika baris `PO_ALLOCATED` dibuat sesudah `PO_RETURNED` tetapi timestamp-nya sama, WO tetap dianggap `RETURNED`, padahal flow.md mensyaratkan `PO_RETURNED` lebih baru daripada alokasi terakhir.
  fix: Bandingkan urutan leksikografis `(created_at, id)` pada `NOT EXISTS`, agar baris alokasi dengan timestamp sama dan ID lebih tinggi membatalkan status `RETURNED`.

Coverage: Membaca seluruh diff pada rentang 1–200, 201–400, dan 401–558. Membaca penuh task rows T42 dan T43, `AGENTS.md` (instruksi dalam prompt), `.agents/prompt-review.md`, backend/frontend rule catalogs, backend/frontend code-review dan security-review skills, OWASP checklist, `docs/DESIGN.md`, serta `docs/modules/purchase/transaction-control/{README.md,ui.md,api.md,data.md,flow.md}`. Memeriksa file sumber yang berubah, enum dan schema Recommendation terkait, alur WO lock, revise, purchase totals, blocker D17, dan tes terkait yang tersedia. Fokus: revise tanpa penolakan PO terbuka, lock WO, floor alokasi, blocker D17, purchase-totals, dan `revise_impact`.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak memeriksa perilaku runtime atau hasil transaksi bersamaan.

## t1-s5a

Verdict: REVISE  
Summary: [Certain] M75-4 melemahkan pemeriksaan identitas sign-off yang seharusnya tetap membuktikan allocation mempertahankan baris APPROVER yang sama. Pemeriksaan lain dalam fokus ini tidak menghasilkan temuan tambahan.

Findings:
- id: t1-s5a-F1
  severity: medium
  rule: T07
  path: apps/api/src/test/forecast/recommendation/recommendation-cross-track.revise-races.test.ts:248
  evidence: Sebelum perubahan, M75-4 memeriksa `recommendation_sign_off_id` sama dengan `(await approverOf(race.unit)).id`. Sekarang tes hanya memeriksa `.not.toBeNull()`, sehingga allocation yang tertaut ke baris sign-off lain tetap lulus.
  fix: Pulihkan pemeriksaan kesamaan terhadap ID approver fixture yang diharapkan.

Coverage: Membaca AGENTS.md (skim), `.agents/prompt-review.md`, diff lengkap dengan rentang 1–200, 201–400, 401–600, 601–800, dan 801–887; membaca seluruh diff yang menyentuh tes Recommendation. Membaca `backend-code-review/SKILL.md`, `backend-security-review/SKILL.md`, katalog aturan backend, README modul transaksi pembelian, serta baris plan T42 dan T43 secara penuh. Meninjau perubahan tes Recommendation lama, pembacaan transaction-control, race revisi M75-4/M75-4b, dan penyesuaian floor allocation.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Fokus review terbatas pada slice dan area yang diminta; hasil gate dan bukti tes worker tidak diverifikasi di sesi ini.

## t1-s5b

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan terbuka untuk fokus slice ini. Tes WO link dan guard floor mempertahankan perilaku BR13 dan BR16 yang diminta.

Findings:
- Tidak ada.

Coverage: Membaca diff lengkap pada rentang 1–200 dan 201–400 (diff berisi 271 baris). Memeriksa seluruh file yang disentuh: `apps/api/src/test/forecast/discontinue/material-work-order.guards.test.ts`, `apps/api/src/test/forecast/rm/rm-forecast.work-order-guards.test.ts`, `apps/api/src/test/forecast/rm/rm-work-order.po-link.test.ts`, `apps/api/src/test/prodev/projection/projection.trash-guard.test.ts`, dan `apps/api/src/test/prodev/work-order/work-order.guards.test.ts`. Membaca baris plan T42 secara penuh; memeriksa `AGENTS.md`, `.agents/prompt-review.md`, katalog backend, checklist backend code-review dan security-review, serta bagian relevan dari README, API, flow, data, dan klarifikasi modul. Menelusuri helper link/floor WO dan fixture status PO untuk memeriksa skenario test.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi.

## t1-s6

Verdict: APPROVED  
Summary: **[Certain]** Tidak ada temuan medium atau high pada fokus T44. Gate BR15, pemeriksaan alokasi saat replace, serta race submit dan revise selaras dengan aturan yang diberikan.

Findings:
- Tidak ada.

Coverage: Diff lengkap, rentang 1–200, 201–400, dan 401–607. Memeriksa penuh `T44` dan `T45` pada plan; BR15 dan aturan terkait di `README.md`; bagian blocker dan response fields di `api.md`; lock order di `flow.md`; serta allocation invariants di `data.md`. Memeriksa semua file yang disentuh dalam diff: `blockers.utils.ts`, `completeness.utils.ts`, `po.service.ts`, `submit-revision-gate.test.ts`, dan `submit-revision-gate.races.test.ts`. Menerapkan pemeriksaan backend CODE dan security yang relevan, termasuk D09, D12, D14, S05, T07, serta stale data dan race.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Tidak meninjau perubahan di luar fokus slice ini.

## t1-s7

Verdict: REVISE  
Summary: [Certain] Penyesuaian allocation dan urutan lock terlihat sesuai aturan yang disebutkan. Namun, slice ini mengubah alur approve tanpa menyertakan tes T45 yang direncanakan untuk membuktikan perubahan tersebut.

Findings:
- id: t1-s7-F1
  severity: medium
  rule: T07, T08
  path: apps/api/src/modules/application/purchase/po/recommendation-approval/recommendation-approval.draft-adjust.shared.ts
  evidence: Diff menambahkan planning, mutasi allocation, penghapusan Draft PO, history, unit event, dan notifikasi. Diff tidak menambahkan atau mengubah tes terkait. T45 merencanakan `recommendation-approval.draft-adjust.test.ts` dan `recommendation-approval.draft-adjust.races.test.ts`, termasuk skenario idempotensi, defect guard, dan held-lock.
  fix: Sertakan tes T45 untuk aturan adjustment, replay idempotency, dan race pada lock Draft PO sebelum menutup slice.

Coverage: Membaca AGENTS.md secara skim; `.agents/prompt-review.md`; seluruh diff `/tmp/purchase-revision/PU3/review/t1-s7.diff` pada rentang 1–200, 201–400, 401–600, dan 601–673; baris T45 plan secara penuh; katalog backend dan aturan D09, D12–D14, S10–S11, S17, T07–T09; serta bagian Draft adjustment, urutan lock, failure path, dan hasil approve di docs modul. Meninjau perubahan di `recommendation-approval.classify.shared.ts`, `recommendation-approval.controller.ts`, `recommendation-approval.draft-adjust.shared.ts`, dan `recommendation-approval.service.ts` untuk prioritas, jumlah alokasi, konversi unit, event, notifikasi, guard, stale lock, serta payload log.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Review checklist security lengkap dan semua baris OWASP belum diperiksa satu per satu.

## t1-s8

Verdict: APPROVED

Summary: [Certain] Tidak ada temuan high atau medium pada slice T45. Tes mencakup aturan penyesuaian Draft PO, replay idempotensi, dua approve bersamaan, dan approve yang menunggu lock draft.

Findings:
- Tidak ada.

Coverage: [Certain] Membaca AGENTS.md dan `.agents/prompt-review.md`; membaca seluruh diff `/tmp/purchase-revision/PU3/review/t1-s8.diff` dalam rentang 1–200, 201–400, 401–600, dan 601–626. Membaca baris plan T45 penuh serta konteks task T40–T44; membaca `README.md`, `ui.md`, `api.md`, `data.md`, dan `flow.md` pada `docs/modules/purchase/transaction-control/`. Memeriksa fixture, tes adjustment dan races, tes approve tersapu, serta implementasi adjustment dan lock yang dirujuk. Cakupan OWASP: Idempotency—tidak ditemukan; replay dan dua approve paralel diuji. Race conditions—tidak ditemukan; ada tes paralel dan held-lock yang mengunci PO di step 4. N+1—tidak ditemukan pada jalur layanan yang diperiksa; pembacaan alokasi dibatch. A01 Access control / API1 / API5 / API7—n/a, slice hanya tes backend tanpa perubahan route atau URL. A02 Misconfiguration / API8—n/a, tidak ada perubahan konfigurasi. A03 Supply chain—n/a, tidak ada perubahan dependensi. A04 Cryptography—n/a, tidak ada perubahan kriptografi. A05 Injection—tidak ditemukan pada SQL bertag yang diperiksa. A06 Insecure design / API6—tidak ditemukan pada skenario adjustment yang diperiksa. A07 Authentication / API2—n/a, tidak ada perubahan autentikasi. A08 Data integrity—tidak ditemukan; efek penyesuaian, event, dan audit diuji. A09 Logging and alerting—tidak ditemukan pada log aktivitas yang diperiksa; tidak ada perubahan alerting. A10 Exceptional conditions—tidak ditemukan pada jalur error adjustment yang diperiksa. API3 Object properties—n/a, tidak ada perubahan input/output route. API4 Resource consumption—tidak ditemukan pada pembacaan alokasi yang dibatch dan dibatasi chunk. API9 Inventory—n/a, tidak ada route baru. API10 Third-party APIs—n/a, tidak ada panggilan pihak ketiga. Tidak memeriksa lapisan frontend karena slice ini hanya menyentuh tes dan layanan backend.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Kesimpulan hanya mengikat commit `35fd1b49c8` dan diff slice yang diberikan.

## Dispositions

- t1-s4-F1 (medium): accepted. Fixed in `51fe6f23b0`: the id is a uuid, so the NOT EXISTS uses `created_at >=` and `id <>` (a tie counts as allocated); a same-timestamp test.
- t1-s5a-F1 (medium): accepted. Fixed in `69f4e77b15`: M75-4 and M75-4b compare the allocation sign-off id with the approver row id.
- t1-s7-F1 (medium): rejected with evidence. The T45 tests (`recommendation-approval.draft-adjust.test.ts`, `recommendation-approval.draft-adjust.races.test.ts`) are in slice t1-s8, which read them and answered APPROVED; slice t1-s7 held only the production files.
