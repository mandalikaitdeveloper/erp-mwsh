import prisma from "../src/config/prisma.js";
import { getAllPermissions } from "../src/lib/permissions.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
} from "../src/lib/get-or-create.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import { hashPassword } from "../src/lib/password.js";
import { GENDER } from "@prisma/client";

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

async function main() {
    console.log("Seeding divisions...");
    const systemDiv = await prisma.division.upsert({
        where: { slug: "system" },
        update: {},
        create: { name: "System", slug: "system" },
    });

    console.log("Seeding positions...");
    await prisma.position.upsert({
        where: { slug: "superadmin" },
        update: { permissions: ALL_PERM_KEYS },
        create: {
            division_id: systemDiv.id,
            name: "Super Admin",
            slug: "superadmin",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });

    await prisma.position.upsert({
        where: { slug: "developer" },
        update: { permissions: ALL_PERM_KEYS, is_system: true },
        create: {
            division_id: systemDiv.id,
            name: "Developer",
            slug: "developer",
            permissions: ALL_PERM_KEYS,
            is_system: true,
        },
    });

    await prisma.position.upsert({
        where: { slug: "staff" },
        update: {},
        create: {
            division_id: systemDiv.id,
            name: "Staff",
            slug: "staff",
            permissions: [],
            is_system: false,
        },
    });

    //   console.log('Seeding FG issuance channels...');
    //   const channels = [
    //     { slug: 'all',         name: 'All (Legacy)',  order: 0 },
    //     { slug: 'offline',     name: 'Offline',       order: 1 },
    //     { slug: 'online',      name: 'Online',        order: 2 },
    //     { slug: 'spin_wheel',  name: 'Spin Wheel',    order: 3 },
    //     { slug: 'garansi_out', name: 'Garansi Out',   order: 4 },
    //     { slug: 'b2b',         name: 'B2B',           order: 5 },
    //     { slug: 'lain_lain',   name: 'Lain-Lain',     order: 6 },
    //     { slug: 'bagi_vial',   name: 'Bagi Vial',     order: 7 },
    //   ];
    //   for (const ch of channels) {
    //     await prisma.fGIssuanceChannel.upsert({
    //       where:  { slug: ch.slug },
    //       update: { name: ch.name, order: ch.order },
    //       create: ch,
    //     });
    //   }

    console.log("Seeding Developer account...");
    const devPosition = await prisma.position.findUniqueOrThrow({
        where: { slug: "developer" },
    });
    const devEmail = "mikaeladityan.99@gmail.com";
    const devPassword = await hashPassword("@Laborare11");
    await prisma.account.upsert({
        where: { email: devEmail },
        update: { password: devPassword, status: "ACTIVE", position_id: devPosition.id },
        create: {
            email: devEmail,
            password: devPassword,
            status: "ACTIVE",
            position_id: devPosition.id,
            user: {
                create: {
                    first_name: "Developer",
                },
            },
        },
    });

    console.log("Seeding Suppliers...");
    const sampleSuppliers = [
        {
            code: "SUP-001",
            name: "Givaudan Fragrance Indonesia",
            country: "Indonesia",
            phone: "021-12345678",
            source: "LOCAL" as const,
            currency: "IDR" as const,
            is_fragrance: true,
        },
        {
            code: "SUP-002",
            name: "Firmenich Asia Pte Ltd",
            country: "Singapore",
            phone: "+65-67890123",
            source: "IMPORT" as const,
            currency: "USD" as const,
            is_fragrance: true,
        },
        {
            code: "SUP-003",
            name: "PT Kemasan Indah Sejahtera",
            country: "Indonesia",
            phone: "031-98765432",
            source: "LOCAL" as const,
            currency: "IDR" as const,
            is_fragrance: false,
        },
        {
            code: "SUP-004",
            name: "International Flavors & Fragrances",
            country: "United States",
            phone: "+1-212-7654321",
            source: "IMPORT" as const,
            currency: "USD" as const,
            is_fragrance: true,
        },
        {
            code: "SUP-005",
            name: "PT Botol Kaca Nusantara",
            country: "Indonesia",
            phone: "022-55667788",
            source: "LOCAL" as const,
            currency: "IDR" as const,
            is_fragrance: false,
        },
    ];

    for (const sp of sampleSuppliers) {
        const spSlug = normalizeSlug(sp.code);
        await prisma.supplier.upsert({
            where: { code: sp.code },
            update: {
                name: sp.name,
                country: sp.country,
                phone: sp.phone,
                source: sp.source,
                currency: sp.currency,
                is_fragrance: sp.is_fragrance,
                updated_by: "system@flamboyan.local",
            },
            create: {
                code: sp.code,
                slug: spSlug,
                name: sp.name,
                country: sp.country,
                phone: sp.phone,
                source: sp.source,
                currency: sp.currency,
                is_fragrance: sp.is_fragrance,
                updated_by: "system@flamboyan.local",
            },
        });
    }

    console.log("Seeding Finish Goods...");
    const sampleFGs = [
        {
            code: "FG-MND-001",
            name: "Flamboyan Sunset Extrait 50ML",
            size: 50,
            category: "Extrait De Parfum",
            unit: "PCS",
            gender: "UNISEX" as GENDER,
            z_value: 1.65,
            lead_time: 14,
            dist: 20,
            safety: 10,
        },
        {
            code: "FG-MND-002",
            name: "Ocean Breeze EDP 100ML",
            size: 100,
            category: "Eau De Parfum",
            unit: "PCS",
            gender: "MEN" as GENDER,
            z_value: 1.96,
            lead_time: 21,
            dist: 15,
            safety: 15,
        },
        {
            code: "FG-MND-003",
            name: "Vanilla Cloud EDT 30ML",
            size: 30,
            category: "Eau De Toilette",
            unit: "PCS",
            gender: "WOMEN" as GENDER,
            z_value: 1.65,
            lead_time: 10,
            dist: 25,
            safety: 5,
        },
        {
            code: "FG-MND-004",
            name: "Oud Royale Luxury 50ML",
            size: 50,
            category: "Luxury Series",
            unit: "PCS",
            gender: "UNISEX" as GENDER,
            z_value: 2.33,
            lead_time: 30,
            dist: 10,
            safety: 20,
        },
        {
            code: "FG-MND-005",
            name: "Citrus Spark Vial 5ML",
            size: 5,
            category: "Discovery Vial",
            unit: "PCS",
            gender: "UNISEX" as GENDER,
            z_value: 1.28,
            lead_time: 7,
            dist: 50,
            safety: 0,
        },
    ];

    await prisma.$transaction(async (tx) => {
        for (const item of sampleFGs) {
            const sizeRec = await getOrCreateSize(tx, item.size);
            const catRec = await getOrCreateCategory(tx, item.category);
            const unitRec = await getOrCreateUnit(tx, item.unit);
            const slug = normalizeSlug(item.code);

            const fg = await tx.finishGood.upsert({
                where: { code: item.code },
                update: {
                    name: item.name,
                    gender: item.gender,
                    size_id: sizeRec.id,
                    category_id: catRec.id,
                    unit_id: unitRec.id,
                    updated_by: "system@flamboyan.local",
                },
                create: {
                    code: item.code,
                    slug,
                    name: item.name,
                    gender: item.gender,
                    status: "ACTIVE",
                    size_id: sizeRec.id,
                    category_id: catRec.id,
                    unit_id: unitRec.id,
                    description: `Seeded product: ${item.name}`,
                    updated_by: "system@flamboyan.local",
                },
            });

            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                update: {
                    z_value: item.z_value,
                    lead_time: item.lead_time,
                    distribution_percentage: item.dist,
                    safety_percentage: item.safety,
                },
                create: {
                    fg_id: fg.id,
                    z_value: item.z_value,
                    lead_time: item.lead_time,
                    distribution_percentage: item.dist,
                    safety_percentage: item.safety,
                },
            });
        }
    });

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
