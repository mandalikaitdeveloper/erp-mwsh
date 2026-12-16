export type IntegrationSampleId = "curl" | "typescript" | "go";
export type IntegrationSample = { id: IntegrationSampleId; label: string; description: string; code: string };

// Contoh selalu membaca key dari env (ERP_API_KEY) — jangan pernah menempel key asli di kode.
export const buildIntegrationSamples = (baseUrl: string): IntegrationSample[] => [
    {
        id: "curl",
        label: "cURL",
        description: "Uji cepat dari terminal server Anda.",
        code: `export ERP_API_KEY="erp_<prefix>_<secret>"   # dari menu Buat API Key

# Full sync halaman pertama
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/catalog/finished-goods?take=500"

# Halaman berikutnya: kirim next_cursor dari response sebelumnya
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/catalog/finished-goods?take=500&cursor=<next_cursor>"

# Incremental sync (URL-encode tanda +, atau pakai Z)
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/catalog/outlets?updated_since=2026-10-01T00:00:00Z&take=500"

# Stok outlet saat ini (scope integration:outlet-stock:read)
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/outlets/<code-outlet>/stock?fg_codes=GOR-30,GOR-50"

# Daftar outlet dan detail satu outlet (scope integration:outlet:read)
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/outlets?take=25&type=RETAIL&sortBy=code&sortOrder=asc"
curl -s -H "Authorization: Bearer $ERP_API_KEY" \\
  "${baseUrl}/outlets/<code-outlet>"`,
    },
    {
        id: "typescript",
        label: "TypeScript",
        description: "Job sinkronisasi di backend Anda (Bun / Node 18+), dijalankan worker atau cron. Bukan kode frontend.",
        code: `// erp-catalog-sync.ts — berjalan di SERVER BACKEND aplikasi Anda (worker / cron job).
// Frontend POS/Ecommerce tidak memanggil ERP: frontend membaca katalog dari API & database backend Anda.
//
// .env backend (rahasia server, BUKAN env publik frontend):
//   ERP_BASE_URL=${baseUrl}
//   ERP_API_KEY=erp_<prefix>_<secret>
const ERP_BASE_URL = process.env.ERP_BASE_URL ?? "${baseUrl}";
const ERP_API_KEY = process.env.ERP_API_KEY;
if (!ERP_API_KEY) throw new Error("ERP_API_KEY belum di-set di env server");

type Resource = "finished-goods" | "outlets";
// Baris finished goods tidak punya slug: kuncinya code (kode SKU item). Baris outlet memakai slug sebagai kunci.
// Tiap tipe hanya menulis field kunci dan field sync; field lain ada di response.
type FinishedGoodRow = { code: string; updated_at: string; deleted_at: string | null };
type OutletRow = { slug: string; code: string; updated_at: string; deleted_at: string | null };
type CatalogItem = FinishedGoodRow | OutletRow;
type Page = { items: CatalogItem[]; next_cursor: string | null; server_time: string };

// --- Implementasikan dengan database backend Anda (Postgres, MySQL, dll.) ---
declare function loadWatermark(resource: Resource): Promise<string | null>;
declare function saveWatermark(resource: Resource, serverTime: string): Promise<void>;
declare function upsertByKey(resource: Resource, key: string, item: CatalogItem): Promise<void>; // deleted_at terisi = sembunyikan/hapus
declare function deactivateMissing(resource: Resource, seenKeys: Set<string>): Promise<void>;

// Kunci upsert: outlet = slug, finished goods = code (kode SKU item).
const keyOf = (item: CatalogItem): string => ("slug" in item ? item.slug : item.code);

async function erpGet(path: string, attempt = 1): Promise<Page> {
  const res = await fetch(\`\${ERP_BASE_URL}\${path}\`, {
    headers: { Authorization: \`Bearer \${ERP_API_KEY}\`, Accept: "application/json" },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 429 && attempt <= 3) {
    const waitSec = Number(res.headers.get("Retry-After") ?? "60");
    await new Promise((resolve) => setTimeout(resolve, waitSec * 1000));
    return erpGet(path, attempt + 1);
  }
  const body = await res.json();
  if (!res.ok) throw new Error(\`ERP \${res.status} \${body.code}: \${body.message} (requestId \${body.requestId})\`);
  return body.data as Page;
}

// mode "full": semua record aktif + rekonsiliasi. mode "incremental": perubahan sejak watermark − 5 menit.
export async function syncCatalog(resource: Resource, mode: "full" | "incremental"): Promise<void> {
  const watermark = mode === "incremental" ? await loadWatermark(resource) : null;
  const isFull = watermark === null; // belum pernah sync → wajib full dulu
  const params = new URLSearchParams({ take: "500" });
  if (!isFull) params.set("updated_since", new Date(Date.parse(watermark) - 5 * 60_000).toISOString());

  let nextWatermark: string | null = null;
  let cursor: string | null = null;
  const seen = new Set<string>();
  do {
    if (cursor) params.set("cursor", cursor);
    const page = await erpGet(\`/catalog/\${resource}?\${params}\`);
    nextWatermark ??= page.server_time; // server_time halaman PERTAMA
    for (const item of page.items) {
      const key = keyOf(item);
      await upsertByKey(resource, key, item); // idempoten per kunci
      seen.add(key);
    }
    cursor = page.next_cursor;
  } while (cursor);

  // Sampai di sini berarti semua halaman sukses; error di tengah melempar dan watermark lama dipertahankan.
  if (isFull) await deactivateMissing(resource, seen);
  await saveWatermark(resource, nextWatermark!);
}

// Penjadwalan: pakai scheduler backend Anda (cron, BullMQ repeatable job, systemd timer, dll.).
//   tiap 5 menit : syncCatalog("finished-goods", "incremental"), syncCatalog("outlets", "incremental")
//   tiap malam   : syncCatalog("finished-goods", "full"),        syncCatalog("outlets", "full")`,
    },
    {
        id: "go",
        label: "Go",
        description: "Service backend Go (mis. backend POS), standard library saja. Key dibaca dari env server. Untuk client bertipe, generate dari file OpenAPI.",
        code: `package erp

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"os"
	"time"
)

// Berjalan di backend Go (bukan aplikasi kasir). Set ERP_API_KEY di env server.
const baseURL = "${baseUrl}"

type Page[T any] struct {
	Items      []T     \`json:"items"\`
	NextCursor *string \`json:"next_cursor"\`
	ServerTime string  \`json:"server_time"\`
}

type envelope[T any] struct {
	Data      Page[T] \`json:"data"\`
	Code      string  \`json:"code"\`
	Message   string  \`json:"message"\`
	RequestID string  \`json:"requestId"\`
}

var client = &http.Client{Timeout: 30 * time.Second}

func FetchPage[T any](resource string, q url.Values) (*Page[T], error) {
	req, _ := http.NewRequest(http.MethodGet, baseURL+"/catalog/"+resource+"?"+q.Encode(), nil)
	req.Header.Set("Authorization", "Bearer "+os.Getenv("ERP_API_KEY"))
	res, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer res.Body.Close()
	var body envelope[T]
	if err := json.NewDecoder(res.Body).Decode(&body); err != nil {
		return nil, err
	}
	if res.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("%s: %s (requestId %s)", body.Code, body.Message, body.RequestID)
	}
	return &body.Data, nil
}

// Contoh: full sync semua halaman outlet.
func SyncOutlets(upsert func(map[string]any) error) (watermark string, err error) {
	q := url.Values{"take": {"500"}}
	for {
		page, err := FetchPage[map[string]any]("outlets", q)
		if err != nil {
			return "", err // run gagal: pertahankan watermark lama
		}
		if watermark == "" {
			watermark = page.ServerTime
		}
		for _, item := range page.Items {
			if err := upsert(item); err != nil {
				return "", err
			}
		}
		if page.NextCursor == nil {
			return watermark, nil
		}
		q.Set("cursor", *page.NextCursor)
	}
}`,
    },
];
