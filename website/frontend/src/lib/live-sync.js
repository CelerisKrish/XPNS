import { useEffect } from "react";
import { useNavigate } from "react-router";
import { useSWRConfig } from "swr";
import { useToast } from "@/components/ui/toast";
import { showLocally, syncPush } from "@/lib/push";

/** Every cached answer a bill change can alter: lists, bill pages, histories, summaries, insights. */
const affected = (key) => typeof key === "string" && (key.startsWith("/expenses") || key.startsWith("/exports/insights") || key.startsWith("/budgets"));
/** What each "sync" event (a change to something other than a bill) reloads. */
const SYNC_SCOPES = {
    trips: ["/trips", "/expenses"],
    advances: ["/advances", "/expenses/summary"],
    people: ["/users", "/budgets"],
    notifications: ["/notifications"],
};
const startsWithAny = (prefixes) => (key) => typeof key === "string" && prefixes.some((p) => key.startsWith(p));
/** After a reconnect, everything that may have changed meanwhile. */
const everything = startsWithAny(["/expenses", "/budgets", "/exports/insights", "/trips", "/advances", "/users", "/notifications"]);

/** No message (not even the server's 5-second heartbeat) for this long means the connection died silently. */
const SILENCE_LIMIT_MS = 12_000;
/** How often the watchdog looks. */
const WATCH_MS = 2_000;
/** While the live connection is down, lists are still checked this often. */
const BACKUP_CHECK_MS = 10_000;
/** After a note, more of the same kind within this time are gathered into one more note. */
const GROUP_MS = 1200;

/** Notes of the same kind and from the same person are gathered together. */
const groupKey = (n) => `${n.kind}:${n.title}`;

/**
 * Keeps this screen in step with everyone else's, within a second:
 * - one event stream from the server; each bill change reloads the affected lists at once;
 * - a burst of changes (ten bills sent together) reloads once more after the burst, never misses one;
 * - a connection that dies silently (sleep, Wi-Fi switch) is noticed by the missing heartbeat and
 *   reopened; on every (re)connect everything reloads, so a change made meanwhile is never missed;
 * - while there is no live connection, the lists are still checked every few seconds.
 */
export function useLiveSync(userId, role) {
    const { mutate } = useSWRConfig();
    const toast = useToast();
    const navigate = useNavigate();
    useEffect(() => {
        if (!userId || typeof EventSource === "undefined")
            return;
        const me = { id: userId, role };
        let source = null;
        let stopped = false;
        let lastHeard = Date.now();
        let reconnectTimer = 0;
        // Reload now; if more changes arrive while reloading, reload once more right after.
        let refreshing = false;
        let again = false;
        const refresh = async () => {
            if (refreshing) {
                again = true;
                return;
            }
            refreshing = true;
            try {
                do {
                    again = false;
                    await mutate(affected);
                } while (again);
            }
            finally {
                refreshing = false;
            }
        };
        // Notifications: kept by the server, shown in the bell; here they also pop up on screen
        // and as a phone/desktop alert when XPNS is in the background. The first note shows at
        // once; more of the same kind arriving right after it (ten bills sent together) are
        // gathered into one follow-up note instead of ten.
        const pending = new Map();
        const pop = (text, n, target) => {
            const tone = n.tone === "error" ? "error" : n.tone === "success" ? "success" : "info";
            toast(text, tone, { label: "Open", onClick: () => { void navigate(target); } });
        };
        const notify = (n) => {
            void mutate("/notifications");
            void showLocally(n);
            // The sender's own receipt: the screen they sent it from already said so.
            if (n.kind === "submitted" && /sent for approval$/.test(n.title))
                return;
            const key = groupKey(n);
            const extra = pending.get(key);
            if (extra) {
                extra.push(n);
                return;
            }
            pop(`${n.title}: ${n.body}`, n, n.expense_id ? `/expenses/${String(n.expense_id)}` : "/bills");
            pending.set(key, []);
            window.setTimeout(() => {
                const more = pending.get(key) ?? [];
                pending.delete(key);
                const first = more[0];
                if (!first || stopped)
                    return;
                if (more.length === 1) {
                    pop(`${first.title}: ${first.body}`, first, first.expense_id ? `/expenses/${String(first.expense_id)}` : "/bills");
                    return;
                }
                const text = /^New bill from/.test(first.title)
                    ? `${first.title.replace(/^New bill from/, `${String(more.length)} more bills from`)}.`
                    : `${first.title}: ${String(more.length)} more bills.`;
                pop(text, first, me.role === "admin" ? "/admin" : "/bills");
            }, GROUP_MS);
        };
        const connected = () => source?.readyState === EventSource.OPEN && Date.now() - lastHeard < SILENCE_LIMIT_MS;
        const connect = () => {
            source?.close();
            lastHeard = Date.now();
            source = new EventSource("/api/events");
            source.addEventListener("ready", () => {
                lastHeard = Date.now();
                // Whatever changed while this screen was not connected is loaded now:
                // bills, and also trips, advances, people and the bell.
                void mutate(everything);
                void refresh();
            });
            source.addEventListener("ping", () => { lastHeard = Date.now(); });
            // Any bill change: reload what it touches. Who is told what comes as a "notification".
            source.addEventListener("change", () => {
                lastHeard = Date.now();
                void refresh();
            });
            // Trips, advances, people, or the bell read on another screen.
            source.addEventListener("sync", (e) => {
                lastHeard = Date.now();
                try {
                    const prefixes = SYNC_SCOPES[JSON.parse(e.data).scope];
                    if (prefixes)
                        void mutate(startsWithAny(prefixes));
                }
                catch {
                    void mutate(everything);
                }
            });
            source.addEventListener("notification", (e) => {
                lastHeard = Date.now();
                try {
                    notify(JSON.parse(e.data));
                }
                catch {
                    void mutate("/notifications");
                }
            });
            source.onerror = () => {
                // The browser retries on its own after a network error; a refused connection
                // (signed out, server restarting) is retried here.
                if (source?.readyState === EventSource.CLOSED && !stopped) {
                    window.clearTimeout(reconnectTimer);
                    reconnectTimer = window.setTimeout(connect, 3000);
                }
            };
        };
        connect();
        // A browser already allowed to alert is signed up (again) for push on every start.
        void syncPush().catch(() => undefined);
        // Watchdog: heartbeat missing means reconnect; connection down means check the lists anyway.
        let lastBackup = 0;
        const watchdog = window.setInterval(() => {
            if (stopped)
                return;
            if (Date.now() - lastHeard >= SILENCE_LIMIT_MS) {
                connect();
                void refresh();
            }
            else if (!connected() && Date.now() - lastBackup >= BACKUP_CHECK_MS) {
                lastBackup = Date.now();
                void refresh();
            }
        }, WATCH_MS);
        // Back online, or back to this tab after a while: make sure the connection is alive.
        const wake = () => {
            if (!connected()) {
                connect();
                void refresh();
            }
        };
        const onVisible = () => {
            if (document.visibilityState === "visible")
                wake();
        };
        window.addEventListener("online", wake);
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            stopped = true;
            window.clearTimeout(reconnectTimer);
            window.clearInterval(watchdog);
            window.removeEventListener("online", wake);
            document.removeEventListener("visibilitychange", onVisible);
            source?.close();
        };
    }, [userId, role, mutate, toast, navigate]);
}
