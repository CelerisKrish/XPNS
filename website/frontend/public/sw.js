/* XPNS notifications worker: shows push alerts while XPNS is closed, and opens the bill on click.
   It caches nothing, so the app itself always loads fresh. */
self.addEventListener("install", () => { self.skipWaiting(); });
self.addEventListener("activate", (event) => { event.waitUntil(self.clients.claim()); });

self.addEventListener("push", (event) => {
    let note = {};
    try {
        note = event.data ? event.data.json() : {};
    }
    catch {
        note = { title: "XPNS", body: event.data ? event.data.text() : "" };
    }
    event.waitUntil((async () => {
        // A screen of XPNS in front already shows the note itself; no second alert.
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (windows.some((w) => w.visibilityState === "visible" && w.focused))
            return;
        await self.registration.showNotification(note.title || "XPNS", {
            body: note.body || "",
            tag: note.tag,
            renotify: Boolean(note.tag),
            icon: "/icon-512.png",
            badge: "/favicon.svg",
            data: { url: note.url || "/" },
        });
    })());
});

self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        const open = windows.find((w) => new URL(w.url).origin === self.location.origin);
        if (open) {
            await open.focus();
            await open.navigate(url).catch(() => undefined);
            return;
        }
        await self.clients.openWindow(url);
    })());
});
