import { useFormContext } from "react-hook-form";
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Switch } from "@/components/ui/switch";
import { Can } from "@/components/auth/can";
import { PERMISSIONS } from "@/shared/permissions";
import { FGFormSection } from "./fg-form-section";

interface Props {
    /** The setting path: top level in Create FG and Edit FG, under `fg` in the FG Builder. */
    name: "count_fg_stock_in_rm_planning" | "fg.count_fg_stock_in_rm_planning";
    /** The FG has no paired RM yet, so the setting has no effect (FG README F2). */
    showPairHint: boolean;
}

// Paired FG stock setting (FG ui.md). Its own section: the planning parameters moved to
// Finish Goods items in S8 (BR13); this setting needs inventory:fg:write only (FG README F1).
export function RmRecommendationFields({ name, showPairHint }: Props) {
    const form = useFormContext();
    return (
        <Can perm={PERMISSIONS.inventory.fgWrite}>
            <FGFormSection title="Rekomendasi RM" description="Stok FG produk ini dihitung sebagai stok RM pasangan di Rekomendasi RM.">
                <FormField
                    control={form.control}
                    name={name}
                    render={({ field }) => (
                        <FormItem className="gap-1">
                            <div className="flex items-center gap-2">
                                <FormControl>
                                    <Switch checked={field.value === true} onCheckedChange={field.onChange} onBlur={field.onBlur} />
                                </FormControl>
                                <FormLabel className="text-xs font-semibold">Hitung stok FG di Rekomendasi RM</FormLabel>
                            </div>
                            {showPairHint && <FormDescription className="text-xs">Berlaku setelah FG punya RM pasangan.</FormDescription>}
                            <FormMessage className="text-xs" />
                        </FormItem>
                    )}
                />
            </FGFormSection>
        </Can>
    );
}
