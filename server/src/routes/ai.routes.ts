import { Router, type Request, type Response } from "express";
import { ipKeyGenerator, rateLimit } from "express-rate-limit";
import { z } from "zod";
import { requireAuth } from "../auth-middleware.ts";
import { validateBody } from "../middleware/validate-body.ts";
import {
  breakdownTask,
  type TaskBreakdown,
} from "../services/gemini.service.ts";

type BreakdownTask = (description: string) => Promise<TaskBreakdown>;

const breakdownRequestSchema = z.object({
  description: z.string().trim().min(1, "description is required.").max(500),
});

type BreakdownRequestBody = z.infer<typeof breakdownRequestSchema>;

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

aiRouter.post(
  "/breakdown",
  requireAuth,
  breakdownRateLimit,
  validateBody(breakdownRequestSchema),
  createBreakdown
);

function getBreakdownTask(request: Request): BreakdownTask {
  return (
    (request.app.locals.breakdownTask as BreakdownTask | undefined) ??
    breakdownTask
  );
}

export async function createBreakdown(
  request: Request,
  response: Response
): Promise<void> {
  const body = request.body as BreakdownRequestBody;

  try {
    const tasks = await getBreakdownTask(request)(body.description);

    response.status(200).json(tasks);
  } catch {
    response.status(500).json({ error: "AI breakdown failed" });
  }
}

export default aiRouter;
