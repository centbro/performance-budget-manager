import { eq } from "drizzle-orm";
import { cardNewsCenters } from "../drizzle/schema";
import { getDb } from "./db";
import { parseCenterJson, sanitizeCenter, type CardCenter } from "./cardNews";

/** 이 사용자가 저장한 카드뉴스 센터 정보(로고 포함). 없으면 null. */
export async function getCardCenter(userId: number): Promise<CardCenter | null> {
  const db = await getDb();
  if (!db) return null;
  const r = await db.select().from(cardNewsCenters).where(eq(cardNewsCenters.userId, userId)).limit(1);
  return r[0] ? parseCenterJson(r[0].centerJson) : null;
}

export async function saveCardCenter(userId: number, input: unknown): Promise<CardCenter> {
  const db = await getDb();
  if (!db) throw new Error("DB not available");
  const c = sanitizeCenter(input);
  const centerJson = JSON.stringify(c);
  await db.insert(cardNewsCenters).values({ userId, centerJson }).onDuplicateKeyUpdate({ set: { centerJson } });
  return c;
}
