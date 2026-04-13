import { env } from "./config/env";
import { checkDbConnection, ensurePgVector, closeDb } from "./db/client";
import { similarityEngine } from "./similarity";
import { createServer } from "./server";

async function main() {
  console.log("Starting plag-check...");

  // 1. Connect to DB
  await checkDbConnection();
  console.log("Database connected");

  // 2. Ensure pgvector extension
  await ensurePgVector();
  console.log("pgvector extension ready");

  // 3. Warm up LSH index from existing submissions
  await similarityEngine.init();

  // 4. Start server
  const app = createServer();
  app.listen(env.PORT);
  console.log(`Server running at http://localhost:${env.PORT}`);
  console.log(`Swagger docs at http://localhost:${env.PORT}/swagger`);

  // 5. Graceful shutdown
  const shutdown = async (signal: string) => {
    console.log(`Received ${signal}, shutting down...`);
    await app.stop();
    await closeDb();
    console.log("Shutdown complete");
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Fatal startup error:", err);
  process.exit(1);
});
