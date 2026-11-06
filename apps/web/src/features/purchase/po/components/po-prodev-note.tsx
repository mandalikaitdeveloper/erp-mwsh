import type { PurchaseOrderProdevProjection } from "../use.po";

/** "Termasuk Prodev: <Projection>" under a PO line that holds a Prodev allocation (BR11). Nothing without one. */
export function PurchaseOrderProdevNote({ projections }: { projections: readonly PurchaseOrderProdevProjection[] | undefined }) {
    if (!projections || projections.length === 0) return null;
    return (
        <span className="block text-[10px] font-semibold text-info">
            {`Termasuk Prodev: ${projections.map((projection) => projection.name).join(", ")}`}
        </span>
    );
}
