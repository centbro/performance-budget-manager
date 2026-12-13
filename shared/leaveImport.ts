import type { LeaveCategory } from "./leave";

export type ImportRow = {
  kind: "use" | "occur";
  category: LeaveCategory;
  recordDate: string;
  days: number;
  reason: string;
  expireDate: null;
};
export type ImportResult = { rows: ImportRow[]; warnings: string[] };

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * 월별 일자 표(엑셀에서 복사한 탭 구분 텍스트)를 휴가 기록으로 바꾼다.
 * 한 줄 = [월(첫 줄만)] [구분] [1일 … 31일] [합계]
 * 구분: 연차 / 대체보상발생 / 대체보상사용 / 장기근속 / 기타 / 병가
 * 아래 줄 형식도 읽는다.
 *   "대체휴무  08.15 광복절 대체휴무발생" → 그 날 발생 기록의 사유
 *   "배우자출산휴가  11.08~11.13(5일)"      → 기타휴가 사용 5일
 */
export function parseLeaveGrid(text: string, year: number, mainCategory: "annual" | "monthly"): ImportResult {
  const rows: ImportRow[] = [];
  const warnings: string[] = [];
  const reasonByDate = new Map<string, string>();
  let month = 0;

  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const cells = raw.split("\t").map((c) => c.trim());

    // 대체휴무 발생 설명 줄: "대체휴무 08.15 광복절 대체휴무발생"
    const sub = raw.trim().match(/^대체휴무\s+(\d{1,2})\.(\d{1,2})\s+(.+)$/);
    if (sub) {
      reasonByDate.set(`${year}-${pad(+sub[1])}-${pad(+sub[2])}`, sub[3].replace(/발생$/, "").trim());
      continue;
    }
    // 배우자출산휴가 11.08~11.13(5일)
    const spouse = raw.trim().match(/^(배우자\s*출산휴가)\s+(\d{1,2})\.(\d{1,2})\s*~\s*(\d{1,2})\.(\d{1,2})\s*\((\d+(?:\.\d+)?)일\)/);
    if (spouse) {
      rows.push({ kind: "use", category: "other", recordDate: `${year}-${pad(+spouse[2])}-${pad(+spouse[3])}`, days: Number(spouse[6]), reason: `배우자출산휴가 (${spouse[2]}.${spouse[3]}~${spouse[4]}.${spouse[5]})`, expireDate: null });
      continue;
    }

    const m = cells[0].match(/^(\d{1,2})월$/);
    if (m) month = Number(m[1]);
    const label = (m ? cells[1] : cells[1] || cells[0]).replace(/\s+/g, "");
    const dayStart = m || cells[1] ? 2 : 1;
    if (!month) continue;

    let spec: { kind: "use" | "occur"; category: LeaveCategory; reason: string } | null = null;
    if (label === "연차") spec = { kind: "use", category: mainCategory, reason: "" };
    else if (label === "대체보상발생") spec = { kind: "occur", category: "replace", reason: "" };
    else if (label === "대체보상사용") spec = { kind: "use", category: "replace", reason: "" };
    else if (label === "장기근속") spec = { kind: "use", category: "longterm", reason: "" };
    else if (label === "기타") spec = { kind: "use", category: "other", reason: "" };
    else if (label === "병가") spec = { kind: "use", category: "other", reason: "병가" };
    if (!spec) continue;

    let sum = 0;
    for (let d = 1; d <= 31; d++) {
      const v = cells[dayStart + d - 1];
      if (!v) continue;
      const n = Number(v);
      if (!Number.isFinite(n) || n <= 0) continue;
      const date = `${year}-${pad(month)}-${pad(d)}`;
      const test = new Date(year, month - 1, d);
      if (test.getMonth() !== month - 1) {
        warnings.push(`${month}월 ${d}일은 없는 날짜라 건너뜀 (${label})`);
        continue;
      }
      sum += n;
      rows.push({ kind: spec.kind, category: spec.category, recordDate: date, days: n, reason: spec.reason, expireDate: null });
    }
    const total = Number(cells[dayStart + 31]);
    if (Number.isFinite(total) && cells[dayStart + 31] !== "" && Math.abs(total - sum) > 0.0005) {
      warnings.push(`${month}월 ${label}: 일별 합 ${sum} ≠ 표의 합계 ${total} — 칸이 어긋났는지 확인하세요`);
    }
  }
  for (const r of rows) {
    if (r.kind === "occur" && r.category === "replace") {
      const why = reasonByDate.get(r.recordDate);
      if (why) r.reason = why;
    }
  }
  return { rows, warnings };
}
