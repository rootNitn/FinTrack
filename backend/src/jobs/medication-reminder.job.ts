import { env } from "../config/env";
import { prisma } from "../config/prisma";
import { logger } from "../config/logger";
import { isNotificationEnabled } from "../utils/notification-preferences";
import { isDoseDue, zonedClock } from "./medication-schedule.util";

/**
 * Fires MEDICATION_REMINDER notifications for active medications whose scheduleTimes fall into the
 * current tick (evaluated in the business timezone). Dedup key: {medicationId, date, time} so a
 * re-run within the same tick doesn't double-notify.
 */
export async function runMedicationReminderCheck() {
  const now = new Date();
  const { date: todayStr, minutes: nowMinutes } = zonedClock(now, env.APP_TIMEZONE);
  // Courses are stored as calendar dates (midnight UTC); compare against today's date, not the
  // current instant, so a course is still active for the whole of its last day.
  const today = new Date(`${todayStr}T00:00:00.000Z`);

  const medications = await prisma.medication.findMany({
    where: {
      active: true,
      reminderEnabled: true,
      startDate: { lte: now },
      OR: [{ endDate: null }, { endDate: { gte: today } }],
    },
  });

  let created = 0;
  let failed = 0;
  for (const medication of medications) {
    try {
      const times = (medication.scheduleTimes as string[] | null) ?? [];
      const dueTime = times.find((t) => isDoseDue(t, nowMinutes));
      if (!dueTime) continue;

      if (!(await isNotificationEnabled(medication.userId, "medicationReminder"))) continue;

      const alreadyNotified = await prisma.notification.findFirst({
        where: {
          userId: medication.userId,
          type: "MEDICATION_REMINDER",
          AND: [
            { meta: { path: ["medicationId"], equals: medication.id } },
            { meta: { path: ["date"], equals: todayStr } },
            { meta: { path: ["time"], equals: dueTime } },
          ],
        },
      });
      if (alreadyNotified) continue;

      await prisma.notification.create({
        data: {
          userId: medication.userId,
          type: "MEDICATION_REMINDER",
          title: "Medication reminder",
          message: `Time to take ${medication.name}${medication.dosage ? ` (${medication.dosage})` : ""}.`,
          meta: { medicationId: medication.id, date: todayStr, time: dueTime },
        },
      });
      created += 1;
    } catch (err) {
      failed += 1;
      logger.error({ err, medicationId: medication.id }, "Medication reminder failed for one medication");
    }
  }

  logger.info({ created, failed }, "Medication reminder check completed");
  return { total: medications.length, failed };
}
