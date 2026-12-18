import { describe, expect, it } from "vitest";
import { annualDaysForTenure, annualEarns, monthlyEarns, summarizeLeave } from "../shared/leave";

describe("연차 일수", () => {
  it("근속연수별 일수", () => {
    expect([1, 2, 3, 5, 11, 21, 30].map(annualDaysForTenure)).toEqual([15, 15, 16, 17, 20, 25, 25]);
  });
  it("입사 첫 해는 월 비례, 이후 1월 1일 15일", () => {
    const e = annualEarns({ joinDate: "2024-06-10", contractEnd: null, leaveType: "annual" }, "2026-12-13");
    expect(e.map((x) => [x.date, x.amount])).toEqual([["2024-06-10", 7], ["2025-01-01", 15], ["2026-01-01", 15]]);
    expect(e[0].expireDate).toBe("2024-12-31");
  });
});

describe("월차", () => {
  it("연 11일에 맞춘다", () => {
    const e = monthlyEarns({ joinDate: "2025-01-01", contractEnd: "2025-12-31", leaveType: "monthly" }, "2026-12-31");
    expect(e.reduce((s, x) => s + x.amount, 0)).toBe(11);
  });
  it("주24시간은 월 0.6일", () => {
    const e = monthlyEarns({ joinDate: "2025-01-01", contractEnd: "2025-03-31", leaveType: "monthly-part" }, "2026-12-31");
    expect(e.map((x) => x.amount)).toEqual([0.6, 0.6]);
  });
});

describe("잔여 계산", () => {
  it("연차: 먼저 소멸하는 발생분부터 쓰고 지난 연도분은 소멸", () => {
    const emp = { joinDate: "2025-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [
      { id: 1, kind: "use", category: "annual", recordDate: "2025-05-01", days: 3 },
      { id: 2, kind: "use", category: "annual", recordDate: "2026-02-01", days: 1 },
    ], "2026-12-13");
    expect(s.main!.earned).toBe(27);
    expect(s.main!.expired).toBe(9);
    expect(s.main!.remain).toBe(14);
    expect(s.main!.expiringSoon[0]).toEqual({ expireDate: "2026-12-31", days: 14 });
  });
  it("대체휴무: 발생-사용, 만료분 제외", () => {
    const emp = { joinDate: "2020-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [
      { id: 1, kind: "occur", category: "replace", recordDate: "2026-03-01", days: 2, expireDate: "2026-06-01" },
      { id: 2, kind: "occur", category: "replace", recordDate: "2026-10-01", days: 1, expireDate: null },
      { id: 3, kind: "use", category: "replace", recordDate: "2026-04-01", days: 0.5 },
    ], "2026-12-13");
    expect(s.replace.remain).toBe(1);
    expect(s.replace.expired).toBe(1.5);
  });
});

describe("장기근속·기타휴가", () => {
  it("대체와 보상은 합산, 장기근속·기타는 따로", () => {
    const emp = { joinDate: "2010-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [
      { id: 1, kind: "occur", category: "replace", recordDate: "2026-03-01", days: 1 },
      { id: 2, kind: "occur", category: "comp", recordDate: "2026-03-02", days: 1 },
      { id: 3, kind: "occur", category: "longterm", recordDate: "2026-01-01", days: 5 },
      { id: 4, kind: "use", category: "longterm", recordDate: "2026-02-01", days: 2 },
      { id: 5, kind: "use", category: "other", recordDate: "2026-02-01", days: 1, reason: "경조사" },
    ], "2026-12-13");
    expect(s.replace.remain).toBe(2);
    expect(s.longterm.remain).toBe(3);
    expect(s.other.used).toBe(1);
  });
});

import { parseLeaveGrid } from "../shared/leaveImport";
describe("표 붙여넣기", () => {
  const row = (label: string, cells: Record<number, string>, total: string, month = "") => {
    const a = Array.from({ length: 31 }, (_, i) => cells[i + 1] ?? "");
    return `${month}\t${label}\t${a.join("\t")}\t${total}`;
  };
  it("일자 칸·합계·사유를 읽는다", () => {
    const text = [
      row("연차", { 4: "1.000", 8: "0.250" }, "1.250", "1월"),
      row("대체보상발생", { 15: "1.0" }, "1.0", "8월"),
      row("병가", { 28: "1.000" }, "1.000"),
      "대체휴무\t08.15 광복절 대체휴무발생",
      "배우자출산휴가\t11.08~11.13(5일)",
    ].join("\n");
    const r = parseLeaveGrid(text, 2026, "annual");
    expect(r.warnings).toEqual([]);
    expect(r.rows.map((x) => [x.category, x.recordDate, x.days])).toEqual([
      ["annual", "2026-01-04", 1], ["annual", "2026-01-08", 0.25],
      ["replace", "2026-08-15", 1], ["other", "2026-08-28", 1], ["other", "2026-11-08", 5],
    ]);
    expect(r.rows[2].reason).toBe("광복절 대체휴무");
  });
  it("합계가 어긋나면 경고", () => {
    const r = parseLeaveGrid(row("연차", { 4: "1" }, "2", "1월"), 2026, "annual");
    expect(r.warnings.length).toBe(1);
  });
});

describe("붙여넣기 보완", () => {
  const cellsRow = (label: string, d: Record<number, string>, total: string) =>
    [label, ...Array.from({ length: 31 }, (_, i) => d[i + 1] ?? ""), total].join("\t");
  it("앞 탭이 사라져도 첫 칸이 구분이면 읽는다", () => {
    const r = parseLeaveGrid(`1월\t${cellsRow("연차", { 4: "1" }, "1")}\n${cellsRow("대체보상발생", { 2: "1" }, "1")}`.replace("1월\t", "1월\t"), 2026, "annual");
    expect(r.rows.map((x) => x.recordDate)).toEqual(["2026-01-04", "2026-01-02"]);
  });
  it("탭이 없으면 이유를 알려준다", () => {
    const r = parseLeaveGrid("1월 연차 1.000", 2026, "annual");
    expect(r.rows).toEqual([]);
    expect(r.warnings[0]).toContain("탭");
  });
});

import { parseLeaveUseList } from "../shared/leaveImport";
describe("사용 목록 붙여넣기", () => {
  const t = [
    "2026년 11월 20일\t5시간\t5시간\t연차\t개인 사유\t🗑",
    "2026년 11월 20일\t3시간\t3시간\t🗓기타\t개인 사유\t🗑",
    "2026년 11월 6일\t1일\t1일\t⏱보상\t출산\t🗑",
    "2026년 8월 20일\t1일\t1일\t⏱보상\t개인 사정\t🗑",
    "2026년 4월 22일\t반차\t반차\t🔄대체\t개인 사유\t🗑",
    "2026년 2월 5일\t1일\t1일\t🔄대체\t-\t🗑",
  ].join("\n");
  it("시간·반차를 일로 바꾸고 구분을 나눈다", () => {
    const r = parseLeaveUseList(t, "annual", true);
    expect(r.warnings).toEqual([]);
    expect(r.rows.map((x) => [x.category, x.recordDate, x.days, x.reason])).toEqual([
      ["annual", "2026-11-20", 0.625, "개인 사유"],
      ["other", "2026-11-20", 0.375, "개인 사유"],
      ["longterm", "2026-11-06", 1, "출산"],
      ["replace", "2026-08-20", 1, "개인 사정"],
      ["replace", "2026-04-22", 0.5, "개인 사유"],
      ["replace", "2026-02-05", 1, ""],
    ]);
  });
  it("탭 없이 공백이어도 읽는다", () => {
    const r = parseLeaveUseList("2026년 7월 29일 1일 1일 기타 자녀 방학", "annual", true);
    expect(r.rows[0]).toMatchObject({ category: "other", days: 1, reason: "자녀 방학" });
  });
});

import { LEAVE_SCHEDULE_FROM, leaveScheduleTitle } from "../shared/leave";
import { isLeaveTitle } from "../shared/holidays";
describe("스케줄 연동 제목", () => {
  it("제목 만들기", () => {
    expect(leaveScheduleTitle("박선근", "annual", 1, "")).toBe("박선근 연차");
    expect(leaveScheduleTitle("박선근", "annual", 0.5, "")).toBe("박선근 연차 반차");
    expect(leaveScheduleTitle("박선근", "annual", 0.625, "")).toBe("박선근 연차 5시간");
    expect(leaveScheduleTitle("박선근", "replace", 1, "")).toBe("박선근 대체휴무");
    expect(leaveScheduleTitle("박선근", "other", 1, "병가")).toBe("박선근 병가");
    expect(leaveScheduleTitle("박선근", "other", 1, "자녀 방학")).toBe("박선근 기타휴가");
    expect(LEAVE_SCHEDULE_FROM).toBe("2027-01-01");
  });
  it("연차·휴가 제목은 쉬는 날 제외 대상", () => {
    expect(["박선근 장기 휴가", "연차", "대휴 2일", "출산휴가"].every(isLeaveTitle)).toBe(true);
    expect(isLeaveTitle("명랑운동회")).toBe(false);
  });
});

describe("발생일이 어긋난 경우", () => {
  it("대체·보상: 발생일보다 먼저 쓴 사용분도 합계로 차감하고 early로 알린다", () => {
    const emp = { joinDate: "2020-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [
      { id: 1, kind: "use", category: "replace", recordDate: "2026-02-05", days: 1 },
      { id: 2, kind: "occur", category: "replace", recordDate: "2026-02-07", days: 1 },
      { id: 3, kind: "occur", category: "replace", recordDate: "2026-03-01", days: 2 },
    ], "2026-12-13");
    expect(s.replace.remain).toBe(2);
    expect(s.replace.early).toBe(1);
    expect(s.replace.overdraft).toBe(0);
  });
  it("정말 모자라면 overdraft", () => {
    const emp = { joinDate: "2020-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [
      { id: 1, kind: "occur", category: "other", recordDate: "2026-02-07", days: 1 },
      { id: 2, kind: "use", category: "other", recordDate: "2026-03-01", days: 3 },
    ], "2026-12-13");
    expect(s.other.overdraft).toBe(2);
  });
  it("0.375일 같은 시간 단위가 그대로 합산된다", () => {
    const emp = { joinDate: "2025-01-01", contractEnd: null, leaveType: "annual" as const };
    const s = summarizeLeave(emp, [{ id: 1, kind: "use", category: "annual", recordDate: "2026-02-01", days: 0.375 }], "2026-12-13");
    expect(s.main!.used).toBe(0.375);
  });
});

describe("휴가 채팅 입력 파싱", () => {
  it("발생은 일수 필수, 사용은 기간만 있으면 days null", async () => {
    const { parseLeaveChatItems } = await import("./leaveChat");
    const items = parseLeaveChatItems(JSON.stringify({ items: [
      { kind: "occur", category: "other", startDate: "2026-11-30", endDate: "2026-11-30", days: 20, reason: "출산휴가", expireDate: null },
      { kind: "occur", category: "other", startDate: "2026-11-30", days: null },
      { kind: "use", category: "main", startDate: "2026-12-20", endDate: "2026-12-22", days: null, reason: "" },
      { kind: "use", category: "main", startDate: "2026-11-20", endDate: "2026-11-20", days: 0.375, reason: "개인" },
    ] }));
    expect(items.length).toBe(3);
    expect(items[1].days).toBeNull();
    expect(items[2].days).toBe(0.375);
  });
});

describe("반올림 저장분 복원", () => {
  it("0.13·0.38·0.63은 1/8로, 그 밖의 값은 그대로", async () => {
    const { snapEighth } = await import("./leaveDb");
    expect(snapEighth(0.13)).toBe(0.125);
    expect(snapEighth(0.38)).toBe(0.375);
    expect(snapEighth(0.63)).toBe(0.625);
    expect(snapEighth(0.88)).toBe(0.875);
    expect(snapEighth(0.5)).toBe(0.5);
    expect(snapEighth(0.1)).toBe(0.1);
  });
});

describe("시간 단위 스케줄 제목", () => {
  it("0.375일은 3시간으로 표시", () => {
    expect(leaveScheduleTitle("박선근", "annual", 0.375, "")).toBe("박선근 연차 3시간");
    expect(leaveScheduleTitle("박선근", "annual", 0.5, "")).toBe("박선근 연차 반차");
  });
});
