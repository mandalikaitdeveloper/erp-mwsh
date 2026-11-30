import { Download, Printer } from "lucide-react";
import { Can } from "@/components/auth/can";
import { Button } from "@/components/ui/button";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { PERMISSIONS } from "@/shared/permissions";

interface Props {
    isPending: boolean;
    onExport: () => void;
    onPrint: () => void;
}

/** Both scopes are named: the filtered rows here, the selected rows in `SelectedReportAction` (DS-B02). */
export function FilteredReportActions({ isPending, onExport, onPrint }: Props) {
    return (
        <Can perm={PERMISSIONS.forecast.read}>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={onExport}>
                <Download aria-hidden="true" /> CSV
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={isPending} onClick={onPrint}>
                <Printer aria-hidden="true" /> Print PDF
            </Button>
        </Can>
    );
}

/** Menu items of the "Aksi" menu of the selection (BR4). */
export function SelectedReportAction({ isPending, onExport, onPrint }: Props) {
    return (
        <Can perm={PERMISSIONS.forecast.read}>
            <DropdownMenuItem disabled={isPending} onSelect={onExport}>
                <Download aria-hidden="true" /> CSV Terpilih
            </DropdownMenuItem>
            <DropdownMenuItem disabled={isPending} onSelect={onPrint}>
                <Printer aria-hidden="true" /> Print PDF Terpilih
            </DropdownMenuItem>
        </Can>
    );
}
