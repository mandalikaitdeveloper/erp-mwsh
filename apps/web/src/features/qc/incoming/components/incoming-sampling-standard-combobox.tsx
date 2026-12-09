import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";
import { useSamplingStandardPublishedSearch } from "@/features/qc/sampling-standard/use.sampling-standard";
import { useDebounce } from "@/shared/hooks";
import type { DecisionStandard } from "../incoming-decision-plans";

// The server allows a search of at most 100 characters (api.md → list).
const SEARCH_MAX = 100;
// FD06: one server read per pause in typing, not per keystroke.
const SEARCH_DEBOUNCE_MS = 300;

export const listFailedText = "Standar sampling gagal dimuat.";

/**
 * The search of the open "Standar sampling" picker. The dialog owns it, so "Simpan" waits while the list of the
 * active term fails (ui.md → States). Only one picker is open at a time, so one search serves every picker.
 */
export type StandardSearch = {
  term: string;
  /** The typed text differs from the term of the list: the list answers an earlier text (FU04). */
  typing: boolean;
  list: ReturnType<typeof useSamplingStandardPublishedSearch>;
  onSearchChange: (search: string) => void;
};

/** The version list of the active search. An empty text (a closed picker) reads the first pages at once. */
export function useStandardSearch(enabled: boolean): StandardSearch {
  const [text, setText] = useState("");
  const typed = text.trim();
  const debounced = useDebounce(typed, SEARCH_DEBOUNCE_MS);
  const term = typed === "" ? "" : debounced;
  return { term, typing: typed !== term, list: useSamplingStandardPublishedSearch(term, enabled), onSearchChange: setText };
}

type ListFailedProps = { onRetry: () => void };

function ListFailed({ onRetry }: ListFailedProps) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
      {listFailedText}
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
    </div>
  );
}

type SamplingStandardComboboxProps = {
  id: string;
  label: string;
  value: string;
  defaultStandard: DecisionStandard;
  selectedName?: string;
  disabled?: boolean;
  search: StandardSearch;
  onChange: (standard: string) => void;
};

/**
 * "Standar sampling" of "Keputusan Kualitas" (ui.md → Elements). DS-O02: the PUBLISHED versions are searched on the
 * server by name, page by page, so every version is reachable. The list shows the server answer as it is (FU06); the
 * trigger names the active choice apart from it. The value "" is the default version of the dialog; it shows as
 * "<nama> (Default)".
 */
export function SamplingStandardCombobox({ id, label, value, defaultStandard, selectedName, disabled, search, onChange }: SamplingStandardComboboxProps) {
  const { term, typing, list } = search;
  const defaultLabel = `${defaultStandard.name} (Default)`;
  // FU04: no option of an earlier text can be chosen while the typed text waits for its own answer.
  const holding = typing || list.isPending;
  const options = holding ? [] : (list.data?.pages.flatMap(page => page.items) ?? [])
    .map(row => ({ value: row.slug, label: row.slug === defaultStandard.slug ? defaultLabel : row.name }));
  // FU04: the list of a typed term shows its load and its failure inside the open picker.
  const searching = typing || (term !== "" && list.isFetching && !list.isFetchingNextPage);
  // FU04: a read of the active term that waits offline shows the wait; it reads when the connection returns.
  const paused = !typing && list.fetchStatus === "paused";
  const more = !typing && list.hasNextPage;
  // The empty answer of the active term shows "Tidak ada hasil"; a load, a wait, or a failure shows only its footer line.
  const emptyText = holding || searching || paused || list.isError ? null : undefined;
  const retry = () => void list.refetch();
  const footer = (searching || paused || list.isError || more) && (
    <div className="flex flex-col gap-2 border-t border-border p-2">
      {searching || paused
        ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
          {searching ? "Memuat standar sampling..." : "Menunggu koneksi untuk memuat standar sampling..."}
        </p>
        : list.isError && <ListFailed onRetry={retry} />}
      {more && (
        <Button type="button" variant="outline" size="sm" className="w-full" disabled={list.isFetchingNextPage}
          onClick={() => void list.fetchNextPage()}>
          {list.isFetchingNextPage ? "Memuat..." : "Muat lagi"}
        </Button>
      )}
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5">
      <SelectFilter
        id={id}
        aria-label={label}
        variant="outline"
        value={value || defaultStandard.slug}
        options={options}
        selectedLabel={value ? selectedName ?? value : defaultLabel}
        emptyText={emptyText}
        placeholder="Pilih standar sampling"
        canSearching
        serverSearch
        searchMaxLength={SEARCH_MAX}
        onSearchChange={search.onSearchChange}
        isLoading={list.isLoading && term === ""}
        disabled={disabled}
        footer={footer}
        onChange={next => onChange(String(next) === defaultStandard.slug ? "" : String(next))}
      />
      {/* A typed term exists only while the picker is open; the picker shows its failure. */}
      {list.isError && term === "" && <ListFailed onRetry={retry} />}
    </div>
  );
}
