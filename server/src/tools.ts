import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "./db.js";
import { twilioClient } from "./twilio.js";

export const toolDefinitions = [
  { type: "function", name: "get_availability", description: "Search real database availability.", parameters: { type: "object", properties: { serviceId: { type: "string" }, dateFrom: { type: "string" }, dateTo: { type: "string" } }, required: ["dateFrom", "dateTo"], additionalProperties: false } },
  { type: "function", name: "find_or_create_customer", description: "Find or create a caller record.", parameters: { type: "object", properties: { phone: { type: "string" }, name: { type: "string" }, email: { type: "string" }, notes: { type: "string" } }, required: ["phone"], additionalProperties: false } },
  { type: "function", name: "create_booking", description: "Create a booking after caller confirmation.", parameters: { type: "object", properties: { phone: { type: "string" }, name: { type: "string" }, serviceId: { type: "string" }, slotId: { type: "string" }, notes: { type: "string" }, idempotencyKey: { type: "string" } }, required: ["phone", "serviceId", "slotId"], additionalProperties: false } },
  { type: "function", name: "reschedule_appointment", description: "Move an appointment to a confirmed slot.", parameters: { type: "object", properties: { appointmentId: { type: "string" }, slotId: { type: "string" } }, required: ["appointmentId", "slotId"], additionalProperties: false } },
  { type: "function", name: "cancel_appointment", description: "Cancel an appointment after caller confirmation.", parameters: { type: "object", properties: { appointmentId: { type: "string" } }, required: ["appointmentId"], additionalProperties: false } },
  { type: "function", name: "create_service_request", description: "Create a real dispatch or service request.", parameters: { type: "object", properties: { phone: { type: "string" }, department: { type: "string" }, title: { type: "string" }, description: { type: "string" }, priority: { type: "string", enum: ["low", "normal", "high", "urgent"] } }, required: ["department", "title", "description"], additionalProperties: false } },
  { type: "function", name: "transfer_call", description: "Transfer an unresolved or urgent call to a human operator after confirmation.", parameters: { type: "object", properties: { reason: { type: "string" } }, required: ["reason"], additionalProperties: false } },
  { type: "function", name: "send_sms", description: "Send an SMS confirmation.", parameters: { type: "object", properties: { to: { type: "string" }, message: { type: "string" } }, required: ["to", "message"], additionalProperties: false } }
];

export async function executeTool(name: string, rawArgs: unknown, callId?: string, twilioCallSid?: string) {
  try {
    switch (name) {
      case "get_availability": {
        const a = z.object({ serviceId: z.string().optional(), dateFrom: z.string(), dateTo: z.string() }).parse(rawArgs);
        const from = new Date(a.dateFrom), to = new Date(a.dateTo);
        if (isNaN(from.getTime()) || isNaN(to.getTime()) || to < from) throw new Error("Invalid date range");
        const slots = await prisma.scheduleSlot.findMany({ where: { active: true, startsAt: { gte: from, lte: to }, ...(a.serviceId ? { serviceId: a.serviceId } : {}) }, include: { appointments: { where: { status: "confirmed" } }, service: true }, orderBy: { startsAt: "asc" } });
        return { available: slots.filter(s => s.appointments.length < s.capacity).map(s => ({ id: s.id, startsAt: s.startsAt, endsAt: s.endsAt, serviceId: s.serviceId, serviceName: s.service?.name })) };
      }
      case "find_or_create_customer": {
        const a = z.object({ phone: z.string(), name: z.string().optional(), email: z.string().email().optional(), notes: z.string().optional() }).parse(rawArgs);
        const customer = await prisma.customer.upsert({ where: { phone: a.phone }, update: { name: a.name ?? undefined, email: a.email ?? undefined, notes: a.notes ?? undefined }, create: a });
        return { customerId: customer.id, name: customer.name, phone: customer.phone };
      }
      case "create_booking": {
        const a = z.object({ phone: z.string(), name: z.string().optional(), serviceId: z.string(), slotId: z.string(), notes: z.string().optional(), idempotencyKey: z.string().optional() }).parse(rawArgs);
        const key = a.idempotencyKey ?? crypto.createHash("sha256").update(`${a.phone}:${a.slotId}:${a.serviceId}`).digest("hex");
        return prisma.$transaction(async tx => {
          const existing = await tx.appointment.findUnique({ where: { idempotencyKey: key } });
          if (existing) return { duplicate: true, appointment: existing };
          const slot = await tx.scheduleSlot.findUnique({ where: { id: a.slotId }, include: { appointments: { where: { status: "confirmed" } } } });
          if (!slot || !slot.active) throw new Error("The selected slot is no longer available");
          if (slot.appointments.length >= slot.capacity) throw new Error("The selected slot is full");
          const customer = await tx.customer.upsert({ where: { phone: a.phone }, update: { name: a.name ?? undefined }, create: { phone: a.phone, name: a.name } });
          const appointment = await tx.appointment.create({ data: { customerId: customer.id, serviceId: a.serviceId, slotId: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt, notes: a.notes, idempotencyKey: key }, include: { service: true, customer: true } });
          await tx.auditLog.create({ data: { actor: "ai-agent", action: "create_booking", entity: "appointment", entityId: appointment.id, data: JSON.parse(JSON.stringify(appointment)) } });
          return { duplicate: false, appointment };
        });
      }
      case "reschedule_appointment": {
        const a = z.object({ appointmentId: z.string(), slotId: z.string() }).parse(rawArgs);
        return prisma.$transaction(async tx => {
          const slot = await tx.scheduleSlot.findUnique({ where: { id: a.slotId }, include: { appointments: { where: { status: "confirmed" } } } });
          if (!slot || !slot.active || slot.appointments.length >= slot.capacity) throw new Error("The selected slot is unavailable");
          const appointment = await tx.appointment.update({ where: { id: a.appointmentId }, data: { slotId: slot.id, startsAt: slot.startsAt, endsAt: slot.endsAt, status: "confirmed" }, include: { customer: true, service: true } });
          await tx.auditLog.create({ data: { actor: "ai-agent", action: "reschedule_appointment", entity: "appointment", entityId: appointment.id, data: JSON.parse(JSON.stringify(appointment)) } });
          return { appointment };
        });
      }
      case "cancel_appointment": {
        const a = z.object({ appointmentId: z.string() }).parse(rawArgs);
        const appointment = await prisma.appointment.update({ where: { id: a.appointmentId }, data: { status: "cancelled" }, include: { customer: true, service: true } });
        await prisma.auditLog.create({ data: { actor: "ai-agent", action: "cancel_appointment", entity: "appointment", entityId: appointment.id, data: JSON.parse(JSON.stringify(appointment)) } });
        return { appointment };
      }
      case "create_service_request": {
        const a = z.object({ phone: z.string().optional(), department: z.string(), title: z.string(), description: z.string(), priority: z.enum(["low", "normal", "high", "urgent"]).default("normal") }).parse(rawArgs);
        const key = crypto.createHash("sha256").update(`${a.phone ?? ""}:${a.department}:${a.title}:${a.description}`).digest("hex");
        const existing = await prisma.serviceRequest.findUnique({ where: { idempotencyKey: key } });
        if (existing) return { duplicate: true, request: existing };
        let customerId: string | undefined;
        if (a.phone) { const customer = await prisma.customer.upsert({ where: { phone: a.phone }, update: {}, create: { phone: a.phone } }); customerId = customer.id; }
        const request = await prisma.serviceRequest.create({ data: { customerId, callerPhone: a.phone, department: a.department, title: a.title, description: a.description, priority: a.priority, idempotencyKey: key } });
        await prisma.auditLog.create({ data: { actor: "ai-agent", action: "create_service_request", entity: "service_request", entityId: request.id, data: JSON.parse(JSON.stringify(request)) } });
        return { duplicate: false, request };
      }
      case "transfer_call": {
        const a = z.object({ reason: z.string() }).parse(rawArgs);
        if (!twilioCallSid || !process.env.HUMAN_OPERATOR_NUMBER) throw new Error("Human transfer is not configured");
        await twilioClient().calls(twilioCallSid).update({ url: `${process.env.PUBLIC_BASE_URL}/twilio/voice/transfer`, method: "POST" });
        await prisma.auditLog.create({ data: { actor: "ai-agent", action: "transfer_call", entity: "call", entityId: twilioCallSid, data: { reason: a.reason, transferNumber: process.env.HUMAN_OPERATOR_NUMBER } } });
        return { transferred: true, humanNumberConfigured: true };
      }
      case "send_sms": {
        const a = z.object({ to: z.string(), message: z.string() }).parse(rawArgs);
        const config = await prisma.agentConfig.findUnique({ where: { id: "default" } });
        if (!config?.smsEnabled) return { sent: false, reason: "SMS is disabled in agent settings" };
        if (!process.env.TWILIO_PHONE_NUMBER) throw new Error("TWILIO_PHONE_NUMBER is not configured");
        const message = await twilioClient().messages.create({ from: process.env.TWILIO_PHONE_NUMBER, to: a.to, body: a.message });
        await prisma.auditLog.create({ data: { actor: "ai-agent", action: "send_sms", entity: "sms", entityId: message.sid, data: { to: a.to } } });
        return { sent: true, sid: message.sid };
      }
      default: throw new Error(`Unknown tool: ${name}`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Tool execution failed";
    if (callId) await prisma.taskLog.create({ data: { callId, toolName: name, input: rawArgs as object, success: false, error: message } }).catch(() => undefined);
    throw error;
  }
}



