import { describe, it, expect, beforeAll, beforeEach, afterEach, afterAll, spyOn } from "bun:test";
import app from "../../app.js";
import prisma from "../../config/prisma.js";
import { encryptAccess } from "../../lib/paseto.js";
import { getAllPermissions } from "../../lib/permissions.js";
import { TEST_SUPERADMIN_ID, TEST_STAFF_ID } from "../setup.js";
import * as supplierService from "../../modules/application/suppliers/supplier.service.js";
import { BadRequestError } from "../../lib/errors.js";

const ALL_PERMS = getAllPermissions().map((p) => p.key);

let superToken: string;
let noPermToken: string;
let generalReadToken: string;
let purchaseOnlyToken: string;

const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const json = (t: string) => ({ ...auth(t), "content-type": "application/json" });

beforeAll(async () => {
    superToken = await encryptAccess({
        sub: TEST_SUPERADMIN_ID,
        role: "superadmin",
        perms: ALL_PERMS,
        is_system: true,
        email: "superadmin@test.local",
    });
    noPermToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: [],
        is_system: false,
        email: "staff@test.local",
    });
    generalReadToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["supplier:read"],
        is_system: false,
        email: "general-reader@test.local",
    });
    purchaseOnlyToken = await encryptAccess({
        sub: TEST_STAFF_ID,
        role: "staff",
        perms: ["purchase:po:local:read"],
        is_system: false,
        email: "purchase-only@test.local",
    });
});

beforeEach(async () => {
    await prisma.supplier.deleteMany();
});

describe("Supplier Routes Integration (/api/app/suppliers)", () => {
    const baseSupplier = {
        name: "PT Route Integration",
        addresses: "Jl. Integration No 1",
        country: "Indonesia",
        phone: "0899999999",
        source: "LOCAL",
        currency: "IDR",
    };

    describe("Authentication & Authorization", () => {
        it("should return 401 when unauthenticated", async () => {
            const res = await app.request("/api/app/suppliers");
            expect(res.status).toBe(401);
        });

        it("should return 403 when lacking permissions", async () => {
            const res = await app.request("/api/app/suppliers", { headers: auth(noPermToken) });
            expect(res.status).toBe(403);
        });

        it("requires Supplier master permission and validates source query", async () => {
            const denied = await app.request("/api/app/suppliers?source=IMPORT", {
                headers: auth(purchaseOnlyToken),
            });
            const invalid = await app.request("/api/app/suppliers?source=FRAGRANCE", {
                headers: auth(generalReadToken),
            });

            expect(denied.status).toBe(403);
            expect(invalid.status).toBe(422);
        });

        it("applies source filter to the general list for an authorized master reader", async () => {
            await supplierService.create({ name: "Route Local Source", source: "LOCAL", currency: "IDR" }, "test-actor@flamboyan.com");
            await supplierService.create({ name: "Route Import Source", source: "IMPORT", currency: "USD" }, "test-actor@flamboyan.com");

            const response = await app.request("/api/app/suppliers?source=IMPORT", {
                headers: auth(generalReadToken),
            });
            const body = await response.json() as { data: { total: number; items: Array<{ source: string }> } };

            expect(response.status).toBe(200);
            expect(body.data.total).toBe(1);
            expect(body.data.items.map((supplier) => supplier.source)).toEqual(["IMPORT"]);
        });
    });

    describe("CRUD Flow", () => {
        it("should create, list, get detail, and update a supplier with code field and immutable slug", async () => {
            // Create
            const createRes = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });
            expect(createRes.status).toBe(201);
            const createBody = (await createRes.json()) as { data: { slug: string; name: string; code: string } };
            expect(createBody.data.slug).toBe("pt-route-integration");
            expect(createBody.data.code).toMatch(/^SUP-[A-Z0-9]{5}-\d{4}$/);

            // List
            const listRes = await app.request("/api/app/suppliers?search=Integration", {
                headers: auth(superToken),
            });
            expect(listRes.status).toBe(200);
            const listBody = (await listRes.json()) as { data: { items: unknown[]; total: number } };
            expect(listBody.data.total).toBe(1);

            // Detail
            const detailRes = await app.request(`/api/app/suppliers/${createBody.data.slug}`, {
                headers: auth(superToken),
            });
            expect(detailRes.status).toBe(200);

            // Update
            const updateRes = await app.request(`/api/app/suppliers/${createBody.data.slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ name: "PT Route Updated" }),
            });
            expect(updateRes.status).toBe(200);
            const updateBody = (await updateRes.json()) as { data: { name: string; slug: string } };
            expect(updateBody.data.name).toBe("PT Route Updated");
            expect(updateBody.data.slug).toBe("pt-route-integration"); // IMMUTABLE — must stay pt-route-integration
        });

        it("should support user-provided code on create and update, and return 400 on duplicate code", async () => {
            const res1 = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, name: "Sup Custom Code 1", phone: "0811112222", code: "custom-001" }),
            });
            expect(res1.status).toBe(201);
            const body1 = (await res1.json()) as { data: { slug: string; code: string } };
            expect(body1.data.code).toBe("CUSTOM-001");

            // Update code
            const updateRes = await app.request(`/api/app/suppliers/${body1.data.slug}`, {
                method: "PUT",
                headers: json(superToken),
                body: JSON.stringify({ code: "updated-001" }),
            });
            expect(updateRes.status).toBe(200);
            const updateBody = (await updateRes.json()) as { data: { code: string } };
            expect(updateBody.data.code).toBe("UPDATED-001");

            // Create second supplier with same code -> 400
            const res2 = await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, name: "Sup Custom Code 2", phone: "0833334444", code: "updated-001" }),
            });
            expect(res2.status).toBe(400);
        });
    });

    describe("Soft Delete & Restore Flow", () => {
        it("should soft delete and restore via single endpoint", async () => {
            // Create
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify(baseSupplier),
            });

            // Soft delete
            const delRes = await app.request("/api/app/suppliers/pt-route-integration", {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(delRes.status).toBe(200);

            // Detail should 404
            const detailRes = await app.request("/api/app/suppliers/pt-route-integration", {
                headers: auth(superToken),
            });
            expect(detailRes.status).toBe(404);

            // Restore
            const restRes = await app.request("/api/app/suppliers/pt-route-integration/restore", {
                method: "POST",
                headers: auth(superToken),
            });
            expect(restRes.status).toBe(200);
        });
    });

    describe("Trash Clean", () => {
        it("should clean all trashed suppliers", async () => {
            // Create a supplier and soft-delete it to populate trash
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ ...baseSupplier, name: "Clean Target", phone: "08999" }),
            });
            await app.request("/api/app/suppliers/clean-target", {
                method: "DELETE",
                headers: auth(superToken),
            });

            // Clean trash
            const cleanRes = await app.request("/api/app/suppliers/trash/clean", {
                method: "DELETE",
                headers: auth(superToken),
            });
            expect(cleanRes.status).toBe(200);
            const cleanBody = (await cleanRes.json()) as { data: { deleted: number } };
            expect(cleanBody.data.deleted).toBeGreaterThanOrEqual(1);
        });

        // Security F4: the Restrict FK of supplier_materials refuses the purge. The route answers
        // 409 CONFLICT and the transaction rolls back, so the supplier stays in the Trash.
        it("answers 409 CONFLICT when a trashed supplier still has a supplier material", async () => {
            const supplier = await supplierService.create(
                { name: "Linked Material Target", source: "LOCAL", currency: "IDR" },
                "test-actor@flamboyan.com",
            );
            const supplierRow = await prisma.supplier.findUniqueOrThrow({ where: { slug: supplier.slug } });
            const rawMaterial = await prisma.rawMaterial.create({
                data: { slug: "supplier-clean-linked-rm", name: "Supplier Clean Linked RM" },
            });

            try {
                await prisma.supplierMaterial.create({
                    data: {
                        supplier_id: supplierRow.id,
                        raw_material_id: rawMaterial.id,
                        unit_price: 10000,
                        currency: "IDR",
                    },
                });
                const trashed = await app.request(`/api/app/suppliers/${supplier.slug}`, {
                    method: "DELETE",
                    headers: auth(superToken),
                });
                expect(trashed.status).toBe(200);

                const cleanRes = await app.request("/api/app/suppliers/trash/clean", {
                    method: "DELETE",
                    headers: auth(superToken),
                });

                expect(cleanRes.status).toBe(409);
                const cleanBody = (await cleanRes.json()) as { code: string; message: string };
                expect(cleanBody.code).toBe("CONFLICT");
                expect(cleanBody.message).toBe(
                    "Sebagian supplier di Sampah masih dipakai item atau bahan baku. Hapus tautan supplier itu dulu.",
                );
                expect(
                    (await prisma.supplier.findUniqueOrThrow({ where: { id: supplierRow.id } })).deleted_at,
                ).not.toBeNull();
                expect(await prisma.supplierMaterial.count({ where: { supplier_id: supplierRow.id } })).toBe(1);
            } finally {
                await prisma.supplierMaterial.deleteMany({ where: { supplier_id: supplierRow.id } });
                await prisma.rawMaterial.deleteMany({ where: { id: rawMaterial.id } });
            }
        });
    });

    describe("Race condition", () => {
        it("2 concurrent POSTs with same manual code → 1 success (201) + 1 error 400", async () => {
            const [r1, r2] = await Promise.all([
                app.request("/api/app/suppliers", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Race A", source: "LOCAL", currency: "IDR", code: "RACE-CODE" }),
                }),
                app.request("/api/app/suppliers", {
                    method: "POST",
                    headers: json(superToken),
                    body: JSON.stringify({ name: "PT Race B", source: "LOCAL", currency: "IDR", code: "RACE-CODE" }),
                }),
            ]);
            const statuses = [r1!.status, r2!.status].sort((a, b) => a - b);
            expect(statuses).toEqual([201, 400]);
        });
    });

    describe("RBAC Isolation — cross-contamination gate", () => {
        it("GET /api/app/suppliers does NOT return fragrance suppliers", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ name: "PT Non Frag Isolation", source: "LOCAL", currency: "IDR", phone: "0811100001" }),
            });
            await prisma.supplier.create({
                data: {
                    name: "PT Frag Leak Test",
                    slug: "frag-leak-test",
                    code: "FLT-001",
                    source: "LOCAL",
                    currency: "IDR",
                    is_fragrance: true,
                },
            });

            const res = await app.request("/api/app/suppliers", { headers: auth(superToken) });
            expect(res.status).toBe(200);
            const { data } = (await res.json()) as { data: { items: Array<{ name: string }>; total: number } };
            expect(data.total).toBe(1);
            expect(data.items.every(i => i.name !== "PT Frag Leak Test")).toBe(true);
        });

        it("GET /api/app/suppliers/:slug for fragrance slug returns 404", async () => {
            await prisma.supplier.create({
                data: {
                    name: "PT Frag Guard",
                    slug: "frag-guard-slug",
                    code: "FGS-001",
                    source: "LOCAL",
                    currency: "IDR",
                    is_fragrance: true,
                },
            });
            const res = await app.request("/api/app/suppliers/frag-guard-slug", { headers: auth(superToken) });
            expect(res.status).toBe(404);
        });

        it("GET /api/app/suppliers/fragrance/:slug for non-fragrance slug returns 404", async () => {
            await app.request("/api/app/suppliers", {
                method: "POST",
                headers: json(superToken),
                body: JSON.stringify({ name: "PT Non Frag Guard", source: "LOCAL", currency: "IDR", phone: "0812200002" }),
            });
            const res = await app.request("/api/app/suppliers/fragrance/pt-non-frag-guard", { headers: auth(superToken) });
            expect(res.status).toBe(404);
        });
    });
});

describe("GET /api/app/suppliers/export", () => {
    const exportSpy = spyOn(supplierService, "exportCsv");

    afterEach(() => { exportSpy.mockReset(); });
    afterAll(() => { exportSpy.mockRestore(); });

    it("200 — returns text/csv with valid Bearer token", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE,NAME\npt-test,SUP-0001,PT Test"));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        expect(res.headers.get("Content-Type")).toContain("text/csv");
    });

    it("200 — the route derived with .omit still loads and ignores page and take (AC9)", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE,NAME\npt-test,SUP-0001,PT Test"));
        const res = await app.request("/api/app/suppliers/export?page=99999999&take=500", { headers: auth(superToken) });
        expect(res.status).toBe(200);
    });

    it("200 — Content-Disposition header contains attachment and .csv", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\npt-test,SUP-0001"));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        const cd = res.headers.get("Content-Disposition") ?? "";
        expect(cd).toContain("attachment");
        expect(cd).toContain(".csv");
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/export");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:read permission", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG\npt-test"));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportCsv throws BadRequestError (too many rows)", async () => {
        exportSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/export", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });

    it("passes visibleColumns query param through to service", async () => {
        exportSpy.mockResolvedValue(Buffer.from("SLUG,CODE\npt-test,SUP-0001"));
        await app.request("/api/app/suppliers/export?visibleColumns=slug,code", {
            headers: auth(superToken),
        });
        expect(exportSpy).toHaveBeenCalledWith(
            expect.objectContaining({ visibleColumns: "slug,code" }),
        );
    });
});

describe("GET /api/app/suppliers/export/print", () => {
    const exportRowsSpy = spyOn(supplierService, "exportRows");

    afterEach(() => { exportRowsSpy.mockReset(); });
    afterAll(() => { exportRowsSpy.mockRestore(); });

    it("200 — returns JSON { columns, rows } with valid Bearer token", async () => {
        exportRowsSpy.mockResolvedValue({
            columns: [{ key: "slug", label: "SLUG" }],
            rows: [{ slug: "pt-test" }],
        });
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(200);
        const body = await res.json();
        expect(body.data.columns).toEqual([{ key: "slug", label: "SLUG" }]);
        expect(body.data.rows).toEqual([{ slug: "pt-test" }]);
    });

    it("401 — without Bearer token", async () => {
        const res = await app.request("/api/app/suppliers/export/print");
        expect(res.status).toBe(401);
    });

    it("403 — no supplier:read permission", async () => {
        exportRowsSpy.mockResolvedValue({ columns: [], rows: [] });
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(noPermToken),
        });
        expect(res.status).toBe(403);
    });

    it("400 — when exportRows throws BadRequestError (too many rows)", async () => {
        exportRowsSpy.mockRejectedValue(new BadRequestError("Data terlalu besar (50001 baris). Gunakan filter. Maks 50000 baris."));
        const res = await app.request("/api/app/suppliers/export/print", {
            headers: auth(superToken),
        });
        expect(res.status).toBe(400);
    });
});
