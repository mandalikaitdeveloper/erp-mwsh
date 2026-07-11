import * as React from "react";
import { cn } from "@/lib/utils";

export interface InfoTileProps extends React.HTMLAttributes<HTMLDivElement> {
  icon?: React.ReactNode;
  label: string;
}

export function InfoTile({ icon, label, children, className, ...props }: InfoTileProps) {
  return (
    <div
      className={cn("border border-slate-200 rounded-xl p-3.5 bg-white", className)}
      {...props}
    >
      <div className="flex items-center gap-1.5 mb-2">
        {icon}
        <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">
          {label}
        </span>
      </div>
      <div className="font-bold text-slate-800 text-sm leading-snug">
        {children}
      </div>
    </div>
  );
}
