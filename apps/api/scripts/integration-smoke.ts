// Smoke test Integration API yang dikendalikan oleh docs/integration/openapi.v1.json:
// setiap path GET di dokumen dipanggil, full sync di-walk lewat next_cursor, dan tiap item dicek
// terhadap `required` + `additionalProperties: false` schema item di components.
// Usage (apps/api, server sudah jalan):
//   ERP_API_KEY=erp_xxx_yyy [ERP_BASE_URL=http://localhost:3000] bun scripts/integration-smoke.ts
type Schema = { $ref?: string; required?: string[]; properties?: Record<string, Schema>; additionalProperties?: boolean; items?: Schema };
type Doc = { servers: { url: string }[]; paths: Record<string, { get?: { operationId: string; responses: Record<string, { content?: Record<string, { schema: Schema }> }> } }>; components: { schemas: Record<string, Schema> } };

const apiKey = process.env.ERP_API_KEY;
if (!apiKey) throw new Error("Set ERP_API_KEY (jalankan scripts/seed-integration-client.ts untuk membuatnya).");
const doc = (await Bun.file(new URL("../../../docs/integration/openapi.v1.json", import.meta.url)).json()) as Doc;
const base = `${process.env.ERP_BASE_URL ?? "http://localhost:3000"}${doc.servers[0]!.url}`;
const resolve = (s: Schema): Schema => (s.$ref ? doc.components.schemas[s.$ref.split("/").pop()!]! : s);

const problemsOf = (item: Record<string, unknown>, schema: Schema): string[] => [
    ...(schema.required ?? []).filter((k) => !(k in item)).map((k) => `field wajib hilang: ${k}`),
    ...(schema.additionalProperties === false ? Object.keys(item).filter((k) => !(k in (schema.properties ?? {}))).map((k) => `field tak terdokumentasi: ${k}`) : []),
];

let failed = false;
const unauth = await fetch(`${base}${Object.keys(doc.paths)[0]}`);
console.log(`[${unauth.status === 401 ? "OK" : "FAIL"}] tanpa key → ${unauth.status} (harus 401)`);
failed ||= unauth.status !== 401;

// Code outlet untuk path `{code}`: SKIP hanya bila katalog outlet 200 dan kosong; hasil lain adalah FAIL.
const outletRes = await fetch(`${base}/catalog/outlets?take=1`, { headers: { Authorization: `Bearer ${apiKey}` } });
const outletBody = outletRes.status === 200 ? ((await outletRes.json().catch(() => undefined)) as { data?: { items?: unknown } } | undefined) : undefined;
const outletItems = Array.isArray(outletBody?.data?.items) ? (outletBody.data.items as { code: string }[]) : undefined;
const outletCode = outletItems?.[0]?.code;
if (!outletItems) console.log(`[FAIL] lookup code outlet → HTTP ${outletRes.status}`);
failed ||= !outletItems;

for (const [path, ops] of Object.entries(doc.paths)) {
    if (!ops.get) continue;
    if (path.includes("{code}") && !outletItems) continue;
    if (path.includes("{code}") && !outletCode) { console.log(`[SKIP] ${ops.get.operationId} ${path} → katalog outlet kosong`); continue; }
    const url = `${base}${outletCode ? path.replace("{code}", encodeURIComponent(outletCode)) : path}`;
    const pageSchema = resolve(ops.get.responses["200"]!.content!["application/json"]!.schema).properties!.data!;
    const itemSchema = resolve(pageSchema.properties!.items!.items!);
    let cursor: string | null = null, pages = 0, count = 0;
    const problems: string[] = [];
    do {
        const res = await fetch(`${url}?take=500${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { headers: { Authorization: `Bearer ${apiKey}` } });
        if (res.status !== 200) { problems.push(`HTTP ${res.status}: ${await res.text()}`); break; }
        const { data } = (await res.json()) as { data: { items: Record<string, unknown>[]; next_cursor: string | null } };
        for (const item of data.items) problems.push(...problemsOf(item, itemSchema).map((p) => `${String(item.slug ?? item.fg_slug)}: ${p}`));
        cursor = data.next_cursor; pages++; count += data.items.length;
    } while (cursor);
    console.log(`[${problems.length ? "FAIL" : "OK"}] ${ops.get.operationId} ${path} → ${count} item, ${pages} halaman`);
    for (const p of problems.slice(0, 10)) console.log(`    ${p}`);
    failed ||= problems.length > 0;
}
process.exit(failed ? 1 : 0);
