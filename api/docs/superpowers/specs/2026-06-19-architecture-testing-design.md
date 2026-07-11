# Architecture Testing (ArchUnitTS + ts-morph) — Design Spec

**Date:** 2026-06-19
**Status:** Draft — pending review
**Scope:** Backend (`api/`) only
**Source areas:** `src/test/arch/` (new), `scripts/check-conventions.ts` (rewrite)
**Skills enforced:** `backend-dev-flow`, `backend-schema-dto`, `backend-service`, `backend-controller-routes`, `backend-code-review` (+ refs `architecture-rule.md`, `repositories-rule.md`), `backend-type-safety`

---

## 1. Overview

Backend SOP saat ini hidup di dokumen skill (`.claude/skills/backend-*`) dan di-review manual. Tujuan proyek ini: mengubah subset SOP yang **dapat ditegakkan mesin** menjadi **uji otomatis** yang menggagalkan build saat kode melenceng dari arsitektur — terutama penting karena volume kode AI-generated meningkat (use-case utama ArchUnitTS).

Aturan SOP terbelah dua jenis, ditangani dua alat berbeda dalam **satu spec, dua fase**:

| Jenis | Contoh | Alat | Fase |
|---|---|---|---|
| **Struktural** — graf-import, penamaan, lokasi-file, siklus | arah layer, lib agnostik, DB-isolation | **ArchUnitTS** (`archunit@2.3.0`) | **1** |
| **Semantik** — isi fungsi (call/return/wrap) | R002–R007 (logActivity, $transaction, ApiResponse, DTO pair, default-export, try/catch) | **ts-morph / TS Compiler API** di `scripts/check-conventions.ts` | **2** |

**Prinsip kunci:** ArchUnitTS **perlu tapi tidak cukup**. Dia mengunci tulang-punggung arsitektur; semantik R002–R007 tetap butuh AST linter. Spec ini mendokumentasikan pembagian itu eksplisit agar tidak ada asumsi cakupan palsu.

### Non-goals

- No-`any` / type-safety — sudah ditegakkan `tsc --noEmit` (`backend-type-safety`).
- Runtime behavior, performance test, integration test — milik `backend-testing`.
- Frontend (`web/`) — di luar lingkup.
- Index design / query plan — milik `backend-database` (review manual + `EXPLAIN ANALYZE`).

---

## 2. Keputusan Desain

### 2.1 ArchUnitTS via `bun test` + `.check()` (bukan `toPassAsync`)

**Konteks:** ArchUnitTS resmi mendukung Jest/Vitest/Jasmine/Mocha. Stack ini wajib `bun test` (CLAUDE.md + `backend-dev-flow`). Matcher `toPassAsync()` terikat framework.

**Keputusan:** pakai method universal `.check(): Promise<Violation[]>` + `expect(...).toEqual([])`. Inti library = analisis AST murni (runtime-agnostic); hanya matcher yang framework-coupled, dan `.check()` melewatinya.

**Bukti (PoC, 2026-06-19):** `import 'archunit'` (memuat `setup` matcher) **tidak crash** di Bun. Tiga aturan nyata (`haveNoCycles`, naming, `dependOnFiles`) jalan via `.check()` dan balikan array. Negative-control (paksa gagal) hasilkan 7 violation — membuktikan engine benar-benar membaca file project, bukan glob kosong. **Risiko kompatibilitas Bun = lunas.**

### 2.2 DB-isolation lewat modul lokal `config/prisma.ts`

**Konteks:** ArchUnitTS "only checks internal dependencies ... ignores external libraries." Jadi import paket eksternal (`hono`, `@prisma/client`) **tak dapat** dicek archunit.

**Keputusan:** manfaatkan fakta bahwa Prisma diakses lewat **modul lokal** `src/config/prisma.ts` (`export default prisma`; semua consumer `import prisma from ".../config/prisma.js"`). Maka "hanya service yang sentuh DB" dapat ditegakkan sebagai **dependency internal** terhadap file lokal itu. Aturan yang menyentuh import eksternal murni (mis. "service ⊥ `hono` Context") **ditunda ke Fase 2 / ESLint** dan dicatat sebagai keterbatasan.

### 2.3 Fase 2 di `scripts/check-conventions.ts`, bukan file baru

**Konteks:** Skill `backend-*` sudah merujuk `bun run check:conventions --rule R00X` di langkah MANDATORY mereka. File `scripts/check-conventions.ts` ada tapi stub (`console.log('not implemented yet')`). Berbeda dari `src/lib/prisma-errors.ts` (mapper error Prisma P2002/P2025 — tetap dipakai service).

**Keputusan:** bangun ulang stub jadi linter nyata. Memenuhi referensi skill yang sudah ada → tidak ada path baru yang harus disosialisasikan ulang.

### 2.4 ts-morph vs raw TS Compiler API (Fase 2)

`typescript` sudah devDependency (Compiler API tersedia, nol dep baru). `ts-morph` lebih ergonomis tapi +1 dep. **Keputusan ditunda ke plan Fase 2** — default rekomendasi `ts-morph` (visitor & query lebih ringkas, mempercepat 6 rule), fallback raw TS API bila ingin nol-dep.

---

## 3. Fase 1 — ArchUnitTS Rule Set

**Lokasi test:** `src/test/arch/`, dijalankan `bun test`. Helper bersama `src/test/arch/_helpers.ts`:

```ts
import { expect } from "bun:test";
type Checkable = { check: (o?: unknown) => Promise<unknown[]> };
export const expectNoViolations = async (rule: Checkable): Promise<void> => {
    const violations = await rule.check();
    expect(violations).toEqual([]);
};
```

**Eksklusi global:** `_temp/**`, Prisma generated client, `src/test/**` (kecuali `src/test/arch/**` sendiri). Diterapkan via opsi `{ except: { inPath: ... } }` pada selektor.

### 3.1 Daftar aturan

| ID | Aturan | Ekspresi ArchUnitTS (sketsa) | Sumber SOP |
|---|---|---|---|
| **L1** | `*.schema.ts` tidak boleh import `*.service.ts` / `*.controller.ts` / `*.route.ts` (schema = layer terbawah) | `projectFiles().withName('*.schema.ts').shouldNot().dependOnFiles().withName('*.service.ts')` (×3 target) | `architecture-rule.md` "Preserve layer dependency direction"; `backend-schema-dto` |
| **L2** | `*.service.ts` tidak boleh import `*.controller.ts` / `*.route.ts` | idem | `architecture-rule.md`; `backend-service` |
| **L3** | `*.controller.ts` tidak boleh import `*.route.ts` | idem | `architecture-rule.md`; `backend-controller-routes` |
| **D1** | DB-isolation: `*.controller.ts` / `*.route.ts` / `*.schema.ts` tidak boleh import `src/config/prisma.ts` (hanya `*.service.ts` + worker/processor) | `withName('*.controller.ts').shouldNot().dependOnFiles().inPath('src/config/prisma.ts')` (×3) | `backend-service` "satu-satunya layer sentuh DB"; `repositories-rule.md` |
| **B1** | `src/lib/**` tidak boleh import `src/modules/**` (lib business-agnostic) | `inFolder('src/lib/**').shouldNot().dependOnFiles().inFolder('src/modules/**')` | `architecture-rule.md` "Keep libs business-agnostic" |
| **C1** | `src/modules/**` tanpa siklus import | `inFolder('src/modules/**').should().haveNoCycles()` | `backend-service` §C readability; general |
| **C2** | `src/lib/**` tanpa siklus import | `inFolder('src/lib/**').should().haveNoCycles()` | lib reusable harus asiklik |
| **N1** | File `*.{service,controller,schema,route}.ts` hanya ada di bawah `src/modules/**` | `withName('*.service.ts').should().inFolder('src/modules/**')` (×4) | `backend-dev-flow` arsitektur direktori |
| **N2** | Larang layer repository terpisah: tidak ada `*.repository.ts` mana pun + tidak ada folder `repositories/` di modules | naming rule negatif (lihat 3.3) | `repositories-rule.md` "jangan repo layer terpisah" |
| **S1** | Isolasi antar-fitur: service satu fitur tidak boleh import service fitur lain — **mulai report-only** | `projectSlices().definedBy('src/modules/application/(*)/**')` + larangan `dependOnSlices` antar-slice; API persis difinalkan di plan | `backend-dev-flow` batas modul (turunan) |

### 3.2 Pembagian file test

- `layers.arch.test.ts` — L1, L2, L3, D1
- `dependencies.arch.test.ts` — B1, C1, C2
- `naming.arch.test.ts` — N1, N2
- `slices.arch.test.ts` — S1

### 3.3 Catatan implementasi per-aturan

- **D1 — scope worker:** `src/modules/application/master/exchange-rate/exchange-rate.worker.ts` mengimpor prisma secara sah (pipeline async). D1 hanya menargetkan suffix `controller`/`route`/`schema`, jadi worker tidak terkena. Tidak perlu exception.
- **N1/N2 — allowlist suffix:** file non-kanonik sah di `modules/**`: `app.routes.ts` (aggregator), `*.utils.ts`, `*.worker.ts`, `me.shared.ts`. N1 bersifat **positif** (memastikan 4 suffix kanonik tinggal di modules), bukan "semua file harus 4 suffix" — jadi non-kanonik tidak memicu false-positive. N2 melarang token `repository` secara eksplisit.
- **S1 — report-only dulu:** `me/address` dan `master/exchange-rate` ber-nested; aturan cross-feature berisiko false-positive (shared via `lib` itu sah). Fase 1 menjalankan S1 sebagai **logging non-failing** (`console.log` jumlah pelanggaran) sampai divalidasi terhadap codebase; baru dipromosikan ke assert bila bersih. Keputusan promosi dicatat di plan.

### 3.4 Keterbatasan Fase 1 (didokumentasikan, bukan bug)

Aturan berikut **tak dapat** ditegakkan ArchUnitTS (import eksternal / semantik) — diserahkan ke Fase 2 atau ESLint:

- "service ⊥ `hono` `Context`" (import eksternal `hono`). *Codebase saat ini sudah bersih — tak ada service import Context.*
- "hanya service import `@prisma/client`" (import eksternal). D1 menutup proxy lokalnya (`config/prisma.ts`), bukan paket mentah.

---

## 4. Fase 2 — ts-morph Convention Linter

**File:** `scripts/check-conventions.ts` (rewrite stub) + opsional `scripts/conventions/<rule>.ts` (satu modul per rule untuk keterbacaan). Tiap rule = visitor/predikat AST atas file target.

### 4.1 Daftar rule

| ID | Cek | Target file | Severity |
|---|---|---|---|
| **R002** | Handler mutasi (terdaftar di `*.route.ts` sebagai POST/PUT/PATCH/DELETE) memuat call `logActivity` / `logActivityFor` | `*.controller.ts` | error |
| **R003** | Method service dengan ≥2 call mutasi Prisma (`create/update/delete/upsert/createMany/...`) terbungkus `prisma.$transaction` | `*.service.ts` | error |
| **R004** | Handler return lewat `ApiResponse.sendSuccess`, tidak ada `c.json(` | `*.controller.ts` | error |
| **R005** | Tiap `export const XSchema` punya `export type XDTO = z.input<typeof XSchema>` (atau `z.infer` untuk Response); larang derived `RequestCreate*`/`RequestUpdate*` | `*.schema.ts` | error |
| **R006** | Ada `export default` | `*.route.ts` | error |
| **R007** | Single `update`/`delete`/`upsert` (di luar `$transaction`) terbungkus try/catch yang memetakan P2025/P2002 (boleh via helper `prisma-errors.ts`) | `*.service.ts` | warn |

### 4.2 CLI & output

```bash
bun run check:conventions                 # semua rule
bun run check:conventions --rule R002     # subset (dipakai langkah MANDATORY skill)
bun run check:conventions --rule R002 --rule R004
```

- **Output:** satu baris per pelanggaran — `path:line: [Rxxx] <pesan> (<severity>)`.
- **Exit code:** non-nol bila ada ≥1 `error` (gate CI). `warn` tidak menggagalkan exit (tetap dicetak).
- **Discovery file:** glob `src/modules/**/*.{controller,service,schema,route}.ts` lewat ts-morph `Project` / TS program; hormati `tsconfig.json`.

### 4.3 Resolusi handler→HTTP-method (R002)

R002 perlu tahu method HTTP sebuah handler. Sumber kebenaran = `*.route.ts` (`route.post(...)`, `route.patch(...)`). Linter mem-parse `*.route.ts` untuk memetakan handler symbol → verb, lalu hanya menuntut `logActivity` pada handler ber-verb mutasi. Handler GET dikecualikan.

---

## 5. Integrasi & Enforcement

- **Fase 1** jalan otomatis sebagai bagian `bun test` (sudah di CI via `bun run test`). Tambahan ~4–6 dtk (ekstraksi graph di-cache antar aturan dalam satu run).
- **Fase 2** = step CI terpisah `bun run check:conventions` (exit-code gate). Opsional pre-commit hook menyusul (di luar lingkup spec ini).
- **Keadaan awal:** plan step pertama tiap fase menjalankan SELURUH aturan terhadap codebase saat ini. PoC menunjukkan 0 violation untuk 3 aturan; sisanya divalidasi di plan. Bila ada violation lama (mis. B1/D1): putuskan **fix kode** atau **exception terdokumentasi** (`{ except: ... }` untuk archunit; allowlist untuk linter). Setiap exception wajib komentar alasan.

---

## 6. Manifest File

**Fase 1**
- `src/test/arch/_helpers.ts` (baru) — `expectNoViolations`.
- `src/test/arch/layers.arch.test.ts` (baru) — L1–L3, D1.
- `src/test/arch/dependencies.arch.test.ts` (baru) — B1, C1, C2.
- `src/test/arch/naming.arch.test.ts` (baru) — N1, N2.
- `src/test/arch/slices.arch.test.ts` (baru) — S1 (report-only).
- `src/test/arch/poc.arch.test.ts` (hapus) — digantikan suite final.
- `package.json` — devDep `archunit` (sudah terpasang).

**Fase 2**
- `scripts/check-conventions.ts` (rewrite) — orchestrator + CLI `--rule`.
- `scripts/conventions/<rule>.ts` (baru, opsional) — satu modul per R-rule.
- `package.json` — devDep `ts-morph` (atau pakai `typescript` yang sudah ada).

**Docs**
- `docs/conventions/architecture-tests.md` (baru) — peta aturan→SOP + pembagian struktural/semantik + cara menjalankan + cara menambah exception.

---

## 7. Verifikasi / Definition of Done

**Fase 1**
- [ ] `bun test src/test/arch/` hijau (atau violation lama sudah di-fix / di-exception berkomentar).
- [ ] Tiap aturan punya negative-control mental: terbukti membaca file (bukan glob kosong).
- [ ] `poc.arch.test.ts` terhapus.
- [ ] Dokumen peta aturan→SOP ada.

**Fase 2**
- [ ] `bun run check:conventions` jalan, exit non-nol saat ada error sintetis, exit nol pada codebase bersih.
- [ ] `--rule` filter berfungsi sesuai langkah MANDATORY skill.
- [ ] R002–R007 masing-masing punya fixture/uji positif+negatif.
- [ ] `tsc --noEmit` hijau (linter sendiri type-safe, no-`any`).
