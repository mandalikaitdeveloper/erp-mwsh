import type { ReactNode } from "react";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedUrlInput } from "@/shared/hooks";

// Filter row (DESIGN.md): search and filters on the left, reset only when a filter is active.
export function QCFilterBar({
  search,
  onSearch,
  searchLabel,
  active,
  onReset,
  children,
}: {
  search: string;
  onSearch: (value: string | undefined) => void;
  searchLabel: string;
  active: boolean;
  onReset: () => void;
  children?: ReactNode;
}) {
  const input = useDebouncedUrlInput(search, (value) => onSearch(value.trim() || undefined));
  return (
    <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/50 p-4 md:flex-row md:flex-wrap md:items-center">
      <div className="relative w-full md:w-72">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <Input
          value={input.value}
          onChange={(event) => input.setValue(event.target.value)}
          placeholder={searchLabel}
          aria-label={searchLabel}
          maxLength={100}
          className="h-9 bg-card pl-9 text-xs"
        />
      </div>
      {children}
      {active && (
        <Button type="button" variant="ghost" size="sm" onClick={onReset} className="h-9 text-xs">
          <X className="mr-1 size-3.5" aria-hidden /> Reset filter
        </Button>
      )}
    </div>
  );
}
