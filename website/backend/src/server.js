import { createApp } from "./app.js";
import { config } from "./config.js";
import { closeDb, migrate } from "./db/database.js";
import { closeOcrWorker } from "./services/ocr/tesseract.js";
await migrate();
const { PORT } = config();
const server = createApp().listen(PORT, () => {
    console.log(`XPNS API listening on http://localhost:${PORT}`);
});
function shutdown() {
    server.close(() => {
        void Promise.all([closeOcrWorker(), closeDb()]).then(() => process.exit(0));
    });
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
