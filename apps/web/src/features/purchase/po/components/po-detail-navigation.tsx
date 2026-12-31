import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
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
};

function publishHeight(header: HTMLElement) {
    header.parentElement?.style.setProperty("--object-page-header-h", `${header.offsetHeight}px`);
}

export function PoDetailNavigation({ sections, identity, navigationLabel = "Bagian PO", actions, total, facts, editing = false, initialSection }: Props) {
    const hasFacts = !!facts;
    const ref = useRef<HTMLElement>(null);
    const [active, setActive] = useState<string>();
    const [compact, setCompact] = useState(false);
    const [pinned, setPinned] = useState(false);
    const [more, setMore] = useState(false);
    const current = sections.find((section) => section.id === active) ?? sections[0];
    // Near the end, several anchors can share one scroll position. Keep the selected link until the user scrolls.
    const selectedTop = useRef<number | null>(null);
    const frame = useRef<number | undefined>(undefined);

    // Hash navigation runs in the next animation frame, before ResizeObserver can publish the compact height.
    useLayoutEffect(() => {
        if (ref.current) publishHeight(ref.current);
    }, [compact]);

    useLayoutEffect(() => {
        const header = ref.current;
        const root = header?.parentElement;
        const main = header?.closest("main");
        if (!header || !root) return;
        let pressing = false;
        const press = () => { pressing = true; };
        const release = () => { pressing = false; };
        const keepFieldVisible = () => {
            const field = document.activeElement;
            if (!editing || !main || !field || !root.contains(field) || !field.matches("input, textarea, button, [role=combobox]")) return;
            const region = field.closest("[role=region]");
            if (!region) return;
            if (sections.some(({ id }) => id === region.id)) setActive(region.id);
            // Moving a control between pointerdown and pointerup cancels the click.
            if (pressing) return;
            const bounds = field.getBoundingClientRect();
            const viewport = window.visualViewport;
            const top = Math.max(header.getBoundingClientRect().bottom, viewport?.offsetTop ?? 0) + 12;
            const bottom = Math.min(root.querySelector("footer")?.getBoundingClientRect().top ?? window.innerHeight,
                viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - 12;
            if (bounds.top < top || bounds.bottom > bottom) {
                main.scrollBy({ top: bounds.top - top - Math.max(0, (bottom - top - bounds.height) / 2) });
            }
        };
        const targets = [...sections].reverse().map(({ id }) => document.getElementById(id)).filter((el) => el !== null);
        // A compact header changes height during manual scroll. Only a viewport resize should reveal the field again.
        let width = main?.clientWidth;
        let height = main?.clientHeight;
        const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => {
            publishHeight(header);
            if (main && (width !== main.clientWidth || height !== main.clientHeight)) {
                width = main.clientWidth;
                height = main.clientHeight;
                keepFieldVisible();
            }
        });
        observer?.observe(header);
        if (editing && main) {
            observer?.observe(main);
            root.addEventListener("pointerdown", press, true);
            // Touch browsers can send a compatibility mousedown and focus after pointerup.
            root.addEventListener("mousedown", press, true);
            window.addEventListener("mouseup", release, true);
            window.addEventListener("pointerup", release, true);
            window.addEventListener("pointercancel", release, true);
            window.addEventListener("blur", release);
            root.addEventListener("focusin", keepFieldVisible);
            window.visualViewport?.addEventListener("resize", keepFieldVisible);
        }
        function sync() {
            if (!main || !header || !root) return;
            if (hasFacts && !pinned && !more) {
                // Keep enough scroll range after the expanded header disappears.
                if (main.scrollTop > 112) setCompact((current) => current || main.scrollHeight - main.clientHeight > header.offsetHeight + 12);
                else if (main.scrollTop < 12) setCompact(false);
            }
            if (selectedTop.current === main.scrollTop) return;
            selectedTop.current = null;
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
            root.removeEventListener("pointerdown", press, true);
            root.removeEventListener("mousedown", press, true);
            window.removeEventListener("mouseup", release, true);
            window.removeEventListener("pointerup", release, true);
            window.removeEventListener("pointercancel", release, true);
            window.removeEventListener("blur", release);
            root.removeEventListener("focusin", keepFieldVisible);
            window.visualViewport?.removeEventListener("resize", keepFieldVisible);
        };
    }, [sections, pinned, more, editing, hasFacts]);

    function jump(id: string) {
        if (facts && !pinned) { setCompact(true); setMore(false); }
        if (frame.current !== undefined) cancelAnimationFrame(frame.current);
        frame.current = requestAnimationFrame(() => {
            const target = document.getElementById(id);
            const main = ref.current?.closest("main");
            if (!target || !main) return;
            target.tabIndex = -1;
            target.focus({ preventScroll: true });
            // Keep the ERP shell still when the form changes sections.
            if (editing) {
                const top = target.getBoundingClientRect().top - (ref.current?.getBoundingClientRect().bottom ?? 0);
                main.scrollBy({ top: top - 16 });
            } else target.scrollIntoView({ block: "start" });
            selectedTop.current = main.scrollTop;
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
            <Button variant="ghost" size="icon" aria-label={label} className={cn("size-10 text-primary", pin && "hidden md:inline-flex")}
                aria-expanded={pin ? undefined : pressed} aria-pressed={pin ? pressed : undefined} aria-controls="po-facts" onClick={onClick}>
                {icon}
            </Button>
        </TooltipTrigger><TooltipContent>{label}</TooltipContent></Tooltip>
    );
    return (
        <header ref={ref} data-compact={compact} className="group/detail sticky -top-4 z-20 -mx-4 -mt-4 border-b bg-card px-4 md:-top-6 md:-mx-6 md:-mt-6 md:px-6 [@media(max-height:500px)]:static">
            <div className={cn("flex flex-wrap items-center justify-between gap-2 py-3 md:py-4", (compact || !facts) && "md:py-2")}>
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                    {identity}
                    {compact && <span className="text-sm font-semibold tabular-nums max-md:text-xs">{total}</span>}
                </div>
                {typeof actions === "function" ? actions(active) : actions}
            </div>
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
                    className="flex min-h-12 shrink-0 items-center border-b-2 border-transparent text-[13px] font-semibold text-muted-foreground outline-offset-[-3px] hover:text-primary aria-[current]:border-primary aria-[current]:text-primary">{label}</a>)}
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
                {facts && !compact && control(pinned ? "Lepas sematan" : "Sematkan ringkasan", pinned ? <PinOff aria-hidden /> : <Pin aria-hidden />, () => setPinned(!pinned), pinned, true)}
                {facts && control(compact ? "Tampilkan ringkasan" : "Ringkas header", compact ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />, () => {
                    setCompact(!compact); setMore(false); setPinned(false);
                }, !compact)}
            </nav>
        </header>
    );
}
