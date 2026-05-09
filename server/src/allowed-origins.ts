const DEFAULT_PRODUCTION_CLIENT_URL = "https://karansaini46-d-desk.vercel.app";
const DEFAULT_DEVELOPMENT_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export function getAllowedOrigins(): string[] {
  const configuredOrigins = process.env.CORS_ALLOWED_ORIGINS?.split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins?.length) {
    return configuredOrigins;
  }

  return process.env.NODE_ENV === "production"
    ? [process.env.CLIENT_URL || DEFAULT_PRODUCTION_CLIENT_URL]
    : DEFAULT_DEVELOPMENT_ORIGINS;
}
