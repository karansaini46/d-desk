import express, { type Request, type Response } from "express";

const app = express();

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({ status: "ok" });
}

app.get("/health", getHealth);

export default app;
