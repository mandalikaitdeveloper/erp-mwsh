# Internal integration API — bukti client Go dari OpenAPI

Tanggal: 2026-10-15. Dokumen: `docs/integration/openapi.v1.json` (OpenAPI 3.1, di-generate dari Zod di `@erp/shared`).

## Perintah (direktori sementara kosong di luar repo)

```bash
go mod init erpcheck
go run github.com/oapi-codegen/oapi-codegen/v2/cmd/oapi-codegen@v2.8.0 -generate types,client -package erp openapi.json > erp.gen.go
go mod tidy && go build ./... && go vet ./...
```

Toolchain: `go1.26.0 darwin/arm64`; generator `oapi-codegen v2.8.0` (`kin-openapi v0.142.0`).

## Hasil

| Langkah | Hasil |
|---|---|
| Generate (OpenAPI 3.1, `type: [..., "null"]`/`anyOf` null, `const`) | exit 0, tanpa error |
| `go build ./...` | berhasil |
| `go vet ./...` | bersih |
| Tipe terhasil | `server_time` → `time.Time`; `next_cursor` → `*string`; `deleted_at` → `*time.Time`; `latitude`/`longitude`/`size` → `*float64` |

## Temuan saat pembuktian (sudah diperbaiki)

Percobaan pertama menghasilkan `Latitude *float32` karena schema angka tidak menyebut presisi. `float32` (~7 digit signifikan) memotong koordinat seperti `106.816667`. Perbaikan: generator OpenAPI (`apps/api/src/lib/integration-openapi.ts`) menambahkan `format: "double"` pada angka non-integer; test `openapi.test.ts` mengunci perilaku itu (RED → GREEN) dan dokumen di-generate ulang. Percobaan ulang menghasilkan `*float64`.

## Batas bukti

Hanya kompilasi dan tipe yang dibuktikan. Pemanggilan nyata dari kode Go ke endpoint belum dijalankan; itu tanggung jawab tim POS saat integrasi (README memuat contoh `curl` dan protokol sync).
