import { useRef, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { memberKey, type ProjectionFormValues } from "@/features/prodev/projection-form.schema";
import { BomLines } from "./bom-lines";
import { ConfirmOnDemand, type ConfirmOnDemandHandle } from "./confirm-on-demand";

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

interface StepBomProps {
    /** `memberKey` of each member whose reference BOM is loading. */
    copying: ReadonlySet<string>;
    /** Load error per `memberKey`. */
    copyErrors: Readonly<Record<string, string>>;
    onCopy: (index: number) => void;
}

/**
 * Step 3: a BOM tab per member that takes part, a new FG and an adopted FG alike (BR15, AC32). The tab
 * shows the FG code, since every FG that Prodev creates has the group name. The form dialog loads the
 * reference BOM when the user enters the step (`useBomCopy`); this component only shows the state and
 * asks for a re-copy (AC18).
 */
export function StepBom({ copying, copyErrors, onCopy }: StepBomProps) {
    const { control } = useFormContext<ProjectionFormValues>();
    const members = useWatch({ control, name: "members" });
    const [activeSlug, setActiveSlug] = useState("");

    const tabs = members.flatMap((member, index) =>
        member.included ? [{ index, slug: memberKey(member), label: member.fg_code || member.fg_name }] : [],
    );
    const current = tabs.find((tab) => tab.slug === activeSlug) ?? tabs[0];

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
                        onCopy={() => onCopy(tab.index)}
                    />
                </TabsContent>
            ))}
        </Tabs>
    );
}
