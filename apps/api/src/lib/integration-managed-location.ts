import { ConflictError } from "./errors.js";

// BR16 (S11): an ERP stock writer refuses an outlet that an integration client writes. Module-free on purpose (A03):
// both ledgers and the writers import it from here, so the two ledger files never import each other for it.
export const integrationManagedLocationError = () =>
    new ConflictError("Stok outlet ini dikelola client integrasi. Ubah stok lewat dokumen stok client.", "STOCK_LOCATION_INTEGRATION_MANAGED");
