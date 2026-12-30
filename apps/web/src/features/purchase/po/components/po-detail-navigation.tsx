import { useEffectEvent, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Info, Pin, PinOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { ObjectPageSectionLink } from "@/components/layout/object-page";

type Props = {
    sections: readonly ObjectPageSectionLink[];
    identity: ReactNode;
    navigationLabel?: string;
    actions?: ReactNode | ((section?: string) => ReactNode);
    total?: ReactNode;
    editing?: boolean;
    initialSection?: string;
    facts?: (more: boolean) => ReactNode;
    summary?: ReactNode;
};

/** Scroll only the app content. A document-level scroll can move the shell above the viewport. */
function alignSection(main: HTMLElement, header: HTMLElement, target: HTMLElement) {
    const scale = main.getBoundingClientRect().width / main.offsetWidth || 1;
    const offset = target.getBoundingClientRect().top - header.getBoundingClientRect().bottom;
    main.scrollBy({ top: offset / scale - 16 });
}

export function PoDetailNavigation({ sections, identity, navigationLabel = "Bagian PO", actions, total, facts, summary, editing = false, initialSection }: Props) {
    const hasFacts = !!facts || !!summary;
    const summaryId = useId();
    const [canPin, setCanPin] = useState(true);
    const pinRef = useRef<HTMLButtonElement>(null);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const ref = useRef<HTMLElement>(null);
    const [active, setActive] = useState<string>();
    const [compact, setCompact] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [more, setMore] = useState(false);
    const current = sections.find((section) => section.id === active) ?? sections[0];
    // Near the end, several anchors can share one scroll position. Keep the selected link until the user scrolls.
    const selected = useRef<{ top: number; target: HTMLElement } | null>(null);
    const frame = useRef<number | undefined>(undefined);

    useLayoutEffect(() => {
        const header = ref.current;
        const root = header?.parentElement;
        const main = header?.closest("main");
        if (!header || !root) return;
        const keepFieldVisible = () => {
            const field = document.activeElement;
            if (!editing || !main || !field || !root.contains(field) || !field.matches("input, textarea, button, [role=combobox]")) return;
            const region = field.closest("[role=region]");
            if (!region) return;
            if (sections.some(({ id }) => id === region.id)) setActive(region.id);
            const bounds = field.getBoundingClientRect();
            const viewport = window.visualViewport;
            const top = Math.max(header.getBoundingClientRect().bottom, viewport?.offsetTop ?? 0) + 12;
            const bottom = Math.min(root.querySelector("footer")?.getBoundingClientRect().top ?? window.innerHeight,
                viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - 12;
            if (bounds.top < top || bounds.bottom > bottom) {
                main.scrollBy({ top: bounds.top - top - Math.max(0, (bottom - top - bounds.height) / 2) });
            }
        };
        const movePinFocus = () => {
            if (document.activeElement === pinRef.current) toggleRef.current?.focus({ preventScroll: true });
        };
        // A shorter list clamps the scroll position. Zoom can also round it to a fractional pixel.
        const atSelection = () => {
            if (!main || !selected.current?.target.isConnected) return false;
            const maxTop = Math.max(0, main.scrollHeight - main.clientHeight);
            return Math.abs(main.scrollTop - Math.min(selected.current.top, maxTop)) < 1;
        };
        const resize = () => {
            root.style.setProperty("--object-page-header-h", `${header.offsetHeight}px`);
            if (summary && main && main.clientHeight > 0) {
                // Item rows reflow on rotation. Keep the chosen section below the sticky header until the buyer scrolls.
                const location = selected.current;
                if (location && atSelection()) {
                    alignSection(main, header, location.target);
                    location.top = main.scrollTop;
                }
                // The compact layout and short windows need the space for the items.
                const fits = window.innerWidth >= 768 && window.innerHeight > 500 &&
                    header.offsetHeight <= main.clientHeight * 0.6 && main.scrollHeight > main.clientHeight;
                if (!fits) movePinFocus();
                setCanPin(fits);
                if (!fits && pinned) {
                    setPinned(false);
                    if (main.scrollTop > 112) setCompact(true);
                }
            }
            keepFieldVisible();
        };
        resize();
        const targets = [...sections].reverse().map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(resize);
        observer?.observe(header);
        if (summary && main) {
            observer?.observe(main);
            observer?.observe(root);
        }
        if (editing && main) {
            observer?.observe(main);
            root.addEventListener("focusin", keepFieldVisible);
            window.visualViewport?.addEventListener("resize", keepFieldVisible);
        }
        function sync() {
            if (!main || !header || !root) return;
            if (summary && atSelection()) return;
            if (hasFacts && !pinned && !more) {
                if (main.scrollTop > 112) {
                    if (summary) movePinFocus();
                    setCompact(true);
                } else if (main.scrollTop < 12) setCompact(false);
            }
            if (selected.current?.top === main.scrollTop) return;
            selected.current = null;
            const edge = header.getBoundingClientRect().bottom + 32;
            const last = main.scrollTop > 0 && main.scrollTop + main.clientHeight >= main.scrollHeight - 2;
            const anchor = last && targets.find((el) => `#${el.id}` === window.location.hash && el.getBoundingClientRect().top >= edge - 32);
            const field = editing && document.activeElement?.closest("[role=region]");
            if (field instanceof HTMLElement && targets.includes(field) && field.getBoundingClientRect().bottom > edge &&
                document.activeElement && document.activeElement.getBoundingClientRect().top >= edge - 32 &&
                document.activeElement.getBoundingClientRect().bottom <= main.getBoundingClientRect().bottom) {
                setActive(field.id);
                return;
            }
            const section = last ? anchor || sections.at(-1) : targets.find((el) => el.getBoundingClientRect().top <= edge);
            setActive(main.scrollTop > 0 ? section?.id : undefined);
        }
        main?.addEventListener("scroll", sync, { passive: true });
        return () => {
            main?.removeEventListener("scroll", sync);
            observer?.disconnect();
            root.removeEventListener("focusin", keepFieldVisible);
            window.visualViewport?.removeEventListener("resize", keepFieldVisible);
        };
    }, [sections, pinned, more, compact, editing, hasFacts, summary]);

    function jump(id: string) {
        if (hasFacts && !pinned) { setCompact(true); setMore(false); }
        if (frame.current !== undefined) cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            const target = document.getElementById(id);
            const main = ref.current?.closest("main");
            if (!target || !main) return;
            target.tabIndex = -1;
            target.focus({ preventScroll: true });
            if ((editing || summary) && ref.current) alignSection(main, ref.current, target);
            else target.scrollIntoView({ block: "start" });
            selected.current = { top: main.scrollTop, target };
            setActive(id);
        });
    }
    const followHash = useEffectEvent(() => {
        const id = initialSection ?? window.location.hash.slice(1);
        if (sections.some((section) => section.id === id)) jump(id);
    });
    useLayoutEffect(() => {
        if (!editing || initialSection) followHash();
        if (!editing) window.addEventListener("hashchange", followHash);
        return () => {
            window.removeEventListener("hashchange", followHash);
            if (frame.current !== undefined) cancelAnimationFrame(frame.current);
        };
    }, [editing, initialSection]);

    const control = (label: string, icon: ReactNode, onClick: () => void, pressed: boolean, pin = false) => (
        <Tooltip><TooltipTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={label}
                ref={summary ? (pin ? pinRef : toggleRef) : undefined}
                className={cn("size-10 text-primary", summary && "size-11", pin && !summary && "hidden md:inline-flex", summary && pin && pressed && "bg-muted")}
                aria-expanded={pin ? undefined : pressed} aria-pressed={pin ? pressed : undefined} aria-controls={summary ? summaryId : "po-facts"} onClick={onClick}>
                {icon}
            </Button>
        </TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
    );
    return (
        <header ref={ref} data-compact={compact} className="group/detail sticky -top-4 z-20 -mx-4 -mt-4 border-b bg-card px-4 md:-top-6 md:-mx-6 md:-mt-6 md:px-6 [@media(max-height:500px)]:static">
            <div className={cn("flex flex-wrap items-center justify-between gap-2 py-3 md:py-4", (compact || !facts) && "md:py-2", summary && "max-md:py-1")}>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {identity}
                    {compact && total != null && <span className="text-sm font-semibold tabular-nums max-md:text-xs">{total}</span>}
                </div>
                {typeof actions === "function" ? actions(active) : actions}
            </div>
            {summary && <div id={summaryId} hidden={compact} className="max-h-[40dvh] overflow-y-auto pb-3">{summary}</div>}
            {facts && <div hidden={compact} className="max-h-[40dvh] overflow-y-auto">{facts(more)}</div>}
            <nav aria-label={navigationLabel} className="flex items-center gap-1 border-t border-muted">
                <div className="hidden min-w-0 flex-1 gap-5 overflow-x-auto md:flex xl:gap-7" onKeyDown={(event) => {
                    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
                    const links = Array.from(event.currentTarget.querySelectorAll("a"));
                    const index = links.findIndex((link) => link === event.target);
                    event.preventDefault();
                    links[(index + (event.key === "ArrowLeft" ? -1 : 1) + links.length) % links.length]?.focus();
                }}>
                    {sections.map(({ id, label }) => <a key={id} href={`#${id}`} onClick={(event) => {
                        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
                        // Form sections must not create history entries or trigger the unsaved changes guard.
                        if (editing) event.preventDefault();
                        if (editing || window.location.hash === `#${id}`) jump(id);
                    }} aria-current={current?.id === id ? "location" : undefined}
                    className={cn("flex min-h-12 shrink-0 items-center border-b-2 border-transparent text-[13px] font-semibold text-muted-foreground outline-offset-[-3px] hover:text-primary aria-[current]:border-primary aria-[current]:text-primary", summary && "max-lg:min-w-11 max-lg:justify-center")}>{label}</a>)}
                </div>
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" className="mr-auto h-11 min-w-0 px-1 text-[13px] text-primary md:hidden" aria-label={`Pilih bagian, ${current?.label}`}>
                            <span className="truncate">{current?.label}</span><ChevronDown aria-hidden />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" onCloseAutoFocus={(event) => {
                        if (document.activeElement?.matches("section[id], [role=region][id]")) event.preventDefault();
                    }}>
                        {sections.map(({ id, label }) => editing ?
                            <DropdownMenuItem key={id} className="min-h-11" onSelect={() => jump(id)} aria-current={current?.id === id ? "location" : undefined}>{label}</DropdownMenuItem> :
                            <DropdownMenuItem key={id} asChild onSelect={() => jump(id)}>
                            <a href={`#${id}`} className="min-h-11" aria-current={current?.id === id ? "location" : undefined}>{label}</a>
                        </DropdownMenuItem>)}
                    </DropdownMenuContent>
                </DropdownMenu>
                {facts && control("Informasi PO", <Info aria-hidden />, () => { setMore(!more); setCompact(false); }, more)}
                {hasFacts && !compact && canPin && control(pinned ? "Lepas sematan" : "Sematkan ringkasan", pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />, () => setPinned(!pinned), pinned, true)}
                {hasFacts && control(compact ? "Tampilkan ringkasan" : "Ringkas header", compact ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />, () => {
                    setCompact(!compact); setMore(false); setPinned(false);
                }, !compact)}
            </nav>
        </header>
    );
}
