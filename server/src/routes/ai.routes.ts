import { Router, type Request, type Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../auth-middleware.ts";
import {
  breakdownTask,
  type TaskBreakdown,
} from "../services/gemini.service.ts";

type BreakdownTask = (description: string) => Promise<TaskBreakdown>;

const breakdownRequestSchema = z.object({
  description: z.string().trim().min(1).max(500),
});

const aiRouter = Router();

const breakdownRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator(request) {
    return request.user?.id ?? ipKeyGenerator(request.ip ?? "");
  },
  handler(_request, response) {
    response.status(429).json({ error: "Too many requests." });
  },
});

aiRouter.post("/breakdown", requireAuth, breakdownRateLimit, createBreakdown);

function getBreakdownTask(request: Request): BreakdownTask {
  return (
    (request.app.locals.breakdownTask as BreakdownTask | undefined) ??
    breakdownTask
  );
}

function sendBadRequest(response: Response): void {
  response.status(400).json({ error: "description is required." });
}

export async function createBreakdown(
  request: Request,
  response: Response
): Promise<void> {
  const parsedBody = breakdownRequestSchema.safeParse(request.body);

  if (!parsedBody.success) {
    sendBadRequest(response);
    return;
  }

  try {
    const tasks = await getBreakdownTask(request)(parsedBody.data.description);

    response.status(200).json(tasks);
  } catch {
    response.status(500).json({ error: "AI breakdown failed" });
  }
}

export default aiRouter;
