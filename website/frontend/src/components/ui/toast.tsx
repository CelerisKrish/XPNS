import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";

type Tone = "success" | "error" | "info";

interface Toast {
  id: number;
  tone: Tone;
  text: string;
}

const ToastContext = createContext<((text: string, tone?: Tone) => void) | null>(null);

const mark: Record<Tone, ReactNode> = {
  success: <path d="m4.5 8.25 2.25 2.25 4.75-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />,
  error: <path d="M8 4.5v4.25M8 11.25v.01" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />,
  info: <path d="M8 7.5v4M8 4.75v.01" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />,
};

const markColor: Record<Tone, string> = {
  success: "bg-[#2f7d5a] text-white",
  error: "bg-[#d4483b] text-white",
  info: "bg-white/15 text-white",
};

/** Short confirmations that slide up from the bottom and leave by themselves. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const next = useRef(1);

  const show = useCallback((text: string, tone: Tone = "success") => {
    const id = next.current++;
    setToasts((all) => [...all.slice(-2), { id, tone, text }]);
    window.setTimeout(() => {
      setToasts((all) => all.filter((t) => t.id !== id));
    }, tone === "error" ? 6000 : 3800);
  }, []);

  const value = useMemo(() => show, [show]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role={t.tone === "error" ? "alert" : "status"}
            className="pop-in pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-paper shadow-overlay"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className={`mt-px shrink-0 rounded-full ${markColor[t.tone]}`}>
              {mark[t.tone]}
            </svg>
            <span className="leading-snug">{t.text}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): (text: string, tone?: Tone) => void {
  const value = useContext(ToastContext);
  if (!value) throw new Error("useToast must be used inside ToastProvider");
  return value;
}
