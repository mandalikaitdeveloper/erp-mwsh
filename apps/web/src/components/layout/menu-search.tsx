import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Kbd } from "@/components/ui/kbd";
import { isEditableTarget } from "@/lib/keyboard";
import { buildNavigationCatalog, searchNavigation } from "./navigation-search";
import { navigationTarget } from "./navigation-target";
import { useNavigation } from "./use.navigation";

export function MenuSearch() {
    // Observe existing settings while closed too; opening never enables a query.
    const { sidebarGroups, accountItems } = useNavigation();
    const location = useRouterState({ select: state => state.location });
    const navigate = useNavigate();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const [selected, setSelected] = useState("");
    const inputRef = useRef<HTMLInputElement>(null);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const openerRef = useRef<HTMLElement | null>(null);
    const results = searchNavigation(buildNavigationCatalog(sidebarGroups, accountItems), query);
    const selectedValue = results.some(entry => entry.id === selected) ? selected : results[0]?.id ?? "";
    const groups = [...new Set(results.map(entry => entry.group))];

    const changeOpen = useCallback((nextOpen: boolean) => {
        if (nextOpen) {
            openerRef.current = document.activeElement instanceof HTMLElement && document.activeElement !== document.body
                ? document.activeElement : triggerRef.current;
            setQuery("");
            setSelected("");
        }
        setOpen(nextOpen);
    }, []);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k" || event.altKey || event.defaultPrevented) return;
            const ownDialog = inputRef.current?.closest('[role="dialog"]');
            if (open && event.target instanceof Node && ownDialog?.contains(event.target)) {
                event.preventDefault();
                inputRef.current?.focus();
                return;
            }
            if (open || event.isComposing || event.repeat || isEditableTarget(event.target)) return;
            if (document.querySelector('[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [aria-modal="true"]')) return;
            event.preventDefault();
            changeOpen(true);
        };
        window.addEventListener("keydown", onKeyDown);
        return () => window.removeEventListener("keydown", onKeyDown);
    }, [open, changeOpen]);

    function selectDestination(id: string) {
        const entry = results.find(result => result.id === id);
        if (!entry) return;
        const target = navigationTarget(entry.item, location.pathname, location.search);
        if (!target) return;
        changeOpen(false);
        void navigate(target);
    }

    return (
        <Dialog open={open} onOpenChange={changeOpen}>
            <DialogTrigger asChild>
                <Button ref={triggerRef} variant="outline" size="sm" aria-label="Cari menu"
                    className="size-9 shrink-0 border-border/40 bg-card px-0 font-normal text-muted-foreground hover:bg-card hover:text-muted-foreground sm:w-56 sm:justify-start sm:gap-2 sm:px-3">
                    <Search className="size-4" aria-hidden="true" />
                    <span className="hidden sm:inline">Cari menu…</span>
                </Button>
            </DialogTrigger>
            <DialogContent showCloseButton={false} className="gap-0 overflow-hidden p-0 sm:max-w-xl"
                onOpenAutoFocus={event => { event.preventDefault(); inputRef.current?.focus(); }}
                onCloseAutoFocus={event => {
                    event.preventDefault();
                    (openerRef.current?.isConnected ? openerRef.current : triggerRef.current)?.focus();
                }}>
                <div className="flex items-center justify-between gap-3 px-4 pt-3 pb-2">
                    <DialogTitle className="text-base">Cari menu</DialogTitle>
                    <DialogClose asChild><Button variant="ghost" size="sm">Tutup</Button></DialogClose>
                </div>
                <DialogDescription className="px-4 pb-3 text-xs">
                    Ketik nama menu, misalnya stok atau pembelian.
                </DialogDescription>
                <Command label="Cari menu" shouldFilter={false} value={selectedValue} onValueChange={setSelected}>
                    <CommandInput ref={inputRef} aria-label="Cari menu" placeholder="Cari nama menu…" value={query}
                        onValueChange={value => { setQuery(value); setSelected(""); }} />
                    <CommandList className="max-h-[min(55dvh,24rem)]" label="Hasil pencarian menu">
                        <CommandEmpty>Menu tidak ditemukan</CommandEmpty>
                        {groups.map(group => (
                            <CommandGroup key={group} heading={group}>
                                {results.filter(entry => entry.group === group).map(entry => {
                                    const Icon = entry.item.icon;
                                    return (
                                        <CommandItem key={entry.id} value={entry.id} aria-label={`${entry.title} ${entry.context}`}
                                            onSelect={selectDestination} className="items-start gap-3 px-3 py-2">
                                            {Icon && <Icon className="mt-0.5 size-4" aria-hidden="true" />}
                                            <span className="min-w-0 flex-1">
                                                <span className="block break-words font-medium">{entry.title}</span>
                                                <span className="block break-words text-xs text-muted-foreground">{entry.context}</span>
                                            </span>
                                        </CommandItem>
                                    );
                                })}
                            </CommandGroup>
                        ))}
                    </CommandList>
                </Command>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t px-4 py-2 text-xs text-muted-foreground" aria-hidden="true">
                    <span><Kbd>↑ ↓</Kbd> Pilih</span>
                    <span><Kbd>Enter</Kbd> Buka</span>
                    <span><Kbd>Esc</Kbd> Tutup</span>
                </div>
            </DialogContent>
        </Dialog>
    );
}
