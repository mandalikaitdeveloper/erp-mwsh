import { Link } from "@tanstack/react-router";
import { ArrowLeft } from "lucide-react";
import { usePageTitle } from "@/components/providers/page-title";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { validateItemListSearch } from "@/features/item/item-search";
import { useFgItem } from "../../use.fg";
import { FgBuilderForm } from "./fg-builder-form";

const CREATE_TITLE = "Tambah Produk Finish Good";
const EDIT_TITLE = "Edit Produk Finish Good";

interface FgBuilderPageProps {
  /** The item to edit, or undefined to create one (BR19). */
  id: string | undefined;
}

/** The FG Builder page (ui.md → FG Builder). With `id`, the form loads the item first. */
export function FgBuilderPage({ id }: FgBuilderPageProps) {
  const title = id ? EDIT_TITLE : CREATE_TITLE;
  usePageTitle(title);
  const item = useFgItem(id);

  return (
    <div className="flex w-full min-w-0 flex-col gap-5">
      <div className="flex flex-col items-start gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/item/fg" search={validateItemListSearch({})}><ArrowLeft aria-hidden="true" />Kembali ke daftar</Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">{title}</h1>
      </div>
      {!id && <FgBuilderForm item={null} />}
      {id && item.isLoading && <Skeleton className="h-64 w-full" />}
      {id && item.isError && (
        <Alert variant="destructive" className="rounded-md">
          <AlertTitle>Item Gagal Dimuat</AlertTitle>
          <AlertDescription>Periksa koneksi, lalu muat ulang halaman.</AlertDescription>
        </Alert>
      )}
      {id && item.data && <FgBuilderForm key={item.data.id} item={item.data} />}
    </div>
  );
}
