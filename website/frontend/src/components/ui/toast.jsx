import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react";
const ToastContext = createContext(null);
const mark = {
    success: <path d="m4.5 8.25 2.25 2.25 4.75-5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/>,
    error: <path d="M8 4.5v4.25M8 11.25v.01" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>,
    info: <path d="M8 7.5v4M8 4.75v.01" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/>,
};
const markColor = {
    success: "bg-[#2f7d5a] text-white",
    error: "bg-[#d4483b] text-white",
    info: "bg-white/15 text-white",
};
/** Short confirmations that slide up from the bottom and leave by themselves. */
export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);
    const next = useRef(1);
    /** action: { label, onClick } shows a button, and the toast stays a little longer. */
    const show = useCallback((text, tone = "success", action = null) => {
        const id = next.current++;
        setToasts((all) => [...all.slice(-2), { id, tone, text, action }]);
        window.setTimeout(() => {
            setToasts((all) => all.filter((t) => t.id !== id));
        }, tone === "error" || action ? 7000 : 3800);
    }, []);
    const value = useMemo(() => show, [show]);
    return (<ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6 md:items-end md:px-6">
        {toasts.map((t) => (<div key={t.id} role={t.tone === "error" ? "alert" : "status"} className="pop-in pointer-events-auto flex max-w-sm items-start gap-3 rounded-xl bg-ink px-4 py-3 text-sm text-paper shadow-overlay">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" className={`mt-px shrink-0 rounded-full ${markColor[t.tone]}`}>
              {mark[t.tone]}
            </svg>
            <span className="leading-snug">{t.text}</span>
            {t.action ? (<button type="button" className="-my-0.5 shrink-0 rounded-md px-2 py-0.5 text-[13px] font-semibold text-[#8fd8ff] hover:bg-white/10" onClick={() => {
                    setToasts((all) => all.filter((x) => x.id !== t.id));
                    t.action.onClick();
                }}>
                {t.action.label}
              </button>) : null}
          </div>))}
      </div>
    </ToastContext.Provider>);
}
export function useToast() {
    const value = useContext(ToastContext);
    if (!value)
        throw new Error("useToast must be used inside ToastProvider");
    return value;
}
