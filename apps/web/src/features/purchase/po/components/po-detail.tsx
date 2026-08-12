import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { PurchaseOrderStatusBadge } from "./po-status-badge";
import { PurchaseOrderLinesTable } from "./po-lines-table";
import { PurchaseOrderTimeline } from "./po-timeline";
import { OrderDialog } from "./actions/order-dialog";
import { AmendDialog } from "./actions/amend-dialog";
import { CancelDialog } from "./actions/cancel-dialog";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";

export function PurchaseOrderDetail({ po }: { po: ResponsePurchaseOrderDTO }) {
    const [orderOpen, setOrderOpen] = useState(false);
    const [amendOpen, setAmendOpen] = useState(false);
    const [cancelOpen, setCancelOpen] = useState(false);
    const { has } = usePermissions();

    const canEdit = has(PERMISSIONS.purchase.poCreate);
    const canOrder = has(PERMISSIONS.purchase.poOrder);
    const editable = po.status === "DRAFT";

    return (
        <div className="flex flex-col gap-5">
            <Card className="rounded-md border-border shadow-none">
                <CardHeader className="flex flex-row items-center justify-between gap-3">
                    <div>
                        <CardTitle className="text-lg font-bold">
                            {po.po_number ?? `Draft ${po.slug}`}
                        </CardTitle>
                        <p className="text-xs text-muted-foreground">
                            {po.supplier.name} · {po.currency} · v{po.version}
                        </p>
                    </div>
                    <PurchaseOrderStatusBadge status={po.status} />
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                    <div className="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
                        <div>
                            <p className="text-muted-foreground">Tanggal PO</p>
                            <p className="font-mono">{new Date(po.po_date).toLocaleDateString("id-ID")}</p>
                        </div>
                        <div>
                            <p className="text-muted-foreground">Total</p>
                            <p className="font-mono">{(po.total_amount).toLocaleString("id-ID")} {po.currency}</p>
                        </div>
                        <div>
                            <p className="text-muted-foreground">Sumber</p>
                            <p className="font-mono">{po.source}</p>
                        </div>
                        <div>
                            <p className="text-muted-foreground">Status</p>
                            <p className="font-mono">{po.status}</p>
                        </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                        {editable && canEdit && (
                            <Button size="sm" variant="outline" asChild>
                                <Link to="/purchase/po/$slug/edit" params={{ slug: po.slug }}>
                                    Edit Draft
                                </Link>
                            </Button>
                        )}
                        {editable && canOrder && (
                            <Button size="sm" onClick={() => setOrderOpen(true)}>
                                Order
                            </Button>
                        )}
                        {!editable && canOrder && (
                            <Button size="sm" variant="outline" onClick={() => setAmendOpen(true)}>
                                Amend
                            </Button>
                        )}
                        {po.items.some((item) => item.open_qty > 0) && canOrder && !editable && (
                            <Button size="sm" variant="outline" onClick={() => setCancelOpen(true)}>
                                Cancel Sisa
                            </Button>
                        )}
                    </div>

                    {po.expected_delivery_date && (
                        <p className="text-xs text-muted-foreground">
                            Perkiraan pengiriman:{" "}
                            {new Date(po.expected_delivery_date).toLocaleDateString("id-ID")}
                        </p>
                    )}
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader>
                    <CardTitle className="text-sm font-bold">Baris PO</CardTitle>
                </CardHeader>
                <CardContent>
                    <PurchaseOrderLinesTable items={po.items} />
                </CardContent>
            </Card>

            <Card className="rounded-md border-border shadow-none">
                <CardHeader>
                    <CardTitle className="text-sm font-bold">Riwayat</CardTitle>
                </CardHeader>
                <CardContent>
                    <PurchaseOrderTimeline timeline={po.timeline} />
                </CardContent>
            </Card>

            <OrderDialog open={orderOpen} onOpenChange={setOrderOpen} slug={po.slug} version={po.version} />
            <AmendDialog open={amendOpen} onOpenChange={setAmendOpen} slug={po.slug} version={po.version} />
            <CancelDialog open={cancelOpen} onOpenChange={setCancelOpen} po={po} />
        </div>
    );
}
