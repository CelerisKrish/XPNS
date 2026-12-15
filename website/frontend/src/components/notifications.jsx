import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { BellIcon } from "@/components/ui/icons";
import { api } from "@/lib/api";
import { isNativeApp } from "@/lib/native";
import { appNeedsUpdate, enablePush, permission, pushSupported } from "@/lib/push";
import { useApi } from "@/lib/use-api";

const DOT = { success: "bg-[#1e6b45]", error: "bg-danger", warning: "bg-[#9a5b00]", info: "bg-brand-blue" };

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

/** The notes themselves, with the alerts switch above them: in the bell's panel and on the Alerts page. */
function NotificationFeed({ data, alerts, setAlerts, markRead, openNote, full = false }) {
    const unread = data?.unread ?? 0;
    return (<>
    <div className="flex items-center justify-between border-b border-line px-4 py-3">
      <p className="text-sm font-semibold">Notifications</p>
      {unread ? (<button type="button" className="text-[13px] font-medium text-accent hover:underline" onClick={() => void markRead(null)}>
          Mark all read
        </button>) : null}
    </div>
    {appNeedsUpdate() ? (<p className="border-b border-line bg-sunken/50 px-4 py-2.5 text-[12.5px] text-muted">
        Install the latest XPNS app (1.0.2 or newer) to get these on this phone even when XPNS is closed.
      </p>) : alerts === "default" ? (<div className="flex items-center justify-between gap-3 border-b border-line bg-sunken/50 px-4 py-3 text-[13px]">
        <span className="text-muted">Get these on this device even when XPNS is closed.</span>
        <button type="button" className="shrink-0 rounded-md bg-brand-blue px-2.5 py-1.5 font-semibold text-white" onClick={() => {
              void enablePush().then(setAlerts, () => { setAlerts(permission()); });
          }}>
          Turn on
        </button>
      </div>) : alerts === "denied" ? (<p className="border-b border-line bg-sunken/50 px-4 py-2.5 text-[12.5px] text-muted">
        {isNativeApp()
          ? "Alerts are off for XPNS. Turn them on in the phone's Settings, Apps, XPNS, Notifications to get them while XPNS is closed."
          : "Alerts are blocked for this site. Allow notifications in the browser's site settings to get them while XPNS is closed."}
      </p>) : null}
    <ul className={`divide-y divide-line ${full ? "" : "max-h-[min(70vh,460px)] overflow-y-auto"}`}>
      {!data ? (<li className="px-4 py-6 text-center text-sm text-muted">Loading…</li>) : data.items.length === 0 ? (<li className="px-4 py-8 text-center text-sm text-muted">
          Nothing yet. You will be told here the moment a bill needs you.
        </li>) : data.items.map((n) => (<li key={n.id}>
            <button type="button" onClick={() => { openNote(n); }} className={`flex w-full gap-3 px-4 text-left hover:bg-sunken/70 active:bg-sunken ${full ? "py-4" : "py-3"} ${n.read_at ? "" : "bg-[#e3eaf5]"}`}>
              <span aria-hidden="true" className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read_at ? "bg-line-strong" : (DOT[n.tone] ?? DOT.info)}`}/>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className={`truncate text-[13.5px] ${n.read_at ? "font-medium" : "font-semibold"}`}>{n.title}</span>
                  <time dateTime={n.created_at} className="shrink-0 text-[11.5px] text-subtle">{ago(n.created_at)}</time>
                </span>
                <span className="mt-0.5 block text-[12.5px] leading-snug text-muted">{n.body}</span>
              </span>
            </button>
          </li>))}
    </ul>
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
