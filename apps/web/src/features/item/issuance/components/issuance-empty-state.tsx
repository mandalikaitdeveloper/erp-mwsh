import { Link } from "@tanstack/react-router";
import { PackageOpen } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ItemIssuanceType } from "../issuance.service";

/** Four empty cases, each with its own text (DS-W05): no data in the range or month, no search result, load failed. */
export type IssuanceEmptyKind =
  | { kind: "empty-range" }
  | { kind: "empty-month"; monthText: string }
  | { kind: "filtered" }
  | { kind: "error" };

function CatatLink({ type }: { type: ItemIssuanceType }) {
  return (
    <Button variant="outline" size="sm" asChild>
      {type === "fg" ? <Link to="/item/issuance/fg/catat">Catat</Link> : <Link to="/item/issuance/rm/catat">Catat</Link>}
    </Button>
  );
}

interface IssuanceEmptyStateProps {
  type: ItemIssuanceType;
  empty: IssuanceEmptyKind;
  /** Resets the filters. The filtered case shows it. */
  onReset: () => void;
  /** The load-failed case reloads the list with it. */
  onRefresh: () => void;
  isFetching: boolean;
  /** Catat shows only for a user with `:write`. */
  canWrite: boolean;
}

export function IssuanceEmptyState({ type, empty, onReset, onRefresh, isFetching, canWrite }: IssuanceEmptyStateProps) {
  if (empty.kind === "error") {
    return (
      <Alert variant="destructive" className="rounded-md">
        <AlertTitle>Data issuance gagal dimuat</AlertTitle>
        <AlertDescription>
          <p>Periksa koneksi, lalu muat ulang daftar.</p>
          <Button variant="outline" size="sm" disabled={isFetching} onClick={onRefresh}>Muat Ulang Daftar</Button>
        </AlertDescription>
      </Alert>
    );
  }
  const copy = empty.kind === "filtered"
    ? { headline: "Data issuance tidak ditemukan", description: "Ubah pencarian atau filter." }
    : empty.kind === "empty-month"
      ? { headline: `Belum ada issuance di ${empty.monthText}`, description: "Pilih bulan lain atau catat data baru." }
      : { headline: "Belum ada data issuance", description: "Ubah rentang bulan atau catat data baru." };
  return (
    <div className="flex min-h-56 flex-col items-center justify-center gap-2 rounded-md border border-border px-4 py-8 text-center">
      <PackageOpen aria-hidden="true" className="size-6 text-muted-foreground" />
      <h3 className="text-sm font-semibold text-foreground">{copy.headline}</h3>
      <p className="text-sm text-muted-foreground">{copy.description}</p>
      {empty.kind === "filtered"
        ? <Button type="button" variant="outline" size="sm" onClick={onReset}>Atur Ulang</Button>
        : canWrite && <CatatLink type={type} />}
    </div>
  );
}
