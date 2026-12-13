import type { LeaveCategory } from "./leave";

export type ImportRow = {
  kind: "use" | "occur";
  category: LeaveCategory;
  recordDate: string;
  days: number;
  reason: string;
  expireDate: null;
};
export type ImportResult = { rows: ImportRow[]; warnings: string[]; recognizedLines: number };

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
  let recognizedLines = 0;

  const lines = text.split(/\r?\n/);
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const cells = raw.split("\t").map((c) => c.replace(/[\u00a0"]/g, "").trim());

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

    const KNOWN = ["연차", "대체보상발생", "대체보상사용", "장기근속", "기타", "병가"];
    const norm = (v: string) => v.replace(/\s+/g, "");
    const m = cells[0].match(/^(\d{1,2})월$/);
    if (m) month = Number(m[1]);
    // 구분(라벨) 칸 위치: 월 칸 다음, 또는 월 칸이 비었으면 그 다음, 앞 탭이 사라졌다면 첫 칸
    const labelIdx = m ? 1 : KNOWN.includes(norm(cells[0])) && !KNOWN.includes(norm(cells[1] ?? "")) ? 0 : 1;
    const label = norm(cells[labelIdx] ?? "");
    const dayStart = labelIdx + 1;
    if (!month) continue;

    let spec: { kind: "use" | "occur"; category: LeaveCategory; reason: string } | null = null;
    if (label === "연차") spec = { kind: "use", category: mainCategory, reason: "" };
    else if (label === "대체보상발생") spec = { kind: "occur", category: "replace", reason: "" };
    else if (label === "대체보상사용") spec = { kind: "use", category: "replace", reason: "" };
    else if (label === "장기근속") spec = { kind: "use", category: "longterm", reason: "" };
    else if (label === "기타") spec = { kind: "use", category: "other", reason: "" };
    else if (label === "병가") spec = { kind: "use", category: "other", reason: "병가" };
    if (!spec) continue;
    recognizedLines++;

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
  if (!text.includes("\t")) warnings.push("탭(칸 구분)이 없습니다. 채팅창·메모장에서 복사하면 빈 칸이 사라져 날짜를 알 수 없어요. 엑셀에서 표를 직접 복사해 붙여넣어 주세요.");
  else if (recognizedLines === 0) warnings.push("연차·대체보상발생·대체보상사용·장기근속·기타·병가 줄을 찾지 못했습니다. '1월' 칸과 구분 칸이 표 맨 왼쪽부터 복사됐는지 확인해 주세요.");
  return { rows, warnings, recognizedLines };
}

/** 한 줄이 "2026년 11월 20일 5시간 5시간 연차 개인 사유" 같은 사용 목록 형식인지 */
export const looksLikeUseList = (text: string) => /^\s*\d{4}년\s*\d{1,2}월\s*\d{1,2}일/m.test(text);

const amountOf = (tok: string): number | null => {
  if (tok === "반차") return 0.5;
  let m = tok.match(/^(\d+(?:\.\d+)?)일$/);
  if (m) return Number(m[1]);
  m = tok.match(/^(\d+(?:\.\d+)?)시간$/);
  if (m) return Math.round((Number(m[1]) / 8) * 1000) / 1000; // 8시간 = 1일
  return null;
};

/**
 * 휴가 사용 목록("2026년 11월 20일  5시간  5시간  연차  개인 사유  🗑")을 사용 기록으로 바꾼다.
 * 구분: 연차 → 연차(월차), 🗓기타 → 기타휴가, 🔄대체·⏱보상 → 대체 및 보상휴가.
 * birthAsLongterm=true면 사유에 '출산'이 든 ⏱보상은 장기근속휴가로 넣는다.
 */
export function parseLeaveUseList(text: string, mainCategory: "annual" | "monthly", birthAsLongterm: boolean): ImportResult {
  const rows: ImportRow[] = [];
  const warnings: string[] = [];
  let recognizedLines = 0;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/[\u00a0\uD800-\uDFFF\u2300-\u23FF\uFE0F]/g, " ").trim(); // 이모지(🗑🗓⏱🔄)·nbsp 제거
    const m = line.match(/^(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일\s+(.+)$/);
    if (!m) continue;
    const toks = m[4].split(/\s+/).filter(Boolean);
    const amt = amountOf(toks[0]);
    if (amt == null) { warnings.push(`금액을 읽지 못해 건너뜀: ${line}`); continue; }
    let i = 1;
    while (i < toks.length && amountOf(toks[i]) != null) i++; // 같은 금액이 한 번 더 있는 칸
    const kindWord = toks[i] ?? "";
    const reason = toks.slice(i + 1).join(" ").replace(/^-$/, "").trim();
    let category: LeaveCategory | null = null;
    if (kindWord.includes("연차")) category = mainCategory;
    else if (kindWord.includes("기타")) category = "other";
    else if (kindWord.includes("대체")) category = "replace";
    else if (kindWord.includes("보상")) category = birthAsLongterm && reason.includes("출산") ? "longterm" : "replace";
    if (!category) { warnings.push(`구분(연차/기타/대체/보상)을 읽지 못해 건너뜀: ${line}`); continue; }
    const date = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
    if (new Date(+m[1], +m[2] - 1, +m[3]).getMonth() !== +m[2] - 1) { warnings.push(`없는 날짜: ${line}`); continue; }
    recognizedLines++;
    rows.push({ kind: "use", category, recordDate: date, days: amt, reason, expireDate: null });
  }
  if (!recognizedLines) warnings.push("'2026년 11월 20일 …' 형식의 줄을 찾지 못했습니다.");
  return { rows, warnings, recognizedLines };
}
