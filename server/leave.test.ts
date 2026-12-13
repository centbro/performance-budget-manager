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
