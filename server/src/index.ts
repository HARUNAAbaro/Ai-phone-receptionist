import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import http from "node:http";
import path from "node:path";
import fs from "node:fs";
import { appRouter } from "./routes.js";
import { attachMediaServer } from "./media.js";

const app = express();
app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors({ origin: process.env.PUBLIC_BASE_URL ? [process.env.PUBLIC_BASE_URL] : true }));
app.use(express.urlencoded({ extended: false }));
app.use(express.json({ limit: "1mb" }));
app.use(appRouter);

const clientDist = path.resolve(process.cwd(), "../client/dist");
if (fs.existsSync(clientDist)) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => res.sendFile(path.join(clientDist, "index.html")));
}

const server = http.createServer(app);
attachMediaServer(server);
const port = Number(process.env.PORT ?? 3001);
server.listen(port, () => console.log(`AI receptionist listening on http://localhost:${port}`));
