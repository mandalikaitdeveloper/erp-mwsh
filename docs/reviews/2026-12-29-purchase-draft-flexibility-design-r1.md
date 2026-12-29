# DESIGN review r1 — Purchase Draft PO flexibility (PU2)

- Reviewed commit: 0b9e3397c8
- Reviewer: Codex CLI 0.179.0, model gpt-6-luna, effort high, read-only (`codex exec -s read-only`), detached checkout
- Author: Claude Code (claude-opus-5-5), Orca worker
- Target: `docs/modules/purchase/draft-flexibility/` and the PU2 deltas in recommendation-approval, draft-po-management, forecast, modules index
- Slices: d1-s1 README + ui.md; d1-s2 api/data/flow (did not check the code, see Limitations; rerun as d1-s2a and d1-s2b on the same commit); d1-s3 rule deltas; d1-s4 unbought WO mark
- Result: REVISE (4 medium open after dispositions: 3 accepted, 1 rejected with a wording fix)

## Slice d1-s1

Verdict: APPROVED
Summary: [Certain] Tidak ada temuan high atau medium pada kelengkapan desain layar, pemetaan AC, izin, blocker, atau keputusan klarifikasi yang diperiksa.

Findings:
- Tidak ada.

Coverage: AGENTS.md dan docs/product-context.md; README.md, ui.md, dan bagian yang tersedia dari api.md serta data.md untuk PU2; DS-F, DS-M, DS-W; rujukan UI dan aturan PU1; pemetaan AC ke layar; matriks izin; blocker BR20; mark "WO belum dibelikan"; flag "Supplier diubah"; integrity kelas idempotency, race, dan N+1 pada tingkat desain.
Limitations: Saya tidak memeriksa implementasi atau menjalankan tes/gate, sesuai batas review DESIGN. Beberapa keluaran bacaan terpotong; flow.md dan sisa bagian api.md/data.md tidak diperiksa penuh.

## Slice d1-s2

Verdict: REVISE  
Summary: [Certain] Dokumen bertentangan soal act-as: API mengizinkan semua route baru, tetapi README menyatakan route tulis draft tidak mengizinkannya. Tetapkan satu perilaku dan selaraskan kontrak endpoint serta alur.

Findings:
- id: d1-s2-F1
  severity: medium
  rule: S01
  path: docs/modules/purchase/draft-flexibility/api.md:18
  evidence: API menyebut “Every new route is allowed under act-as (README Actors), as `PUT /:slug`.” Namun `docs/modules/purchase/draft-flexibility/README.md` bagian Codebase findings menyatakan route tulis draft tidak memiliki act-as guard dan bulk submit menolaknya. Perbedaan ini membuat perilaku otorisasi route PU2 tidak jelas.
  fix: Putuskan kebijakan act-as untuk route PU2, lalu selaraskan klaim API dan README Actors. Jelaskan juga dampaknya pada pemeriksaan permission kategori.
  
Coverage: AGENTS.md; docs/product-context.md; seluruh api.md, data.md, flow.md, README.md, dan ui.md. Saya memeriksa kontrak request/response, permission, idempotency, lock order, alokasi WO, transaksi, N+1, migrasi, serta alur UI yang terkait.  
Limitations: Saya tidak dapat memastikan kecocokan terhadap kode dan migrasi pada commit `0b9e3397c8` karena instruksi melarang Git. Saya juga tidak memeriksa seluruh file sumber yang dirujuk satu per satu; temuan yang dilaporkan hanya konflik dokumentasi yang terlihat langsung pada slice.

## Slice d1-s3

Verdict: REVISE  
Summary: **[Certain]** Ada dua kontradiksi desain yang perlu diperbaiki: lokasi chip berbeda antara UI dan aturan, dan tabel alokasi masih menyebut unique key lama tanpa pointer perubahan PU2.

Findings:
- id: d1-s3-F1
  severity: medium
  rule: -
  path: docs/modules/purchase/draft-flexibility/ui.md:26
  evidence: U12 menempatkan chip “at the start of the Open PO cell … before the month cells”, sedangkan BR26 menyatakan mark berada pada baris, bukan pada sel bulan Open PO. Lokasi UI tidak konsisten dengan aturan bisnis slice.
  fix: Samakan U12 dengan BR26 dan perjelas lokasi chip sebagai elemen baris yang terpisah dari sel bulan.
- id: d1-s3-F2
  severity: medium
  rule: D13
  path: docs/modules/forecast/recommendation-approval/data.md:88
  evidence: Baris `POWorkOrderAllocation` masih menetapkan partial unique `(work_order_id, recommendation_sign_off_id)`. Baris ini tidak memiliki pointer “Change by PU2”, meski PU2 mengganti key tersebut dengan unique per line pada `draft-flexibility/data.md` → Allocation invariants.
  fix: Tambahkan pointer “Change by PU2” dan ringkasan penggantian key pada baris model ini agar tidak menyatakan constraint lama sebagai aturan aktif.

Coverage: AGENTS.md dan docs/product-context.md; draft-flexibility README, ui.md, api.md, data.md, flow.md; recommendation-approval README dan data.md (termasuk alokasi serta BR11, BR22, BR28, AC41–AC41c); PU1 README BR5; forecast README “Work Order PO gap”; docs/modules README; prompt-review Required 4 (DESIGN); backend dan frontend rule catalogs; DESIGN.md; idempotency, race, N+1, dan tautan yang diperiksa. Tidak menjalankan tes atau gate.

Limitations: Tidak memverifikasi implementasi atau hasil build; tinjauan ini terbatas pada desain dokumen yang diminta.

## Slice d1-s4

Verdict: APPROVED  
Summary: [Certain] BR25–BR27 selaras dengan aturan PO gap yang dirujuk, koreksi tooltip, dan keputusan tanpa perubahan data. Field tambahan dibatasi 24 entri dan dirancang sebagai satu pembacaan per halaman RM.

Findings:
- Tidak ada.

Coverage: `README.md` (BR25–BR27, AC39–AC46, perubahan aturan, klarifikasi Q8–Q11); `ui.md` (U12 dan konsumen chip); `api.md` (field `work_order_unbought`); `data.md` dan `flow.md` (jalur baca, tanpa tabel atau job); `open-po-periods.ts`, `rm-forecast.schema.ts`, `rm-forecast.mapper.utils.ts`, `rm-open-po.shared.ts`, dan bagian Work Order PO gap di `docs/modules/forecast/README.md`. Saya juga memeriksa kriteria DESIGN di `.agents/prompt-review.md`, aturan katalog relevan, dan DS-A05.

Limitations: Saya tidak memeriksa perilaku runtime atau menjalankan tes dan gate, sesuai batasan review.

## Slice d1-s2a

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan high atau medium pada klaim `data.md` dan `flow.md` yang diperiksa. Urutan lock yang dideskripsikan konsisten dengan lock unit Recommendation sebelum baris PO dan WO; guard approve yang diperiksa mencakup lock unit dan WO.

Findings:
- None.

Coverage: `AGENTS.md` dan `docs/product-context.md` (skim); `docs/modules/purchase/draft-flexibility/data.md` dan `flow.md`; bagian relevan `README.md`; skema Prisma untuk model dan indeks terkait; nama folder migrasi dan batas migrasi terbaru; helper lock PO/WO, jalur replace, delete draft, Recommendation approve, serta lock order pada flow Recommendation. Memeriksa klaim idempotency, penghapusan draft merge dan unit event, kesetaraan total WO, indeks alokasi, rehearsal query, transaksi, serta risiko N+1 yang dijelaskan di dua dokumen.

Limitations: Tidak membaca penuh `ui.md`, `api.md`, seluruh `README.md`, atau seluruh referensi; tidak menjalankan tes/gate sesuai instruksi. Migrasi PU2 belum ada di folder migrasi pada reviewed commit, jadi isi migrasi yang direncanakan hanya dapat diperiksa sebagai spesifikasi desain, bukan diverifikasi terhadap SQL aktual.

## Slice d1-s2b

Verdict: REVISE  
Summary: [Certain] Cakupan izin dan aturan act-as konsisten antara README dan api.md. api.md belum menetapkan activity log untuk endpoint POST yang mengubah data.

Findings:
- id: d1-s2b-F1
  severity: medium
  rule: S02
  path: docs/modules/purchase/draft-flexibility/api.md:13-24
  evidence: Tabel endpoint menetapkan enam endpoint POST, tetapi bagian endpoint, response, dan idempotency tidak menyebut pencatatan activity log. AGENTS.md mensyaratkan setiap handler POST yang menulis data mencatat activity log.
  fix: Tetapkan bahwa setiap POST write mencatat satu activity log; jangan mencatat preview yang tidak mengubah data.

Coverage: Saya membaca AGENTS.md dan product-context.md, bagian Actors and permissions serta BR1–BR19 pada README, dan seluruh api.md. Saya memeriksa route PO, schema draft PO, kategori supplier, serta konvensi error. Saya mencocokkan izin lintas kategori, aturan act-as, batas permintaan, idempotency, response dan consumer, additive fields, serta jalur error yang didokumentasikan.  
Limitations: Endpoint PU2 masih berstatus planned, jadi implementasi route, transaksi, race condition, activity log aktual, dan envelope sendSuccess belum dapat diverifikasi terhadap kode PU2.

## Dispositions

| Finding | Severity | Disposition |
|---|---|---|
| d1-s2-F1 act-as conflict | medium | Rejected: no conflict. README:107 says the draft write routes have no act-as guard (act-as is allowed), README:204 and README:597 allow the actions under act-as, api.md:15 and ui.md:278 say the same. Wording fix accepted: README:107 says "allow act-as (no guard)". |
| d1-s3-F1 U12 chip place vs BR26 | medium | Accepted: align BR26 and U12. The chip sits in the Open PO column of the RM row, before the month entries, and belongs to no month (the user asked for the mark in the Open PO column, Q8 correction). |
| d1-s3-F2 recommendation data.md:88 old key | medium | Accepted: add the "Change by PU2" pointer to the `POWorkOrderAllocation` row with the replacement key. |
| d1-s2b-F1 activity log on POST writes | medium | Accepted: api.md names one activity log per write POST (supplier change, merge, split) with its payload; the preview POSTs follow the rule catalog (log or a documented exception with the rule ID). |

## Candidate lessons
- A Codex DESIGN slice told "Do not run git" read the docs only and skipped the code check. Say that the checkout is the reviewed commit and that file reads are required (d1-s2 rerun).
