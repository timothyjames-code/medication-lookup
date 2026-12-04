import express, { Router } from "express";
import { asyncHandler } from "./async-handler.js";
import { BadRequestError, NotFoundError } from "./errors.js";
import { isRecord } from "./guard.js";
import type { ListRepository } from "./lists.js";
import {
  parseListId,
  parseListName,
  parseMedicationName,
  parseMedicationRxcui,
  parseRxcui,
} from "./validate.js";

function bodyField(body: unknown, key: string): unknown {
  if (!isRecord(body)) return undefined;
  return body[key];
}

function readListId(value: string | string[] | undefined): string {
  if (typeof value !== "string") {
    throw new BadRequestError("List id must be a UUID.");
  }
  return parseListId(value);
}

function readRxcui(value: string | string[] | undefined): string {
  if (typeof value !== "string") {
    throw new BadRequestError("RxCUI must be a number.");
  }
  return parseRxcui(value);
}

export function createListsRouter(repository: ListRepository): Router {
  const router = Router();
  router.use(express.json({ limit: "16kb" }));

  router.get(
    "/",
    asyncHandler(async (_req, res) => {
      res.json({ lists: repository.listLists() });
    }),
  );

  router.post(
    "/",
    asyncHandler(async (req, res) => {
      const name = parseListName(bodyField(req.body, "name"));
      res.status(201).json(repository.createList(name));
    }),
  );

  router.get(
    "/:id",
    asyncHandler(async (req, res) => {
      const list = repository.getList(readListId(req.params.id));
      if (!list) throw new NotFoundError("List not found.");
      res.json(list);
    }),
  );

  router.patch(
    "/:id",
    asyncHandler(async (req, res) => {
      const id = readListId(req.params.id);
      const name = parseListName(bodyField(req.body, "name"));
      res.json(repository.renameList(id, name));
    }),
  );

  router.delete(
    "/:id",
    asyncHandler(async (req, res) => {
      repository.deleteList(readListId(req.params.id));
      res.status(204).end();
    }),
  );

  router.post(
    "/:id/medications",
    asyncHandler(async (req, res) => {
      const id = readListId(req.params.id);
      const rxcui = parseMedicationRxcui(bodyField(req.body, "rxcui"));
      const name = parseMedicationName(bodyField(req.body, "name"));
      res.status(201).json(repository.addMedication(id, rxcui, name));
    }),
  );

  router.delete(
    "/:id/medications/:rxcui",
    asyncHandler(async (req, res) => {
      repository.removeMedication(readListId(req.params.id), readRxcui(req.params.rxcui));
      res.status(204).end();
    }),
  );

  return router;
}
