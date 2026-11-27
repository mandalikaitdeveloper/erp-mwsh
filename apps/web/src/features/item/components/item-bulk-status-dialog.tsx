import { useState } from "react";
import { ITEM_BULK_STATUS_MAX_IDS } from "@erp/shared/item/item.schema";
import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatNumber } from "@/lib/utils";
import { ITEM_STATUS_OPTIONS, type ItemStatus } from "./item-labels";

interface ItemBulkStatusDialogProps {
  count: number;
  isPending: boolean;
  onSubmit: (status: ItemStatus) => Promise<unknown>;
}

/** Changes the status of the selected items. One status select; at most 500 items per change (AC8). */
export function ItemBulkStatusDialog({ count, isPending, onSubmit }: ItemBulkStatusDialogProps) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<ItemStatus | undefined>(undefined);
  const overLimit = count > ITEM_BULK_STATUS_MAX_IDS;

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) setStatus(undefined);
    setOpen(nextOpen);
  }

  async function submit() {
    if (!status) return;
    try {
      await onSubmit(status);
      setOpen(false);
    } catch {
      // The action hook shows the error and the dialog stays open for a retry.
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={overLimit || isPending}>Ubah Status</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Ubah Status Item</DialogTitle>
          <DialogDescription>{formatNumber(count)} item terpilih akan diubah statusnya.</DialogDescription>
        </DialogHeader>
        {overLimit && (
          <p role="alert" className="text-sm text-destructive">
            Maksimal {formatNumber(ITEM_BULK_STATUS_MAX_IDS)} item per perubahan.
          </p>
        )}
        <Select value={status ?? ""}
          onValueChange={(value) => setStatus(ITEM_STATUS_OPTIONS.find((option) => option.value === value)?.value)}>
          <SelectTrigger aria-label="Status baru" className="w-full">
            <SelectValue placeholder="Pilih status" />
          </SelectTrigger>
          <SelectContent>
            {ITEM_STATUS_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>{option.label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={isPending} onClick={() => handleOpenChange(false)}>
            Batal
          </Button>
          <Button type="button" disabled={!status || isPending || overLimit} onClick={() => void submit()}>
            {isPending ? "Menyimpan..." : "Ubah Status"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
