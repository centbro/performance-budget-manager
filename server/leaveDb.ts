import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { leaveEmployees, leaveRecords, schedules } from "../drizzle/schema";
import { createSchedule, getDb } from "./db";
import { LEAVE_SCHEDULE_FROM, leaveScheduleTitle, type LeaveCategory, type LeaveType } from "../shared/leave";

async function db() {
  const d = await getDb();
  if (!d) throw new Error("DB not available");
  return d;
}

export async function listLeaveEmployees(userId: number) {
  const d = await db();
  return d.select().from(leaveEmployees).where(eq(leaveEmployees.userId, userId)).orderBy(leaveEmployees.id);
}

export async function getLeaveEmployee(userId: number, id: number) {
  const d = await db();
  const [r] = await d.select().from(leaveEmployees).where(and(eq(leaveEmployees.id, id), eq(leaveEmployees.userId, userId)));
  return r ?? null;
}

export async function addLeaveEmployee(userId: number, data: { name: string; joinDate: string; contractEnd: string | null; leaveType: LeaveType }) {
  const d = await db();
  const [r] = await d.insert(leaveEmployees).values({ userId, ...data });
  return Number((r as { insertId: number }).insertId);
}

export async function updateLeaveEmployee(userId: number, id: number, data: Partial<{ name: string; joinDate: string; contractEnd: string | null; leaveType: LeaveType }>) {
  const d = await db();
  await d.update(leaveEmployees).set(data).where(and(eq(leaveEmployees.id, id), eq(leaveEmployees.userId, userId)));
}

/** 휴가 기록에 연결된 스케줄(개인 일정)을 지운다 */
async function removeLinkedSchedules(userId: number, where: ReturnType<typeof and>) {
  const d = await db();
  const rows = await d.select({ scheduleId: leaveRecords.scheduleId }).from(leaveRecords).where(and(where, isNotNull(leaveRecords.scheduleId)));
  const ids = rows.map((r) => r.scheduleId!).filter(Boolean);
  if (ids.length) await d.delete(schedules).where(and(inArray(schedules.id, ids), eq(schedules.userId, userId)));
}

export async function deleteLeaveEmployee(userId: number, id: number) {
  const d = await db();
  await removeLinkedSchedules(userId, and(eq(leaveRecords.employeeId, id), eq(leaveRecords.userId, userId)));
  await d.delete(leaveRecords).where(and(eq(leaveRecords.employeeId, id), eq(leaveRecords.userId, userId)));
  await d.delete(leaveEmployees).where(and(eq(leaveEmployees.id, id), eq(leaveEmployees.userId, userId)));
}

export async function listLeaveRecords(userId: number) {
  const d = await db();
  const rows = await d.select().from(leaveRecords).where(eq(leaveRecords.userId, userId)).orderBy(leaveRecords.recordDate, leaveRecords.id);
  return rows.map((r) => ({ ...r, days: snapEighth(Number(r.days)) }));
}

/** 1시간=0.125일. 예전에 소수 둘째 자리로 반올림돼 저장된 값(0.13·0.38·0.63·0.88)은 가장 가까운 1/8로 복원한다. */
export function snapEighth(n: number): number {
  const e = Math.round(n * 8) / 8;
  return Math.abs(n - e) <= 0.0051 ? e : n;
}

export async function addLeaveRecords(
  userId: number,
  employee: { id: number; name: string },
  rows: { kind: "use" | "occur"; category: LeaveCategory; recordDate: string; endDate?: string; days: number; reason: string; expireDate: string | null }[],
) {
  if (!rows.length) return;
  const d = await db();
  const values: (typeof leaveRecords.$inferInsert)[] = [];
  for (const r of rows) {
    let scheduleId: number | null = null;
    // 2027년부터의 휴가 사용은 스케줄 관리(개인 일정)에도 올린다
    if (r.kind === "use" && r.recordDate >= LEAVE_SCHEDULE_FROM) {
      const res = (await createSchedule({
        projectId: 0,
        userId,
        title: leaveScheduleTitle(employee.name, r.category, r.days, r.reason),
        description: r.reason || undefined,
        startDate: r.recordDate,
        endDate: r.endDate && r.endDate >= r.recordDate ? r.endDate : r.recordDate,
        color: "pink",
      })) as unknown as [{ insertId: number }];
      scheduleId = Number(res[0].insertId);
    }
    const { endDate: _e, ...rest } = r;
    values.push({ ...rest, userId, employeeId: employee.id, days: String(r.days), scheduleId });
  }
  await d.insert(leaveRecords).values(values);
}

export async function deleteLeaveRecord(userId: number, id: number) {
  const d = await db();
  await removeLinkedSchedules(userId, and(eq(leaveRecords.id, id), eq(leaveRecords.userId, userId)));
  await d.delete(leaveRecords).where(and(eq(leaveRecords.id, id), eq(leaveRecords.userId, userId)));
}

/** 한 직원의 사용 기록만 모두 지운다(발생 기록은 그대로) */
export async function deleteLeaveUses(userId: number, employeeId: number) {
  const d = await db();
  await removeLinkedSchedules(userId, and(eq(leaveRecords.employeeId, employeeId), eq(leaveRecords.userId, userId), eq(leaveRecords.kind, "use")));
  await d.delete(leaveRecords).where(and(eq(leaveRecords.employeeId, employeeId), eq(leaveRecords.userId, userId), eq(leaveRecords.kind, "use")));
}
