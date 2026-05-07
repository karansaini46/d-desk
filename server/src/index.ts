import { createServer } from "node:http";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import app from "./app.ts";
import prisma from "./lib/prisma.ts";
import { createSocketServer } from "./socket.ts";

const port = Number(process.env.PORT) || 3002;

function ensureDatabaseMigrations(): void {
  const schemaPath = fileURLToPath(
    new URL("../prisma/schema.prisma", import.meta.url)
  );

  execFileSync(
    "pnpm",
    ["exec", "prisma", "migrate", "deploy", "--schema", schemaPath],
    {
      stdio: "inherit",
    }
  );
}

ensureDatabaseMigrations();

const httpServer = createServer(app);

app.locals.socketServer = createSocketServer(httpServer, prisma);

httpServer.listen(port, () => {
  console.log(`server listening on http://localhost:${port}`);
});
