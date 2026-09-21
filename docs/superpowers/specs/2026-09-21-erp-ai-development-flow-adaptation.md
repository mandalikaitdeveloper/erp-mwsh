# ERP AI Development Flow Adaptation Roadmap

**Tanggal:** 2026-09-21  
**Status:** Roadmap/mapping document  
**Reference:** `/Users/mandalika/Documents/sirkulasi-turbo/docs/ai-development-flow.md`

## 1. Tujuan

Dokumen ini memetakan gap dokumentasi workflow AI antara ERP dan
SIRKULASI-Turbo. Dokumen ini menjadi panduan sebelum `docs/ai-development-flow.md`
ERP diperluas; ia tidak mengubah lifecycle, skill, atau kode aplikasi secara
langsung.

Target akhirnya adalah canonical flow ERP yang memiliki prosedur operasional
sejelas SIRKULASI-Turbo, tetapi tetap konsisten dengan monorepo Bun,
`@erp/shared`, Hono/Prisma, TanStack Start, RBAC, testing policy, dan domain ERP.

## 2. Batas adaptasi

### Pertahankan dari ERP

- Communication Rules, CodeGraph, dan Karpathy Coding Guidelines.
- Trunk-based branch model dengan `main` sebagai default base.
- Database → shared contract → parallel BE/FE consumer gate.
- `.agents/skills/` sebagai source canonical dan mirror `.claude/skills/`.
- `@erp/shared` sebagai canonical wire contract.
- Backend/frontend SOP dan testing policy yang sudah berlaku.
- Explicit execution mode: `PENDING` harus berhenti sampai user memilih mode.

### Adaptasi dari SIRKULASI-Turbo

- Quick entry decision untuk feature, bug, docs/config, atau investigation.
- Phase 0 session/branch/context gate.
- Phase 1 design/debug, Phase 2 contract lock, Phase 3 plan/execution setup.
- Diagram dan tabel per-layer backend/frontend.
- TDD/review protocol, verification gate, failure recovery, anti-patterns,
  Definition of Done, dan skill catalog.

### Jangan disalin langsung

- Veterinary, clinic, Member, OWNER, tenant, dan single-device session rules.
- Asumsi bahwa Mandalika, Flamboyan, atau Performance adalah identitas produk
  atau tenant bawaan.
- RTK command prefix atau tooling yang tidak tersedia/diwajibkan ERP.
- Design token, palette, typography, dan aturan visual SIRKULASI sebelum
  diputuskan untuk ERP.

## 3. Status dokumen ERP saat ini

| Artefak | Status ERP | Peran saat adaptasi |
|---|---|---|
| `docs/ai-development-flow.md` | Ada, 237 baris | Canonical lifecycle; perlu diperluas bertahap |
| `docs/product-context.md` | Ada, ERP-neutral | Sumber identitas, vocabulary, domain boundary, status capability |
| `.agents/prompt-brainstorming.md` | Ada | Handoff design/spec/plan, mode tetap `PENDING` |
| `.agents/prompt-execution.md` | Ada | Handoff eksekusi dan explicit mode gate |
| `docs/conventions/testing-policy.md` | Ada | Authority untuk scope TDD dan visual verification |
| `docs/conventions/sop-design-rules.md` | Ada | Backend design-time compliance |
| `docs/conventions/frontend-sop-design-rules.md` | Ada | Frontend design-time compliance |
| `docs/DESIGN.md` | Belum ada | Gap UI yang sengaja ditunda |
| `docs/design.rules.json` | Belum ada | Gap automation UI yang sengaja ditunda |
| `.design-config.ts` | Belum ada | Gap design config yang sengaja ditunda |
| `docs/module/**` | Belum menjadi standar ERP | Gap dokumentasi module/contract |
| `docs/testing/**` | Belum menjadi playbook | Gap testing scenario khusus |

## 4. Matriks mapping canonical flow

| SIRKULASI-Turbo | Kondisi ERP | Keputusan ERP | Target artefak |
|---|---|---|---|
| §1 Authority | Sudah ada, tetapi ringkas | Pertahankan `docs/ai-development-flow.md` sebagai satu authority dan jelaskan routing | `docs/ai-development-flow.md` |
| §2 Quick Entry Decision | Belum ada | Tambahkan decision tree untuk feature, bug, docs/config, review, dan investigation | Canonical flow + prompt templates |
| §3 End-to-End Flow | Ada lifecycle ringkas | Tambahkan diagram fase dari context sampai finish/PR | Canonical flow |
| §4 Phase 0 Session/Branch Gate | Branch gate ada di `start-feature`; context tersebar | Satukan skill invocation, branch/status, context load, mode handoff, baseline check | Canonical flow |
| §5 Phase 1 Design/Debug | Skill tersedia, prosedur tersebar | Bedakan jalur brainstorming/spec dan systematic debugging dengan stop conditions | Canonical flow + prompt templates |
| §6 Phase 2 Contract Lock | Database/shared gate ada | Tambahkan evidence, no-change decision, shared commit, dan contract drift handling | Canonical flow |
| §7 Phase 3 Plan/Execution Setup | Plan dan execution prompt ada | Tambahkan worktree policy, executor choice, task ownership, dan PENDING gate | Canonical flow |
| §8 Sequential vs Parallel | Aturan ada di `.claude/CLAUDE.md` | Duplikasi hanya sebagai operational summary; canonical rule tetap satu | Canonical flow |
| §9 Backend Flow | Skill map ada | Tambahkan diagram, layer table, conditional imports/exports/sheet-sync/RBAC, verification | Canonical flow |
| §10 Frontend Flow | Skill map ada | Tambahkan diagram, layer table, visual verification, conditional RBAC/refactoring | Canonical flow |
| §11 TDD/Per-task Review | Testing policy dan review skills ada | Tambahkan RED/GREEN dan urutan spec-compliance → quality review | Canonical flow |
| §12 Whole-track/branch review | Review skills ada | Wajibkan base SHA, evidence table, review closure, re-review | Canonical flow + plan |
| §13 Verification Gate | `check:workflow` dan CI ada | Tambahkan command matrix ERP dan aturan fresh evidence/cache | Canonical flow |
| §14 Definition of Done | Readiness vocabulary ada | Tambahkan DoD untuk code, docs, contract, config, dan UI | Canonical flow |
| §15 Failure/Recovery | Tersebar di skills | Satukan baseline failure, contract drift, conflict, review, gate, push/PR recovery | Canonical flow |
| §16 Anti-patterns | Ada sebagian di skills | Buat daftar anti-pattern lintas lifecycle tanpa menyalin seluruh skill | Canonical flow |
| §17 Skill Catalog | Catalog tidak ada | Tambahkan catalog by role yang menunjuk skill, bukan menyalin isinya | Canonical flow |

## 5. Keputusan ERP yang harus dikunci

### 5.1 Entry decision

Agent harus mengklasifikasikan permintaan sebelum memilih skill:

```text
product feature/module -> start-feature -> brainstorming -> spec -> plan
bug/unexpected behavior -> systematic-debugging -> evidence -> fix plan
docs/config/tooling -> context -> scoped plan -> verification
review/audit -> applicable review skill -> findings -> remediation decision
```

Jika scope mencakup lebih dari satu subsystem independen, pecah menjadi
beberapa spec/plan sebelum implementasi.

### 5.2 Mode dan executor

- Authoring spec/plan tidak memilih mode; plan menyimpan `PENDING`.
- Execution handoff meminta mode eksplisit: `1 = FULL EXECUTION`, `2 =
  STEP-BY-STEP`.
- Executor (inline Codex, subagent-driven, atau executor lain) berbeda dari
  mode. Executor tidak boleh mengisi mode secara implisit.
- FULL tetap berhenti untuk ambiguity material, failed baseline, security/code
  review gate, missing authority, atau external blocker.

### 5.3 Database/shared contract fork

- Database owner wajib mencatat migration/generation atau keputusan no-change.
- Shared contract owner memakai `backend-schema-dto` dan
  `frontend-schema-dto`; contract harus dites dan dikomit.
- BE/FE consumer baru boleh berjalan paralel setelah handoff contract.
- Contract drift menghentikan consumer terdampak sampai contract diverifikasi
  dan handoff baru dicatat.

### 5.4 Evidence

Setiap task/layer harus dapat menunjukkan owner, mode, base/contract commit,
skill, file, command, exit result, test/visual evidence, review findings, dan
risiko yang tersisa. Nama skill tanpa bukti tidak dianggap compliance.

## 6. Fase implementasi dokumentasi

### Fase A — Canonical flow core

Tambahkan quick entry, Phase 0–3, end-to-end diagram, explicit mode gate, dan
parallel/sequential decision. Tidak mengubah behavior aplikasi.

**Exit criteria:** agent dapat menentukan entry path, branch gate, context gate,
mode gate, dan prerequisite gate hanya dari canonical flow.

### Fase B — Backend/frontend operational tables

Tambahkan tabel layer untuk backend dan frontend dengan input gate, skill,
output, dependency/parallelism, checkpoint, dan verification. Masukkan
conditional skills yang benar-benar tersedia di ERP.

**Exit criteria:** setiap layer di canonical flow menunjuk skill yang ada dan
command/verification yang relevan untuk ERP.

### Fase C — Review, TDD, verification, recovery

Tambahkan RED/GREEN policy, review order, whole-branch evidence, command matrix,
Definition of Done, failure/recovery, anti-patterns, dan readiness terms.

**Exit criteria:** implementer dapat membedakan implementation complete, ready
for PR, ready to merge, dan ready to deploy dengan evidence yang jelas.

### Fase D — Module documentation standard

Buat template ERP untuk module README, scope/contract, backend integration,
frontend integration, error/auth matrix, testing matrix, dan Postman/API
collection bila relevan. Gunakan domain ERP; jangan menyalin module promotion
SIRKULASI sebagai domain.

**Exit criteria:** satu module ERP yang dipilih dapat menghasilkan dokumentasi
contract-first yang dapat dibaca BE dan FE.

### Fase E — Frontend design system

Setelah keputusan visual ERP dibuat, buat `docs/DESIGN.md`,
`docs/design.rules.json`, dan `.design-config.ts`. Integrasikan dengan
`frontend-ui-design`, visual/browser verification, dan lint/architecture gate
bila tersedia.

**Exit criteria:** aturan UI ERP memiliki token, accessibility, responsive,
component-size, form/error, dark-mode, dan machine-readable enforcement yang
teruji.

### Fase F — Testing playbook

Tambahkan `docs/testing/` hanya untuk prosedur yang belum cukup dijelaskan oleh
`testing-policy.md`: browser/UI, API integration, import/export round-trip,
queue/worker, dan domain-risk scenarios.

**Exit criteria:** setiap kategori perubahan ERP memiliki verification recipe
yang konsisten dengan testing policy.

## 7. Urutan dependency

```text
Fase A: canonical flow core
  -> Fase B: BE/FE operational tables
  -> Fase C: review/TDD/verification/recovery
  -> Fase D: module documentation
  -> Fase E: design system (parallel with D when visual decisions are ready)
  -> Fase F: testing playbook (after testing-policy gaps are identified)
```

Fase D–F tidak boleh mengubah product context, RBAC, atau testing policy secara
diam-diam. Perubahan aturan lintas domain membutuhkan spec terpisah.

## 8. Acceptance criteria keseluruhan

- Canonical flow ERP mencapai cakupan section setara SIRKULASI tanpa membawa
  domain atau tooling SIRKULASI.
- Semua phase dan layer memiliki owner, input gate, output, dependency,
  verification, dan stop condition.
- Explicit mode gate konsisten di canonical flow, prompt, dan dev-flow skills.
- Database/shared-contract/parallel-consumer gate tetap konsisten dengan ERP.
- Product context tetap ERP-neutral dan membedakan implemented versus target.
- `DESIGN.md` dan machine rules hanya diwajibkan setelah artefaknya dibuat dan
  disetujui.
- Module docs dapat mengunci BE↔FE contract sebelum implementation tracks.
- Testing playbook tidak menduplikasi atau menurunkan standar dari
  `docs/conventions/testing-policy.md`.
- `bun run check:workflow`, relevant convention checks, dan documentation/link
  checks lulus untuk setiap fase yang selesai.
- Diff setiap fase hanya berisi artefak yang tercantum dalam plan fase tersebut.

## 9. Non-goals

- Tidak mengubah kode aplikasi atau business behavior.
- Tidak menyalin `docs/ai-development-flow.md` SIRKULASI secara utuh.
- Tidak membuat aturan tenant/member/veterinary untuk ERP.
- Tidak menambah RTK.
- Tidak membuat design system sebelum keputusan UI ERP disetujui.
- Tidak mengklaim workflow membuat semua model selalu patuh atau menghapus
  seluruh defect.

## 10. Open decisions sebelum implementasi fase berikutnya

1. Apakah canonical flow ERP akan mempertahankan bahasa Indonesia, Inggris,
   atau bilingual seperti dokumen saat ini?
2. Module ERP pertama mana yang menjadi contoh untuk template `docs/module/`:
   Purchase, Inventory, RBAC, atau module lain?
3. Apakah frontend design system ERP akan memakai token existing atau memulai
   token baru yang didokumentasikan dari awal?
4. Apakah `docs/testing/` diperlukan sekarang, atau cukup setelah satu gap
   testing berulang terbukti?
5. Apakah command matrix canonical flow harus mencakup full monorepo gate saja,
   atau juga command per package/module?
