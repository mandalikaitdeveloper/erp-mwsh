import { Package } from "lucide-react";
import { ITEM_ENTITY_LABEL, type ItemListType } from "./item-labels";

/** Four empty cases, each with its own text (DS-W05, frontend-design list rules). */
export type ItemEmptyKind = "main" | "discontinue" | "trash" | "filtered";

function emptyCopy(noun: string, kind: ItemEmptyKind): { headline: string; description: string } {
  switch (kind) {
    case "filtered":
      return { headline: `${noun} Tidak Ditemukan`, description: "Ubah kata kunci atau atur ulang filter." };
    case "trash":
      return { headline: `Sampah ${noun} Kosong`, description: "Item yang dihapus muncul di sini." };
    case "discontinue":
      return { headline: `Tidak Ada ${noun} Discontinue`, description: "Item dengan status Discontinue muncul di sini." };
    case "main":
      return { headline: `Belum Ada ${noun}`, description: "Tambah item atau import CSV untuk mulai." };
  }
}

export function ItemEmptyState({ type, kind }: { type: ItemListType; kind: ItemEmptyKind }) {
  const { headline, description } = emptyCopy(ITEM_ENTITY_LABEL[type], kind);
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
      <Package aria-hidden="true" className="size-6 text-muted-foreground" />
      <h3 className="text-sm font-semibold text-foreground">{headline}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}
