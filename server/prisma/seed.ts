import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  PrismaClient,
  TicketPriority,
  TicketStatus,
} from "../src/generated/prisma/client.ts";

function getDatabaseUrl(): string {
  const connectionString = process.env.DATABASE_URL;

  if (!connectionString) {
    throw new Error("DATABASE_URL must be set before running the seed script.");
  }

  return connectionString;
}

const adapter = new PrismaPg({
  connectionString: getDatabaseUrl(),
});

const prisma = new PrismaClient({ adapter });

async function main(): Promise<void> {
  const passwordHash = await bcrypt.hash("TempPassword123!", 12);

  const user = await prisma.user.upsert({
    where: { email: "owner@example.com" },
    update: {
      name: "Primary Owner",
      passwordHash,
    },
    create: {
      email: "owner@example.com",
      name: "Primary Owner",
      passwordHash,
    },
  });

  const project = await prisma.project.upsert({
    where: {
      ownerId_name: {
        ownerId: user.id,
        name: "Support Platform",
      },
    },
    update: {
      description: "Initial seeded project",
    },
    create: {
      name: "Support Platform",
      description: "Initial seeded project",
      ownerId: user.id,
    },
  });

  const existingTicket = await prisma.ticket.findFirst({
    where: {
      projectId: project.id,
      title: "Initial triage setup",
    },
  });

  if (!existingTicket) {
    await prisma.ticket.create({
      data: {
        ticketNumber: 1,
        title: "Initial triage setup",
        description:
          "Verify the first seeded ticket exists for local development.",
        status: TicketStatus.TODO,
        priority: TicketPriority.MEDIUM,
        projectId: project.id,
        assigneeId: user.id,
      },
    });
  }
}

main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (error: unknown) => {
    console.error(error);
    await prisma.$disconnect();
    process.exit(1);
  });
