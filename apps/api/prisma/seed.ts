import prisma from "../src/config/prisma.js";
import { getAllPermissions } from "../src/lib/permissions.js";
import {
    getOrCreateSize,
    getOrCreateCategory,
    getOrCreateUnit,
    getOrCreateRMCategory,
} from "../src/lib/get-or-create.js";
import { normalizeSlug } from "../src/lib/utils/normalize-slug.js";
import { hashPassword } from "../src/lib/password.js";
import { GENDER, WarehouseType, OutletType, SupplierSource, SupplierCurrency } from "@prisma/client";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";

const ALL_PERM_KEYS = getAllPermissions().map((p) => p.key);

type SupplierSeed = {
    code: string; name: string; country: string; phone: string;
    source: SupplierSource; currency: SupplierCurrency; is_fragrance: boolean;
};
type FGSeed = {
    code: string; name: string; size: number; category: string; unit: string;
    gender: GENDER; z_value: number; lead_time: number; dist: number; safety: number;
};
type WarehouseSeed = {
    slug: string; name: string; type: WarehouseType[]; address: string;
    lat: string; lng: string;
};
type OutletSeed = {
    slug: string; code: string; name: string; type: OutletType;
    phone: string; address: string; lat: string; lng: string;
};
type RMSeed = {
    slug: string; barcode: string; name: string; category: string;
    unit: string; min_stock: number; is_others?: boolean;
};
type SMSeed = {
    supplierIdx: number; materialIdx: number; unit_price: number;
    min_buy: number; lead_time: number; is_preferred: boolean;
};
type RecipeSeed = {
    fgIdx: number;
    description?: string;
    items: { rmSlug: string; quantity: number; use_size_calc?: boolean }[];
};
type RMStockSeed = {
    rmSlug: string;
    locationSlug: string;
    periodMonth: Date;
    qty: number;
    qtyBefore: number;
};

const SUPPLIERS: SupplierSeed[] = [
    { code: "SUP-001", name: "Givaudan Fragrance Indonesia", country: "Indonesia", phone: "021-5001001", source: "LOCAL", currency: "IDR", is_fragrance: true },
    { code: "SUP-002", name: "Firmenich Asia Pte Ltd", country: "Singapore", phone: "+65-6002012", source: "IMPORT", currency: "USD", is_fragrance: true },
    { code: "SUP-003", name: "International Flavors & Fragrances", country: "United States", phone: "+1-212-7001013", source: "IMPORT", currency: "USD", is_fragrance: true },
    { code: "SUP-004", name: "Symrise AG Indonesia", country: "Indonesia", phone: "021-5001014", source: "LOCAL", currency: "IDR", is_fragrance: true },
    { code: "SUP-005", name: "Mane Indonesia", country: "Indonesia", phone: "021-5001015", source: "LOCAL", currency: "IDR", is_fragrance: true },
    { code: "SUP-006", name: "Robertet SA", country: "France", phone: "+33-1-42345101", source: "IMPORT", currency: "EUR", is_fragrance: true },
    { code: "SUP-007", name: "Takasago International", country: "Japan", phone: "+81-3-34511107", source: "IMPORT", currency: "USD", is_fragrance: true },
    { code: "SUP-008", name: "Sensient Flavors Indonesia", country: "Indonesia", phone: "022-5001008", source: "LOCAL", currency: "IDR", is_fragrance: true },
    { code: "SUP-009", name: "Bontoux SAS", country: "France", phone: "+33-4-92010009", source: "IMPORT", currency: "EUR", is_fragrance: true },
    { code: "SUP-010", name: "PT Borregaard Indonesia", country: "Indonesia", phone: "021-5004010", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-011", name: "PT Kemasan Indah Sejahtera", country: "Indonesia", phone: "031-2006011", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-012", name: "PT Botol Kaca Nusantara", country: "Indonesia", phone: "022-2006012", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-013", name: "Shanghai Packaging Co Ltd", country: "China", phone: "+86-21-2001013", source: "IMPORT", currency: "CNY", is_fragrance: false },
    { code: "SUP-014", name: "PT Sinergi Kardus Pratama", country: "Indonesia", phone: "021-2001014", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-015", name: "PT Indah Label Sejahtera", country: "Indonesia", phone: "021-2004015", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-016", name: "Guangzhou Glass Products Ltd", country: "China", phone: "+86-20-2002016", source: "IMPORT", currency: "CNY", is_fragrance: false },
    { code: "SUP-017", name: "PT Pump Mekar Abadi", country: "Indonesia", phone: "031-2004017", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-018", name: "Eurofragrance Asia Pacific", country: "Thailand", phone: "+66-2-2001018", source: "IMPORT", currency: "USD", is_fragrance: true },
    { code: "SUP-019", name: "PT Induk Kemasan Nusa", country: "Indonesia", phone: "024-2005019", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-020", name: "Bell Flavors & Fragrances GmbH", country: "Germany", phone: "+49-341-2001020", source: "IMPORT", currency: "EUR", is_fragrance: true },
    { code: "SUP-021", name: "PT Alumunium Cap Nusa", country: "Indonesia", phone: "031-2001021", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-022", name: "PT Kimia Parfum Nusantara", country: "Indonesia", phone: "021-2005022", source: "LOCAL", currency: "IDR", is_fragrance: true },
    { code: "SUP-023", name: "Shenzhen Sprayer Tech Ltd", country: "China", phone: "+86-755-2001023", source: "IMPORT", currency: "CNY", is_fragrance: false },
    { code: "SUP-024", name: "PT Carton Box Surya", country: "Indonesia", phone: "021-2003024", source: "LOCAL", currency: "IDR", is_fragrance: false },
    { code: "SUP-025", name: "Vigon International Inc", country: "United States", phone: "+1-570-4700025", source: "IMPORT", currency: "USD", is_fragrance: true },
];

const FINISH_GOODS: FGSeed[] = [
    { code: "FG-MND-001", name: "Flamboyan Sunset Extrait 50ML", size: 50, category: "Extrait De Parfum", unit: "PCS", gender: "UNISEX", z_value: 1.65, lead_time: 14, dist: 20, safety: 10 },
    { code: "FG-MND-002", name: "Ocean Breeze EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "MEN", z_value: 1.96, lead_time: 21, dist: 15, safety: 15 },
    { code: "FG-MND-003", name: "Vanilla Cloud EDT 30ML", size: 30, category: "Eau De Toilette", unit: "PCS", gender: "WOMEN", z_value: 1.65, lead_time: 10, dist: 25, safety: 5 },
    { code: "FG-MND-004", name: "Oud Royale Luxury 50ML", size: 50, category: "Luxury Series", unit: "PCS", gender: "UNISEX", z_value: 2.33, lead_time: 30, dist: 10, safety: 20 },
    { code: "FG-MND-005", name: "Citrus Spark Vial 5ML", size: 5, category: "Discovery Vial", unit: "PCS", gender: "UNISEX", z_value: 1.28, lead_time: 7, dist: 50, safety: 0 },
    { code: "FG-MND-006", name: "Rose Elegance EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "WOMEN", z_value: 1.96, lead_time: 21, dist: 18, safety: 12 },
    { code: "FG-MND-007", name: "Mahogany Leather Cologne 100ML", size: 100, category: "Men's Cologne", unit: "PCS", gender: "MEN", z_value: 1.96, lead_time: 21, dist: 15, safety: 15 },
    { code: "FG-MND-008", name: "Jasmine Dream EDT 30ML", size: 30, category: "Eau De Toilette", unit: "PCS", gender: "WOMEN", z_value: 1.65, lead_time: 10, dist: 30, safety: 5 },
    { code: "FG-MND-009", name: "Midnight Amber Extrait 50ML", size: 50, category: "Extrait De Parfum", unit: "PCS", gender: "UNISEX", z_value: 1.65, lead_time: 14, dist: 20, safety: 10 },
    { code: "FG-MND-010", name: "Fresh Linen Body Mist 150ML", size: 150, category: "Body Mist", unit: "PCS", gender: "UNISEX", z_value: 1.28, lead_time: 7, dist: 40, safety: 0 },
    { code: "FG-MND-011", name: "Tropical Mango EDT 30ML", size: 30, category: "Eau De Toilette", unit: "PCS", gender: "WOMEN", z_value: 1.65, lead_time: 10, dist: 28, safety: 5 },
    { code: "FG-MND-012", name: "Arctic Blue EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "MEN", z_value: 1.96, lead_time: 21, dist: 14, safety: 16 },
    { code: "FG-MND-013", name: "Bamboo Garden EDT 50ML", size: 50, category: "Eau De Toilette", unit: "PCS", gender: "UNISEX", z_value: 1.65, lead_time: 10, dist: 22, safety: 8 },
    { code: "FG-MND-014", name: "Velvet Musk Luxury 50ML", size: 50, category: "Luxury Series", unit: "PCS", gender: "UNISEX", z_value: 2.33, lead_time: 30, dist: 8, safety: 22 },
    { code: "FG-MND-015", name: "Coconut Paradise Body Mist 150ML", size: 150, category: "Body Mist", unit: "PCS", gender: "WOMEN", z_value: 1.28, lead_time: 7, dist: 45, safety: 0 },
    { code: "FG-MND-016", name: "Sapphire Noir Extrait 50ML", size: 50, category: "Extrait De Parfum", unit: "PCS", gender: "MEN", z_value: 1.65, lead_time: 14, dist: 18, safety: 12 },
    { code: "FG-MND-017", name: "Peony Bloom EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "WOMEN", z_value: 1.96, lead_time: 21, dist: 16, safety: 14 },
    { code: "FG-MND-018", name: "Cedar Woods EDT 50ML", size: 50, category: "Eau De Toilette", unit: "PCS", gender: "MEN", z_value: 1.65, lead_time: 10, dist: 20, safety: 10 },
    { code: "FG-MND-019", name: "Lavender Calm Body Oil 100ML", size: 100, category: "Body Oil", unit: "PCS", gender: "UNISEX", z_value: 1.65, lead_time: 10, dist: 25, safety: 5 },
    { code: "FG-MND-020", name: "Golden Oud Luxury 100ML", size: 100, category: "Luxury Series", unit: "PCS", gender: "UNISEX", z_value: 2.33, lead_time: 30, dist: 5, safety: 25 },
    { code: "FG-MND-021", name: "Cherry Bloom Roll-On 10ML", size: 10, category: "Roll-On", unit: "PCS", gender: "WOMEN", z_value: 1.28, lead_time: 7, dist: 35, safety: 0 },
    { code: "FG-MND-022", name: "Ocean Mineral Roll-On 10ML", size: 10, category: "Roll-On", unit: "PCS", gender: "MEN", z_value: 1.28, lead_time: 7, dist: 35, safety: 0 },
    { code: "FG-MND-023", name: "Hibiscus Bloom EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "WOMEN", z_value: 1.96, lead_time: 21, dist: 17, safety: 13 },
    { code: "FG-MND-024", name: "Dark Vetiver Cologne 100ML", size: 100, category: "Men's Cologne", unit: "PCS", gender: "MEN", z_value: 1.96, lead_time: 21, dist: 12, safety: 18 },
    { code: "FG-MND-025", name: "Vanilla Caramel EDT 50ML", size: 50, category: "Eau De Toilette", unit: "PCS", gender: "WOMEN", z_value: 1.65, lead_time: 10, dist: 22, safety: 8 },
    { code: "FG-MND-026", name: "Citrus Neroli EDP 50ML", size: 50, category: "Eau De Parfum", unit: "PCS", gender: "UNISEX", z_value: 1.65, lead_time: 14, dist: 24, safety: 8 },
    { code: "FG-MND-027", name: "Amber Santal EDP 100ML", size: 100, category: "Eau De Parfum", unit: "PCS", gender: "MEN", z_value: 1.96, lead_time: 21, dist: 13, safety: 15 },
    { code: "FG-MND-028", name: "Floral Tea EDT 30ML", size: 30, category: "Eau De Toilette", unit: "PCS", gender: "WOMEN", z_value: 1.65, lead_time: 10, dist: 27, safety: 6 },
    { code: "FG-MND-029", name: "Rainforest Mist 150ML", size: 150, category: "Body Mist", unit: "PCS", gender: "UNISEX", z_value: 1.28, lead_time: 7, dist: 42, safety: 0 },
    { code: "FG-MND-030", name: "Leather Oud Extrait 50ML", size: 50, category: "Extrait De Parfum", unit: "PCS", gender: "MEN", z_value: 2.33, lead_time: 30, dist: 9, safety: 20 },
];

const RAW_MATERIALS: RMSeed[] = [
    { slug: "alcohol-denatured-96p", barcode: "RM00001", name: "Alcohol Denatured 96%", category: "Solvents & Alcohol", unit: "L", min_stock: 50 },
    { slug: "dipropylene-glycol", barcode: "RM00002", name: "Dipropylene Glycol", category: "Solvents & Alcohol", unit: "L", min_stock: 30 },
    { slug: "iso-e-super", barcode: "RM00003", name: "Iso E Super", category: "Aroma Chemicals", unit: "KG", min_stock: 10 },
    { slug: "galaxolide-50p", barcode: "RM00004", name: "Galaxolide 50%", category: "Aroma Chemicals", unit: "KG", min_stock: 10 },
    { slug: "hedione", barcode: "RM00005", name: "Hedione", category: "Aroma Chemicals", unit: "KG", min_stock: 8 },
    { slug: "vanillin-crystal", barcode: "RM00006", name: "Vanillin Crystal", category: "Aroma Chemicals", unit: "KG", min_stock: 5 },
    { slug: "coumarin-pure", barcode: "RM00007", name: "Coumarin Pure", category: "Aroma Chemicals", unit: "KG", min_stock: 5 },
    { slug: "linalool-natural", barcode: "RM00008", name: "Linalool Natural", category: "Essential Oils", unit: "KG", min_stock: 8 },
    { slug: "limonene-d", barcode: "RM00009", name: "D-Limonene", category: "Essential Oils", unit: "KG", min_stock: 8 },
    { slug: "eugenol-synthetic", barcode: "RM00010", name: "Eugenol Synthetic", category: "Aroma Chemicals", unit: "KG", min_stock: 5 },
    { slug: "citronellol", barcode: "RM00011", name: "Citronellol", category: "Aroma Chemicals", unit: "KG", min_stock: 5 },
    { slug: "geraniol-fine", barcode: "RM00012", name: "Geraniol Fine", category: "Essential Oils", unit: "KG", min_stock: 5 },
    { slug: "sandalwood-base", barcode: "RM00013", name: "Sandalwood Base", category: "Bases & Fixatives", unit: "KG", min_stock: 10 },
    { slug: "musk-ketone", barcode: "RM00014", name: "Musk Ketone", category: "Aroma Chemicals", unit: "KG", min_stock: 3 },
    { slug: "ambroxan-crystals", barcode: "RM00015", name: "Ambroxan Crystals", category: "Aroma Chemicals", unit: "KG", min_stock: 3 },
    { slug: "patchouli-oil-indo", barcode: "RM00016", name: "Patchouli Oil Indonesia", category: "Essential Oils", unit: "KG", min_stock: 10 },
    { slug: "bergamot-oil-italy", barcode: "RM00017", name: "Bergamot Oil Italy", category: "Essential Oils", unit: "KG", min_stock: 10 },
    { slug: "lavender-oil-bulgaria", barcode: "RM00018", name: "Lavender Oil Bulgaria", category: "Essential Oils", unit: "KG", min_stock: 10 },
    { slug: "rose-absolute-turkey", barcode: "RM00019", name: "Rose Absolute Turkey", category: "Essential Oils", unit: "KG", min_stock: 3 },
    { slug: "jasmine-absolute-india", barcode: "RM00020", name: "Jasmine Absolute India", category: "Essential Oils", unit: "KG", min_stock: 3 },
    { slug: "oud-oil-indonesia", barcode: "RM00021", name: "Oud Oil Indonesia", category: "Essential Oils", unit: "KG", min_stock: 2 },
    { slug: "benzoin-resin-sumatra", barcode: "RM00022", name: "Benzoin Resin Sumatra", category: "Bases & Fixatives", unit: "KG", min_stock: 5 },
    { slug: "tonka-bean-absolute", barcode: "RM00023", name: "Tonka Bean Absolute", category: "Essential Oils", unit: "KG", min_stock: 3 },
    { slug: "vetiver-oil-java", barcode: "RM00024", name: "Vetiver Oil Java", category: "Essential Oils", unit: "KG", min_stock: 8 },
    { slug: "cedarwood-oil-virginia", barcode: "RM00025", name: "Cedarwood Oil Virginia", category: "Essential Oils", unit: "KG", min_stock: 8 },
    { slug: "purified-water", barcode: "RM00026", name: "Purified Water", category: "Solvents & Alcohol", unit: "L", min_stock: 80 },
    { slug: "vegetable-glycerin", barcode: "RM00027", name: "Vegetable Glycerin", category: "Solvents & Alcohol", unit: "KG", min_stock: 20 },
    { slug: "propylene-glycol", barcode: "RM00028", name: "Propylene Glycol", category: "Solvents & Alcohol", unit: "L", min_stock: 25 },
    { slug: "tocopherol-vitamin-e", barcode: "RM00029", name: "Tocopherol Vitamin E", category: "Functional Additives", unit: "KG", min_stock: 5 },
    { slug: "uv-filter", barcode: "RM00030", name: "UV Filter Cosmetic Grade", category: "Functional Additives", unit: "KG", min_stock: 5 },
    { slug: "glass-bottle-30ml", barcode: "RM00031", name: "Glass Bottle 30ML", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "glass-bottle-50ml", barcode: "RM00032", name: "Glass Bottle 50ML", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "glass-bottle-100ml", barcode: "RM00033", name: "Glass Bottle 100ML", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "fine-mist-sprayer", barcode: "RM00034", name: "Fine Mist Sprayer", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "aluminium-cap", barcode: "RM00035", name: "Aluminium Cap", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "printed-label", barcode: "RM00036", name: "Printed Product Label", category: "Packaging", unit: "PCS", min_stock: 1000, is_others: true },
    { slug: "folding-carton", barcode: "RM00037", name: "Folding Carton Box", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "shrink-film", barcode: "RM00038", name: "Shrink Film", category: "Packaging", unit: "KG", min_stock: 20, is_others: true },
    { slug: "tester-vial-5ml", barcode: "RM00039", name: "Tester Vial 5ML", category: "Packaging", unit: "PCS", min_stock: 500, is_others: true },
    { slug: "gift-box-premium", barcode: "RM00040", name: "Premium Gift Box", category: "Packaging", unit: "PCS", min_stock: 300, is_others: true },
];

const SUPPLIER_MATERIALS: SMSeed[] = [
    { supplierIdx: 0, materialIdx: 2, unit_price: 250000, min_buy: 5, lead_time: 14, is_preferred: true },
    { supplierIdx: 0, materialIdx: 3, unit_price: 180000, min_buy: 5, lead_time: 14, is_preferred: false },
    { supplierIdx: 0, materialIdx: 4, unit_price: 320000, min_buy: 3, lead_time: 14, is_preferred: true },
    { supplierIdx: 1, materialIdx: 5, unit_price: 28, min_buy: 2, lead_time: 21, is_preferred: false },
    { supplierIdx: 1, materialIdx: 6, unit_price: 22, min_buy: 2, lead_time: 21, is_preferred: true },
    { supplierIdx: 2, materialIdx: 13, unit_price: 85, min_buy: 1, lead_time: 30, is_preferred: true },
    { supplierIdx: 2, materialIdx: 14, unit_price: 45, min_buy: 1, lead_time: 30, is_preferred: false },
    { supplierIdx: 3, materialIdx: 7, unit_price: 180000, min_buy: 5, lead_time: 14, is_preferred: false },
    { supplierIdx: 3, materialIdx: 8, unit_price: 95000, min_buy: 10, lead_time: 14, is_preferred: true },
    { supplierIdx: 4, materialIdx: 9, unit_price: 125000, min_buy: 5, lead_time: 14, is_preferred: true },
    { supplierIdx: 4, materialIdx: 10, unit_price: 160000, min_buy: 5, lead_time: 14, is_preferred: false },
    { supplierIdx: 5, materialIdx: 11, unit_price: 38, min_buy: 2, lead_time: 28, is_preferred: false },
    { supplierIdx: 5, materialIdx: 16, unit_price: 55, min_buy: 2, lead_time: 28, is_preferred: true },
    { supplierIdx: 6, materialIdx: 12, unit_price: 45, min_buy: 2, lead_time: 21, is_preferred: true },
    { supplierIdx: 6, materialIdx: 18, unit_price: 52, min_buy: 1, lead_time: 21, is_preferred: false },
    { supplierIdx: 7, materialIdx: 15, unit_price: 350000, min_buy: 2, lead_time: 14, is_preferred: true },
    { supplierIdx: 8, materialIdx: 17, unit_price: 70, min_buy: 1, lead_time: 28, is_preferred: false },
    { supplierIdx: 8, materialIdx: 19, unit_price: 95, min_buy: 1, lead_time: 28, is_preferred: true },
    { supplierIdx: 9, materialIdx: 0, unit_price: 45000, min_buy: 100, lead_time: 7, is_preferred: true },
    { supplierIdx: 9, materialIdx: 1, unit_price: 38000, min_buy: 50, lead_time: 7, is_preferred: false },
    { supplierIdx: 17, materialIdx: 20, unit_price: 75, min_buy: 1, lead_time: 30, is_preferred: true },
    { supplierIdx: 17, materialIdx: 21, unit_price: 22, min_buy: 3, lead_time: 21, is_preferred: false },
    { supplierIdx: 19, materialIdx: 22, unit_price: 95, min_buy: 1, lead_time: 28, is_preferred: true },
    { supplierIdx: 19, materialIdx: 23, unit_price: 28, min_buy: 1, lead_time: 28, is_preferred: false },
    { supplierIdx: 21, materialIdx: 24, unit_price: 190000, min_buy: 5, lead_time: 10, is_preferred: true },
    { supplierIdx: 21, materialIdx: 2, unit_price: 260000, min_buy: 5, lead_time: 10, is_preferred: false },
    { supplierIdx: 21, materialIdx: 3, unit_price: 175000, min_buy: 5, lead_time: 10, is_preferred: false },
    { supplierIdx: 24, materialIdx: 4, unit_price: 45, min_buy: 1, lead_time: 30, is_preferred: false },
    { supplierIdx: 24, materialIdx: 14, unit_price: 48, min_buy: 1, lead_time: 30, is_preferred: false },
    { supplierIdx: 2, materialIdx: 18, unit_price: 92, min_buy: 1, lead_time: 28, is_preferred: true },
    { supplierIdx: 10, materialIdx: 25, unit_price: 18000, min_buy: 50, lead_time: 7, is_preferred: true },
    { supplierIdx: 11, materialIdx: 26, unit_price: 12500, min_buy: 100, lead_time: 14, is_preferred: true },
    { supplierIdx: 12, materialIdx: 27, unit_price: 38, min_buy: 100, lead_time: 28, is_preferred: true },
    { supplierIdx: 9, materialIdx: 28, unit_price: 85000, min_buy: 5, lead_time: 10, is_preferred: true },
    { supplierIdx: 21, materialIdx: 29, unit_price: 120000, min_buy: 2, lead_time: 10, is_preferred: true },
    { supplierIdx: 11, materialIdx: 30, unit_price: 4200, min_buy: 500, lead_time: 14, is_preferred: true },
    { supplierIdx: 15, materialIdx: 31, unit_price: 5.8, min_buy: 500, lead_time: 30, is_preferred: true },
    { supplierIdx: 12, materialIdx: 32, unit_price: 6.5, min_buy: 500, lead_time: 30, is_preferred: true },
    { supplierIdx: 22, materialIdx: 33, unit_price: 2.4, min_buy: 500, lead_time: 21, is_preferred: true },
    { supplierIdx: 20, materialIdx: 34, unit_price: 1800, min_buy: 500, lead_time: 10, is_preferred: true },
    { supplierIdx: 14, materialIdx: 35, unit_price: 850, min_buy: 1000, lead_time: 10, is_preferred: true },
    { supplierIdx: 13, materialIdx: 36, unit_price: 2800, min_buy: 500, lead_time: 14, is_preferred: true },
    { supplierIdx: 14, materialIdx: 37, unit_price: 42000, min_buy: 10, lead_time: 14, is_preferred: true },
    { supplierIdx: 12, materialIdx: 38, unit_price: 1.8, min_buy: 500, lead_time: 30, is_preferred: true },
    { supplierIdx: 13, materialIdx: 39, unit_price: 18500, min_buy: 100, lead_time: 21, is_preferred: true },
];

const FG_RECIPES: RecipeSeed[] = [
    {
        fgIdx: 0,
        description: "Extrait 50ML — alkohol tinggi, amber/vanilla oriental",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 42.5, use_size_calc: false },
            { rmSlug: "dipropylene-glycol", quantity: 5 },
            { rmSlug: "iso-e-super", quantity: 3, use_size_calc: false },
            { rmSlug: "ambroxan-crystals", quantity: 0.5 },
            { rmSlug: "tonka-bean-absolute", quantity: 0.5 },
        ],
    },
    {
        fgIdx: 1,
        description: "EDP 100 ml — fresh marine/aromatic",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 84, use_size_calc: false },
            { rmSlug: "bergamot-oil-italy", quantity: 3 },
            { rmSlug: "limonene-d", quantity: 2.5 },
            { rmSlug: "linalool-natural", quantity: 2 },
            { rmSlug: "galaxolide-50p", quantity: 3 },
        ],
    },
    {
        fgIdx: 2,
        description: "EDT 30ml — creamy vanilla cloud",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 25, use_size_calc: false },
            { rmSlug: "vanillin-crystal", quantity: 1.6 },
            { rmSlug: "tonka-bean-absolute", quantity: 1 },
            { rmSlug: "coumarin-pure", quantity: 1 },
        ],
    },
    {
        fgIdx: 3,
        description: "Luxury 50ml — oud woody sweet",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 43, use_size_calc: false },
            { rmSlug: "oud-oil-indonesia", quantity: 1.5 },
            { rmSlug: "sandalwood-base", quantity: 2 },
            { rmSlug: "benzoin-resin-sumatra", quantity: 1 },
            { rmSlug: "vanillin-crystal", quantity: 0.8 },
        ],
    },
    {
        fgIdx: 4,
        description: "Discovery vial 5ml — citrus bright",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 4.2, use_size_calc: false },
            { rmSlug: "bergamot-oil-italy", quantity: 0.4 },
            { rmSlug: "limonene-d", quantity: 0.3 },
        ],
    },
    {
        fgIdx: 5,
        description: "EDP 100 ml — rose floral",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 80, use_size_calc: false },
            { rmSlug: "rose-absolute-turkey", quantity: 2.5 },
            { rmSlug: "geraniol-fine", quantity: 1.5 },
            { rmSlug: "linalool-natural", quantity: 2 },
            { rmSlug: "galaxolide-50p", quantity: 2.5 },
        ],
    },
    {
        fgIdx: 6,
        description: "Cologne 100 ml — dark leather",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 85, use_size_calc: false },
            { rmSlug: "vetiver-oil-java", quantity: 2 },
            { rmSlug: "cedarwood-oil-virginia", quantity: 1.5 },
            { rmSlug: "sandalwood-base", quantity: 1 },
        ],
    },
    {
        fgIdx: 7,
        description: "EDT 30ml — jasmine white-floral",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 25, use_size_calc: false },
            { rmSlug: "jasmine-absolute-india", quantity: 1 },
            { rmSlug: "linalool-natural", quantity: 1.5 },
            { rmSlug: "galaxolide-50p", quantity: 1 },
        ],
    },
    {
        fgIdx: 8,
        description: "Extrait 50ml — amber midnight",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 44, use_size_calc: false },
            { rmSlug: "ambroxan-crystals", quantity: 0.6 },
            { rmSlug: "benzoin-resin-sumatra", quantity: 1.2 },
            { rmSlug: "cedarwood-oil-virginia", quantity: 1 },
        ],
    },
    {
        fgIdx: 9,
        description: "Body mist 150ml — fresh linen clean",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 55, use_size_calc: false },
            { rmSlug: "linalool-natural", quantity: 1.2 },
            { rmSlug: "citronellol", quantity: 0.5 },
            { rmSlug: "dipropylene-glycol", quantity: 8 },
        ],
    },
    {
        fgIdx: 10,
        description: "EDT 30ml — mango tropical",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 25, use_size_calc: false },
            { rmSlug: "bergamot-oil-italy", quantity: 1 },
            { rmSlug: "limonene-d", quantity: 1.5 },
            { rmSlug: "eugenol-synthetic", quantity: 0.5 },
        ],
    },
    {
        fgIdx: 11,
        description: "EDP 100 ml — cool blue aquatic",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 84, use_size_calc: false },
            { rmSlug: "hedione", quantity: 3 },
            { rmSlug: "galaxolide-50p", quantity: 2 },
            { rmSlug: "citronellol", quantity: 1 },
        ],
    },
    {
        fgIdx: 12,
        description: "EDT 50ml — bamboo green",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 42, use_size_calc: false },
            { rmSlug: "geraniol-fine", quantity: 1 },
            { rmSlug: "galaxolide-50p", quantity: 1.5 },
            { rmSlug: "linalool-natural", quantity: 1 },
        ],
    },
    {
        fgIdx: 13,
        description: "Luxury 50ml — velvet musk",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 43, use_size_calc: false },
            { rmSlug: "musk-ketone", quantity: 1.5 },
            { rmSlug: "sandalwood-base", quantity: 1 },
            { rmSlug: "tonka-bean-absolute", quantity: 0.5 },
        ],
    },
    {
        fgIdx: 14,
        description: "Body mist 150ml — coconut beach",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 55, use_size_calc: false },
            { rmSlug: "coumarin-pure", quantity: 1.2 },
            { rmSlug: "vanillin-crystal", quantity: 0.8 },
            { rmSlug: "dipropylene-glycol", quantity: 7 },
        ],
    },
    {
        fgIdx: 15,
        description: "Extrait 50ml — sapphire noir deep blue",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 44, use_size_calc: false },
            { rmSlug: "musk-ketone", quantity: 1.5 },
            { rmSlug: "ambroxan-crystals", quantity: 0.4 },
            { rmSlug: "hedione", quantity: 2 },
        ],
    },
    {
        fgIdx: 16,
        description: "EDP 100 ml — peony pink floral",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 80, use_size_calc: false },
            { rmSlug: "geraniol-fine", quantity: 2 },
            { rmSlug: "rose-absolute-turkey", quantity: 1 },
            { rmSlug: "galaxolide-50p", quantity: 2.5 },
        ],
    },
    {
        fgIdx: 17,
        description: "EDT 50ml — cedar woody",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 42, use_size_calc: false },
            { rmSlug: "cedarwood-oil-virginia", quantity: 2 },
            { rmSlug: "vetiver-oil-java", quantity: 1 },
            { rmSlug: "sandalwood-base", quantity: 1 },
        ],
    },
    {
        fgIdx: 18,
        description: "Body oil 100ml — lavender calm",
        items: [
            { rmSlug: "dipropylene-glycol", quantity: 75 },
            { rmSlug: "lavender-oil-bulgaria", quantity: 3 },
            { rmSlug: "linalool-natural", quantity: 1 },
        ],
    },
    {
        fgIdx: 19,
        description: "Luxury 100ml — golden oud rich",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 80, use_size_calc: false },
            { rmSlug: "oud-oil-indonesia", quantity: 2.5 },
            { rmSlug: "benzoin-resin-sumatra", quantity: 1.5 },
            { rmSlug: "sandalwood-base", quantity: 2 },
            { rmSlug: "vanillin-crystal", quantity: 1 },
        ],
    },
    {
        fgIdx: 20,
        description: "Roll-on 10ml — cherry bloom",
        items: [
            { rmSlug: "dipropylene-glycol", quantity: 8 },
            { rmSlug: "coumarin-pure", quantity: 0.6 },
            { rmSlug: "vanillin-crystal", quantity: 0.3 },
        ],
    },
    {
        fgIdx: 21,
        description: "Roll-on 10ml — ocean mineral",
        items: [
            { rmSlug: "dipropylene-glycol", quantity: 8 },
            { rmSlug: "musk-ketone", quantity: 0.5 },
            { rmSlug: "hedione", quantity: 0.4 },
        ],
    },
    {
        fgIdx: 22,
        description: "EDP 100ml — hibiscus bloom",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 80, use_size_calc: false },
            { rmSlug: "jasmine-absolute-india", quantity: 2 },
            { rmSlug: "rose-absolute-turkey", quantity: 1 },
            { rmSlug: "galaxolide-50p", quantity: 2 },
        ],
    },
    {
        fgIdx: 23,
        description: "Cologne 100ml — dark vetiver",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 85, use_size_calc: false },
            { rmSlug: "vetiver-oil-java", quantity: 2.5 },
            { rmSlug: "cedarwood-oil-virginia", quantity: 1.5 },
            { rmSlug: "musk-ketone", quantity: 1 },
        ],
    },
    {
        fgIdx: 24,
        description: "EDT 50ml — caramel vanilla",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 42, use_size_calc: false },
            { rmSlug: "vanillin-crystal", quantity: 2 },
            { rmSlug: "coumarin-pure", quantity: 1 },
            { rmSlug: "tonka-bean-absolute", quantity: 0.8 },
        ],
    },
    {
        fgIdx: 25,
        description: "EDP 50ml — citrus neroli clean floral",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 42, use_size_calc: false },
            { rmSlug: "bergamot-oil-italy", quantity: 2 },
            { rmSlug: "linalool-natural", quantity: 1.5 },
            { rmSlug: "hedione", quantity: 1.5 },
        ],
    },
    {
        fgIdx: 26,
        description: "EDP 100ml — amber sandalwood warm woody",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 84, use_size_calc: false },
            { rmSlug: "sandalwood-base", quantity: 2.5 },
            { rmSlug: "ambroxan-crystals", quantity: 0.6 },
            { rmSlug: "benzoin-resin-sumatra", quantity: 1 },
        ],
    },
    {
        fgIdx: 27,
        description: "EDT 30ml — floral tea soft musk",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 25, use_size_calc: false },
            { rmSlug: "geraniol-fine", quantity: 1.2 },
            { rmSlug: "hedione", quantity: 0.8 },
            { rmSlug: "galaxolide-50p", quantity: 1.2 },
        ],
    },
    {
        fgIdx: 28,
        description: "Body mist 150ml — rainforest green fresh",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 55, use_size_calc: false },
            { rmSlug: "purified-water", quantity: 70 },
            { rmSlug: "linalool-natural", quantity: 1 },
            { rmSlug: "dipropylene-glycol", quantity: 6 },
        ],
    },
    {
        fgIdx: 29,
        description: "Extrait 50ml — leather oud intense",
        items: [
            { rmSlug: "alcohol-denatured-96p", quantity: 43, use_size_calc: false },
            { rmSlug: "oud-oil-indonesia", quantity: 2 },
            { rmSlug: "vetiver-oil-java", quantity: 1.5 },
            { rmSlug: "sandalwood-base", quantity: 1.5 },
        ],
    },
];

const WAREHOUSES: WarehouseSeed[] = [
    { slug: "wh-jkt-pusat", name: "Gudang Jakarta Pusat", type: ["FINISH_GOODS", "RAW_MATERIAL"], address: "Jl. MH Thamrin No.10, Jakarta Pusat, DKI Jakarta", lat: "-6.186486", lng: "106.823091" },
    { slug: "wh-jkt-barat", name: "Gudang Jakarta Barat", type: ["FINISH_GOODS"], address: "Jl. Daan Mogot No.50, Jakarta Barat, DKI Jakarta", lat: "-6.168755", lng: "106.765861" },
    { slug: "wh-jkt-timur", name: "Gudang Jakarta Timur", type: ["RAW_MATERIAL"], address: "Jl. Pulo Gebang No.12, Jakarta Timur, DKI Jakarta", lat: "-6.211545", lng: "106.913853" },
    { slug: "wh-bandung", name: "Gudang Bandung", type: ["FINISH_GOODS"], address: "Jl. Soekarno Hatta No.789, Bandung, Jawa Barat", lat: "-6.938329", lng: "107.626930" },
    { slug: "wh-surabaya", name: "Gudang Surabaya", type: ["FINISH_GOODS", "RAW_MATERIAL"], address: "Jl. Margomulyo No.45, Surabaya, Jawa Timur", lat: "-7.259164", lng: "112.668009" },
    { slug: "wh-semarang", name: "Gudang Semarang", type: ["FINISH_GOODS"], address: "Jl. Kaligawe No.33, Semarang, Jawa Tengah", lat: "-6.968895", lng: "110.440984" },
    { slug: "wh-yogyakarta", name: "Gudang Yogyakarta", type: ["FINISH_GOODS"], address: "Jl. Magelang No.15, Sleman, Yogyakarta", lat: "-7.761725", lng: "110.385263" },
    { slug: "wh-makassar", name: "Gudang Makassar", type: ["FINISH_GOODS"], address: "Jl. Perintis Kemerdekaan No.88, Makassar, Sulawesi Selatan", lat: "-5.149481", lng: "119.470696" },
    { slug: "wh-denpasar", name: "Gudang Denpasar", type: ["FINISH_GOODS"], address: "Jl. Bypass Ngurah Rai No.22, Denpasar, Bali", lat: "-8.698847", lng: "115.208026" },
    { slug: "wh-medan", name: "Gudang Medan", type: ["FINISH_GOODS"], address: "Jl. Marelan Raya No.67, Medan, Sumatera Utara", lat: "3.671429", lng: "98.658683" },
    { slug: "wh-palembang", name: "Gudang Palembang", type: ["FINISH_GOODS"], address: "Jl. Soekarno Hatta No.44, Palembang, Sumatera Selatan", lat: "-2.955282", lng: "104.746224" },
    { slug: "wh-pekanbaru", name: "Gudang Pekanbaru", type: ["FINISH_GOODS"], address: "Jl. Riau No.12, Pekanbaru, Riau", lat: "0.523456", lng: "101.439324" },
    { slug: "wh-balikpapan", name: "Gudang Balikpapan", type: ["FINISH_GOODS", "RAW_MATERIAL"], address: "Jl. Mulawarman No.78, Balikpapan, Kalimantan Timur", lat: "-1.255975", lng: "116.832519" },
    { slug: "wh-bekasi", name: "Gudang Bekasi", type: ["RAW_MATERIAL"], address: "Jl. Cakung Cilincing No.89, Bekasi, Jawa Barat", lat: "-6.220770", lng: "107.008514" },
    { slug: "wh-tangerang", name: "Gudang Tangerang", type: ["FINISH_GOODS"], address: "Jl. Raya Serang No.21, Tangerang, Banten", lat: "-6.176876", lng: "106.637703" },
    { slug: "wh-depok", name: "Gudang Depok", type: ["RAW_MATERIAL"], address: "Jl. Margonda Raya No.55, Depok, Jawa Barat", lat: "-6.391486", lng: "106.818803" },
    { slug: "wh-cirebon", name: "Gudang Cirebon", type: ["FINISH_GOODS"], address: "Jl. Cipto Mangunkusumo No.99, Cirebon, Jawa Barat", lat: "-6.731350", lng: "108.553748" },
    { slug: "wh-tasikmalaya", name: "Gudang Tasikmalaya", type: ["FINISH_GOODS"], address: "Jl. HZ Mustofa No.34, Tasikmalaya, Jawa Barat", lat: "-7.335725", lng: "108.221943" },
    { slug: "wh-malang", name: "Gudang Malang", type: ["FINISH_GOODS"], address: "Jl. Kawi No.56, Malang, Jawa Timur", lat: "-7.979672", lng: "112.621507" },
    { slug: "wh-kediri", name: "Gudang Kediri", type: ["RAW_MATERIAL"], address: "Jl. Dhoho No.78, Kediri, Jawa Timur", lat: "-7.813484", lng: "112.010859" },
    { slug: "wh-serang", name: "Gudang Serang", type: ["FINISH_GOODS"], address: "Jl. Raya Pandeglang No.11, Serang, Banten", lat: "-6.119492", lng: "106.155267" },
    { slug: "wh-purwokerto", name: "Gudang Purwokerto", type: ["FINISH_GOODS"], address: "Jl. Gatot Subroto No.90, Purwokerto, Jawa Tengah", lat: "-7.425281", lng: "109.241059" },
    { slug: "wh-solo", name: "Gudang Solo", type: ["FINISH_GOODS"], address: "Jl. Slamet Riyadi No.123, Solo, Jawa Tengah", lat: "-7.560265", lng: "110.792995" },
    { slug: "wh-pontianak", name: "Gudang Pontianak", type: ["FINISH_GOODS"], address: "Jl. Ahmad Yani No.66, Pontianak, Kalimantan Barat", lat: "-0.027008", lng: "109.333681" },
    { slug: "wh-banjarmasin", name: "Gudang Banjarmasin", type: ["FINISH_GOODS"], address: "Jl. A. Yani KM 6 No.77, Banjarmasin, Kalimantan Selatan", lat: "-3.318175", lng: "114.595696" },
];

const OUTLETS: OutletSeed[] = [
    { slug: "out-flamboyan-jkt-pusat", code: "OUT-JKT-01", name: "Flamboyan Jakarta Pusat", type: "RETAIL", phone: "021-3001001", address: "Grand Indonesia Lt.2, Jakarta Pusat, DKI Jakarta", lat: "-6.195783", lng: "106.821601" },
    { slug: "out-flamboyan-jkt-barat", code: "OUT-JKT-02", name: "Flamboyan Jakarta Barat", type: "RETAIL", phone: "021-3002001", address: "Central Park Mall Lt.1, Jakarta Barat, DKI Jakarta", lat: "-6.177119", lng: "106.789464" },
    { slug: "out-flamboyan-jkt-timur", code: "OUT-JKT-03", name: "Flamboyan Jakarta Timur", type: "RETAIL", phone: "021-3003001", address: "Kota Kasablanka Lt.1, Jakarta Selatan, DKI Jakarta", lat: "-6.223325", lng: "106.843249" },
    { slug: "out-flamboyan-bandung", code: "OUT-BDG-01", name: "Flamboyan Bandung", type: "RETAIL", phone: "022-3004001", address: "Paris Van Java Lt.GF, Bandung, Jawa Barat", lat: "-6.889438", lng: "107.596456" },
    { slug: "out-flamboyan-surabaya", code: "OUT-SBY-01", name: "Flamboyan Surabaya", type: "RETAIL", phone: "031-3005001", address: "Tunjungan Plaza Lt.2, Surabaya, Jawa Timur", lat: "-7.262269", lng: "112.739225" },
    { slug: "out-flamboyan-semarang", code: "OUT-SMG-01", name: "Flamboyan Semarang", type: "RETAIL", phone: "024-3006001", address: "Paragon Mall Lt.1, Semarang, Jawa Tengah", lat: "-6.983152", lng: "110.412895" },
    { slug: "out-flamboyan-jogja", code: "OUT-YGY-01", name: "Flamboyan Yogyakarta", type: "RETAIL", phone: "0274-3007001", address: "Malioboro Mall Lt.1, Yogyakarta", lat: "-7.792396", lng: "110.367062" },
    { slug: "out-flamboyan-makassar", code: "OUT-MKS-01", name: "Flamboyan Makassar", type: "RETAIL", phone: "0411-3008001", address: "Trans Studio Mall Lt.1, Makassar, Sulawesi Selatan", lat: "-5.153456", lng: "119.438947" },
    { slug: "out-flamboyan-denpasar", code: "OUT-DPS-01", name: "Flamboyan Denpasar", type: "RETAIL", phone: "0361-3009001", address: "Beachwalk Shopping Center Lt.1, Bali", lat: "-8.708682", lng: "115.168939" },
    { slug: "out-flamboyan-medan", code: "OUT-MDG-01", name: "Flamboyan Medan", type: "RETAIL", phone: "061-3010001", address: "Sun Plaza Lt.1, Medan, Sumatera Utara", lat: "3.590244", lng: "98.673451" },
    { slug: "out-flamboyan-palembang", code: "OUT-PLG-01", name: "Flamboyan Palembang", type: "RETAIL", phone: "0711-3011001", address: "Palembang Icon Mall Lt.1, Sumatera Selatan", lat: "-2.978013", lng: "104.747235" },
    { slug: "out-flamboyan-pekanbaru", code: "OUT-PKU-01", name: "Flamboyan Pekanbaru", type: "RETAIL", phone: "0761-3012001", address: "Mall Pekanbaru Lt.1, Riau", lat: "0.514685", lng: "101.435549" },
    { slug: "out-flamboyan-balikpapan", code: "OUT-BPN-01", name: "Flamboyan Balikpapan", type: "RETAIL", phone: "0542-3013001", address: "Pentacity Mall Lt.1, Balikpapan, Kalimantan Timur", lat: "-1.266155", lng: "116.843916" },
    { slug: "out-flamboyan-bekasi", code: "OUT-BKS-01", name: "Flamboyan Bekasi", type: "RETAIL", phone: "021-3014001", address: "Grand Metropolitan Lt.1, Bekasi, Jawa Barat", lat: "-6.229640", lng: "106.993498" },
    { slug: "out-flamboyan-tangerang", code: "OUT-TGR-01", name: "Flamboyan Tangerang", type: "RETAIL", phone: "021-3015001", address: "Summarecon Mall Serpong Lt.1, Tangerang, Banten", lat: "-6.223206", lng: "106.649202" },
    { slug: "out-flamboyan-depok", code: "OUT-DPK-01", name: "Flamboyan Depok", type: "RETAIL", phone: "021-3016001", address: "Margocity Lt.1, Depok, Jawa Barat", lat: "-6.391508", lng: "106.813007" },
    { slug: "out-flamboyan-cirebon", code: "OUT-CRW-01", name: "Flamboyan Cirebon", type: "RETAIL", phone: "0231-3017001", address: "CSB Mall Lt.1, Cirebon, Jawa Barat", lat: "-6.739346", lng: "108.552673" },
    { slug: "out-flamboyan-malang", code: "OUT-MAL-01", name: "Flamboyan Malang", type: "RETAIL", phone: "0341-3018001", address: "Malang Town Square Lt.1, Malang, Jawa Timur", lat: "-7.959128", lng: "112.628457" },
    { slug: "out-flamboyan-solo", code: "OUT-SLO-01", name: "Flamboyan Solo", type: "RETAIL", phone: "0271-3019001", address: "Solo Grand Mall Lt.1, Solo, Jawa Tengah", lat: "-7.562106", lng: "110.782772" },
    { slug: "out-flamboyan-pontianak", code: "OUT-PTK-01", name: "Flamboyan Pontianak", type: "RETAIL", phone: "0561-3020001", address: "Ayani Megamal Lt.1, Pontianak, Kalimantan Barat", lat: "-0.043818", lng: "109.342275" },
    { slug: "out-flamboyan-banjarmasin", code: "OUT-BNJ-01", name: "Flamboyan Banjarmasin", type: "RETAIL", phone: "0511-3021001", address: "Duta Mall Lt.1, Banjarmasin, Kalimantan Selatan", lat: "-3.320007", lng: "114.592896" },
    { slug: "out-online-store", code: "OUT-ONL-01", name: "Flamboyan Online Store", type: "ONLINE", phone: "021-4001001", address: "Jl. Sudirman No.88, Jakarta Pusat", lat: "-6.201987", lng: "106.825456" },
    { slug: "out-online-marketplace", code: "OUT-ONL-02", name: "Flamboyan Marketplace", type: "ONLINE", phone: "021-4002001", address: "Jl. Sudirman No.88, Jakarta Pusat", lat: "-6.201987", lng: "106.825456" },
    { slug: "out-popup-senayan", code: "OUT-POP-01", name: "Flamboyan Pop-Up Senayan", type: "POPUP", phone: "021-5001001", address: "Plaza Senayan Lt.GF, Jakarta Pusat", lat: "-6.226930", lng: "106.798258" },
    { slug: "out-popup-bsd", code: "OUT-POP-02", name: "Flamboyan Pop-Up BSD", type: "POPUP", phone: "021-5002001", address: "AEON Mall BSD Lt.1, Tangerang, Banten", lat: "-6.304068", lng: "106.646728" },
];

const seedMonthDate = (year: number, month: number): Date =>
    new Date(Date.UTC(year, month - 1, 1));

// July 2025–August 2026 history leaves September 2026 ready for a forecast run.
const STOCK_MONTHS = Array.from({ length: 14 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 6 + index, 1));
    return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1 };
});

const buildRMStockSeeds = (
    rms: RMSeed[],
    warehouses: WarehouseSeed[],
): RMStockSeed[] => {
    const rawMaterialWarehouses = warehouses.filter((warehouse) =>
        warehouse.type.includes("RAW_MATERIAL"),
    );
    return rms.flatMap((rm, rmIndex) =>
        rawMaterialWarehouses.flatMap((warehouse, whIndex) =>
            STOCK_MONTHS.map((period, periodIndex) => {
                const baseQty = rm.min_stock * 4 + (rmIndex + 1) * 3 + whIndex * 7;
                const qtyBefore = Math.max(0, baseQty + (periodIndex - 1) * 2);
                return {
                    rmSlug: rm.slug,
                    locationSlug: warehouse.slug,
                    periodMonth: seedMonthDate(period.year, period.month),
                    qty: qtyBefore + 2,
                    qtyBefore,
                };
            }),
        ),
    );
};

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
        update: { permissions: ALL_PERM_KEYS, is_system: true },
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
        update: { permissions: [] },
        create: {
            division_id: systemDiv.id,
            name: "Staff",
            slug: "staff",
            permissions: [],
            is_system: false,
        },
    });
    const purchaseStaffPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceWrite, PERMISSIONS.purchase.fragranceOrder,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importWrite, PERMISSIONS.purchase.importOrder,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localWrite, PERMISSIONS.purchase.localOrder,
    ];
    await prisma.position.upsert({
        where: { slug: "staff-purchasing" },
        update: { permissions: purchaseStaffPermissions, is_system: false },
        create: { division_id: systemDiv.id, name: "Staff Purchasing", slug: "staff-purchasing", permissions: purchaseStaffPermissions, is_system: false },
    });
    const kepalaPurchasingPermissions = [
        PERMISSIONS.purchase.fragranceRead, PERMISSIONS.purchase.fragranceApprove,
        PERMISSIONS.purchase.importRead, PERMISSIONS.purchase.importApprove,
        PERMISSIONS.purchase.localRead, PERMISSIONS.purchase.localApprove,
    ];
    await prisma.position.upsert({
        where: { slug: "kepala-purchasing" },
        update: { permissions: kepalaPurchasingPermissions, is_system: false },
        create: { division_id: systemDiv.id, name: "Kepala Purchasing", slug: "kepala-purchasing", permissions: kepalaPurchasingPermissions, is_system: false },
    });

    console.log("Seeding Developer account...");
    const devPosition = await prisma.position.findUniqueOrThrow({
        where: { slug: "developer" },
    });
    const devEmail = "mikaeladityan.99@gmail.com";
    const seededPassword = await hashPassword("@Laborare11");
    await prisma.account.upsert({
        where: { email: devEmail },
        update: { password: seededPassword, status: "ACTIVE", position_id: devPosition.id },
        create: {
            email: devEmail,
            password: seededPassword,
            status: "ACTIVE",
            position_id: devPosition.id,
            user: { create: { first_name: "Developer" } },
        },
    });

    const purchasingAccountSeeds = [
        { email: "staff-purchasing@flamboyan.local", positionSlug: "staff-purchasing", firstName: "Staff Purchasing" },
        { email: "kepala-purchasing@flamboyan.local", positionSlug: "kepala-purchasing", firstName: "Kepala Purchasing" },
    ] as const;
    console.log("Seeding purchasing accounts (%d)...", purchasingAccountSeeds.length);
    for (const accountSeed of purchasingAccountSeeds) {
        const position = await prisma.position.findUniqueOrThrow({
            where: { slug: accountSeed.positionSlug },
        });
        await prisma.account.upsert({
            where: { email: accountSeed.email },
            update: {
                password: seededPassword,
                status: "ACTIVE",
                position_id: position.id,
            },
            create: {
                email: accountSeed.email,
                password: seededPassword,
                status: "ACTIVE",
                position_id: position.id,
                user: { create: { first_name: accountSeed.firstName } },
            },
        });
    }

    // ─── Suppliers ───
    console.log("Seeding Suppliers (%d)...", SUPPLIERS.length);
    for (const sp of SUPPLIERS) {
        const spSlug = normalizeSlug(sp.code);
        await prisma.supplier.upsert({
            where: { code: sp.code },
            update: {
                name: sp.name, country: sp.country, phone: sp.phone,
                source: sp.source, currency: sp.currency,
                is_fragrance: sp.is_fragrance, updated_by: "system@flamboyan.local",
            },
            create: {
                code: sp.code, slug: spSlug, name: sp.name,
                country: sp.country, phone: sp.phone,
                source: sp.source, currency: sp.currency,
                is_fragrance: sp.is_fragrance, updated_by: "system@flamboyan.local",
            },
        });
    }

    // ─── Raw Materials ───
    console.log("Seeding Raw Materials (%d)...", RAW_MATERIALS.length);
    await prisma.$transaction(async (tx) => {
        for (const item of RAW_MATERIALS) {
            const catRec = await getOrCreateRMCategory(tx, item.category);
            const unitRec = await getOrCreateUnit(tx, item.unit);
            await tx.rawMaterial.upsert({
                where: { slug: item.slug },
                update: {
                    barcode: item.barcode, name: item.name, min_stock: item.min_stock,
                    raw_mat_categories_id: catRec.id, unit_id: unitRec.id,
                    is_others: item.is_others ?? false,
                    updated_by: "system@flamboyan.local",
                },
                create: {
                    slug: item.slug, barcode: item.barcode, name: item.name,
                    min_stock: item.min_stock,
                    raw_mat_categories_id: catRec.id, unit_id: unitRec.id,
                    is_others: item.is_others ?? false,
                    updated_by: "system@flamboyan.local",
                },
            });
        }
    });

    // ─── Supplier → Material links ───
    console.log("Seeding Supplier-Material links (%d)...", SUPPLIER_MATERIALS.length);
    const supplierCodes = SUPPLIERS.map((s) => normalizeSlug(s.code));
    const rmSlugs = RAW_MATERIALS.map((r) => r.slug);
    const dbSuppliers = await prisma.supplier.findMany({
        where: { slug: { in: supplierCodes } },
        select: { id: true, slug: true },
    });
    const dbMaterials = await prisma.rawMaterial.findMany({
        where: { slug: { in: rmSlugs } },
        select: { id: true, slug: true },
    });
    const spMap = new Map(dbSuppliers.map((r) => [r.slug, r.id]));
    const rmMap = new Map(dbMaterials.map((r) => [r.slug, r.id]));

    for (const sm of SUPPLIER_MATERIALS) {
        const supplier_id = spMap.get(supplierCodes[sm.supplierIdx]!);
        const raw_material_id = rmMap.get(rmSlugs[sm.materialIdx]!);
        if (!supplier_id || !raw_material_id) continue;
        await prisma.supplierMaterial.upsert({
            where: {
                supplier_id_raw_material_id: { supplier_id, raw_material_id },
            },
            update: {
                unit_price: sm.unit_price, min_buy: sm.min_buy,
                lead_time: sm.lead_time, is_preferred: sm.is_preferred,
            },
            create: {
                supplier_id, raw_material_id, unit_price: sm.unit_price,
                min_buy: sm.min_buy, lead_time: sm.lead_time,
                is_preferred: sm.is_preferred,
            },
        });
    }

    // Guarantee every seeded RM has a preferred supplier — the forecast run
    // requires one with a lead time, so a missing link would silently skip the
    // RM. Promote the fastest (lowest lead_time) existing link if none is set.
    console.log("Ensuring every RM has a preferred supplier...");
    const allSeededRms = await prisma.rawMaterial.findMany({
        where: { slug: { in: rmSlugs } },
        select: { id: true },
    });
    for (const rm of allSeededRms) {
        const links = await prisma.supplierMaterial.findMany({
            where: { raw_material_id: rm.id },
            orderBy: { lead_time: "asc" },
        });
        if (links.length === 0) {
            console.warn("  [skip] RM %s has no supplier link", rm.id);
            continue;
        }
        if (!links.some((l) => l.is_preferred)) {
            await prisma.supplierMaterial.update({
                where: { id: links[0]!.id },
                data: { is_preferred: true },
            });
        }
    }

    // ─── Finish Goods ───
    console.log("Seeding Finish Goods (%d)...", FINISH_GOODS.length);
    await prisma.$transaction(async (tx) => {
        for (const item of FINISH_GOODS) {
            const sizeRec = await getOrCreateSize(tx, item.size);
            const catRec = await getOrCreateCategory(tx, item.category);
            const unitRec = await getOrCreateUnit(tx, item.unit);
            const slug = normalizeSlug(item.code);

            const fg = await tx.finishGood.upsert({
                where: { code: item.code },
                update: {
                    name: item.name, gender: item.gender,
                    size_id: sizeRec.id, category_id: catRec.id, unit_id: unitRec.id,
                    updated_by: "system@flamboyan.local",
                },
                create: {
                    code: item.code, slug, name: item.name, gender: item.gender,
                    status: "ACTIVE", size_id: sizeRec.id, category_id: catRec.id,
                    unit_id: unitRec.id, description: "Seeded product: " + item.name,
                    updated_by: "system@flamboyan.local",
                },
            });

            await tx.finishGoodForecastParam.upsert({
                where: { fg_id: fg.id },
                update: {
                    z_value: item.z_value, lead_time: item.lead_time,
                    distribution_percentage: item.dist, safety_percentage: item.safety,
                },
                create: {
                    fg_id: fg.id, z_value: item.z_value, lead_time: item.lead_time,
                    distribution_percentage: item.dist, safety_percentage: item.safety,
                },
            });
        }
    });

    // ─── FG Recipes (BOM: FG → RM per unit) ───
    console.log("Seeding FG Recipes (BOM) (%d)...", FG_RECIPES.length);

    const fgCodesForRecipe = FINISH_GOODS.map((f) => f.code);
    await prisma.fGRecipeItem.deleteMany({
        where: { recipe: { fg: { code: { in: fgCodesForRecipe } } } },
    });
    await prisma.fGRecipe.deleteMany({
        where: { fg: { code: { in: fgCodesForRecipe } } },
    });

    const recipeFgs = await prisma.finishGood.findMany({
        where: { code: { in: fgCodesForRecipe } },
        select: { id: true, code: true },
    });
    const recipeFgIdByCode = new Map(recipeFgs.map((f) => [f.code, f.id]));

    const recipeRmSlugs = [...new Set(FG_RECIPES.flatMap((r) => r.items.map((i) => i.rmSlug)))];
    const recipeRms = await prisma.rawMaterial.findMany({
        where: { slug: { in: recipeRmSlugs } },
        select: { id: true, slug: true },
    });
    const recipeRmIdBySlug = new Map(recipeRms.map((r) => [r.slug, r.id]));

    for (const recipeSeed of FG_RECIPES) {
        const fgCode = FINISH_GOODS[recipeSeed.fgIdx]!.code;
        const fgId = recipeFgIdByCode.get(fgCode);
        if (!fgId) continue;
        const items = recipeSeed.items
            .map((item) => {
                const rm_id = recipeRmIdBySlug.get(item.rmSlug);
                if (!rm_id) {
                    console.warn("  [skip] Unknown RM slug in recipe for %s: %s", fgCode, item.rmSlug);
                    return null;
                }
                return {
                    rm_id,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc ?? false,
                };
            })
            .filter((item): item is NonNullable<typeof item> => item !== null);
        if (items.length === 0) continue;

        await prisma.fGRecipe.create({
            data: {
                fg_id: fgId,
                description: recipeSeed.description ?? null,
                updated_by: "system@flamboyan.local",
                items: { create: items },
            },
        });
    }
    const recipeRowCount = await prisma.fGRecipeItem.count({
        where: { recipe: { fg: { code: { in: fgCodesForRecipe } } } },
    });
    console.log("  FG RecipeItems: %d", recipeRowCount);

    // ─── Warehouses ───
    console.log("Seeding Warehouses (%d)...", WAREHOUSES.length);
    const createdWhs: { id: string; slug: string; type: WarehouseType[] }[] = [];
    for (const wh of WAREHOUSES) {
        const rec = await prisma.warehouse.upsert({
            where: { slug: wh.slug },
            update: {
                name: wh.name, type: wh.type, address: wh.address,
                latitude: wh.lat, longitude: wh.lng,
                updated_by: "system@flamboyan.local",
            },
            create: {
                slug: wh.slug, name: wh.name, type: wh.type,
                address: wh.address, latitude: wh.lat, longitude: wh.lng,
                updated_by: "system@flamboyan.local",
            },
        });
        createdWhs.push(rec);
    }

    // ─── FG Stock baseline ───
    console.log("Seeding FG Stock baseline...");
    const stockFgs = await prisma.finishGood.findMany({
        where: { code: { in: FINISH_GOODS.map((fg) => fg.code) } },
        select: { id: true, code: true },
        orderBy: { code: "asc" },
    });
    const fgWarehouses = createdWhs.filter((warehouse) =>
        WAREHOUSES.some((seed) => seed.slug === warehouse.slug && seed.type.includes("FINISH_GOODS")),
    );
    const fgStockRows = stockFgs.flatMap((fg, fgIndex) =>
        fgWarehouses.flatMap((warehouse, warehouseIndex) =>
            STOCK_MONTHS.map((period, periodIndex) => ({
                fg_id: fg.id,
                location_id: warehouse.id,
                period_month: seedMonthDate(period.year, period.month),
                qty_before: 100 + fgIndex * 5 + warehouseIndex * 20 + periodIndex * 10,
                qty: 110 + fgIndex * 5 + warehouseIndex * 20 + periodIndex * 10,
                updated_by: "system@flamboyan.local",
            })),
        ),
    );
    await prisma.fGStock.createMany({ data: fgStockRows, skipDuplicates: true });
    console.log("  FG Stock rows: %d", fgStockRows.length);

    // ─── RM Stock baseline ───
    console.log("Seeding RM Stock baseline...");
    const rmStockSeeds = buildRMStockSeeds(RAW_MATERIALS, WAREHOUSES);
    const rmStockMaterials = await prisma.rawMaterial.findMany({
        where: { slug: { in: RAW_MATERIALS.map((rm) => rm.slug) } },
        select: { id: true, slug: true },
    });
    const rmStockRmIdBySlug = new Map(
        rmStockMaterials.map((rm) => [rm.slug, rm.id]),
    );
    const rmStockWarehouseIdBySlug = new Map(
        createdWhs.map((warehouse) => [warehouse.slug, warehouse.id]),
    );
    for (const seed of rmStockSeeds) {
        const rm_id = rmStockRmIdBySlug.get(seed.rmSlug);
        const location_id = rmStockWarehouseIdBySlug.get(seed.locationSlug);
        if (!rm_id || !location_id) continue;
        await prisma.rMStock.upsert({
            where: {
                rm_stock_period_unique: {
                    rm_id,
                    location_id,
                    period_month: seed.periodMonth,
                },
            },
            update: {
                qty: seed.qty,
                qty_before: seed.qtyBefore,
                updated_by: "system@flamboyan.local",
            },
            create: {
                rm_id,
                location_id,
                period_month: seed.periodMonth,
                qty: seed.qty,
                qty_before: seed.qtyBefore,
                updated_by: "system@flamboyan.local",
            },
        });
    }
    console.log("  RM Stock rows: %d", rmStockSeeds.length);

    // ─── Outlets ───
    console.log("Seeding Outlets (%d)...", OUTLETS.length);
    const createdOuts: { id: string; code: string }[] = [];
    for (const out of OUTLETS) {
        const rec = await prisma.outlet.upsert({
            where: { code: out.code },
            update: {
                name: out.name, type: out.type, phone: out.phone,
                address: out.address, latitude: out.lat, longitude: out.lng,
                updated_by: "system@flamboyan.local",
            },
            create: {
                slug: out.slug, code: out.code, name: out.name,
                type: out.type, phone: out.phone, address: out.address,
                latitude: out.lat, longitude: out.lng,
                updated_by: "system@flamboyan.local",
            },
        });
        createdOuts.push(rec);
    }

    // ─── Outlet ↔ Warehouse junction ───
    console.log("Seeding Outlet-Warehouse links...");
    const whFG = createdWhs.filter((w) => w.type.includes("FINISH_GOODS"));
    if (whFG.length > 0) {
        const n = whFG.length;
        for (let i = 0; i < createdOuts.length; i++) {
            const out = createdOuts[i]!;
            const wh1 = whFG[i % n]!;
            const wh2 = whFG[(i + 1) % n]!;
            for (const { warehouse_id, priority } of [
                { warehouse_id: wh1.id, priority: 1 },
                { warehouse_id: wh2.id, priority: 2 },
            ]) {
                await prisma.outletWarehouse.upsert({
                    where: { outlet_id_warehouse_id: { outlet_id: out.id, warehouse_id } },
                    update: { priority },
                    create: { outlet_id: out.id, warehouse_id, priority },
                });
            }
        }
    }

    // ─── Issuance Channels ───
    console.log("Seeding Issuance Channels...");
    const CHANNELS = [
        { code: "ALL", name: "ALL" },
        { code: "OFFLINE", name: "Offline" },
        { code: "ONLINE", name: "Online" },
        { code: "SPIN_WHEEL", name: "Spin Wheel" },
        { code: "GARANSI_OUT", name: "Garansi Out" },
        { code: "B2B", name: "B2B" },
        { code: "LAIN_LAIN", name: "Lain-lain" },
        { code: "BAGI_VIAL", name: "Bagi Vial" },
    ];
    for (const ch of CHANNELS) {
        await prisma.issuanceChannel.upsert({
            where: { code: ch.code },
            update: {},
            create: {
                code: ch.code,
                name: ch.name,
                created_by: "system@flamboyan.local",
                updated_by: "system@flamboyan.local",
            },
        });
    }

    // ─── FG & RM Issuance across every operational channel ───

    const ISSUANCE_MONTHS = STOCK_MONTHS;
    console.log("Seeding FG & RM Issuance (%d monthly points)...", ISSUANCE_MONTHS.length);

    const issuanceChannels = await prisma.issuanceChannel.findMany({
        where: { code: { in: CHANNELS.filter((c) => c.code !== "ALL").map((c) => c.code) } },
        select: { id: true },
        orderBy: { code: "asc" },
    });
    const seededFgs = await prisma.finishGood.findMany({
        where: { code: { in: FINISH_GOODS.map((f) => f.code) } },
        select: { id: true },
        orderBy: { code: "asc" },
    });
    const seededRms = await prisma.rawMaterial.findMany({
        where: { slug: { in: RAW_MATERIALS.map((r) => r.slug) } },
        select: { id: true },
        orderBy: { slug: "asc" },
    });

    const fgIssuanceRows = seededFgs.flatMap((fg, fgIndex) =>
        ISSUANCE_MONTHS.flatMap((period, periodIndex) =>
            issuanceChannels.map((channel, channelIndex) => ({
                fg_id: fg.id,
                channel_id: channel.id,
                year: period.year,
                month: period.month,
                qty: 20 + ((fgIndex * 17 + periodIndex * 11 + channelIndex * 7) % 480),
                created_by: "system@flamboyan.local",
                updated_by: "system@flamboyan.local",
            })),
        ),
    );
    await prisma.fGIssuance.createMany({ data: fgIssuanceRows, skipDuplicates: true });
    console.log("  FG Issuance rows: %d", fgIssuanceRows.length);

    const rmIssuanceRows = seededRms.flatMap((rm, rmIndex) =>
        ISSUANCE_MONTHS.flatMap((period, periodIndex) => issuanceChannels.map((channel, channelIndex) => ({
            rm_id: rm.id,
            channel_id: channel.id,
            year: period.year,
            month: period.month,
            qty: 20 + ((rmIndex * 17 + periodIndex * 11 + channelIndex * 7) % 180),
            created_by: "system@flamboyan.local",
            updated_by: "system@flamboyan.local",
        }))),
    );
    await prisma.rMIssuance.createMany({ data: rmIssuanceRows, skipDuplicates: true });
    console.log("  RM Issuance rows: %d", rmIssuanceRows.length);

    console.log("Seed complete.");
}

main()
    .catch((e) => {
        console.error(e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
