# CODE review r1: Pisah Draft fills the rest and explains a refused split

Date: 2026-12-30 · Plan: `docs/plans/2026-12-30-po-draft-split.md` · Reviewed commit: `225589a488fa30056dabbcec0d957ca9dffb1d31` · Range: `c1a997f0fd..225589a488fa30056dabbcec0d957ca9dffb1d31`
Builder: claude:claude-opus-5-6 · Reviewer: codex:gpt-6-luna high (`codex exec -s read-only`), chosen by the user
Result: APPROVED (2 slices, 0 findings). Candidate lessons: none.

## Slice be

Verdict: APPROVED  
Summary: [Certain] Tidak ada temuan tingkat tinggi atau sedang pada slice backend yang ditinjau. Pemeriksaan mencakup perubahan layanan, tes, baris BR19/AC29, dokumentasi API, dan bukti keamanan.

Findings:
- Tidak ada temuan.

Coverage:
- Berkas: `split.service.ts`, `split.service.test.ts`, `api.md`, baris BR11/BR19/AC17/AC29 di README, dan bukti `be-security.md`.
- Bug report dan plan: bagian `## Record`, tugas T2, serta ledger.
- Referensi: `draft-action.lines.shared.ts` (`planDivide`, `recomputeDraft`) dan `po.service.ts` (aturan satu PO aktif).
- Idempotency: tidak ditemukan celah pada perubahan; alur kunci yang ada tetap berlaku.
- Race conditions: tidak ditemukan perubahan pada mekanisme kunci atau transaksi.
- N+1: tidak ditemukan; pemeriksaan baru memakai data baris yang sudah dimuat dan membatasi iterasi ke hasil split.
- A01 Access control / API1 / API5 / API7: tidak ditemukan perubahan akses atau scope; bukti keamanan menyatakan kedua route mempertahankan guard.
- A02 Misconfiguration / API8: tidak ditemukan perubahan konfigurasi atau body route.
- A03 Supply chain: tidak berlaku; tidak ada dependensi berubah.
- A04 Cryptography: tidak berlaku; tidak ada perubahan kriptografi atau rahasia.
- A05 Injection: tidak ditemukan SQL atau input baru pada perubahan.
- A06 Insecure design / API6: tidak ditemukan; penolakan terjadi saat perencanaan sebelum penulisan.
- A07 Authentication / API2: tidak berlaku; autentikasi tidak berubah.
- A08 Data integrity: tidak ditemukan; konflik baru ditolak sebelum penulisan dan tes memeriksa tidak ada perubahan.
- A09 Logging and alerting: tidak ditemukan perubahan logging; tidak ada data rahasia baru.
- A10 Exceptional conditions: tidak ditemukan; penolakan memakai blocker yang ada.
- API3 Object properties: tidak ditemukan perubahan kontrak respons; blocker tetap membawa `message`.
- API4 Resource consumption: tidak ditemukan query tambahan atau loop query per baris.
- API9 Inventory: tidak berlaku; route tidak ditambah atau diubah.
- API10 Third-party APIs: tidak berlaku; tidak ada panggilan pihak ketiga.

Limitations: Tes dan gate tidak dijalankan sesuai instruksi. Review ini hanya mencakup slice backend yang disebutkan; slice kedua tidak ditinjau.

## Slice fe

Verdict: APPROVED  
Summary: [Certain] Slice frontend konsisten dengan keputusan pengguna dan BR11/AC17. Tidak ditemukan temuan medium atau high.

Findings:
- none

Coverage:
- Files: split form schema, split body, split line table, split page, PO blocker text, draft action footer, schema/page/blocker text tests, `ui.md` changed rows, README BR11/BR19/AC17/AC29, and FE security evidence.
- Rules: frontend rules and review/security checklists; `docs/DESIGN.md`; testing policy; module SOP decisions. Checked balancing behavior, validation, blocker text, permission UX, and idempotency flow.
- OWASP coverage:
  - Idempotency: not found; the change keeps the existing outcome hook and request key flow.
  - Race conditions: n/a; no mutation or concurrency behavior changed in this frontend slice.
  - N+1: not found; no service or per-row API call changed.
  - A01 Access control / API1 / API5 / API7: not found; the existing permission frame remains, and this slice adds no route or redirect.
  - A02 Misconfiguration / API8: n/a; no server configuration or transport changed.
  - A03 Supply chain: n/a; no dependency changed.
  - A04 Cryptography: n/a; no cryptographic or token handling changed.
  - A05 Injection: not found; server text renders as React text, with no HTML injection or URL construction.
  - A06 Insecure design / API6: not found; client balancing remains UX, and the server retains authority.
  - A07 Authentication / API2: n/a; no authentication flow changed.
  - A08 Data integrity: not found; request fields and server validation remain unchanged.
  - A09 Logging and alerting: n/a; no logging or alerting behavior changed.
  - A10 Exceptional conditions: not found; existing refusal and uncertain-outcome handling remains.
  - API3 Object properties: not found; no new authoritative fields are sent.
  - API4 Resource consumption: n/a; no endpoint, loop, or request-volume behavior changed.
  - API9 Inventory: n/a; no route inventory changed.
  - API10 Third-party APIs: n/a; no third-party API consumption changed.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Hasil tes dan security scan pada plan/evidence merupakan laporan builder, bukan verifikasi independen.
