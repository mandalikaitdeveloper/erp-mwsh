# CODE review r1 — Purchase "Catatan" term, tracks contract and be

- Reviewed commit: 1ba7e2e26; diff `git diff 190758b12..1ba7e2e26 -- packages/shared apps/api`
- Reviewer: Codex CLI 0.169.0, gpt-6-luna, effort medium, `codex exec -s read-only` (builder: claude:sonnet-5.5)

Verdict: REVISE (messages match ui.md; no shape, type, or optionality change; no frozen file changed)

## Findings and dispositions

| ID | Severity | Disposition |
|---|---|---|
| F1 | low (T01) | Accepted: `amend.schema.test.ts:132` sends `"  "`; AC3 names `reason: ""`. Add the exact AC3 input; keep the whitespace case. |
| F2 | low (T01) | Accepted: `po.service.test.ts:2152` checks the message only; AC2 also requires the PO to stay unchanged. Read the PO back and assert status and version. |

## Raw reply

Verdict: REVISE  
Summary: [Certain] Pesan yang berubah sesuai dengan `ui.md`, dan perubahan skema mempertahankan bentuk field serta optionality. Dua tes belum membuktikan seluruh kondisi AC yang diminta.

Findings:
- id: F1
  severity: low
  rule: T01
  path: packages/shared/src/purchase/po/amend/amend.schema.test.ts:132
  evidence: AC3 meminta `reason: ""`, tetapi tes mengirim `"  "`. Keduanya ditolak setelah `.trim()`, tetapi tes tidak mereproduksi input AC3 secara persis.
  fix: Ubah input tes menjadi `reason: ""`; pertahankan tes whitespace bila masih dibutuhkan.
- id: F2
  severity: low
  rule: T01
  path: apps/api/src/test/purchase/po/po.service.test.ts:2152
  evidence: Tes AC2 memastikan pesan `ValidationError`, tetapi tidak memeriksa bahwa PO tetap tidak berubah seperti yang disyaratkan AC2.
  fix: Setelah pemanggilan yang ditolak, baca kembali PO dan pastikan status serta datanya tetap sama.

Coverage: `AGENTS.md`; `docs/modules/purchase/catatan-term/README.md` BR1–BR8 dan AC1–AC12; `ui.md` bagian “Server and contract messages” dan “New contract messages (BR8)”; plan T4, T7, T7b, D1, N2; seluruh hunk pada 18 file di diff tersimpan. Pesan API, shared, dan route yang berubah cocok dengan teks `ui.md`. Tidak ada file `compat-*` pada daftar perubahan. `expected_version` dan `cancellations` tetap wajib; `reason` tetap wajib di route dan memakai pesan shared. Tidak ada route lain yang berubah pada diff. N2 tetap dipenuhi: nilai input “Alasan” tidak berubah. Rules `backend-dev-flow`, checklist `backend-code-review` dan `backend-security-review` dibaca. OWASP: Idempotency—n/a, perubahan ini tidak mengubah efek POST; Race conditions—n/a, tidak ada perubahan tulis atau transisi status; N+1—n/a, tidak ada query list; A01—tidak ditemukan perubahan akses, memeriksa perubahan route; A02—n/a, tidak ada konfigurasi; A03—n/a, tidak ada dependensi; A04—n/a, tidak ada kriptografi atau rahasia; A05—n/a, tidak ada SQL, log, atau render; A06—tidak ditemukan perubahan aturan bisnis selain pesan validasi; A07—n/a, tidak ada autentikasi; A08—n/a, tidak ada mutasi atau riwayat; A09—n/a, tidak ada perubahan log; A10—tidak ditemukan kebocoran pesan internal, memeriksa pesan validasi; API1—n/a, tidak ada pemeriksaan objek berubah; API2—n/a, tidak ada autentikasi; API3—tidak ditemukan perubahan bentuk field atau DTO; API4—tidak ditemukan perubahan batas input, panjang maksimal tetap 500; API5—n/a, tidak ada fungsi atau permisi berubah; API6—n/a, tidak ada alur sensitif berubah; API7—n/a, tidak ada outbound request; API8—n/a, tidak ada konfigurasi; API9—n/a, tidak ada endpoint baru; API10—n/a, tidak ada konsumsi API pihak ketiga.

Limitations: Tidak menjalankan tes sesuai instruksi. Tidak menjalankan Git. Pemeriksaan hanya menggunakan diff tersimpan dan dokumen yang disebutkan; tidak menjalankan gate atau scan keamanan.