# PLAN review r1 — purchase-ready-wo-endpoint-removal

Reviewed commit: 4fef5a81861709dd9945332c1b18aa86838fe044
Reviewer: Codex CLI 0.169.0, model gpt-6-luna, effort high, `codex exec -s read-only`
Author: claude:opus-5-5
Target: `docs/plans/2026-11-20-purchase-ready-wo-endpoint-removal.md` + `docs/modules/purchase/flow-simplify/`

## Reply

Verdict: REVISE  
Summary: [Certain] T7 lalu T6 menjaga kompilasi tiap commit, dan penghapusan mencakup semua caller runtime yang ditemukan. Ada dua celah verifikasi: cakupan QA rencana tidak mengikuti SOP QA modul, dan AC35 tidak secara eksplisit memeriksa kode `NOT_FOUND`.

Findings:
- id: F1
  severity: medium
  rule: feature-plan Task rules checklist; docs/qa/README.md
  path: docs/plans/2026-11-20-purchase-ready-wo-endpoint-removal.md:48
  evidence: T13 hanya mencantumkan AC35, AC36, AC29, dan AC30. Baris Execution Context 83 hanya menamai laporan QA “endpoint change”, sementara README modul:152 menetapkan cakupan QA 29 contoh Purchase dan 17 aturan. Checklist feature-plan mengharuskan Execution Context menyalin cakupan QA modul; QA README juga meminta kasus untuk setiap AC.
  fix: Cantumkan cakupan QA modul di Execution Context dan petakan seluruh AC yang diwajibkan ke T13, atau perbarui cakupan modul melalui proses desain yang disetujui.
- id: F2
  severity: low
  rule: -
  path: docs/plans/2026-11-20-purchase-ready-wo-endpoint-removal.md:41
  evidence: Verifikasi AC35 hanya menyebut tes yang gagal ketika route masih menjawab 200. AC35 di README modul:149 mensyaratkan `404 NOT_FOUND`, sehingga verifikasi belum menyatakan bahwa kode error juga diperiksa.
  fix: Minta tes AC35 memeriksa status 404 dan kode respons `NOT_FOUND`.

Coverage: AGENTS.md dan prompt review; rencana penuh; README bagian BR23, AC29, AC30, AC35, AC36, Q18, Q19, cakupan QA, dan sesi klarifikasi 2026-11-20; `api.md`; rencana bug terkait; catatan review DESIGN; route, controller, service, dan tes API kandidat; schema dan tes schema shared; aturan frontend lines 90–110; lesson L200; feature-plan Task rules; flow §2.0, §6.2, §7; pencarian caller `ReadyWorkOrder`, `listReadyWorkOrders`, dan `candidates/ready` di `apps/`, `packages/`, `scripts/`. HEAD cocok dengan commit yang ditinjau.

Limitations: Test dan gate tidak dijalankan sesuai instruksi.
## Dispositions

- F1 (medium): ACCEPTED. `feature-plan` checklist (SKILL.md:220, :228) requires the module QA scope and an AC/BR mapping. Fix: Execution Context copies the scope (29 examples, 17 rules); T13 and T14 split it into fresh cases (AC1–AC3, AC29, AC30, AC35, AC36; BR1, BR15, BR23) and carried PASS rows from `docs/qa/2026-11-19-purchase-flow-simplify.md`; note N5 gives the reason.
- F2 (low): ACCEPTED. T7 Verification now asserts status 404 and `code: "NOT_FOUND"`.

Candidate lessons: none (plan checklist item missed once; the checklist already holds the rule).
