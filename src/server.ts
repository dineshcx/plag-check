import { Elysia } from "elysia";
import { swagger } from "@elysiajs/swagger";
import { submissionRoutes } from "./modules/submissions/submission.routes";
import { healthRoutes } from "./modules/health/health.routes";

export function createServer() {
  return new Elysia()
    .use(
      swagger({
        documentation: {
          info: {
            title: "Plag Check API",
            version: "1.0.0",
            description: "Semantic plagiarism detection for instruction texts",
          },
        },
      })
    )
    .onError(({ code, error, set }) => {
      if (code === "VALIDATION") {
        set.status = 400;
        return { message: "Validation error", details: error.message };
      }
      if (code === "NOT_FOUND") {
        set.status = 404;
        return { message: "Route not found" };
      }
      console.error("Unhandled error:", error);
      set.status = 500;
      return { message: "Internal server error" };
    })
    .use(healthRoutes)
    .use(submissionRoutes);
}
