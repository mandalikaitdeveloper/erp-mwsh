import { useNavigate } from "@tanstack/react-router";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { closePanelSearch } from "../builder-search";
import { useFgItem } from "@/features/item/fg/use.fg";
import { FgBuilderForm } from "./fg-builder-form";
import { FgBuilderPanelShell } from "./fg-builder-panel-shell";

interface FgBuilderPanelProps {
  mode: "create" | "edit";
  /** The item to edit. Create has none. */
  id: string | undefined;
  /** Passed to the form: reports a confirmed save whose list refetch failed (DS-M07). */
  onSavedRefreshFailed: (message: string) => void;
}

/**
 * The FG Builder side panel (ui.md → FG Builder). Edit loads the item first. A load failure shows
 * an Alert with "Muat Ulang"; the panel closes without a question, because nothing was entered.
 */
export function FgBuilderPanel({ mode, id, onSavedRefreshFailed }: FgBuilderPanelProps) {
  const navigate = useNavigate({ from: "/item/fg/" });
  const close = () => void navigate({ search: closePanelSearch });
  const item = useFgItem(mode === "edit" ? id : undefined);

  if (mode === "create") return <FgBuilderForm item={null} onClose={close} onSavedRefreshFailed={onSavedRefreshFailed} />;
  if (item.data) {
    return <FgBuilderForm key={item.data.id} item={item.data} onClose={close} onSavedRefreshFailed={onSavedRefreshFailed} />;
  }

  return (
    <FgBuilderPanelShell title="Ubah Produk" onRequestClose={close}>
      <div className="flex flex-col gap-5 px-4">
        {item.isError ? (
          <Alert variant="destructive" className="rounded-md">
            <AlertTitle>Item Gagal Dimuat</AlertTitle>
            <AlertDescription>
              <p>Periksa koneksi, lalu muat ulang.</p>
              <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void item.refetch()}>
                Muat Ulang
              </Button>
            </AlertDescription>
          </Alert>
        ) : (
          <Skeleton className="h-64 w-full" />
        )}
      </div>
    </FgBuilderPanelShell>
  );
}
