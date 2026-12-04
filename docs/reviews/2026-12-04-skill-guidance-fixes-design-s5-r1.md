# DESIGN review s5, round 1

Reviewed commit: 0e02f00240898b20e802aa4ff46b4a62296976d4 · Reviewer: codex-cli 0.172.0, gpt-6.2-sol, effort high, read-only · Author: claude-opus-5.5
Slice files: see `/tmp/skill-guidance-fixes/files-s5.txt` (listed below)

- .agents/skills/frontend-auth/SKILL.md
- .agents/skills/frontend-auth/references/files.md
- .agents/skills/frontend-design/references/actions-and-messages.md
- .agents/skills/frontend-design/references/component-map.md
- .agents/skills/frontend-design/references/object-and-form.md
- .agents/skills/frontend-design/references/ux-writing.md
- .agents/skills/frontend-dev-flow/references/anti-patterns.md
- .agents/skills/frontend-dev-flow/references/react.md
- .agents/skills/frontend-dev-flow/references/rules.md
- .agents/skills/frontend-ui/references/components.md

## Reviewer reply

Verdict: REVISE  
Summary: **[Certain]** Perbaikan masih menyisakan panduan yang keliru tentang pencarian, autentikasi, urutan tombol dialog, dan perhitungan nilai bisnis di frontend.

Findings:

- id: F1
  severity: medium
  rule: FD04
  path: `.agents/skills/frontend-dev-flow/references/anti-patterns.md:20`
  evidence: Kedua file yang disebut tidak menunjukkan rangkaian bug yang sama. `use.recipe.ts:107–120` menyinkronkan input dari URL dan mencegah perubahan halaman saat mount. `po-deletion-audit-page.tsx:37–55` menerapkan pencarian lewat tombol `Cari`, tanpa debounce atau effect.
  fix: Pisahkan contoh debounce manual di resep dari input pencarian manual di audit PO. Selaraskan `frontend-route/references/search-state.md:84`, yang mengulang klaim tersebut.

- id: F2
  severity: medium
  rule: FS02
  path: `.agents/skills/frontend-auth/references/files.md:86`
  evidence: Contoh bootstrap masih memanggil `dedupRefresh` dengan satu argumen. `auth.refresh-lock.ts:42` mewajibkan argumen sesi. `auth.guard.ts:42–55` memakai `refreshForCurrentSession` dan memeriksa akun sebelum menyimpan token.
  fix: Ganti cuplikan lama dengan rujukan ke `resolveAuthToken`. Jelaskan penggunaan token efektif dan pemeriksaan sesi serta akun saat refresh.

- id: F3
  severity: medium
  rule: FS02
  path: `.agents/skills/frontend-auth/references/files.md:190`
  evidence: Panduan login mencantumkan `account_changed` dalam enum, tetapi uraian `beforeLoad` melewatkan kondisi tersebut. `apps/web/src/app/(auth)/login.tsx:26–39` melewati refresh dan redirect ketika notice atau `hasAccountChanged(context.store)` menunjukkan pergantian akun.
  fix: Dokumentasikan kedua kondisi `account_changed` sebelum aturan refresh dan redirect ke `/`.

- id: F4
  severity: medium
  rule: "-"
  path: `.agents/skills/frontend-design/references/object-and-form.md:147`
  evidence: Contoh `[Tinggalkan] [Batal]` dan `[Buang] [Batal]` masih menaruh aksi utama di kiri. Resep yang dirujuk di `frontend-forms/references/server-errors-and-dialogs.md:94–97` memasang `[Batal] [Tinggalkan]`.
  fix: Balik urutan pada kedua contoh sesuai keputusan F10 yang sudah disetujui.

- id: F5
  severity: low
  rule: "-"
  path: `.agents/skills/frontend-design/references/actions-and-messages.md:21`
  evidence: Instruksi baru berisi 28 kata. Klaim tentang posisi kiri ke kanan juga perlu batasan tata letak. `apps/web/src/components/ui/dialog.tsx:142` memakai `flex-col-reverse` pada layar sempit dan `sm:flex-row` pada layar lebih lebar.
  fix: Batasi aturan kiri ke kanan pada footer dialog horizontal. Jelaskan susunan vertikal dalam kalimat terpisah dan tandai aksi sekunder sebagai opsional.

- id: F6
  severity: medium
  rule: FA10
  path: `.agents/skills/frontend-dev-flow/references/react.md:76`
  evidence: Contoh berlabel `// Right` menghitung `const total = qty * price` di frontend. `frontend-dev-flow/references/rules.md:54` melarang frontend menghitung total bisnis.
  fix: Gunakan nilai turunan untuk tampilan dalam contoh `useEffect`, seperti label yang berasal dari props.

- id: F7
  severity: low
  rule: D07
  path: `.agents/skills/frontend-dev-flow/references/rules.md:54`
  evidence: Kalimat FA10 yang dipindahkan berisi 35 kata dan menyatakan bahwa semua nilai bisnis dihitung dengan `Prisma.Decimal`. ADR 0016 baris 31–34 mengizinkan float rounding untuk rumus perencanaan tertentu. `forecast.formula.utils.ts:38–45` memakai `Math.round` untuk safety stock dalam unit FG utuh.
  fix: Pisahkan aturan frontend dari penjelasan tipe numerik backend. Rujuk D07 untuk cakupan `Prisma.Decimal` dan pengecualiannya.

- id: F8
  severity: low
  rule: DS-B02
  path: `.agents/skills/frontend-ui/references/components.md:117`
  evidence: Istilah `Bulk actions` juga dapat mencakup ekspor semua hasil filter. DS-B02 menempatkan aksi atas baris terpilih di samping jumlah pilihan dan menu ekspor di kanan. `list-report-toolbar.tsx:36–54` dan `:76–94` menunjukkan kedua posisi.
  fix: Ganti `Bulk actions` dengan `Actions for selected rows` dan pertahankan rujukan DS-B02.

Coverage: Commit `0e02f00240898b20e802aa4ff46b4a62296976d4`, diff dan daftar 10 file slice s5, bagian Brief, Design, Decisions, dan Ledger, serta audit §A. Pemeriksaan mencakup aturan penulisan, backend, dan frontend di `AGENTS.md`, route shell dan login, modul auth terkait, `RadioGroup`, `ConfirmDialog`, footer dialog, DS-B01/B02 dan DS-W01/W03/W04, pencarian resep dan audit PO, toolbar tabel, serta D07 dan ADR 0016. Pencarian silang mencakup `.agents`, `AGENTS.md`, `docs/conventions`, dan `docs/ai-development-flow.md`.

Limitations: Pemeriksaan statis sesuai ruang lingkup. Tes dan gate tidak dijalankan. `team:whoami` tidak dapat memverifikasi posisi karena `origin/main` tidak tersedia. Bukti untuk slice s5 tersedia.
## Dispositions

F1: accepted — same fix as s4 F3 (anti-patterns.md row 20 and search-state.md).
F2: accepted — files.md: the stale resolveAuthToken and auth.bridge excerpts (one-argument dedupRefresh, accessTokenAtom) are replaced with step lists from the source: effectiveTokenAtom, refreshForCurrentSession, assertRefreshForOwnAccount, dedupRefresh(run, currentRefreshSession(store)), the act-as callbacks.
F3: accepted — files.md login section: beforeLoad also returns early for notice=account_changed or hasAccountChanged(context.store), with no refresh and no redirect.
F4: accepted — object-and-form.md: `[Batal] [Tinggalkan]` and `[Batal] [Buang]` (Decision F10, matches server-errors-and-dialogs.md).
F5: accepted — actions-and-messages.md: three short lines; the order applies to a horizontal footer; DialogFooter stacks the actions on a narrow screen with the forward path on top (flex-col-reverse).
F6: accepted — react.md "derived state" example now derives a display label from props, not qty * price (FA10).
F7: accepted — rules.md FA10 split into short sentences; the backend number types and their exceptions point to D07 and ADR 0016.
F8: accepted — components.md: "Actions for selected rows" sit next to the selection count (DS-B02).
