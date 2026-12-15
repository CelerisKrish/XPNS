/**
 * Alerts on the XPNS Android app, through Firebase Cloud Messaging (FCM HTTP v1). They land in the
 * phone's notification centre within seconds, even with XPNS closed. Signing in to Google uses the
 * Firebase service-account key with Node's own crypto, so no Firebase SDK is needed here.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { config } from "../config.js";
import { col, findAll } from "../db/database.js";

let account;
let cachedToken = { value: "", expiresAt: 0 };

/** The Firebase service account, or null when FCM is not set up (alerts then stay in the app's bell). */
function serviceAccount() {
    if (account !== undefined)
        return account;
    const { FIREBASE_SERVICE_ACCOUNT, FIREBASE_SERVICE_ACCOUNT_FILE } = config();
    try {
        // The env value, the file next to the server, or a Render Secret File of that name.
        const file = [config().resolve(FIREBASE_SERVICE_ACCOUNT_FILE), "/etc/secrets/firebase-service-account.json"].find((f) => fs.existsSync(f));
        const raw = FIREBASE_SERVICE_ACCOUNT.trim() || (file ? fs.readFileSync(file, "utf8") : "");
        const parsed = raw ? JSON.parse(raw) : null;
        account = parsed?.private_key && parsed.client_email && parsed.project_id ? parsed : null;
    }
    catch {
        console.error("[fcm] FIREBASE_SERVICE_ACCOUNT is not valid JSON; phone alerts are off.");
        account = null;
    }
    return account;
}

export const fcmConfigured = () => Boolean(serviceAccount());

const base64url = (data) => Buffer.from(data).toString("base64url");

/** A Google access token for FCM, kept until a minute before it expires. */
async function accessToken() {
    if (cachedToken.value && Date.now() < cachedToken.expiresAt - 60_000)
        return cachedToken.value;
    const sa = serviceAccount();
    const now = Math.floor(Date.now() / 1000);
    const head = base64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
    const claims = base64url(JSON.stringify({
        iss: sa.client_email,
        scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token",
        iat: now,
        exp: now + 3600,
    }));
    const signature = crypto.sign("RSA-SHA256", Buffer.from(`${head}.${claims}`), sa.private_key).toString("base64url");
    const response = await fetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${head}.${claims}.${signature}` }),
        signal: AbortSignal.timeout(15_000),
    });
    if (!response.ok)
        throw new Error(`Google sign-in for FCM failed (${String(response.status)})`);
    const body = await response.json();
    cachedToken = { value: body.access_token, expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000 };
    return cachedToken.value;
}

/** An FCM error that says the phone's token is gone for good (app removed, data cleared). */
export class StaleToken extends Error {}

/** Sends one alert to one phone. Swappable in tests, where there is no Firebase. */
let sender = async (token, message) => {
    const sa = serviceAccount();
    const response = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({
            message: {
                token,
                notification: { title: message.title, body: message.body },
                data: { url: message.url ?? "/" },
                android: {
                    // High priority wakes the phone at once; a note about a bill is no use a day later.
                    priority: "HIGH",
                    ttl: "86400s",
                    notification: { channel_id: "bills", tag: message.url ?? undefined, default_sound: true },
                },
            },
        }),
        signal: AbortSignal.timeout(15_000),
    });
    if (response.ok)
        return;
    const body = await response.json().catch(() => ({}));
    const code = body?.error?.details?.find?.((d) => d.errorCode)?.errorCode ?? body?.error?.status ?? "";
    if (response.status === 404 || code === "UNREGISTERED" || (response.status === 400 && /registration token/i.test(body?.error?.message ?? "")))
        throw new StaleToken(code || "UNREGISTERED");
    throw new Error(`FCM send failed (${String(response.status)} ${String(code)})`);
};
let customSender = false;
export function setFcmSender(fn) {
    sender = fn;
    customSender = true;
}

/** Alerts every phone each person signed in on, and forgets phones that are gone. */
export async function sendToDevices(userIds, message) {
    if (!userIds.length || (!customSender && !fcmConfigured()))
        return;
    const devices = await findAll("device_tokens", { user_id: { $in: userIds } });
    await Promise.all(devices.map(async (d) => {
        try {
            await sender(d.token, message);
        }
        catch (error) {
            if (error instanceof StaleToken)
                await col("device_tokens").deleteOne({ token: d.token });
            else
                console.error(`[fcm] ${error instanceof Error ? error.message : String(error)}`);
        }
    }));
}
