import { and, eq } from "drizzle-orm";
import { leaveEmployees, leaveRecords } from "../drizzle/schema";
import { getDb } from "./db";
import type { LeaveCategory, LeaveType } from "../shared/leave";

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

export async function deleteLeaveEmployee(userId: number, id: number) {
  const d = await db();
  await d.delete(leaveRecords).where(and(eq(leaveRecords.employeeId, id), eq(leaveRecords.userId, userId)));
  await d.delete(leaveEmployees).where(and(eq(leaveEmployees.id, id), eq(leaveEmployees.userId, userId)));
}

export async function listLeaveRecords(userId: number) {
  const d = await db();
  const rows = await d.select().from(leaveRecords).where(eq(leaveRecords.userId, userId)).orderBy(leaveRecords.recordDate, leaveRecords.id);
  return rows.map((r) => ({ ...r, days: Number(r.days) }));
}

export async function addLeaveRecords(
  userId: number,
  employeeId: number,
  rows: { kind: "use" | "occur"; category: LeaveCategory; recordDate: string; days: number; reason: string; expireDate: string | null }[],
) {
  if (!rows.length) return;
  const d = await db();
  await d.insert(leaveRecords).values(rows.map((r) => ({ ...r, userId, employeeId, days: String(r.days) })));
}

export async function deleteLeaveRecord(userId: number, id: number) {
  const d = await db();
  await d.delete(leaveRecords).where(and(eq(leaveRecords.id, id), eq(leaveRecords.userId, userId)));
}

/** 한 직원의 사용 기록만 모두 지운다(발생 기록은 그대로) */
export async function deleteLeaveUses(userId: number, employeeId: number) {
  const d = await db();
  await d.delete(leaveRecords).where(and(eq(leaveRecords.employeeId, employeeId), eq(leaveRecords.userId, userId), eq(leaveRecords.kind, "use")));
}
