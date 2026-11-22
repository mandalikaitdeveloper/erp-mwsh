# Purchase Order Tracking — CODE audit r5 (PR #378)

- Stage: CODE, audit round 5, delta only — the review cap of 5 (Full)
- Reviewed commit: `58b31e66b`; last reviewed: `64c6abacc`; delta A13 and evidence
- Reviewer: Codex CLI `gpt-6-luna`, effort `high`, `codex exec -s read-only`, 1 slice (g1)
- Builder: Claude Code `sonnet`; coordinator and security gate Claude Code `opus`

| Slice | Verdict | Round 4 findings | New findings |
|---|---|---|---|
| g1 | REVISE | F2, F3, F4 fixed; F1 not fixed | r5-g1-F1 high |

## Reviewer reply

```text
Verdict: REVISE  
Summary: [Certain] F2–F4 sudah diperbaiki. F1 masih terbuka pada balapan antara refresh dan logout: retry dapat mengembalikan sukses tanpa memperbaiki entri Redis.

Round 4 findings: r4-f1-F1: not fixed — [auth.service.ts:312–315] hanya memperbaiki entri jika `replaced_by_id === null`; [auth.service.ts:326] juga hanya mengenali baris revoked tanpa pengganti. Jika refresh menang saat logout menunggu lock, logout mencabut sisa keluarga lalu gagal menulis Redis; retry melewati perbaikan.  
r4-f1-F2: fixed — [auth-revocation.ts:11–12,30] memakai satu TTL untuk kedua jenis kunci, mencakup TTL akses terpanjang dan sesi act-as.  
r4-f1-F3: fixed — [auth.ts:118–129] meneruskan `iat` token terverifikasi ke `RequestUser`; [act-as.controller.ts:18,32,42] meneruskannya untuk start dan resume; [act-as.service.ts:58–65] mempertahankan `exp` sesi sambil memakai `issuedAt`.  
r4-f1-F4: fixed — [auth.access-revocation.test.ts:262–273] menunggu waiter advisory lock melalui `pg_locks` dengan batas percobaan; [297–298,321–322] memeriksa Role lama sebelum mengharapkan 401.

Findings:
- id: r5-g1-F1
  severity: high
  rule: S25 / D14
  path: apps/api/src/modules/auth/auth.service.ts:312
  evidence: Jika refresh merotasi token setelah pembacaan awal logout, transaksi logout mencabut token aktif keluarga pada baris 331–335 dan mencoba menulis marker Redis. Bila penulisan gagal, baris lama memiliki `replaced_by_id`; retry gagal memenuhi syarat pada baris 312, melewati perbaikan, lalu melaporkan sukses pada baris 315. Access token hasil refresh tetap dapat dipakai tanpa marker keluarga.
  fix: Buat retry mengenali intent logout yang sudah mencabut keluarga, termasuk saat baris token sudah dirotasi. Pastikan perbaikan hanya menyentuh keluarga milik token terverifikasi dan jangan melaporkan sukses sebelum marker tersedia.

Coverage: Catatan round 4; delta `/tmp/purchase-order-tracking-audit/r5/g1.diff`; A13 pada plan; bukti security BE; seluruh sembilan file target pada HEAD; `paseto.ts` dan `account-session-lock.ts` sebagai caller/primitive; aturan backend, bagian security dan data, testing policy, serta checklist backend-security-review, backend-auth, dan backend-code-review.  
Limitations: Tes, gate, dan scan tidak dijalankan sesuai instruksi. Saya tidak memverifikasi perilaku waiter terhadap database aktif.
```

Disposition r5-g1-F1: Confirmed. `auth.service.ts:312` and `:326` repair the family entry only for a revoked row with `replaced_by_id === null`. When a refresh rotates the token while the logout waits for the account lock, the logout revokes the rest of the family, the Redis write fails (503), and a retry with the same rotated token takes the early return at line 315 and reports success without the entry. Preconditions: a refresh and a logout of the same token at the same time, and a Redis write failure between them. While Redis is down, `authenticate` fails closed, so the gap opens only after Redis is back, for the rest of the access token lifetime. Status: open at the review cap — a flow §5 blocker, reported to the user (review-loop step 7).

## Approval binding

| Slice | Round | Reviewed commit | Later changes |
|---|---|---|---|
| g1 (A13) | 5 | `58b31e66b` | pending user decision |
