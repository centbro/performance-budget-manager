/**
 * 연차·월차·대체휴무·보상휴가 계산 (순수 함수).
 * - 월차: 매월 1일 +1일(주24h는 0.6, 주32h는 0.8). 1일 월차는 해마다 11일에 맞춘다(12월 정산).
 * - 연차(근로기준법 제60조): 입사 첫 해는 (12 - 입사월 + 1)일, 이후 매년 1월 1일 15일 + 2년마다 1일 가산(최대 25일).
 *   발생분은 해당 연도 12월 31일에 소멸. 사용은 오래된(먼저 소멸하는) 발생분부터 차감.
 * - 대체휴무·보상휴가: 발생 내역을 직접 기록하고, 사용분을 발생 순서대로 차감. 만료일이 있으면 지난 뒤에는 잔여에서 뺀다.
 */
export type LeaveType = "monthly" | "monthly-part" | "monthly-part32" | "annual";
export type LeaveCategory = "monthly" | "annual" | "replace" | "comp" | "longterm" | "other";

export const LEAVE_TYPE_LABEL: Record<LeaveType, string> = {
  monthly: "월차",
  "monthly-part": "월차 (주 24시간)",
  "monthly-part32": "월차 (주 32시간)",
  annual: "연차 (근로기준법)",
};
export const CATEGORY_LABEL: Record<LeaveCategory, string> = {
  monthly: "연차휴가(월차)",
  annual: "연차휴가",
  replace: "대체 및 보상휴가",
  comp: "대체 및 보상휴가",
  longterm: "장기근속휴가",
  other: "기타휴가",
};

export type LeaveEmployeeLike = { joinDate: string; contractEnd: string | null; leaveType: LeaveType };
export type LeaveRecordLike = {
  id: number;
  kind: "use" | "occur";
  category: LeaveCategory;
  recordDate: string; // YYYY-MM-DD (사용일 또는 발생일)
  days: number;
  reason?: string;
  expireDate?: string | null;
  employeeId?: number;
};

export type LeaveEvent = {
  date: string;
  type: "earn" | "use" | "expire";
  label: string;
  amount: number; // earn +, use -, expire -
  balance: number;
  recordId?: number;
  expireDate?: string; // 소멸 이벤트: 원래 만료일
};

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const pad = (n: number) => String(n).padStart(2, "0");
const ds = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const parts = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return { y, m, d };
};

type Earn = { date: string; amount: number; expireDate: string | null; label: string };

/** 월차 적립 내역 (계약 만료일이 없으면 만료 없이 `untilYear`까지) */
export function monthlyEarns(emp: LeaveEmployeeLike, untilDate: string): Earn[] {
  if (emp.leaveType === "annual") return [];
  const join = parts(emp.joinDate);
  const end = emp.contractEnd && emp.contractEnd < untilDate ? emp.contractEnd : untilDate;
  const per = emp.leaveType === "monthly-part" ? 0.6 : emp.leaveType === "monthly-part32" ? 0.8 : 1;
  const out: Earn[] = [];
  const endY = parts(end).y;
  for (let y = join.y; y <= endY; y++) {
    if (per !== 1) {
      for (let m = 1; m <= 12; m++) {
        const d = ds(y, m, 1);
        if (d > emp.joinDate && d <= end) out.push({ date: d, amount: per, expireDate: null, label: `월차 적립 (+${per}일)` });
      }
      continue;
    }
    let got = 0;
    for (let m = 1; m <= 11; m++) {
      const d = ds(y, m, 1);
      if (d > emp.joinDate && d <= end) {
        out.push({ date: d, amount: 1, expireDate: null, label: "월차 적립 (+1일)" });
        got += 1;
      }
    }
    const dec = ds(y, 12, 1);
    if (dec > emp.joinDate && dec <= end) {
      const add = Math.max(1, 11 - got);
      out.push({
        date: dec,
        amount: add,
        expireDate: null,
        label: add > 1 ? `12월 정산 (+${add}일 → 연간 합계 11일)` : "월차 적립 (+1일)",
      });
    }
  }
  return out;
}

/** 근속연수(해 단위)에 따른 연차 일수 */
export function annualDaysForTenure(tenure: number): number {
  if (tenure < 1) return 15;
  const extra = tenure >= 3 ? Math.floor((tenure - 1) / 2) : 0;
  return Math.min(15 + extra, 25);
}

/** 연차 발생 내역 (입사 첫 해 비례, 이후 매년 1월 1일) */
export function annualEarns(emp: LeaveEmployeeLike, untilDate: string): Earn[] {
  const join = parts(emp.joinDate);
  const out: Earn[] = [];
  const limitYear = parts(untilDate).y;
  for (let y = join.y; y <= Math.min(limitYear, join.y + 40); y++) {
    if (emp.contractEnd && ds(y, 1, 1) > emp.contractEnd) break;
    let date: string;
    let days: number;
    let label: string;
    if (y === join.y) {
      date = join.m === 1 ? emp.joinDate : ds(y, 1, 1);
      if (date < emp.joinDate) date = emp.joinDate;
      days = Math.max(1, 12 - join.m + 1);
      label = `입사 첫 해 연차 (+${days}일)`;
    } else {
      const tenure = y - join.y;
      date = ds(y, 1, 1);
      days = annualDaysForTenure(tenure);
      label = `${tenure}년 근속 연차 (+${days}일)`;
    }
    if (date > untilDate) break;
    out.push({ date, amount: days, expireDate: ds(y, 12, 31), label });
  }
  return out;
}

type Pool = { date: string; total: number; used: number; expireDate: string | null; label: string };

/**
 * 사용분을 먼저 발생한 순서대로 차감. 사용일에 이미 소멸했거나 아직 발생 전인 발생분은 건너뛴다.
 * lenient=true면, 그래도 모자란 사용분은 "발생일이 사용일보다 늦은" 발생분에서 한 번 더 차감한다
 * (직접 입력한 발생일이 어긋난 경우를 위해). 그렇게 가져온 양은 early로 알려 준다.
 */
function applyFifo(pools: Pool[], uses: { date: string; days: number }[], lenient: boolean) {
  const sorted = [...uses].sort((a, b) => a.date.localeCompare(b.date));
  let overdraft = 0;
  let early = 0;
  for (const u of sorted) {
    let rem = u.days;
    for (const pass of lenient ? [0, 1] : [0]) {
      for (const p of pools) {
        if (rem <= 0) break;
        if (pass === 0 && p.date > u.date) continue;
        if (pass === 1 && p.date <= u.date) continue;
        if (p.expireDate && p.expireDate < u.date) continue;
        const avail = r3(p.total - p.used);
        if (avail <= 0) continue;
        const d = Math.min(avail, rem);
        p.used = r3(p.used + d);
        rem = r3(rem - d);
        if (pass === 1) early = r3(early + d);
      }
    }
    if (rem > 0) overdraft = r3(overdraft + rem);
  }
  return { overdraft, early };
}

export type CategorySummary = {
  category: LeaveCategory;
  earned: number; // 오늘까지 발생(소멸 전 포함)
  used: number;
  expired: number; // 쓰지 못하고 소멸한 일수
  remain: number; // 지금 쓸 수 있는 잔여
  overdraft: number; // 잔여보다 많이 기록된 사용분
  early: number; // 발생일보다 먼저 쓴 것으로 기록된 일수(발생일 확인 필요)
  expiringSoon: { expireDate: string; days: number }[]; // 90일 이내 소멸 예정
  events: LeaveEvent[];
};

function addDays(dateStr: string, n: number): string {
  const { y, m, d } = parts(dateStr);
  const t = new Date(y, m - 1, d + n);
  return ds(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

function build(category: LeaveCategory, earns: Earn[], uses: LeaveRecordLike[], today: string, withExpire: boolean, lenient = false): CategorySummary {
  const pools: Pool[] = [...earns]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({ date: e.date, total: e.amount, used: 0, expireDate: e.expireDate, label: e.label }));
  const useList = uses.map((u) => ({ date: u.recordDate, days: u.days }));
  const { overdraft, early } = applyFifo(pools, useList, lenient);

  const warn = addDays(today, 90);
  let earned = 0;
  let expired = 0;
  let remain = 0;
  const expiringSoon: { expireDate: string; days: number }[] = [];
  for (const p of pools) {
    if (p.date > today) continue;
    earned = r3(earned + p.total);
    const left = r3(p.total - p.used);
    if (p.expireDate && p.expireDate < today) expired = r3(expired + left);
    else {
      remain = r3(remain + left);
      if (p.expireDate && left > 0 && p.expireDate <= warn) expiringSoon.push({ expireDate: p.expireDate, days: left });
    }
  }
  const used = r3(uses.filter((u) => u.recordDate <= today).reduce((s, u) => s + u.days, 0));

  const raw: Omit<LeaveEvent, "balance">[] = [];
  for (const e of earns) raw.push({ date: e.date, type: "earn", label: e.label, amount: e.amount });
  for (const u of uses) raw.push({ date: u.recordDate, type: "use", label: u.reason ? `사용 (${u.reason})` : "사용", amount: -u.days, recordId: u.id });
  if (withExpire) {
    for (const p of pools) {
      if (p.expireDate && p.expireDate < today) {
        const left = r3(p.total - p.used);
        if (left > 0) raw.push({ date: addDays(p.expireDate, 1), type: "expire", label: "기간 만료 소멸", amount: -left, expireDate: p.expireDate });
      }
    }
  }
  const order = { earn: 0, use: 1, expire: 2 } as const;
  raw.sort((a, b) => a.date.localeCompare(b.date) || order[a.type] - order[b.type]);
  let run = 0;
  const events = raw.map((e) => {
    run = r3(run + e.amount);
    return { ...e, balance: run };
  });
  return { category, earned, used, expired, remain: Math.max(0, remain - 0), overdraft, early, expiringSoon, events };
}

export type LeaveSummary = {
  main: CategorySummary | null; // 월차 또는 연차
  replace: CategorySummary; // 대체 및 보상휴가 (대체휴무+보상휴가 합산)
  longterm: CategorySummary;
  other: CategorySummary;
};

export function summarizeLeave(emp: LeaveEmployeeLike, records: LeaveRecordLike[], today: string): LeaveSummary {
  const isAnnual = emp.leaveType === "annual";
  const mainCat: LeaveCategory = isAnnual ? "annual" : "monthly";
  const earns = isAnnual ? annualEarns(emp, today) : monthlyEarns(emp, today);
  const mainUses = records.filter((r) => r.kind === "use" && r.category === mainCat);
  const main = build(mainCat, earns, mainUses, today, isAnnual);

  const occurAs = (cat: LeaveCategory, cats: LeaveCategory[]): CategorySummary => {
    const occurs = records.filter((r) => r.kind === "occur" && cats.includes(r.category));
    const e: Earn[] = occurs.map((o) => ({
      date: o.recordDate,
      amount: o.days,
      expireDate: o.expireDate || null,
      label: `${CATEGORY_LABEL[o.category]} 발생${o.reason ? ` (${o.reason})` : ""} (+${o.days}일)`,
    }));
    return build(cat, e, records.filter((r) => r.kind === "use" && cats.includes(r.category)), today, true, true);
  };
  return {
    main,
    replace: occurAs("replace", ["replace", "comp"]),
    longterm: occurAs("longterm", ["longterm"]),
    other: occurAs("other", ["other"]),
  };
}

/** 일수 표기: 1 → "1일", 0.5 → "0.5일" */
export const fmtDays = (n: number) => `${Number.isInteger(n) ? n : r3(n)}일`;

/** 이 날짜부터의 휴가 사용 기록은 스케줄 관리에도 자동으로 올린다 */
export const LEAVE_SCHEDULE_FROM = "2027-01-01";

/** 스케줄에 표시할 제목: "박선근 연차", "박선근 연차 반차", "박선근 대체휴무 0.25일" */
export function leaveScheduleTitle(name: string, category: LeaveCategory, days: number, reason: string): string {
  const label =
    category === "annual" || category === "monthly" ? "연차"
    : category === "replace" || category === "comp" ? "대체휴무"
    : category === "longterm" ? "장기근속휴가"
    : reason && /병가|출산/.test(reason) ? reason.slice(0, 20) : "기타휴가";
  const hours = Math.round(days * 8 * 1000) / 1000; // 1시간 = 0.125일
  const amount = days === 0.5 ? "반차" : Number.isInteger(days) ? "" : days < 1 && Number.isInteger(hours) ? `${hours}시간` : fmtDays(days);
  return [name, label, amount].filter(Boolean).join(" ").slice(0, 200);
}
