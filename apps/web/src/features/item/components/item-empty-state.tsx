import { Package } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ITEM_ENTITY_LABEL, sentenceCase, type ItemListType } from "./item-labels";

/** Four empty cases, each with its own text (DS-W05, frontend-design list rules). */
export type ItemEmptyKind = "main" | "discontinue" | "trash" | "filtered";

function emptyCopy(noun: string, kind: ItemEmptyKind): { headline: string; description: string } {
  const object = noun.toLowerCase();
  switch (kind) {
    case "filtered":
      return { headline: sentenceCase(`${object} tidak ditemukan`), description: "Ubah pencarian atau filter." };
    case "trash":
      return { headline: sentenceCase(`sampah ${object} kosong`), description: "Item yang dihapus muncul di sini." };
    case "discontinue":
      return {
        headline: sentenceCase(`belum ada ${object} discontinue`),
        description: "Item dengan status Discontinue muncul di sini.",
      };
    case "main":
      return { headline: sentenceCase(`belum ada ${object}`), description: `Tambah ${object} untuk mulai.` };
  }
}

/**
 * Each case has one action at most. `onCreate` shows Tambah in the no-item case (a secondary button, so the
 * page keeps one primary action). `onReset` shows Atur Ulang in the filtered case (ui.md, Empty states).
 */
export function ItemEmptyState({
  type, kind, onReset, onCreate,
}: { type: ItemListType; kind: ItemEmptyKind; onReset?: () => void; onCreate?: () => void }) {
  const { headline, description } = emptyCopy(ITEM_ENTITY_LABEL[type], kind);
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
      <Package aria-hidden="true" className="size-6 text-muted-foreground" />
      <h3 className="text-sm font-semibold text-foreground">{headline}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
      {kind === "main" && onCreate && (
        <Button type="button" variant="outline" size="sm" onClick={onCreate}>Tambah</Button>
      )}
      {kind === "filtered" && onReset && (
        <Button type="button" variant="outline" size="sm" onClick={onReset}>Atur Ulang</Button>
      )}
    </div>
  );
}
