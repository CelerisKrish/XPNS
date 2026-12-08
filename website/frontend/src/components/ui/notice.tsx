import type { ReactNode } from "react";

type Tone = "error" | "warning" | "info" | "success";

const tones: Record<Tone, string> = {
  error: "border-danger/20 bg-danger/[0.04] text-danger before:bg-danger",
  warning: "border-warning/20 bg-warning/[0.05] text-warning before:bg-warning",
  info: "border-line bg-surface text-muted before:bg-line-strong",
  success: "border-success/20 bg-success/[0.05] text-success before:bg-success",
};

/** A quiet message with a thin rule on the left in its tone colour. */
export function Notice({ tone = "info", children }: { tone?: Tone; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`relative overflow-hidden rounded-lg border py-2.5 pl-4 pr-3 text-sm leading-relaxed before:absolute before:inset-y-0 before:left-0 before:w-[3px] ${tones[tone]}`}
    >
      {children}
    </div>
  );
}
