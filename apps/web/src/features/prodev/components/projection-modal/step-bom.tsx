import { useEffect, useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toastMessage } from "../../prodev.errors";
import type { ProjectionFormValues } from "../../projection-form.schema";
import { useProdevReferenceBomLoader } from "../../use.option";
import { BomLines } from "./bom-lines";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "./confirm-on-demand";

const DIRTY = { shouldDirty: true } as const;

interface PanelProps {
    index: number;
    copying: boolean;
    copyError: string | undefined;
    onCopy: () => void;
}

function BomPanel({ index, copying, copyError, onCopy }: PanelProps) {
    const { control } = useFormContext<ProjectionFormValues>();
    const copiedFrom = useWatch({ control, name: `members.${index}.bom_copied_from` });
    const lineCount = useWatch({ control, name: `members.${index}.bom` }).length;
    const confirmRef = useRef<ConfirmOnDemandHandle>(null);

    // A copy replaces a BOM that has lines only after a confirmation (BR15, AC18).
    const requestCopy = () => (lineCount > 0 ? confirmRef.current?.open() : onCopy());

    return (
        <div className="flex flex-col gap-3">
            {copiedFrom && (
                <Alert>
                    <AlertDescription>
                        {`BOM disalin dari ${copiedFrom}. Periksa dan ubah bila berbeda.`}
                    </AlertDescription>
                </Alert>
            )}
            {copyError && (
                <p role="alert" className="text-sm text-destructive">
                    {copyError}
                </p>
            )}
            {copying ? <Skeleton className="h-24 w-full" aria-busy="true" /> : <BomLines memberIndex={index} />}
            <Button type="button" size="sm" variant="outline" className="w-fit" disabled={copying} onClick={requestCopy}>
                Salin ulang dari referensi
            </Button>
            <ConfirmOnDemand
                handleRef={confirmRef}
                title="Salin ulang BOM?"
                description="BOM yang ada akan diganti dengan BOM dari FG referensi."
                confirmLabel="Salin ulang"
                variant="destructive"
                onConfirm={onCopy}
            />
        </div>
    );
}

/**
 * Step 3: BOM tabs per new FG. On open, a member with an empty BOM gets a copy of its reference
 * FG's BOM. A member that already has lines keeps them (BR15, AC18).
 */
export function StepBom() {
    const { control, getValues, setValue } = useFormContext<ProjectionFormValues>();
    const members = useWatch({ control, name: "members" });
    const loadReferenceBom = useProdevReferenceBomLoader();
    const [activeSlug, setActiveSlug] = useState("");
    const [copying, setCopying] = useState<ReadonlySet<string>>(new Set());
    const [copyErrors, setCopyErrors] = useState<Readonly<Record<string, string>>>({});

    const tabs = members.flatMap((member, index) =>
        member.included && member.fg_slug ? [{ index, slug: member.fg_slug, label: member.fg_name }] : [],
    );
    const current = tabs.find((tab) => tab.slug === activeSlug) ?? tabs[0];

    const copyReference = async (index: number) => {
        const member = getValues(`members.${index}`);
        const slug = member.fg_slug;
        setCopying((previous) => new Set(previous).add(slug));
        setCopyErrors((previous) => {
            const next = { ...previous };
            delete next[slug];
            return next;
        });
        try {
            const reference = await loadReferenceBom(member.reference_fg_slug);
            setValue(
                `members.${index}.bom`,
                reference.items.map((item) => ({
                    rm_slug: item.rm_slug,
                    rm_name: item.rm_name,
                    quantity: item.quantity,
                    use_size_calc: item.use_size_calc,
                })),
                DIRTY,
            );
            setValue(`members.${index}.bom_copied_from`, member.reference_fg_name, DIRTY);
        } catch (error) {
            const message = toastMessage(error, "BOM referensi gagal dimuat");
            setCopyErrors((previous) => ({ ...previous, [slug]: message }));
        } finally {
            setCopying((previous) => {
                const next = new Set(previous);
                next.delete(slug);
                return next;
            });
        }
    };

    // Runs once when the step opens: a data load, not derived state.
    useEffect(() => {
        getValues("members").forEach((member, index) => {
            if (member.included && member.fg_slug && member.bom.length === 0) void copyReference(index);
        });
    }, []);

    if (!current) {
        return <p className="text-sm text-muted-foreground">Belum ada FG yang ikut. Kembali ke langkah 2.</p>;
    }

    return (
        <Tabs value={current.slug} onValueChange={setActiveSlug}>
            <TabsList className="h-auto flex-wrap justify-start">
                {tabs.map((tab) => (
                    <TabsTrigger key={tab.slug} value={tab.slug}>
                        {tab.label}
                    </TabsTrigger>
                ))}
            </TabsList>
            {tabs.map((tab) => (
                <TabsContent key={tab.slug} value={tab.slug}>
                    <BomPanel
                        index={tab.index}
                        copying={copying.has(tab.slug)}
                        copyError={copyErrors[tab.slug]}
                        onCopy={() => copyReference(tab.index)}
                    />
                </TabsContent>
            ))}
        </Tabs>
    );
}
