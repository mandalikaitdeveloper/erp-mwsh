# CODE review r1 (track fe): sop-review-findings

Reviewed commit: `a54307f7a` · Reviewer: Codex CLI 0.166.0, `gpt-6-luna`, effort high, `codex exec -s read-only` · Builder: Claude Code (`claude-opus-5-5`)

## Reviewer reply

Verdict: REVISE  
Summary: [Certain] Dua temuan medium: kegagalan refresh kurs tidak diberitahukan ke pengguna; tes service belum memastikan daftar pemanggilan `apiFetch` secara persis.

Findings:
- id: F1
  severity: medium
  rule: FD03
  path: apps/web/src/features/master/exchange-rate/use.exchange-rate.ts:33
  evidence: Jika refresh mengembalikan 429 atau 5xx, mutation hanya menangani `onSuccess`. Komponen tidak membaca `refresh.error` dan tidak menampilkan pesan; pengguna melihat empty state tanpa mengetahui refresh gagal.
  fix: Tampilkan error melalui `errorAtom` atau pesan UI. Tambahkan tes untuk jalur gagal.

- id: F2
  severity: medium
  rule: FQ07
  path: apps/web/src/test/user/role-options.test.ts:33
  evidence: Tes memakai `toHaveBeenCalledWith("/users/role-options")`. Assertion ini tidak memastikan hanya ada satu pemanggilan atau seluruh argumen cocok dengan kontrak.
  fix: Tegaskan seluruh daftar panggilan, misalnya `expect(apiFetchMock.mock.calls).toEqual([["/users/role-options"]])`.

Coverage: [Certain] Membaca `AGENTS.md`, `CLAUDE.md`, `docs/product-context.md`, plan penuh, katalog frontend, checklist `frontend-code-review`, `frontend-security-review`, `frontend-auth`, `backend-auth`, `backend-code-review`, `backend-security-review`, `testing-policy`, `DESIGN.md` DS-M/DS-W, security evidence, dan route/worker/service kurs. Membaca diff dan seluruh file FE yang berubah, termasuk tes; file terhapus dibaca dari diff. Module docs belum tersedia sesuai plan; T11 membuatnya nanti. Otorisasi: tombol refresh memakai `Can` dan permission registry; backend route memakai `requirePerm`, rate limit 5/60 detik; GET memakai pengecualian S01.  
- Idempotency: n/a — bukan mutation stok, uang, atau dokumen; refresh tidak memiliki body atau schema `idempotency_key`.
- Race conditions: not found — tidak ada pola check-then-act pada perubahan FE.
- N+1: not found pada implementasi — service melakukan satu request; assertion tes yang kurang lengkap dicatat di F2.
- A01 Access control / API1 / API5 / API7: not found — GET global lookup S01; refresh digate backend dan UI; tidak ada URL dari input pengguna.
- A02 Misconfiguration / API8: n/a — tidak ada perubahan konfigurasi.
- A03 Supply chain: n/a — tidak ada perubahan dependency.
- A04 Cryptography: n/a — token dan kredensial tidak berubah.
- A05 Injection: not found — tidak ada HTML mentah, evaluasi kode, atau input pengguna pada URL.
- A06 Insecure design / API6: not found — loader tidak lagi memicu POST; refresh hanya berjalan setelah klik.
- A07 Authentication / API2: n/a — alur autentikasi tidak berubah.
- A08 Data integrity: not found — FE tidak mengirim otoritas bisnis.
- A09 Logging and alerting: n/a — tidak ada logging baru.
- A10 Exceptional conditions: found — kegagalan refresh tidak ditampilkan (F1).
- API3 Object properties: n/a — kontrak tidak berubah.
- API4 Resource consumption: not found — route refresh memakai rate limit; 503 tidak diulang.
- API9 Inventory: n/a — tidak ada endpoint baru.
- API10 Third-party APIs: not found — worker BI memakai timeout, validasi respons, dan batas ukuran.

Limitations: Tidak menjalankan tes atau gate sesuai instruksi. Bukti author melaporkan gate dan UI tests lulus di `31daeb411`; security evidence juga menyebut SHA tersebut, sedangkan target review `a54307f7a`, jadi kecocokan SHA tidak dapat dipastikan dari bukti yang diberikan. Verifikasi visual browser belum termasuk ronde ini.

## Dispositions

- F1 accepted. `useActionRefreshExchangeRates` sets `errorAtom` on failure (backend message, or an Indonesian fallback) and `notificationAtom` on success ("Kurs diperbarui dari Bank Indonesia", no "berhasil", DS-W03). Test: a 429 reaches `errorAtom` and leaves the rates query empty (RED, then GREEN).
- F2 accepted. `role-options.test.ts` asserts the exact `apiFetch` call list. It passed at once, because the service already makes one call.
- Limitation answered: the reviewed commit `a54307f7a` includes the evidence commits after `31daeb411`; no source file changed between them.
