# Desain: Penyelarasan AI Development Flow ERP

**Tanggal:** 2026-09-21  
**Branch:** `feature/improve-ai-development-flow`

## Tujuan

Menyelaraskan instruksi agent ERP dengan pola workflow di `sirkulasi-turbo`
tanpa memindahkan asumsi produk SIRKULASI. Hasilnya harus memberi satu alur
yang jelas untuk brainstorming, planning, dan eksekusi, dengan konteks domain
ERP yang berlaku lintas deployment Mandalika, Flamboyan, dan Performance.

## Keputusan desain

1. `CLAUDE.md` tetap mempertahankan seluruh isi Communication Rules, CodeGraph,
   dan Coding Guidelines (Karpathy). Ketiganya tidak dihapus, diringkas, atau
   dipindahkan dari dokumen root.
2. `CLAUDE.md`, `AGENTS.md`, dan `.claude/CLAUDE.md` mengadopsi struktur
   lifecycle, handoff prompt, prerequisite, dan parallel-dispatch yang relevan
   dari referensi, tetapi menggunakan istilah dan artefak ERP.
3. Instruksi RTK tidak diadopsi. Tidak ada kewajiban command prefix, fallback,
   atau dokumentasi RTK yang ditambahkan.
4. Tambahkan `docs/product-context.md` sebagai sumber kebenaran konteks produk.
   Dokumen memakai istilah platform-netral `ERP`; Mandalika, Flamboyan, dan
   Performance adalah deployment/organisasi yang mungkin, bukan identitas
   produk atau tenant bawaan.
5. Product context mencakup domain ERP yang telah terverifikasi dari dokumen
   dan struktur proyek: master data, inventory, warehouse, purchase, produksi,
   sales, RBAC, serta domain lain yang telah teridentifikasi. Ia harus
   membedakan kemampuan yang telah diimplementasikan dari target/roadmap dan
   tidak mengarang aturan bisnis yang tidak memiliki sumber.
6. `.agents/prompt-brainstorming.md` dan `.agents/prompt-execution.md` menjadi
   template handoff resmi. Brainstorming/planning tidak memilih mode eksekusi;
   plan mencatat mode sebagai `PENDING`, lalu executor meminta pilihan
   `FULL EXECUTION` atau `STEP-BY-STEP` sebelum implementasi.
7. Untuk pekerjaan UI/UX, instruksi agent mewajibkan membaca `docs/DESIGN.md`.
   Pembuatan `DESIGN.md`, `docs/design.rules.json`, dan `.design-config.ts`
   ditunda ke pekerjaan terpisah. Perubahan ini tidak mengklaim artefak tersebut
   sudah ada atau lolos validasi.

## File dan tanggung jawab

| File | Perubahan |
| --- | --- |
| `CLAUDE.md` | Mempertahankan tiga bagian yang dilindungi; menambah product-context, handoff prompt, dan rujukan UI design-system ERP. |
| `AGENTS.md` | Memperjelas urutan baca, artifact ownership, execution-mode handoff, serta prompt template ERP. |
| `.claude/CLAUDE.md` | Menyatukan canonical flow dan parallel-dispatch yang kompatibel dengan tool host; tanpa RTK. |
| `docs/product-context.md` | Konteks domain ERP lintas deployment, sumber bukti, dan batas klaim implementasi. |
| `.agents/prompt-brainstorming.md` | Menjadikan product context ERP sebagai referensi domain dan menjaga mode `PENDING` sampai plan disetujui. |
| `.agents/prompt-execution.md` | Memastikan spec/plan/mode dibaca dan diverifikasi sebelum eksekusi. |

## Alur operasi

```text
Task domain ERP
  -> baca CLAUDE/AGENTS/.claude flow + product context
  -> brainstorming/spec/plan memakai prompt-brainstorming
  -> plan menyimpan Execution mode: PENDING
  -> prompt-execution memverifikasi spec, plan, dan mode
  -> user memilih FULL atau STEP-BY-STEP
  -> implementasi mengikuti prerequisite, skill, review, dan verification gates
```

## Non-goals

- Mengubah kode aplikasi, kontrak API, schema database, atau perilaku ERP.
- Menambah RTK atau mewajibkan command wrapper tertentu.
- Membuat atau mengisi `docs/DESIGN.md`, `docs/design.rules.json`, atau
  `.design-config.ts` pada perubahan ini.
- Menetapkan Mandalika, Flamboyan, atau Performance sebagai satu-satunya
  organisasi yang didukung.

## Validasi

- Tiga bagian root yang dilindungi tetap ada dan semantiknya tidak berubah.
- Semua referensi file baru benar-benar tersedia, kecuali `docs/DESIGN.md`
  yang dengan sengaja menjadi prerequisite pekerjaan UI lanjutan.
- `bun run check:workflow` lulus setelah instruksi dan mirror yang relevan
  diperbarui.
- Diff tidak mengandung istilah atau asumsi SIRKULASI/veterinary.

## Risiko dan mitigasi

| Risiko | Mitigasi |
| --- | --- |
| Product context menyatakan fakta yang belum diterapkan | Tandai setiap area sebagai implemented/verified atau target; tautkan sumber di repo. |
| Rujukan DESIGN.md memblokir tugas UI saat dokumen belum dibuat | Ini disengaja; pekerjaan lanjutan membuat dokumen dan rules tersebut sebelum UI baru dikerjakan. |
| Instruksi baru berkonflik dengan canonical flow | `docs/ai-development-flow.md` tetap pemilik lifecycle; tiga file hanya merutekan ke sana. |
