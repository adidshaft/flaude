import { buildServer } from "./server.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = await buildServer(config);

try {
  await app.listen({ host: config.host, port: config.port });
  app.log.info(`Flaude API listening on ${config.host}:${config.port}`);
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
