import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { AlertIcon, BellIcon, CheckCircleIcon, ReceiptIcon, SendIcon, WalletIcon } from "@/components/ui/icons";
import { api } from "@/lib/api";
import { isNativeApp } from "@/lib/native";
import { appNeedsUpdate, enablePush, permission, pushSupported } from "@/lib/push";
import { useApi } from "@/lib/use-api";

function ago(iso) {
    const seconds = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    if (seconds < 45)
        return "just now";
    if (seconds < 3600)
        return `${String(Math.round(seconds / 60))} min ago`;
    if (seconds < 86_400)
        return `${String(Math.round(seconds / 3600))} h ago`;
    return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

/** The bell: every note about your bills, newest first, with the unread count on it. */
export function NotificationBell({ onDark = false }) {
    const navigate = useNavigate();
    const { data, mutate } = useApi("/notifications");
    const [open, setOpen] = useState(false);
    const [alerts, setAlerts] = useState(() => (pushSupported() ? permission() : "unsupported"));
    const box = useRef(null);
    const unread = data?.unread ?? 0;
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
    async function markRead(ids) {
        await api.post("/notifications/read", ids ? { ids } : {}).catch(() => undefined);
        await mutate();
    }
    function openNote(n) {
        setOpen(false);
        if (!n.read_at)
            void markRead([n.id]);
        void navigate(n.expense_id ? `/expenses/${String(n.expense_id)}` : "/bills");
    }
    const button = onDark
        ? "relative flex size-10 items-center justify-center rounded-md text-white/75 hover:bg-white/[0.06]"
        : "relative flex size-10 items-center justify-center rounded-lg text-muted transition-colors hover:bg-sunken hover:text-foreground";
    return (<div ref={box} className="relative">
      <button type="button" aria-label={unread ? `Notifications, ${String(unread)} unread` : "Notifications"} aria-haspopup="dialog" aria-expanded={open} className={button} onClick={() => {
            // The app learns its alert permission after start, so read it again on every open.
            if (pushSupported())
                setAlerts(permission());
            setOpen((v) => !v);
        }}>
        <BellIcon width={20} height={20}/>
        {unread ? (<span className="absolute right-1 top-1 flex min-w-[18px] items-center justify-center rounded-full bg-danger px-1 text-[10.5px] font-semibold leading-[18px] text-white tabular ring-2 ring-white">
            {unread > 99 ? "99+" : unread}
          </span>) : null}
      </button>
      {open ? (<div role="dialog" aria-label="Notifications" className="fixed inset-x-3 top-[60px] z-40 overflow-hidden rounded-xl border border-line bg-surface text-foreground shadow-overlay sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[380px]">
          <NotificationFeed data={data} alerts={alerts} setAlerts={setAlerts} markRead={markRead} openNote={openNote}/>
        </div>) : null}
    </div>);
}

/** What each note is about, from its title: an icon and a colour, so a list can be read at a glance. */
function kindOf(n) {
    const t = (n.title ?? "").toLowerCase();
    if (t.includes("paid"))
        return { Icon: WalletIcon, tile: "bg-[#e7f6ec] text-[#15803d]" };
    if (t.includes("approved"))
        return { Icon: CheckCircleIcon, tile: "bg-[#e6eefc] text-[#1f5fd1]" };
    if (t.includes("sent back"))
        return { Icon: ArrowBackIcon, tile: "bg-[#fdf0e6] text-[#c2410c]" };
    if (t.includes("rejected") || n.tone === "error")
        return { Icon: AlertIcon, tile: "bg-[#fdecec] text-danger" };
    if (t.includes("sent") || t.includes("new bill") || t.includes("waiting"))
        return { Icon: SendIcon, tile: "bg-[#fff4e0] text-[#a35c00]" };
    return { Icon: ReceiptIcon, tile: "bg-sunken text-muted" };
}
/** Today, Yesterday, then Earlier: the order a person scans their notes in. */
function dayGroups(items) {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const today = start.getTime();
    const yesterday = today - 86_400_000;
    const groups = [{ label: "Today", items: [] }, { label: "Yesterday", items: [] }, { label: "Earlier", items: [] }];
    for (const n of items) {
        const at = Date.parse(n.created_at);
        groups[at >= today ? 0 : at >= yesterday ? 1 : 2].items.push(n);
    }
    return groups.filter((g) => g.items.length);
}
/** The turn-back arrow for a bill sent back to its owner. */
function ArrowBackIcon(props) {
    return (<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M8 5 4 9l4 4"/>
      <path d="M4.5 9H12a4 4 0 0 1 0 8h-1.5"/>
    </svg>);
}
/** The notes themselves, with the alerts switch above them: in the bell's panel and on the Alerts page. */
function NotificationFeed({ data, alerts, setAlerts, markRead, openNote, full = false }) {
    const unread = data?.unread ?? 0;
    return (<>
    <div className="flex h-12 items-center justify-between gap-3 border-b border-line px-4">
      <p className="flex items-center gap-2 text-[14px] font-semibold">
        Notifications
        {unread ? <span className="rounded-full bg-brand-blue px-2 text-[11.5px] font-semibold leading-5 text-white tabular">{unread} new</span> : null}
      </p>
      {unread ? (<button type="button" className="text-[13px] font-medium text-brand-blue hover:underline" onClick={() => void markRead(null)}>
          Mark all read
        </button>) : null}
    </div>
    {appNeedsUpdate() ? (<p className="border-b border-line px-4 py-3 text-[12.5px] leading-relaxed text-muted">
        Install the latest XPNS app to get these on this phone even when XPNS is closed.
      </p>) : alerts === "default" ? (<div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <span className="text-[13px] leading-snug text-muted">Get these on this device even when XPNS is closed.</span>
        <button type="button" className="press h-8 shrink-0 rounded-lg bg-brand-blue px-3 text-[13px] font-semibold text-white" onClick={() => {
              void enablePush().then(setAlerts, () => { setAlerts(permission()); });
          }}>
          Turn on
        </button>
      </div>) : alerts === "denied" ? (<p className="border-b border-line px-4 py-3 text-[12.5px] leading-relaxed text-muted">
        {isNativeApp()
          ? "Alerts are off for XPNS. Turn them on in the phone's Settings, Apps, XPNS, Notifications."
          : "Alerts are blocked for this site. Allow notifications in the browser's site settings."}
      </p>) : null}
    <div className={full ? "" : "max-h-[min(70vh,460px)] overflow-y-auto"}>
      {!data ? (<p className="px-4 py-8 text-center text-[13px] text-muted">Loading…</p>) : data.items.length === 0 ? (<div className="px-6 py-12 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-xl bg-sunken text-muted"><BellIcon width={22} height={22}/></span>
          <p className="mt-4 text-[14px] font-semibold">No alerts yet</p>
          <p className="mt-1 text-[13px] text-muted">You'll see one here when a bill is approved, paid or sent back.</p>
        </div>) : dayGroups(data.items).map((g) => (<section key={g.label}>
          <h3 className="px-4 pb-1 pt-4 text-[12px] font-semibold text-subtle">{g.label}</h3>
          <ul>
            {g.items.map((n) => {
                const { Icon, tile } = kindOf(n);
                return (<li key={n.id}>
                <button type="button" onClick={() => { openNote(n); }} className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-sunken/60 active:bg-sunken">
                  <span aria-hidden="true" className={`flex size-9 shrink-0 items-center justify-center rounded-lg ${tile} ${n.read_at ? "opacity-70" : ""}`}>
                    <Icon width={18} height={18}/>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-3">
                      <span className={`truncate text-[14px] ${n.read_at ? "font-medium text-foreground/85" : "font-semibold"}`}>{n.title}</span>
                      <span className="flex shrink-0 items-center gap-2">
                        <time dateTime={n.created_at} className="text-[12px] text-subtle">{ago(n.created_at)}</time>
                        {n.read_at ? null : <span className="size-2 rounded-full bg-brand-blue"><span className="sr-only">Unread</span></span>}
                      </span>
                    </span>
                    <span className="mt-0.5 line-clamp-2 block text-[13px] leading-[1.45] text-muted">{n.body}</span>
                  </span>
                </button>
              </li>);
            })}
          </ul>
        </section>))}
    </div>
    </>);
}

/** The Alerts screen on phones: every note, full screen, from the tab bar. */
export function NotificationsPanel() {
    const navigate = useNavigate();
    const { data, mutate } = useApi("/notifications");
    const [alerts, setAlerts] = useState(() => (pushSupported() ? permission() : "unsupported"));
    async function markRead(ids) {
        await api.post("/notifications/read", ids ? { ids } : {}).catch(() => undefined);
        await mutate();
    }
    function openNote(n) {
        if (!n.read_at)
            void markRead([n.id]);
        void navigate(n.expense_id ? `/expenses/${String(n.expense_id)}` : "/bills");
    }
    return <NotificationFeed data={data} alerts={alerts} setAlerts={setAlerts} markRead={markRead} openNote={openNote} full/>;
}
