import { useState } from "react";
import type { ResponseForecastGroupSummaryDTO } from "@erp/shared";
import { useGroups } from "@/features/forecast/settings/use.settings";
import { useDebounce } from "@/shared/hooks";
import { Button } from "@/components/ui/button";
import { SelectFilter } from "@/components/ui/form/select";

const GROUP_TAKE = 25;

interface SelectOption { value: string; label: string }

interface ItemForecastGroupPickerProps {
  id?: string;
  ariaLabel: string;
  invalid?: boolean;
  placeholder: string;
  /** The picked option value: a group id or one of the leading option values. */
  value: string;
  /** Options before the groups, for example Tanpa grup. */
  leadingOptions: readonly SelectOption[];
  /** The label of a picked group that is not on the current page. Without it the value is not added. */
  selectedLabel?: string;
  /** Called with the option value, and the group when the value is a group of the loaded page. */
  onChange: (key: string, group?: ResponseForecastGroupSummaryDTO) => void;
}

/** The searchable, paged group picker (`GET /forecast/settings/groups`): search, Sebelumnya / Berikutnya, and the load states. */
export function ItemForecastGroupPicker({
  id, ariaLabel, invalid, placeholder, value, leadingOptions, selectedLabel, onChange,
}: ItemForecastGroupPickerProps) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const debouncedSearch = useDebounce(search, 300);
  const groups = useGroups({ search: debouncedSearch || undefined, page, take: GROUP_TAKE });
  const options = groups.data?.items ?? [];
  const isLeading = leadingOptions.some((option) => option.value === value);
  const missingSelected = selectedLabel !== undefined && !isLeading && !options.some((group) => group.id === value);

  return (
    <>
      <SelectFilter
        id={id}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        variant="outline"
        value={value}
        placeholder={placeholder}
        canSearching
        isLoading={groups.isLoading}
        searchMaxLength={100}
        onSearchChange={(next) => { if (next !== search) { setSearch(next); setPage(1); } }}
        options={[
          ...leadingOptions,
          ...(missingSelected ? [{ value, label: selectedLabel }] : []),
          ...options.map((group) => ({ value: group.id, label: `${group.name} (${group.member_count} FG)` })),
        ]}
        footer={Boolean(groups.data && groups.data.total > GROUP_TAKE) && (
          <div className="flex items-center justify-between gap-2 border-t border-border p-2">
            <Button type="button" variant="outline" size="sm" disabled={page === 1 || groups.isFetching} onClick={() => setPage((p) => p - 1)}>Sebelumnya</Button>
            <span className="text-xs text-muted-foreground">Halaman {page}</span>
            <Button type="button" variant="outline" size="sm" disabled={page * GROUP_TAKE >= (groups.data?.total ?? 0) || groups.isFetching} onClick={() => setPage((p) => p + 1)}>Berikutnya</Button>
          </div>
        )}
        onChange={(key) => onChange(String(key), options.find((candidate) => candidate.id === String(key)))}
      />
      {groups.isError && (
        <div role="alert" className="text-xs text-destructive">
          Gagal memuat daftar grup.{" "}
          <Button type="button" variant="outline" size="sm" onClick={() => void groups.refetch()}>Coba lagi</Button>
        </div>
      )}
      {!groups.isLoading && !groups.isError && options.length === 0 && <p className="text-xs text-muted-foreground">Tidak ada grup yang cocok.</p>}
    </>
  );
}
