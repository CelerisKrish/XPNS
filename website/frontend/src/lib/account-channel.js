/**
 * Every XPNS tab in one browser shares one sign-in cookie. Signing in as someone else in one tab
 * silently turns every other tab into that person too: a founder's Approvals tab would start
 * loading the employee's bills and never hear about new ones. So the tab that signs in or out says
 * so here, and the others react at once instead of mixing two people.
 */
const NAME = "xpns-account";

/** Tells the other tabs who is signed in now (null: signed out). */
export function announceAccount(userId) {
    const message = { userId, at: Date.now() };
    try {
        const channel = new BroadcastChannel(NAME);
        channel.postMessage(message);
        channel.close();
    }
    catch {
        // Older browsers: the storage event below still reaches the other tabs.
    }
    try {
        localStorage.setItem(NAME, JSON.stringify(message));
    }
    catch {
        // Private mode without storage: the tab still notices at its next request.
    }
}

/** Calls back with the new user id (or null) whenever another tab signs in or out. */
export function onAccountChange(callback) {
    let channel = null;
    try {
        channel = new BroadcastChannel(NAME);
        channel.onmessage = (event) => { callback(event.data?.userId ?? null); };
    }
    catch {
        channel = null;
    }
    const onStorage = (event) => {
        // BroadcastChannel already delivered it where it exists.
        if (event.key !== NAME || !event.newValue || channel)
            return;
        try {
            callback(JSON.parse(event.newValue).userId ?? null);
        }
        catch {
            // ignore a damaged value
        }
    };
    window.addEventListener("storage", onStorage);
    return () => {
        channel?.close();
        window.removeEventListener("storage", onStorage);
    };
}
