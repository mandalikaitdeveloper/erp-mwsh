# Browser and UI Verification

Gunakan resep ini untuk perubahan route, component, form, table, dialog,
permission visibility, atau responsive behavior. Aturan visual canonical tetap
berasal dari `apps/web/src/styles.css` dan skill `frontend-ui-design`; dokumen
design system formal ditunda sampai keputusan visual disetujui.

## Setup

1. Jalankan web app dari `apps/web` dengan `bun run dev`.
2. Buka route yang terdampak menggunakan akun authenticated yang permission-nya
   sesuai. Catat role/permission, seed atau fixture, dan URL.
3. Jika browser tidak tersedia, jalankan `bun run check` dan laporkan browser
   verification sebagai `unavailable`, bukan sebagai pass.

## Verification matrix

| Area | Check |
|---|---|
| Viewport | Mobile narrow, tablet/`md`, desktop/`lg`, dan `xl` bila layout berubah |
| Navigation | Route entry, active sidebar, back/refresh, direct URL |
| State | Loading, success, empty, validation error, API error, disabled/pending |
| Permission | Action yang tidak berhak tersembunyi/disabled dan route tetap ditolak BE |
| Form | Label terhubung, keyboard order, focus visible, invalid message, submit/retry |
| Table | Header/cell terbaca, overflow horizontal, sort/filter/pagination, sticky behavior |
| Responsive | Tidak ada clipped action, dialog keluar viewport, touch target memadai |
| Accessibility | Semantic role/name, focus trap dialog, escape, contrast, screen-reader text |
| Print | Hanya bila scope mencetak: preview A4, header berulang, grayscale terbaca |

Periksa hanya state yang relevan dengan perubahan, tetapi selalu sertakan state
error/loading/empty untuk data-fetching UI.

## Evidence format

```text
Route: /purchase/po/local
Account: staff fixture; purchase:local:read
Viewports: 390x844, 1024x768, 1440x900
States: loading, empty, populated, 403 action hidden
Evidence: screenshot <path> / browser unavailable (reason)
Result: pass | fail | blocked
```

Untuk perubahan presentasi saja, component TDD tidak otomatis wajib. Jika ada
risiko perilaku konkret (submit, permission gate, keyboard, atau conditional
rendering), tambahkan test RTL pada layer yang paling tepat; jangan membuat
snapshot hanya untuk mengejar coverage.
