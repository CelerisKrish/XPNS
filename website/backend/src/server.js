import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, migrate } from "./db/database.js";
import { closeLive } from "./services/live.js";
import { rescoreOldBills } from "./services/rescore.js";
import { closeOcrWorker } from "./services/ocr/tesseract.js";
await migrate();
const { PORT } = config();
const server = createApp().listen(PORT, () => {
    console.log(`XPNS API listening on http://localhost:${PORT}`);
    // Bills judged by older fake-bill checks are judged again, quietly, after start.
    void rescoreOldBills().then((n) => {
        if (n)
            console.log(`Fake-bill check: re-checked ${String(n)} bills.`);
    }, () => undefined);
});
function shutdown() {
    // Open live streams would otherwise keep the server from closing.
    closeLive();
    server.close(() => {
        void Promise.all([closeOcrWorker(), closeDb()]).then(() => process.exit(0));
    });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
