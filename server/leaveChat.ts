import { extractJson } from "./docTemplate";
import { normalizeDate } from "./caseRecord";
import { buildCalendarRef } from "./scheduleParse";

const WD = ["일", "월", "화", "수", "목", "금", "토"];
export type LeaveChatItem = {
  kind: "use" | "occur";
  category: "main" | "replace" | "longterm" | "other";
  startDate: string;
  endDate: string;
  days: number | null; // null이면 기간의 근무일 수로 계산
  reason: string;
  expireDate: string | null;
};

export function buildLeaveChatPrompt(text: string, today: string, empName: string) {
  const base = new Date(`${today}T00:00:00Z`);
  const system = `당신은 직원 휴가 기록 비서입니다. 담당자가 편하게 쓴 말에서 "${empName}"의 휴가 사용·발생 기록을 모두 찾아 구조화합니다.

[오늘] ${today}(${WD[base.getUTCDay()]}요일)
[달력] ${buildCalendarRef(today, 60)}

[분류]
- kind: 썼다/사용/쉬었다/갈 예정 = "use", 생겼다/발생/부여/받았다 = "occur"
- category: 연차·월차 = "main", 대체휴무·대휴·보상휴가 = "replace", 장기근속휴가 = "longterm", 출산·병가·경조사·육아·그 밖의 휴가 = "other"
- startDate/endDate: YYYY-MM-DD. 하루면 같게. 연도가 없으면 오늘이 속한 해로 봅니다(발생·사용이 과거 날짜여도 그대로). 날짜를 알 수 없으면 만들지 않습니다.
- days: 일수(숫자). 1시간 = 0.125일(8시간 = 1일), 반차 = 0.5. 기간만 주어지고 일수가 없으면 null(공휴일·쉬는 날을 빼고 시스템이 계산). 발생은 일수가 꼭 필요합니다.
- reason: 사유(예: 출산휴가, 병가, 개인 사유). 없으면 빈 문자열.
- expireDate: 사용 기한을 말한 경우에만 YYYY-MM-DD, 아니면 null. "5년 이내"처럼 기간만 말하면 발생일로부터 그 기간 뒤 하루 전 날짜.

JSON 객체 하나만 출력(코드블록 금지): {"items":[{"kind":"use","category":"main","startDate":"","endDate":"","days":null,"reason":"","expireDate":null}]}`;
  return { system, user: text };
}

export function parseLeaveChatItems(raw: string): LeaveChatItem[] {
  const o = extractJson(raw);
  const arr: any[] = Array.isArray(o?.items) ? o.items : [];
  const out: LeaveChatItem[] = [];
  for (const it of arr.slice(0, 60)) {
    const kind = it?.kind === "occur" ? "occur" : it?.kind === "use" ? "use" : null;
    const category = ["main", "replace", "longterm", "other"].includes(it?.category) ? it.category : null;
    const start = normalizeDate(it?.startDate);
    if (!kind || !category || !start) continue;
    let end = normalizeDate(it?.endDate, start);
    if (end < start) end = start;
    let days: number | null = typeof it?.days === "number" && it.days > 0 && it.days <= 366 ? Math.round(it.days * 1000) / 1000 : null;
    if (kind === "occur") {
      if (days === null) continue;
      end = start;
    }
    out.push({
      kind, category, startDate: start, endDate: end, days,
      reason: typeof it?.reason === "string" ? it.reason.trim().slice(0, 100) : "",
      expireDate: normalizeDate(it?.expireDate) || null,
    });
  }
  return out;
}
