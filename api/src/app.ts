import express, { type ErrorRequestHandler } from "express";
import { BadRequestError, NotFoundError, UpstreamError } from "./errors.js";
import type { FetchLike } from "./http.js";
import { createDrugsRouter } from "./routes.js";

export function createApp(fetchImpl?: FetchLike) {
  const app = express();
  app.disable("x-powered-by");
  app.use("/api/drugs", createDrugsRouter(fetchImpl));

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (error instanceof BadRequestError) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error instanceof UpstreamError) {
      res.status(502).json({ error: error.message });
      return;
    }
    console.error(error);
    res.status(500).json({ error: "Unexpected server error." });
  };

  app.use(handleError);
  return app;
}
