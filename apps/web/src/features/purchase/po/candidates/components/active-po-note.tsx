import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";

type ActivePo = NonNullable<ResponsePurchaseRmCandidateBucketDTO["active_po"]>;

/** The one-PO-per-RM-per-month notice (BR-1): where the RM already sits and what the buyer can do. */
export function ActivePoNote({ activePo }: { activePo: ActivePo }) {
    return (
        <p className="text-xs text-warning">
            RM ini sudah ada di {activePo.po_number ?? activePo.slug ?? "PO kategori lain"} ({activePo.status}) bulan ini. Satu RM hanya boleh di satu PO Work Order per bulan (BR-1).{" "}
            {activePo.status === "DRAFT"
                ? "Tambah ke PO hanya ke supplier draft tersebut."
                : "Ubah PO tersebut, atau buat PO MANUAL untuk pembelian tambahan."}
        </p>
    );
}
