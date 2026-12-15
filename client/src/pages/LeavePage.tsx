import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { looksLikeUseList, parseLeaveGrid, parseLeaveUseList } from "@shared/leaveImport";
import { Textarea } from "@/components/ui/textarea";
import { DEFAULT_WORK_DAYS } from "@shared/workDays";
import { holidayName, workingSegments, hasHolidayData } from "@shared/holidays";
import {
  CATEGORY_LABEL, LEAVE_TYPE_LABEL, fmtDays, summarizeLeave,
  type CategorySummary, type LeaveCategory, type LeaveRecordLike, type LeaveType,
} from "@shared/leave";

const pad = (n: number) => String(n).padStart(2, "0");
const todayStr = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const sel = "h-9 rounded-md border border-input bg-background px-2 text-sm w-full";

type Emp = { id: number; name: string; joinDate: string; contractEnd: string | null; leaveType: string };

function EmployeeDialog({ open, emp, onClose }: { open: boolean; emp: Emp | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [name, setName] = useState(emp?.name ?? "");
  const [joinDate, setJoinDate] = useState(emp?.joinDate ?? "");
  const [contractEnd, setContractEnd] = useState(emp?.contractEnd ?? "");
  const [leaveType, setLeaveType] = useState<LeaveType>((emp?.leaveType as LeaveType) ?? "annual");
  const done = () => { { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }; onClose(); };
  const onError = () => toast.error("저장하지 못했습니다. 입력을 확인해 주세요.");
  const addMut = trpc.leave.addEmployee.useMutation({ onSuccess: () => { toast.success("직원을 등록했습니다."); done(); }, onError });
  const updMut = trpc.leave.updateEmployee.useMutation({ onSuccess: done, onError });
  const isMonthly = leaveType !== "annual";
  const submit = () => {
    if (!name.trim() || !joinDate) return toast.error("이름과 입사일을 입력해 주세요.");
    if (isMonthly && !contractEnd) return toast.error("월차 직원은 계약 만료일이 필요합니다.");
    const data = { name: name.trim(), joinDate, contractEnd: isMonthly ? contractEnd : (contractEnd || null), leaveType };
    if (emp) updMut.mutate({ id: emp.id, ...data }); else addMut.mutate(data);
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{emp ? "직원 정보 수정" : "직원 등록"}</DialogTitle>
          <DialogDescription>유형에 따라 월차 또는 연차가 자동으로 계산됩니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label>직원 이름</Label><Input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} /></div>
          <div>
            <Label>휴가 유형</Label>
            <select className={sel} value={leaveType} onChange={(e) => setLeaveType(e.target.value as LeaveType)}>
              {(Object.keys(LEAVE_TYPE_LABEL) as LeaveType[]).map((k) => <option key={k} value={k}>{LEAVE_TYPE_LABEL[k]}</option>)}
            </select>
            <p className="text-xs text-muted-foreground mt-1">
              {leaveType === "monthly" && "매월 1일 1일씩 적립, 해마다 11일에 맞춥니다(12월 정산)."}
              {leaveType === "monthly-part" && "매월 1일 0.6일(4.8시간) 적립."}
              {leaveType === "monthly-part32" && "매월 1일 0.8일(6.4시간) 적립."}
              {leaveType === "annual" && "근로기준법 제60조: 입사 첫 해는 월 비례, 이후 매년 1월 1일 15일(3년차부터 2년마다 +1일, 최대 25일). 해당 연도 12월 31일에 소멸합니다."}
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>입사일</Label><Input type="date" value={joinDate} onChange={(e) => setJoinDate(e.target.value)} /></div>
            <div><Label>계약 만료일{isMonthly ? "" : " (선택)"}</Label><Input type="date" value={contractEnd} onChange={(e) => setContractEnd(e.target.value)} /></div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>취소</Button>
          <Button onClick={submit} disabled={addMut.isPending || updMut.isPending}>{emp ? "저장" : "등록"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function UseDialog({ open, emp, mainCat, onClose }: { open: boolean; emp: Emp; mainCat: LeaveCategory; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: workData } = trpc.localAuth.workDays.useQuery();
  const workDays = workData?.days ?? DEFAULT_WORK_DAYS;
  const [category, setCategory] = useState<LeaveCategory>(mainCat);
  const [start, setStart] = useState(todayStr());
  const [end, setEnd] = useState("");
  const [half, setHalf] = useState(false);
  const [reason, setReason] = useState("");
  const range = end && end > start ? end : start;
  const plan = useMemo(() => workingSegments(start, range, workDays), [start, range, workDays]);
  const mut = trpc.leave.addRecords.useMutation({
    onSuccess: () => { { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }; toast.success(start >= "2027-01-01" ? "휴가 사용을 등록했습니다. 스케줄 관리에도 올렸어요." : "휴가 사용을 등록했습니다."); onClose(); },
    onError: () => toast.error("저장하지 못했습니다."),
  });
  const submit = () => {
    if (!start) return;
    if (plan.workdays === 0) return toast.error("선택한 기간이 모두 쉬는 날입니다.");
    const rows = half
      ? [{ kind: "use" as const, category, recordDate: start, days: 0.5, reason: reason || "반차", expireDate: null }]
      : plan.segments.map((s) => ({
          kind: "use" as const, category, recordDate: s.start, endDate: s.end, days: s.days,
          reason: [reason, s.end !== s.start ? `${s.start.slice(5)}~${s.end.slice(5)}` : ""].filter(Boolean).join(" · "),
          expireDate: null,
        }));
    mut.mutate({ employeeId: emp.id, rows });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{emp.name} · 휴가 사용 등록</DialogTitle>
          <DialogDescription>기간으로 넣으면 공휴일과 쉬는 요일은 빼고 계산합니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>어떤 휴가에서 차감할까요</Label>
            <select className={sel} value={category} onChange={(e) => setCategory(e.target.value as LeaveCategory)}>
              <option value={mainCat}>{CATEGORY_LABEL[mainCat]}</option>
              <option value="replace">대체 및 보상휴가</option>
              <option value="longterm">장기근속휴가</option>
              <option value="other">기타휴가</option>
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={half} onChange={(e) => setHalf(e.target.checked)} />반차(0.5일)</label>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>{half ? "사용일" : "시작일"}</Label><Input type="date" value={start} onChange={(e) => setStart(e.target.value)} /></div>
            {!half && <div><Label>종료일 (하루면 비움)</Label><Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></div>}
          </div>
          {!half && (
            <p className="text-sm rounded-md bg-muted px-3 py-2">
              차감 <b>{plan.workdays}일</b>
              {plan.excluded > 0 && <span className="text-muted-foreground"> (쉬는 날 {plan.excluded}일 제외)</span>}
              {!hasHolidayData(Number(start.slice(0, 4))) && <span className="block text-xs text-muted-foreground">이 해의 공휴일 정보는 아직 없습니다.</span>}
              {holidayName(start) && <span className="block text-xs text-muted-foreground">시작일은 {holidayName(start)}입니다.</span>}
            </p>
          )}
          <div><Label>사유 (선택)</Label><Input value={reason} maxLength={150} onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>취소</Button>
          <Button onClick={submit} disabled={mut.isPending}>등록</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OccurDialog({ open, emp, onClose }: { open: boolean; emp: Emp; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [category, setCategory] = useState<LeaveCategory>("replace");
  const [date, setDate] = useState(todayStr());
  const [days, setDays] = useState("1");
  const [expire, setExpire] = useState("");
  const [reason, setReason] = useState("");
  const mut = trpc.leave.addRecords.useMutation({
    onSuccess: () => { { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }; toast.success("발생 내역을 등록했습니다."); onClose(); },
    onError: () => toast.error("저장하지 못했습니다."),
  });
  const submit = () => {
    const n = Number(days);
    if (!date || !(n > 0)) return toast.error("발생일과 일수를 확인해 주세요.");
    mut.mutate({ employeeId: emp.id, rows: [{ kind: "occur", category, recordDate: date, days: n, reason, expireDate: expire || null }] });
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{emp.name} · 휴가 발생 등록</DialogTitle>
          <DialogDescription>대체·보상휴가, 장기근속휴가, 기타휴가가 생긴 것을 기록합니다. 만료일을 넣으면 지난 뒤 잔여에서 빠집니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>종류</Label>
            <select className={sel} value={category} onChange={(e) => setCategory(e.target.value as LeaveCategory)}>
              <option value="replace">대체 및 보상휴가</option>
              <option value="longterm">장기근속휴가</option>
              <option value="other">기타휴가 (병가·경조사 등)</option>
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><Label>발생일</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div><Label>일수</Label><Input type="number" step="0.5" min="0.5" value={days} onChange={(e) => setDays(e.target.value)} /></div>
          </div>
          <div>
            <Label>만료일 (선택)</Label>
            <div className="flex gap-2">
              <Input type="date" value={expire} onChange={(e) => setExpire(e.target.value)} />
              {category === "longterm" && date && (
                <Button type="button" variant="outline" className="shrink-0" onClick={() => {
                  const d = new Date(Number(date.slice(0, 4)) + 5, Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)) - 1);
                  setExpire(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
                }}>5년 이내</Button>
              )}
            </div>
            {category === "longterm" && <p className="text-xs text-muted-foreground mt-1">'5년 이내'를 누르면 발생일로부터 5년째 되는 날의 전날이 만료일로 들어갑니다.</p>}
          </div>
          <div><Label>사유 (선택)</Label><Input value={reason} maxLength={150} placeholder="예: 토요일 행사 근무" onChange={(e) => setReason(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>취소</Button>
          <Button onClick={submit} disabled={mut.isPending}>등록</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ImportDialog({ emp, mainCat, existing, onClose }: { emp: Emp; mainCat: LeaveCategory; existing: LeaveRecordLike[]; onClose: () => void }) {
  const utils = trpc.useUtils();
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [text, setText] = useState("");
  const [birthLong, setBirthLong] = useState(true);
  const [replaceUses, setReplaceUses] = useState(false);
  const isList = looksLikeUseList(text);
  const mainKey = mainCat === "annual" ? "annual" : "monthly";
  const parsed = useMemo(() => {
    if (!text.trim()) return null;
    return isList ? parseLeaveUseList(text, mainKey, birthLong) : parseLeaveGrid(text, Number(year) || new Date().getFullYear(), mainKey);
  }, [text, year, mainKey, isList, birthLong]);
  const fresh = useMemo(() => {
    if (!parsed) return [];
    if (replaceUses) return parsed.rows;
    const have = new Set(existing.filter((r) => r.employeeId === emp.id).map((r) => `${r.kind}|${r.category}|${r.recordDate}|${r.days}`));
    return parsed.rows.filter((r) => !have.has(`${r.kind}|${r.category}|${r.recordDate}|${r.days}`));
  }, [parsed, existing, emp.id, replaceUses]);
  const mut = trpc.leave.addRecords.useMutation({
    onSuccess: () => { { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }; toast.success(`${fresh.length}건을 넣었습니다.`); onClose(); },
    onError: () => toast.error("저장하지 못했습니다."),
  });
  const cnt = (f: (r: { kind: string; category: string }) => boolean) => fresh.filter(f).length;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{emp.name} · 표 붙여넣기로 한 번에 입력</DialogTitle>
          <DialogDescription>엑셀의 월별 일자 표, 또는 "2026년 11월 20일 5시간 연차 개인 사유" 같은 사용 목록을 붙여넣으세요. 이미 들어 있는 같은 기록은 건너뜁니다.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          {!isList && <div className="flex items-center gap-2"><Label className="shrink-0">연도</Label><Input className="w-24" value={year} onChange={(e) => setYear(e.target.value)} /></div>}
          <div className="space-y-1 text-sm">
            {isList && <label className="flex items-center gap-2"><input type="checkbox" checked={birthLong} onChange={(e) => setBirthLong(e.target.checked)} />사유에 '출산'이 든 ⏱보상은 장기근속휴가로 넣기</label>}
            <label className="flex items-center gap-2"><input type="checkbox" checked={replaceUses} onChange={(e) => setReplaceUses(e.target.checked)} />이 직원의 기존 <b>사용 기록</b>을 모두 지우고 이 내용으로 바꾸기 (발생 기록은 유지)</label>
          </div>
          {parsed && (
            <div className="rounded-md bg-muted px-3 py-2 text-sm space-y-1">
              <p>넣을 기록 <b>{fresh.length}건</b>{parsed.rows.length !== fresh.length && ` (이미 있는 ${parsed.rows.length - fresh.length}건 제외)`}</p>
              <p className="text-xs text-muted-foreground">
                연차 사용 {cnt((r) => r.kind === "use" && (r.category === "annual" || r.category === "monthly"))} · 대체·보상 발생 {cnt((r) => r.kind === "occur")} · 대체·보상 사용 {cnt((r) => r.kind === "use" && r.category === "replace")} · 장기근속 {cnt((r) => r.category === "longterm")} · 기타·병가 {cnt((r) => r.category === "other")}
              </p>
              {parsed.warnings.map((w, i) => <p key={i} className="text-xs text-red-600">{w}</p>)}
            </div>
          )}
          <Textarea rows={5} wrap="off" className="font-mono text-xs whitespace-pre overflow-x-auto" value={text} placeholder="여기에 표를 붙여넣기 (Ctrl+V)" onChange={(e) => setText(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>취소</Button>
          <Button disabled={!fresh.length || mut.isPending} onClick={() => mut.mutate({ employeeId: emp.id, replaceUses, rows: fresh })}>넣기</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ title, s, hint }: { title: string; s: CategorySummary; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className="text-2xl font-bold mt-1">{fmtDays(s.remain)}<span className="ml-1 text-xs font-normal text-muted-foreground">남음</span></p>
        <p className="text-xs text-muted-foreground mt-1">발생 {fmtDays(s.earned)} · 사용 {fmtDays(s.used)}{s.expired > 0 ? ` · 소멸 ${fmtDays(s.expired)}` : ""}</p>
        {s.overdraft > 0 && <p className="text-xs text-red-600 mt-1">잔여보다 {fmtDays(s.overdraft)} 더 사용했습니다</p>}
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
      </CardContent>
    </Card>
  );
}

export default function LeavePage() {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.leave.overview.useQuery();
  const employees = data?.employees ?? [];
  const [selId, setSelId] = useState<number | null>(null);
  const [empDlg, setEmpDlg] = useState<{ open: boolean; emp: Emp | null }>({ open: false, emp: null });
  const [useDlg, setUseDlg] = useState(false);
  const [occurDlg, setOccurDlg] = useState(false);
  const [importDlg, setImportDlg] = useState(false);
  const today = todayStr();

  const sel_ = employees.find((e) => e.id === selId) ?? employees[0] ?? null;
  const records: LeaveRecordLike[] = useMemo(
    () => (data?.records ?? []).map((r) => ({
      id: r.id, kind: r.kind as "use" | "occur", category: r.category as LeaveCategory,
      recordDate: r.recordDate, days: r.days, reason: r.reason, expireDate: r.expireDate, employeeId: r.employeeId,
    })),
    [data?.records],
  );
  const summaries = useMemo(() => {
    const m = new Map<number, ReturnType<typeof summarizeLeave>>();
    for (const e of employees) {
      m.set(e.id, summarizeLeave(
        { joinDate: e.joinDate, contractEnd: e.contractEnd, leaveType: e.leaveType as LeaveType },
        records.filter((r) => r.employeeId === e.id), today));
    }
    return m;
  }, [employees, records, today]);

  const delRec = trpc.leave.deleteRecord.useMutation({ onSuccess: () => { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }, onError: () => toast.error("삭제하지 못했습니다.") });
  const delEmp = trpc.leave.deleteEmployee.useMutation({ onSuccess: () => { setSelId(null); { utils.leave.overview.invalidate(); utils.schedules.invalidate(); }; }, onError: () => toast.error("삭제하지 못했습니다.") });

  const cur = sel_ ? summaries.get(sel_.id) : null;
  const mainCat: LeaveCategory = sel_?.leaveType === "annual" ? "annual" : "monthly";
  const events = useMemo(() => {
    if (!cur) return [];
    const all = [
      ...(cur.main?.events ?? []).map((e) => ({ ...e, cat: mainCat })),
      ...cur.replace.events.map((e) => ({ ...e, cat: "replace" as LeaveCategory })),
      ...cur.longterm.events.map((e) => ({ ...e, cat: "longterm" as LeaveCategory })),
      ...cur.other.events.map((e) => ({ ...e, cat: "other" as LeaveCategory })),
    ];
    return all.sort((a, b) => b.date.localeCompare(a.date));
  }, [cur, mainCat]);

  return (
    <div className="p-4 sm:p-6 max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">연차 관리</h1>
          <p className="text-sm text-muted-foreground">직원별 월차·연차·대체휴무·보상휴가의 발생과 사용, 남은 일수를 관리합니다.</p>
        </div>
        <Button onClick={() => setEmpDlg({ open: true, emp: null })}><UserPlus className="w-4 h-4 mr-1" />직원 등록</Button>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground py-6 text-center">불러오는 중...</p>}
      {!isLoading && employees.length === 0 && (
        <p className="text-sm text-muted-foreground py-10 text-center border border-dashed rounded-lg">등록된 직원이 없습니다. 오른쪽 위 '직원 등록'으로 시작하세요.</p>
      )}

      {employees.length > 0 && (
        <div className="grid gap-4 md:grid-cols-[240px_1fr]">
          <div className="space-y-1.5">
            {employees.map((e) => {
              const s = summaries.get(e.id);
              const active = sel_?.id === e.id;
              const warn = (s?.main?.expiringSoon.length ?? 0) > 0;
              return (
                <button key={e.id} onClick={() => setSelId(e.id)}
                  className={`w-full text-left rounded-lg border px-3 py-2.5 transition ${active ? "border-primary bg-primary/5" : "bg-card hover:bg-muted/50"}`}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm truncate">{e.name}</span>
                    {warn && <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
                  </div>
                  <div className="text-xs text-muted-foreground mt-0.5">
                    {LEAVE_TYPE_LABEL[e.leaveType as LeaveType]} · 잔여 {fmtDays(s?.main?.remain ?? 0)}
                  </div>
                </button>
              );
            })}
          </div>

          {sel_ && cur && (
            <div className="space-y-4 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-lg font-semibold">{sel_.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    입사 {sel_.joinDate}{sel_.contractEnd ? ` · 계약 만료 ${sel_.contractEnd}` : ""} · {LEAVE_TYPE_LABEL[sel_.leaveType as LeaveType]}
                  </p>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" onClick={() => setUseDlg(true)}><Plus className="w-3.5 h-3.5 mr-1" />휴가 사용</Button>
                  <Button size="sm" variant="outline" onClick={() => setOccurDlg(true)}>휴가 발생 등록</Button>
                  <Button size="sm" variant="outline" onClick={() => setImportDlg(true)}>표 붙여넣기</Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8" title="직원 정보 수정" onClick={() => setEmpDlg({ open: true, emp: sel_ })}><Pencil className="w-3.5 h-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" title="직원 삭제"
                    onClick={() => { if (window.confirm(`${sel_.name} 직원과 모든 휴가 기록을 삭제할까요? 되돌릴 수 없습니다.`)) delEmp.mutate({ id: sel_.id }); }}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              </div>

              {cur.main && cur.main.expiringSoon.length > 0 && (
                <div className="rounded-lg border border-amber-300 bg-amber-50 text-amber-900 px-3 py-2 text-sm flex gap-2">
                  <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
                  <span>
                    {cur.main.expiringSoon.map((x) => `${x.expireDate} 소멸 예정 ${fmtDays(x.days)}`).join(", ")} — 쓰지 않으면 사라집니다.
                  </span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {cur.main && <Stat title={CATEGORY_LABEL[mainCat]} s={cur.main} hint={mainCat === "annual" ? "연말에 소멸" : undefined} />}
                <Stat title="대체 및 보상휴가" s={cur.replace} />
                <Stat title="장기근속휴가" s={cur.longterm} />
                <Stat title="기타휴가" s={cur.other} />
              </div>

              <Card>
                <CardContent className="p-0">
                  <div className="px-4 py-2.5 border-b text-sm font-medium">발생·사용 내역</div>
                  {events.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-8">아직 내역이 없습니다.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead className="text-xs text-muted-foreground">
                          <tr className="border-b">
                            <th className="text-left font-normal px-4 py-2">날짜</th>
                            <th className="text-left font-normal px-2 py-2">종류</th>
                            <th className="text-left font-normal px-2 py-2">내용</th>
                            <th className="text-right font-normal px-2 py-2">변동</th>
                            <th className="text-right font-normal px-2 py-2">잔여</th>
                            <th className="w-10" />
                          </tr>
                        </thead>
                        <tbody>
                          {events.map((e, i) => (
                            <tr key={i} className={`border-b last:border-0 ${e.date > today ? "text-muted-foreground" : ""}`}>
                              <td className="px-4 py-2 whitespace-nowrap">{e.date}</td>
                              <td className="px-2 py-2 whitespace-nowrap">{CATEGORY_LABEL[e.cat]}</td>
                              <td className="px-2 py-2">{e.label}{e.date > today && e.type === "earn" ? " (예정)" : ""}</td>
                              <td className={`px-2 py-2 text-right whitespace-nowrap ${e.amount < 0 ? "text-red-600" : "text-green-700"}`}>{e.amount > 0 ? "+" : ""}{e.amount}</td>
                              <td className="px-2 py-2 text-right whitespace-nowrap">{e.balance}</td>
                              <td className="px-1">
                                {e.recordId != null && (
                                  <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" title="이 사용 기록 삭제"
                                    onClick={() => { if (window.confirm("이 기록을 삭제할까요?")) delRec.mutate({ id: e.recordId! }); }}><Trash2 className="w-3.5 h-3.5" /></Button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
              <p className="text-xs text-muted-foreground">
                연차는 먼저 소멸하는 발생분부터 차감하며, 지난 연도에 쓰지 못한 연차는 소멸 처리됩니다. 발생 기록은 아래 '발생 기록' 목록에서 지울 수 있습니다.
              </p>
              <OccurList records={records} empId={sel_.id} onDelete={(id) => delRec.mutate({ id })} />
            </div>
          )}
        </div>
      )}

      {empDlg.open && <EmployeeDialog open emp={empDlg.emp} onClose={() => setEmpDlg({ open: false, emp: null })} />}
      {useDlg && sel_ && <UseDialog open emp={sel_} mainCat={mainCat} onClose={() => setUseDlg(false)} />}
      {importDlg && sel_ && <ImportDialog emp={sel_} mainCat={mainCat} existing={records} onClose={() => setImportDlg(false)} />}
      {occurDlg && sel_ && <OccurDialog open emp={sel_} onClose={() => setOccurDlg(false)} />}
    </div>
  );
}

function OccurList({ records, empId, onDelete }: { records: LeaveRecordLike[]; empId: number; onDelete: (id: number) => void }) {
  const list = records.filter((r) => r.kind === "occur" && r.employeeId === empId);
  if (!list.length) return null;
  return (
    <Card>
      <CardContent className="p-0">
        <div className="px-4 py-2.5 border-b text-sm font-medium">발생 기록</div>
        {list.map((r) => (
          <div key={r.id} className="flex items-center gap-3 px-4 py-2 border-b last:border-0 text-sm">
            <span className="whitespace-nowrap">{r.recordDate}</span>
            <span className="whitespace-nowrap">{CATEGORY_LABEL[r.category]} +{r.days}일</span>
            <span className="flex-1 text-muted-foreground truncate">{r.reason}{r.expireDate ? ` · ${r.expireDate}까지` : ""}</span>
            <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" title="삭제"
              onClick={() => { if (window.confirm("이 발생 기록을 삭제할까요? 이 휴가에 이미 쓴 기록은 남습니다.")) onDelete(r.id); }}><Trash2 className="w-3.5 h-3.5" /></Button>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
