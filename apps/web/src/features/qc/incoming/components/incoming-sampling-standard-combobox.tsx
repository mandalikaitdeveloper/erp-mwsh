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
  list: ReturnType<typeof useSamplingStandardPublishedSearch>;
  onSearchChange: (search: string) => void;
};

/** The version list of the active search. An empty text (a closed picker) reads the first pages at once. */
export function useStandardSearch(enabled: boolean): StandardSearch {
  const [text, setText] = useState("");
  const typed = text.trim();
  const debounced = useDebounce(typed, SEARCH_DEBOUNCE_MS);
  const term = typed === "" ? "" : debounced;
  return { term, list: useSamplingStandardPublishedSearch(term, enabled), onSearchChange: setText };
}

function ListFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
      {listFailedText}
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>Coba Lagi</Button>
    </div>
  );
}

/**
 * "Standar sampling" of "Keputusan Kualitas" (ui.md → Elements). DS-O02: the PUBLISHED versions are searched on the
 * server by name, page by page, so every version is reachable. The list shows the server answer as it is (FU06). The
 * value "" is the default version of the dialog; it shows as "<nama> (Default)".
 */
export function SamplingStandardCombobox({ id, label, value, defaultStandard, selectedName, disabled, search, onChange }: {
  id: string;
  label: string;
  value: string;
  defaultStandard: DecisionStandard;
  selectedName?: string;
  disabled?: boolean;
  search: StandardSearch;
  onChange: (standard: string) => void;
}) {
  const { term, list } = search;
  const defaultLabel = `${defaultStandard.name} (Default)`;
  const selected = value || defaultStandard.slug;
  const options = (list.data?.pages.flatMap(page => page.items) ?? [])
    .map(row => ({ value: row.slug, label: row.slug === defaultStandard.slug ? defaultLabel : row.name }));
  // The chosen version stays visible when the loaded pages or the search do not hold it.
  if (!options.some(option => option.value === selected)) {
    options.unshift({ value: selected, label: value ? selectedName ?? value : defaultLabel });
  }
  // FU04: the list of a typed term shows its load and its failure inside the open picker.
  const searching = term !== "" && list.isFetching && !list.isFetchingNextPage;
  const retry = () => void list.refetch();
  const footer = (searching || list.isError || list.hasNextPage) && (
    <div className="flex flex-col gap-2 border-t border-border p-2">
      {searching
        ? <p role="status" className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Memuat standar sampling...
        </p>
        : list.isError && <ListFailed onRetry={retry} />}
      {list.hasNextPage && (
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
        value={selected}
        options={options}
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
