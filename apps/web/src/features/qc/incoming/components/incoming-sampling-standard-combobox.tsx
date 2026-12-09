import { useState } from "react";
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
 * "Standar sampling" of "Keputusan Kualitas" (ui.md → Elements). DS-O02: the PUBLISHED versions are searched on the
 * server by name, page by page, so every version is reachable. The value "" is the default version of the dialog; it
 * shows as "<nama> (Default)".
 */
export function SamplingStandardCombobox({ id, label, value, defaultStandard, selectedName, disabled, onChange }: {
  id: string;
  label: string;
  value: string;
  defaultStandard: DecisionStandard;
  selectedName?: string;
  disabled?: boolean;
  onChange: (standard: string) => void;
}) {
  const [search, setSearch] = useState("");
  const term = useDebounce(search.trim(), SEARCH_DEBOUNCE_MS);
  const published = useSamplingStandardPublishedSearch(term, true);
  const defaultLabel = `${defaultStandard.name} (Default)`;
  const selected = value || defaultStandard.slug;
  const options = (published.data?.pages.flatMap(page => page.items) ?? [])
    .map(row => ({ value: row.slug, label: row.slug === defaultStandard.slug ? defaultLabel : row.name }));
  // The chosen version stays visible when the loaded pages or the search do not hold it.
  if (!options.some(option => option.value === selected)) {
    options.unshift({ value: selected, label: value ? selectedName ?? value : defaultLabel });
  }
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
        searchMaxLength={SEARCH_MAX}
        onSearchChange={setSearch}
        isLoading={published.isLoading && term === ""}
        disabled={disabled}
        footer={published.hasNextPage && (
          <div className="border-t border-border p-2">
            <Button type="button" variant="outline" size="sm" className="w-full" disabled={published.isFetchingNextPage}
              onClick={() => void published.fetchNextPage()}>
              {published.isFetchingNextPage ? "Memuat..." : "Muat lagi"}
            </Button>
          </div>
        )}
        onChange={next => onChange(String(next) === defaultStandard.slug ? "" : String(next))}
      />
      {published.isError && (
        <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-destructive">
          {listFailedText}
          <Button type="button" variant="outline" size="sm" onClick={() => void published.refetch()}>Coba Lagi</Button>
        </div>
      )}
    </div>
  );
}
