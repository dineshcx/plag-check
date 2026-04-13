import { Elysia } from "elysia";
import { checkDbConnection } from "../../db/client";
import { getTotalCount } from "../submissions/submission.repository";

export const healthRoutes = new Elysia().get("/health", async () => {
  let dbConnected = false;
  let submissionCount = 0;

  try {
    await checkDbConnection();
    dbConnected = true;
    submissionCount = await getTotalCount();
  } catch {
    // db check failed
  }

  return {
    status: dbConnected ? "ok" : "degraded",
    dbConnected,
    submissionCount,
    timestamp: new Date().toISOString(),
  };
});
