# DESIGN review r1 — item S3b RM Recommendation

- Reviewed commit: 00fe8571c
- Reviewer: Codex CLI 0.172.0, model gpt-6-luna, effort medium, `codex exec -s read-only`
- Target: docs/modules/forecast/rm-items/ (5 files)

## Reply

Verdict: REVISE  
Summary: [Certain] Ada satu acceptance criterion yang belum menetapkan hasil angka sehingga tidak bisa diuji secara pasti. [Certain] Dokumen API juga mempertahankan endpoint `/export` tanpa konsumen yang ditunjukkan di UI.

Findings:
- id: F1
  severity: medium
  rule: -
  path: docs/modules/forecast/rm-items/README.md:208
  evidence: AC23 merujuk AC8 dan menyebut angka “follow the Sementara FG values”, tetapi tidak menetapkan nilai yang diharapkan atau mendefinisikan hasil Sementara sebagai pembanding.
  fix: Tetapkan nilai hasil per item dan bulan, serta lengkapi fixture Top 6 dan role `MAIN_BOTTLE` agar service test dapat memeriksa angka tertentu.

- id: F2
  severity: low
  rule: -
  path: docs/modules/forecast/rm-items/api.md:33
  evidence: Baris API mempertahankan `GET /export`, tetapi elemen UI hanya mencantumkan `POST /report/csv`, `POST /report/print`, dan `GET /planning/report` (ui.md:63–64). Tidak ada konsumen layar atau job yang disebut.
  fix: Jelaskan konsumen `/export`, atau tandai endpoint untuk dihapus bila tidak lagi digunakan.

Coverage: AGENTS.md dan product-context.md (skim); README.md, ui.md, api.md, data.md, flow.md; SOP backend dan frontend serta tabel SOP decisions; hitungan AC6–AC15, AC27, AC28; klaim sumber yang diperlukan pada schema.prisma, rm-planning.scope.shared.ts, forecast.stock.shared.ts, recipe-bom.shared.ts, dan rm-forecast.schema.ts.  
Limitations: Tidak membaca setiap sumber kode yang terdaftar karena tidak diperlukan untuk dua temuan di atas. Tidak menjalankan Git, tes, atau gate sesuai instruksi.

## Dispositions

- F1 (medium): accepted. AC23 now holds a fixture (Top 6, MAIN_BOTTLE, stored Safety Stock FC 10, `avg_forecast` 20) and exact numbers for both pages (safety 10 / 30, recommendation 110 / 130).
- F2 (low): accepted as a documentation gap. `GET /export` has a consumer: `exportCsv` (`apps/web/src/features/forecast/rm/rm.service.ts:76`) called by `use.planning-report.ts`. The ui.md CSV row now names it.

## Candidate lessons

- None new: an AC that points to another page without numbers is covered by feature-discovery step 4 (compute every number).
