import type { ReactNode } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function FGFormSection({ title, description, children }: {
    title: string;
    description: string;
    children: ReactNode;
}) {
    return (
        <Card className="min-w-0 gap-4 shadow-none">
            <CardHeader className="border-b border-border">
                <h3 className="text-sm font-bold text-foreground">{title}</h3>
                <p className="text-xs text-muted-foreground">{description}</p>
            </CardHeader>
            <CardContent className="space-y-4">{children}</CardContent>
        </Card>
    );
}
