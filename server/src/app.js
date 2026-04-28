import express from "express";

const app = express();

export function getHealth(_req, res) {
  res.json({ status: "ok" });
}

app.get("/health", getHealth);

export default app;
