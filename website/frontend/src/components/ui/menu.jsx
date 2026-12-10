import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** A button that opens a short list of actions; closes on Escape, on a click outside, or on a pick. */
export function Menu({ label, icon = null, items, size = "sm", className = "" }) {
    const [open, setOpen] = useState(false);
    const box = useRef(null);
    useEffect(() => {
        if (!open)
            return;
        const outside = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
        const escape = (e) => { if (e.key === "Escape") setOpen(false); };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("keydown", escape);
        return () => {
            document.removeEventListener("pointerdown", outside);
            document.removeEventListener("keydown", escape);
        };
    }, [open]);
    return (<div ref={box} className={`relative ${className}`}>
      <Button type="button" variant="secondary" size={size} className="h-9" aria-haspopup="menu" aria-expanded={open} onClick={() => { setOpen((v) => !v); }}>
        {icon}
        {label}
      </Button>
      {open ? (<div role="menu" className="pop-in absolute right-0 top-full z-30 mt-1.5 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-overlay">
          {items.map((item) => (<button key={item.label} role="menuitem" type="button" disabled={item.disabled} onClick={() => { setOpen(false); item.onSelect(); }} className={`flex w-full items-start gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-sunken disabled:opacity-50 ${item.danger ? "text-danger" : "text-foreground"}`}>
              <span>
                {item.label}
                {item.hint ? <span className="block text-xs text-muted">{item.hint}</span> : null}
              </span>
            </button>))}
        </div>) : null}
    </div>);
}
