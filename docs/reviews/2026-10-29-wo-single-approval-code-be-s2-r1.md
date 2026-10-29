# CODE review be r1 — wo-single-approval, slice s2-purchase-services

Reviewed commit: c2ededc3 (worktree ERP-FLAMBOYAN-wosa-be) · Reviewer: codex-cli 0.165.0 `exec -s read-only` · Model: gpt-6.1-sol · Effort: medium (user choice 2026-10-29) · Mode: read-only
An earlier run of this slice with AGY gpt-oss-120b-medium is kept as history: `2026-10-29-wo-single-approval-code-be-s2-r1-gptoss.md` (0 of 4 findings accepted).

## Reviewer reply (verbatim)

Verdict: REVISE

Summary: [Certain] Review c2ededc3 menemukan satu inversi lock berpotensi deadlock dan satu penyimpangan prioritas error. Temuan medium perlu diperbaiki.

Findings:
- id: F1
  severity: medium
  rule: D14, T07; README SOP D14, BR12
  path: apps/api/src/modules/application/purchase/po/po.service.ts:1881
  evidence: |
    `candidateHooks?.assert(tx)` berjalan sebelum `lockAllocatedWorkOrders(...)`.
    Hook memanggil `assertCandidateSupplierScope`, yang mengunci WO pilihan dengan `FOR UPDATE`
    (`po/candidates/candidates.service.ts:504,521`). Jadi urutan aktual dapat menjadi WO2 → WO1,
    meskipun helper berikutnya memakai `ORDER BY id`.

    Skenario: draft A memiliki alokasi WO1 dan menerima kandidat WO2, dengan WO1.id < WO2.id.
    PO B milik supplier berbeda memiliki alokasi kedua WO. Tanggal PO berbeda bulan memungkinkan
    keduanya melewati pemeriksaan PO aktif per bulan. Semua alokasi tetap di bawah kapasitas WO.
    Merge A mengunci WO2 melalui hook. Cancel B mengunci WO1 lalu menunggu WO2
    (`po.service.ts:1635`). Merge A kemudian menunggu WO1 pada lock gabungan.
    Terbentuk siklus A → B → A; PostgreSQL membatalkan salah satu transaksi.
    Delete draft B memiliki pola lock serupa.
  fix: |
    Ambil seluruh lock WO lama dan baru dalam urutan ID sebelum hook kandidat mengunci WO pilihan.
    Terapkan urutan konsisten juga pada create. Tambahkan tes held-lock untuk merge kandidat melawan
    cancel/delete lintas supplier dengan dua WO.

- id: F2
  severity: low
  rule: Plan N4; flow.md — Completeness gate
  path: apps/api/src/modules/application/purchase/po/approval/approval.service.ts:288
  evidence: |
    `assertDecisionHierarchy(...)` berjalan sebelum `runPublishChecks(...)` pada baris 291.
    Kontrak menetapkan gate → FG destination → commitment → hierarchy.
    Aktor dengan permission approve tetapi hierarchy tidak memenuhi, pada PO yang juga tidak lengkap,
    menerima 403 PURCHASE_APPROVAL_HIERARCHY; kontrak menetapkan 422 PO_INCOMPLETE terlebih dahulu.
  fix: |
    Selaraskan prioritas dengan flow.md dan N4. Tambahkan tes ketika kegagalan completeness
    dan hierarchy terjadi bersamaan.

Coverage: Seluruh 20 file dalam `be-s2.txt` dibaca penuh, per file dalam potongan maksimal 150 baris. Cakupan: mapper/internal shared; amend; approval, completeness, decision request; candidates; deleted-draft; PO service/controller/routes; settings. Lima dokumen modul, seluruh plan, SOP decisions, AGENTS.md, CLAUDE.md, product context, katalog aturan, checklist code/security/auth, testing policy, dan security evidence diperiksa. Referensi tes diperiksa secara terarah untuk mengonfirmasi temuan; audit lengkap tes termasuk slice lain.

### Coverage (owasp.md)

- Idempotency: not found: submit/approve mewajibkan key pada route; replay dilakukan setelah lock PO; response disimpan dalam transaksi; replay melewati activity log.
- Race conditions: found: F1, hook kandidat mendahului urutan lock gabungan. Conditional writes dan lock publish/bulk turut diperiksa.
- N+1: not found: bulk memakai operasi set-based; detail menghitung reserved quantity secara batch; tidak ada query baru per baris.
- A01 Access control / API1 / API5 / API7: not found: route memakai permission eksplisit, service memeriksa kategori, bulk menyamarkan kategori asing sebagai NOT_FOUND. Tenant n/a, S09; tidak ada URL outbound.
- A02 Misconfiguration / API8: not found: tidak ada perubahan CORS, security headers, atau route publik dalam slice.
- A03 Supply chain: n/a: slice tidak mengubah dependency atau lockfile.
- A04 Cryptography: n/a: tidak ada perubahan credential, token, atau kriptografi.
- A05 Injection: not found: SQL memakai tagged templates/Prisma.sql; fragmen dinamis berasal dari pilihan kode tetap; tidak ada header atau redirect baru.
- A06 Insecure design / API6: found: F1. Pemilihan flag, completeness, permission amend/publish, dan AB1–AB7 diperiksa; self-publish merupakan risiko yang sudah diterima.
- A07 Authentication / API2: not found: identitas berasal dari Context; tidak ada mekanisme autentikasi baru. Referensi tes 401/403 memakai token non-system untuk penolakan permission.
- A08 Data integrity: found: F1. Status, nomor, snapshot, history, dan decision request ditulis dalam transaksi; tidak ada posting stok baru.
- A09 Logging and alerting: not found: mutation handler mencatat activity; replay melewatinya. Truncation log bulk merupakan low yang sudah diterima pada security evidence. Alerting tidak berubah.
- A10 Exceptional conditions: found: F2, prioritas error menyimpang. Error bisnis memakai AppError; tidak ditemukan kebocoran stack atau Prisma text baru.
- API3 Object properties: not found: input melalui validate/getValidated; response dipetakan; tambahan field berada pada level PO, bukan nested strict schemas.
- API4 Resource consumption: not found: bulk dibatasi 100 melalui kontrak; query bulk dibatasi kumpulan ID; list tetap memakai pagination. Gap timeout database merupakan gap katalog.
- API9 Inventory: not found: tiga bulk endpoint dan settings tercatat pada api.md; tidak ada route debug baru. Pembaruan Postman dijadwalkan T16, di luar scope.
- API10 Third-party APIs: n/a: slice tidak menambah konsumsi API eksternal; publish membaca snapshot rate tersimpan.

Abuse-case walk:

| Jalur | Tamper | Repeat | Low privilege | Scope | Amount | Posted | File/CSV |
|---|---|---|---|---|---|---|---|
| Submit | Status/nomor server | Key + replay | order + publish saat flag off | Kategori | Gate + Decimal | DRAFT saja | n/a |
| Approve | Status server | Key + replay | approve + SoD/hierarchy | Kategori | Gate + commitment | PENDING saja | n/a |
| Amend | BR11 pada hasil | Version guard | amend | Kategori/item PO | Bounds + Decimal | Perubahan terbatas sesuai desain | n/a |
| Create/replace/financials | Flags diperiksa | Version untuk edit | write | Supplier/kategori | Bounds + alokasi | DRAFT saja | n/a |
| Bulk approve | State/periode dari DB | Guard status/version | candidate-approve | NOT_FOUND | Maksimal 100 | DRAFT WO saja | n/a |
| Cancel/delete | ID baris diperiksa | Version guard | order/delete | Kategori/PO | Batas cancellation | Status guard | n/a |

Limitations: Tes, gate, git, dan operasi tulis tidak dijalankan. Siklus F1 berasal dari analisis statis, belum direproduksi. Binding worktree ke c2ededc3 mengikuti snapshot yang diberikan. `RTK.md` tidak tersedia pada root. Review ini hanya mencakup slice s2, bukan persetujuan seluruh track atau hasil CI.


## Dispositions (author)

- F1 (medium, D14, T07, BR12) — **accepted.** Reproduced first: new held-lock test
  `apps/api/src/test/purchase/po/candidates/candidates.merge-lock-order.test.ts` (merge into draft A adds the higher WO while
  cancel of PO B holds both WOs) deadlocked with `40P01` in 2 of 2 runs. Fix: `replaceDraft` takes the id-ordered
  `lockAllocatedWorkOrders` (old and new WOs) before `candidateHooks.assert`; `createDraft` locks the body's WOs in id order
  before the hook. The hook then re-locks a row the transaction already holds. After the fix: 3 of 3 runs pass;
  `src/test/purchase` 692/692; `typecheck:heap` clean. The cancel and delete paths already lock in id order.
- F2 (low, plan N4, flow.md) — **accepted as a docs fix.** Approve on `main` already runs SoD and hierarchy before the item
  locks (`approval.service.ts` on `origin/main`, line 191 before 192). Keeping it first refuses an approver without the
  right before any RM or WO row lock, so it holds fewer locks. flow.md → Completeness gate now states this order.
  No code change.
