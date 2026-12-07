import { Request, Response, NextFunction, RequestHandler } from "express";

/**
 * Express 4 does NOT forward rejected promises from async handlers to the
 * error middleware — the request would hang forever. Wrap every async route
 * handler with this so errors reach errorHandler.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function wrap(fn: (req: any, res: Response, next: NextFunction) => Promise<unknown> | unknown): RequestHandler {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}
