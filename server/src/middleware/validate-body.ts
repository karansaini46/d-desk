import type { RequestHandler } from "express";
import type { ZodType } from "zod";

function formatPath(path: PropertyKey[]): string {
  return path.length > 0 ? path.map(String).join(".") : "body";
}

export function validateBody<TSchema extends ZodType>(
  schema: TSchema
): RequestHandler {
  return (request, response, next) => {
    const result = schema.safeParse(request.body ?? {});

    if (!result.success) {
      const fields = result.error.issues.reduce<Record<string, string[]>>(
        (fieldErrors, issue) => {
          const field = formatPath(issue.path);

          fieldErrors[field] ??= [];
          fieldErrors[field].push(issue.message);

          return fieldErrors;
        },
        {}
      );

      response.status(400).json({
        error: "Invalid request body.",
        fields,
      });
      return;
    }

    request.body = result.data;
    next();
  };
}
