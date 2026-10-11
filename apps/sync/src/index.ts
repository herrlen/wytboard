import { parseEnv, syncEnvSchema } from "@wytboard/shared";
import { createSyncServer } from "./server.js";

const env = parseEnv(syncEnvSchema, process.env);
const server = createSyncServer();

server.listen(env.PORT, () => {
  console.log(`sync läuft auf Port ${env.PORT}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 5_000).unref();
}
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
