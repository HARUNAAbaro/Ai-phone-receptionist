import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.agentConfig.upsert({
    where: { id: "default" },
    update: {},
    create: {
      greeting: "Thank you for calling. This call may be monitored for service quality. How can I help you today?",
      voice: "alloy",
      smsEnabled: true
    }
  });

  const general = await prisma.service.upsert({
    where: { id: "general-consultation" },
    update: {},
    create: { id: "general-consultation", name: "General consultation", description: "General customer assistance", duration: 30, department: "General" }
  });

  const now = new Date();
  now.setMinutes(0, 0, 0);
  for (let day = 1; day <= 14; day++) {
    for (const hour of [9, 11, 14, 16]) {
      const startsAt = new Date(now);
      startsAt.setDate(now.getDate() + day);
      startsAt.setHours(hour);
      const endsAt = new Date(startsAt.getTime() + 30 * 60 * 1000);
      await prisma.scheduleSlot.upsert({
        where: { startsAt_serviceId: { startsAt, serviceId: general.id } },
        update: {},
        create: { startsAt, endsAt, capacity: 1, serviceId: general.id }
      });
    }
  }
}

main().finally(() => prisma.$disconnect());
