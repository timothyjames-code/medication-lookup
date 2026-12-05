import express, { type ErrorRequestHandler } from "express";
import type { SqliteDatabase } from "./db.js";
import { BadRequestError, ConflictError, NotFoundError, UpstreamError } from "./errors.js";
import { isRecord } from "./guard.js";
import type { FetchLike } from "./http.js";
import { createInteractionsRouter } from "./interaction-routes.js";
import { createListsRouter } from "./list-routes.js";
import { createListRepository } from "./lists.js";
import { createDrugsRouter } from "./routes.js";

export interface AppOptions {
  fetchImpl?: FetchLike;
  database?: SqliteDatabase;
}

function readOptions(value: FetchLike | AppOptions | undefined): AppOptions {
  if (typeof value === "function") return { fetchImpl: value };
  return value ?? {};
}

function errorType(error: unknown): string | null {
  if (!isRecord(error) || typeof error.type !== "string") return null;
  return error.type;
}

export function createApp(fetchImplOrOptions?: FetchLike | AppOptions) {
  const options = readOptions(fetchImplOrOptions);
  const app = express();
  app.disable("x-powered-by");
  app.use("/api/drugs", createDrugsRouter(options.fetchImpl));
  app.use("/api/interactions", createInteractionsRouter(options.fetchImpl));
  if (options.database) {
    app.use("/api/lists", createListsRouter(createListRepository(options.database)));
  } else {
    app.use("/api/lists", (_req, res) => {
      res.status(501).json({
        error: "This server does not store medication lists. The shared demo keeps lists in the browser.",
      });
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: "Not found." });
  });

  const handleError: ErrorRequestHandler = (error, _req, res, _next) => {
    if (errorType(error) === "entity.parse.failed") {
      res.status(400).json({ error: "Request body must be JSON." });
      return;
    }
    if (errorType(error) === "entity.too.large") {
      res.status(413).json({ error: "Request body is too large." });
      return;
    }
    if (error instanceof BadRequestError) {
      res.status(400).json({ error: error.message });
      return;
    }
    if (error instanceof NotFoundError) {
      res.status(404).json({ error: error.message });
      return;
    }
    if (error instanceof ConflictError) {
      res.status(409).json({ error: error.message });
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
