import * as React from "react";

export interface InfoFieldProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string;
}

export function InfoField({ label, children, className, ...props }: InfoFieldProps) {
  return (
    <div className={className} {...props}>
      <div className="text-[10px] text-slate-400 font-black uppercase tracking-widest mb-0.5">
        {label}
      </div>
      <div className="font-bold text-slate-800 text-sm">
        {children}
      </div>
    </div>
  );
}
