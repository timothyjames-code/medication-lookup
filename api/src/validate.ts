import { BadRequestError } from "./errors.js";

export function parseSearchQuery(value: unknown): string {
  if (typeof value !== "string") {
    throw new BadRequestError("Query parameter q is required.");
  }

  const query = value.trim();
  if (query.length < 2) {
    throw new BadRequestError("Enter at least 2 characters.");
  }
  if (query.length > 100) {
    throw new BadRequestError("Search text must be 100 characters or fewer.");
  }
  return query;
}

export function parseRxcui(value: string): string {
  if (!/^\d{1,10}$/.test(value)) {
    throw new BadRequestError("RxCUI must be a number.");
  }
  return value;
}
