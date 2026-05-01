import { GoogleGenerativeAI } from "@google/generative-ai";
import { z } from "zod";

const taskBreakdownSchema = z
  .array(
    z.object({
      title: z.string().min(1),
      description: z.string().min(1),
      priority: z.string().min(1),
      acceptanceCriteria: z.array(z.string().min(1)).min(3).max(5),
    })
  )
  .min(3)
  .max(5);

export type TaskBreakdown = z.infer<typeof taskBreakdownSchema>;

function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`${name} must be set before using Gemini.`);
  }

  return value;
}

function extractJson(text: string): string {
  const trimmedText = text.trim();
  const fencedMatch = trimmedText.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);

  return fencedMatch?.[1]?.trim() ?? trimmedText;
}

export function parseTaskBreakdownResponse(text: string): TaskBreakdown {
  try {
    return taskBreakdownSchema.parse(JSON.parse(extractJson(text)));
  } catch {
    throw new Error("Failed to parse Gemini response");
  }
}

export async function breakdownTask(
  description: string
): Promise<TaskBreakdown> {
  const client = new GoogleGenerativeAI(getRequiredEnv("GEMINI_API_KEY"));
  const model = client.getGenerativeModel({ model: "gemini-1.5-flash" });
  const prompt = [
    "Return only a valid JSON array.",
    "Create 3 to 5 sub-tasks for this task description.",
    "Each sub-task must include title, description, priority, and acceptanceCriteria.",
    "priority must be one of low, medium, or high.",
    "acceptanceCriteria must be an array of 3 to 5 clear verification statements.",
    `Task description: ${description}`,
  ].join("\n");
  const result = await model.generateContent(prompt);
  const response = result.response.text();

  return parseTaskBreakdownResponse(response);
}
