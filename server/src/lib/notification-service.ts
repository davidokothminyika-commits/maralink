import type { PrismaClient } from '@prisma/client';

export type NotificationChannelType = 'IN_APP' | 'SMS';

export async function createNotification(
  prisma: PrismaClient,
  input: {
    userId?: string | null;
    bookingId?: string | null;
    type: string;
    channel: NotificationChannelType;
    recipient: string;
    subject?: string;
    body: string;
  },
): Promise<{ id: string }> {
  const notification = await prisma.notification.create({
    data: {
      userId: input.userId ?? undefined,
      bookingId: input.bookingId ?? undefined,
      type: input.type,
      channel: input.channel,
      recipient: input.recipient,
      subject: input.subject,
      body: input.body,
      status: 'PENDING',
    },
  });

  // Mock delivery: record a single successful attempt. Real providers plug in here.
  await prisma.notificationDelivery.create({
    data: {
      notificationId: notification.id,
      attempt: 1,
      providerRef: `mock-${Date.now()}`,
      status: 'SENT',
    },
  });
  await prisma.notification.update({
    where: { id: notification.id },
    data: { status: 'SENT' },
  });

  return { id: notification.id };
}
