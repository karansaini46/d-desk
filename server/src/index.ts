import { createServer } from "node:http";
import app from "./app.ts";
import prisma from "./lib/prisma.ts";
import { createSocketServer } from "./socket.ts";

const port = Number(process.env.PORT) || 3002;

const httpServer = createServer(app);

app.locals.socketServer = createSocketServer(httpServer, prisma);

httpServer.listen(port, () => {
  console.log(`server listening on http://localhost:${port}`);
});
