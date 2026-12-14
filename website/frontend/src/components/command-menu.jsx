import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { useAuth } from "./auth";
import { Kbd } from "./ui/button";
import { ArrowRightIcon, ChartIcon, InboxIcon, KeyIcon, LogoutIcon, PlusIcon, ReceiptIcon, SearchIcon, UsersIcon, } from "./ui/icons";
import { formatDate, formatINR } from "@/lib/format";
import { useApi } from "@/lib/use-api";
/** True while the person is typing somewhere, so single-key shortcuts stay out of the way. */
export function isTyping(target) {
    if (!(target instanceof HTMLElement))
        return false;
    return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}
/** Jump anywhere or find a bill, from the keyboard: ⌘K or Ctrl+K. Mounted fresh each time it opens. */
export function CommandMenu({ open, onClose }) {
    return open ? <Palette onClose={onClose}/> : null;
}
function Palette({ onClose }) {
    const { user, signOut } = useAuth();
    const navigate = useNavigate();
    const [text, setText] = useState("");
    const [active, setActive] = useState(0);
    const bills = useApi(user ? "/expenses" : null);
    const commands = useMemo(() => {
        const go = (path) => () => {
            void navigate(path);
        };
        const list = [
            { id: "new", label: "Add a bill", hint: "N", group: "Actions", icon: PlusIcon, run: go("/expenses/new") },
            { id: "home", label: "My expenses", group: "Go to", icon: ChartIcon, run: go("/") },
            { id: "bills", label: "Bills", group: "Go to", icon: ReceiptIcon, run: go("/bills") },
        ];
        if (user?.role === "admin") {
            list.push({ id: "approvals", label: "Approvals", group: "Go to", icon: InboxIcon, run: go("/admin") }, { id: "insights", label: "Insights & GST report", group: "Go to", icon: ReceiptIcon, run: go("/admin/insights") }, { id: "people", label: "People", group: "Go to", icon: UsersIcon, run: go("/admin/people") });
        }
        list.push({ id: "password", label: "Change password", group: "Account", icon: KeyIcon, run: go("/account") }, { id: "welcome", label: "Show the welcome again", group: "Account", icon: ArrowRightIcon, run: go("/welcome") }, { id: "signout", label: "Sign out", group: "Account", icon: LogoutIcon, run: () => void signOut() });
        return list;
    }, [user?.role, signOut, navigate]);
    const results = useMemo(() => {
        const q = text.trim().toLowerCase();
        if (!q)
            return commands;
        const matching = commands.filter((c) => c.label.toLowerCase().includes(q));
        const found = (bills.data ?? [])
            .filter((e) => `${e.paid_to} ${e.description} ${e.owner_name} ${e.invoice_number}`.toLowerCase().includes(q))
            .slice(0, 6)
            .map((e) => ({
            id: `bill-${String(e.id)}`,
            label: e.paid_to,
            hint: `${formatINR(e.amount_inr)} · ${formatDate(e.bill_date)}`,
            group: "Bills",
            icon: ReceiptIcon,
            run: () => void navigate(`/expenses/${String(e.id)}`),
        }));
        return [...matching, ...found];
    }, [text, commands, bills.data, navigate]);
    const choose = (command) => {
        if (!command)
            return;
        onClose();
        command.run();
    };
    const groups = [...new Set(results.map((r) => r.group))];
    return (<div className="fixed inset-0 z-50 flex items-start justify-center bg-[#16191f]/40 px-4 pt-[12vh]" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Quick menu" onMouseDown={(e) => { e.stopPropagation(); }} className="w-full max-w-[560px] overflow-hidden rounded-2xl border border-line bg-surface shadow-overlay">
        <div className="flex items-center gap-3 border-b border-line px-4">
          <SearchIcon className="shrink-0 text-subtle"/>
          <input autoFocus value={text} onChange={(e) => {
            setText(e.target.value);
            setActive(0);
        }} onKeyDown={(e) => {
            if (e.key === "ArrowDown") {
                e.preventDefault();
                setActive((i) => Math.min(i + 1, results.length - 1));
            }
            else if (e.key === "ArrowUp") {
                e.preventDefault();
                setActive((i) => Math.max(i - 1, 0));
            }
            else if (e.key === "Enter") {
                e.preventDefault();
                choose(results[active]);
            }
            else if (e.key === "Escape") {
                onClose();
            }
        }} placeholder="Jump to a page or find a bill…" aria-label="Search" className="h-14 w-full bg-transparent text-[15px] outline-none placeholder:text-subtle"/>
          {/* Keyboard hints mean nothing on a touch screen, so phones don't show them. */}
          <Kbd className="text-muted pointer-coarse:hidden">Esc</Kbd>
        </div>
        <div className="max-h-[52vh] overflow-y-auto p-2">
          {results.length === 0 ? (<p className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{text}”.</p>) : (groups.map((group) => (<div key={group} className="mb-1 last:mb-0">
                <p className="px-3 pb-1 pt-2 text-[12px] font-semibold text-muted">{group}</p>
                {results
                .filter((r) => r.group === group)
                .map((r) => {
                const index = results.indexOf(r);
                const Icon = r.icon;
                const selected = index === active;
                return (<button key={r.id} type="button" onMouseMove={() => { setActive(index); }} onClick={() => { choose(r); }} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm ${selected ? "bg-sunken text-foreground" : "text-muted"}`}>
                        <Icon className={selected ? "text-accent" : "text-subtle"}/>
                        <span className={`flex-1 truncate ${selected ? "font-medium" : ""}`}>{r.label}</span>
                        {r.hint ? <span className="shrink-0 text-xs text-subtle tabular">{r.hint}</span> : null}
                      </button>);
            })}
              </div>)))}
        </div>
        <div className="flex items-center gap-4 border-t border-line bg-sunken/50 px-4 py-2.5 text-xs text-muted pointer-coarse:hidden">
          <span className="flex items-center gap-1.5">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> to move
          </span>
          <span className="flex items-center gap-1.5">
            <Kbd>↵</Kbd> to open
          </span>
          <span className="ml-auto hidden sm:inline">Search bills by shop, person or invoice number</span>
        </div>
      </div>
    </div>);
}
