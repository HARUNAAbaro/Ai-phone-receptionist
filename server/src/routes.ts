import { Router } from "express";
import twilio from "twilio";
import { z } from "zod";
import { prisma } from "./db.js";
import { validateTwilioWebhook, twilioClient } from "./twilio.js";

export const appRouter = Router();

appRouter.use((req, res, next) => {
  if (!req.path.startsWith("/api/")) return next();
  const key = req.header("x-admin-api-key");
  if (process.env.ADMIN_API_KEY && key !== process.env.ADMIN_API_KEY) return res.status(401).json({ error: "Unauthorized" });
  next();
});

appRouter.post("/twilio/voice/incoming", async (req, res) => {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.header("x-twilio-signature") ?? "";
  const publicUrl = `${process.env.PUBLIC_BASE_URL ?? ""}/twilio/voice/incoming`;
  if (token && process.env.PUBLIC_BASE_URL && !validateTwilioWebhook(token, signature, publicUrl, req.body)) return res.status(403).send("Invalid Twilio signature");

  const from = String(req.body.From ?? "");
  const callSid = String(req.body.CallSid ?? "");
  let customer = await prisma.customer.findUnique({ where: { phone: from } }).catch(() => null);
  const call = await prisma.call.upsert({ where: { twilioCallSid: callSid }, update: { status: "ringing", fromNumber: from }, create: { twilioCallSid: callSid, direction: "inbound", fromNumber: from, toNumber: String(req.body.To ?? ""), customerId: customer?.id } });
  const characterSlug = String(req.query.character ?? "mara-the-timekeeper");

  const base = (process.env.PUBLIC_BASE_URL ?? "").replace(/^http/, "ws");
  const host = base.replace(/^wss?:\/\//, "");
  const protocol = base.startsWith("https") || base.startsWith("wss") ? "wss" : "ws";
  const response = new twilio.twiml.VoiceResponse();
  response.connect().stream({
    url: `${protocol}://${host}/twilio/media`,
    statusCallback: `${process.env.PUBLIC_BASE_URL ?? ""}/twilio/voice/status`,
    customParameters: { characterSlug, callerPhone: from }
  } as any);
  res.type("text/xml").send(response.toString());
});

appRouter.post("/twilio/voice/status", async (req, res) => {
  const token = process.env.TWILIO_AUTH_TOKEN;
  const signature = req.header("x-twilio-signature") ?? "";
  const url = `${process.env.PUBLIC_BASE_URL ?? ""}/twilio/voice/status`;
  if (token && process.env.PUBLIC_BASE_URL && !validateTwilioWebhook(token, signature, url, req.body)) return res.status(403).send("Invalid Twilio signature");
  const callSid = String(req.body.CallSid ?? "");
  const status = String(req.body.CallStatus ?? "");
  const duration = req.body.CallDuration ? Number(req.body.CallDuration) : undefined;
  await prisma.call.updateMany({ where: { twilioCallSid: callSid }, data: { status: ["completed", "busy", "failed", "no-answer", "canceled"].includes(status) ? status : status, endedAt: ["completed", "busy", "failed", "no-answer", "canceled"].includes(status) ? new Date() : undefined, duration } });
  res.sendStatus(204);
});

appRouter.get("/api/health", (_req, res) => res.json({ ok: true, time: new Date().toISOString() }));

appRouter.get("/api/dashboard", async (_req, res) => {
  try {
    const [total, active, completed, missed, calls, appointments, requests] = await Promise.all([
      prisma.call.count(), prisma.call.count({ where: { status: { in: ["ringing", "in-progress", "answered"] } } }), prisma.call.count({ where: { status: "completed" } }), prisma.call.count({ where: { status: { in: ["missed", "busy", "no-answer", "failed"] } } }), prisma.call.findMany({ orderBy: { createdAt: "desc" }, take: 10, include: { customer: true } }), prisma.appointment.count(), prisma.serviceRequest.count({ where: { status: { not: "completed" } } })
    ]);
    res.json({ stats: { total, active, completed, missed, bookings: appointments, openRequests: requests }, recentCalls: calls });
  } catch {
    res.status(503).json({ error: "Database unavailable", stats: { total: 0, active: 0, completed: 0, missed: 0, bookings: 0, openRequests: 0 }, recentCalls: [] });
  }
});

appRouter.get("/api/calls", async (req, res) => {
  try {
    const take = Math.min(Number(req.query.limit) || 50, 200);
    res.json(await prisma.call.findMany({ take, orderBy: { createdAt: "desc" }, include: { customer: true, taskLogs: true } }));
  } catch {
    res.status(503).json({ error: "Database unavailable" });
  }
});

appRouter.get("/api/customers", async (_req, res) => res.json(await prisma.customer.findMany({ orderBy: { updatedAt: "desc" }, include: { appointments: true, calls: true } })));
appRouter.post("/api/customers", async (req, res) => {
  const a = z.object({ phone: z.string().min(3), name: z.string().optional(), email: z.string().email().optional(), notes: z.string().optional() }).parse(req.body);
  res.status(201).json(await prisma.customer.upsert({ where: { phone: a.phone }, update: a, create: a }));
});

appRouter.get("/api/services", async (_req, res) => res.json(await prisma.service.findMany({ orderBy: { name: "asc" }, include: { _count: { select: { appointments: true } } } })));
appRouter.post("/api/services", async (req, res) => {
  const a = z.object({ name: z.string().min(1), description: z.string().optional(), duration: z.number().int().positive(), department: z.string(), active: z.boolean().optional(), price: z.number().int().optional() }).parse(req.body);
  res.status(201).json(await prisma.service.create({ data: a }));
});
appRouter.patch("/api/services/:id", async (req, res) => res.json(await prisma.service.update({ where: { id: req.params.id }, data: req.body })));

appRouter.get("/api/appointments", async (_req, res) => res.json(await prisma.appointment.findMany({ orderBy: { startsAt: "asc" }, include: { customer: true, service: true } })));
appRouter.get("/api/requests", async (_req, res) => res.json(await prisma.serviceRequest.findMany({ orderBy: { createdAt: "desc" }, include: { customer: true } })));
appRouter.patch("/api/requests/:id", async (req, res) => {
  const a = z.object({ status: z.string().optional(), assignedTo: z.string().nullable().optional(), priority: z.string().optional() }).parse(req.body);
  res.json(await prisma.serviceRequest.update({ where: { id: req.params.id }, data: a }));
});

appRouter.get("/api/config", async (_req, res) => res.json(await prisma.agentConfig.findUnique({ where: { id: "default" } })));
appRouter.patch("/api/config", async (req, res) => {
  const a = z.object({ greeting: z.string().optional(), voice: z.string().optional(), transferNumber: z.string().nullable().optional(), instructions: z.string().nullable().optional(), smsEnabled: z.boolean().optional(), recordingEnabled: z.boolean().optional() }).parse(req.body);
  res.json(await prisma.agentConfig.update({ where: { id: "default" }, data: a }));
});

appRouter.get("/api/audit", async (_req, res) => res.json(await prisma.auditLog.findMany({ take: 100, orderBy: { createdAt: "desc" } })));

appRouter.get("/api/characters", async (_req, res) => {
  try {
    res.json(await prisma.character.findMany({ orderBy: { updatedAt: "desc" }, include: { _count: { select: { callers: true, memories: true, stories: true } } } }));
  } catch {
    res.status(503).json({ error: "Database unavailable" });
  }
});

appRouter.post("/api/characters", async (req, res) => {
  const a = z.object({
    name: z.string().min(1), slug: z.string().regex(/^[a-z0-9-]+$/),
    backstory: z.string(), traits: z.array(z.string()).default([]),
    speakingStyle: z.string(), emotionalBaseline: z.string().default("calm"),
    motivations: z.array(z.string()).default([]), strengths: z.array(z.string()).default([]),
    weaknesses: z.array(z.string()).default([]), knowledgeBounds: z.string(),
    expressions: z.array(z.string()).default([]), greeting: z.string(),
    voice: z.string().default("sage"), speakingSpeed: z.string().default("medium"),
    pitch: z.string().default("medium"), memoryEnabled: z.boolean().default(true),
    memoryRetentionDays: z.number().int().positive().nullable().optional(),
    maxMemories: z.number().int().positive().default(40),
    restrictions: z.string().nullable().optional(), active: z.boolean().default(true)
  }).parse(req.body);
  res.status(201).json(await prisma.character.create({ data: a }));
});

appRouter.patch("/api/characters/:id", async (req, res) => {
  res.json(await prisma.character.update({ where: { id: req.params.id }, data: req.body }));
});

appRouter.get("/api/characters/:id/memories", async (req, res) => {
  res.json(await prisma.characterMemory.findMany({ where: { characterId: req.params.id }, include: { caller: true }, orderBy: { createdAt: "desc" }, take: 200 }));
});

appRouter.get("/api/characters/:id/callers", async (req, res) => {
  res.json(await prisma.characterCaller.findMany({ where: { characterId: req.params.id }, include: { _count: { select: { memories: true } } }, orderBy: { updatedAt: "desc" } }));
});

appRouter.get("/api/stories", async (req, res) => {
  try {
    res.json(await prisma.story.findMany({ where: req.query.characterId ? { characterId: String(req.query.characterId) } : {}, include: { character: true, nodes: true, _count: { select: { progress: true } } }, orderBy: { updatedAt: "desc" } }));
  } catch {
    res.status(503).json({ error: "Database unavailable" });
  }
});

appRouter.post("/api/stories", async (req, res) => {
  const a = z.object({ characterId: z.string(), title: z.string(), premise: z.string(), recurringCharacters: z.array(z.string()).default([]), active: z.boolean().default(true) }).parse(req.body);
  res.status(201).json(await prisma.story.create({ data: a }));
});

appRouter.post("/api/stories/:id/nodes", async (req, res) => {
  const a = z.object({ key: z.string(), title: z.string(), narrative: z.string(), choices: z.array(z.object({ label: z.string(), nextNodeKey: z.string().optional() })).default([]), isEnding: z.boolean().default(false) }).parse(req.body);
  res.status(201).json(await prisma.storyNode.create({ data: { storyId: req.params.id, ...a } }));
});



appRouter.post("/api/calls/outbound", async (req, res) => {
  const a = z.object({ to: z.string().min(3) }).parse(req.body);
  if (!process.env.TWILIO_PHONE_NUMBER || !process.env.TWILIO_AUTH_TOKEN) return res.status(400).json({ error: "Twilio credentials are not configured" });
  const { twilioClient } = await import("./twilio.js");
  const call = await twilioClient().calls.create({ to: a.to, from: process.env.TWILIO_PHONE_NUMBER, url: `${process.env.PUBLIC_BASE_URL}/twilio/voice/incoming`, statusCallback: `${process.env.PUBLIC_BASE_URL}/twilio/voice/status`, statusCallbackEvent: ["initiated", "ringing", "answered", "completed"] });
  await prisma.call.create({ data: { twilioCallSid: call.sid, direction: "outbound", fromNumber: process.env.TWILIO_PHONE_NUMBER, toNumber: a.to, status: "ringing" } }).catch(() => undefined);
  res.status(201).json({ sid: call.sid, status: call.status });
});

appRouter.post("/twilio/voice/transfer", (_req, res) => {
  const response = new twilio.twiml.VoiceResponse();
  const number = process.env.HUMAN_OPERATOR_NUMBER;
  if (!number) { response.say("A human operator is currently unavailable. Please call back later."); }
  else { response.say("Please hold while I transfer you to a team member."); response.dial(number); }
  res.type("text/xml").send(response.toString());
});

appRouter.post("/api/calls/:id/transfer", async (req, res) => {
  const call = await prisma.call.findUnique({ where: { id: req.params.id } });
  if (!call) return res.status(404).json({ error: "Call not found" });
  if (!process.env.HUMAN_OPERATOR_NUMBER) return res.status(400).json({ error: "HUMAN_OPERATOR_NUMBER is not configured" });
  await twilioClient().calls(call.twilioCallSid).update({ url: `${process.env.PUBLIC_BASE_URL}/twilio/voice/transfer`, method: "POST" });
  await prisma.auditLog.create({ data: { actor: "admin", action: "transfer_call", entity: "call", entityId: call.id, data: { transferNumber: process.env.HUMAN_OPERATOR_NUMBER } } });
  res.json({ transferred: true });
});

