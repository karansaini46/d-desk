import express, { type Request, type Response } from "express";
import authRouter from "./auth.ts";
import prisma from "./lib/prisma.ts";

const app = express();

export function getHealth(_req: Request, res: Response): void {
  res.status(200).json({ status: "ok" });
}

app.use(express.json());
app.locals.prisma = prisma;
app.get("/health", getHealth);
app.use("/auth", authRouter);

export default app;
