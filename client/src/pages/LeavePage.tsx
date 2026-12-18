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
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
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
  const [unit, setUnit] = useState<"day" | "half" | "hour">("day");
  const [hours, setHours] = useState("1");
  const half = unit !== "day"; // 하루 안에서 끝나는 사용(반차·시간)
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
    const h = Number(hours);
    if (unit === "hour" && !(h > 0 && h <= 8)) return toast.error("시간은 0보다 크고 8 이하로 넣어 주세요. (8시간 = 1일)");
    const rows = unit === "half"
      ? [{ kind: "use" as const, category, recordDate: start, days: 0.5, reason: reason || "반차", expireDate: null }]
      : unit === "hour"
      ? [{ kind: "use" as const, category, recordDate: start, days: Math.round((h / 8) * 1000) / 1000, reason: reason || `${h}시간`, expireDate: null }]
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
          <div>
            <Label>사용 단위</Label>
            <select className={sel} value={unit} onChange={(e) => setUnit(e.target.value as "day" | "half" | "hour")}>
              <option value="day">일 단위 (기간)</option>
              <option value="half">반차 (0.5일)</option>
              <option value="hour">시간 단위 (1시간 = 0.125일)</option>
            </select>
          </div>
          {unit === "hour" && (
            <div>
              <Label>사용 시간</Label>
              <Input type="number" min={0.5} max={8} step={0.5} value={hours} onChange={(e) => setHours(e.target.value)} />
              <p className="text-xs text-muted-foreground mt-1">= {Math.round((Number(hours) / 8) * 1000) / 1000 || 0}일 차감</p>
            </div>
          )}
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

type ChatItem = { kind: "use" | "occur"; category: "main" | "replace" | "longterm" | "other"; startDate: string; endDate: string; days: number | null; reason: string; expireDate: string | null };

/** 말하듯이 적으면 휴가 기록으로 정리해 미리 보여 주고, 확인하면 반영 */
function ChatDialog({ emp, mainCat, onClose }: { emp: Emp; mainCat: LeaveCategory; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: workData } = trpc.localAuth.workDays.useQuery();
  const workDays = workData?.days ?? DEFAULT_WORK_DAYS;
  const [text, setText] = useState("");
  const [items, setItems] = useState<ChatItem[]>([]);
  const [replaceUses, setReplaceUses] = useState(false);
  const parse = trpc.leave.parseChat.useMutation({
    onSuccess: (d) => setItems(d.items as ChatItem[]),
    onError: (e) => toast.error(e.message || "정리하지 못했습니다."),
  });
  const add = trpc.leave.addRecords.useMutation({
    onSuccess: () => { utils.leave.overview.invalidate(); utils.schedules.invalidate(); toast.success("반영했습니다."); onClose(); },
    onError: () => toast.error("저장하지 못했습니다."),
  });
  const catOf = (c: ChatItem["category"]): LeaveCategory => (c === "main" ? mainCat : c);
  type OutRow = { kind: "use" | "occur"; category: LeaveCategory; recordDate: string; endDate?: string; days: number; reason: string; expireDate: string | null };
  const rowsOf = (it: ChatItem): OutRow[] => {
    const category = catOf(it.category);
    if (it.kind === "occur") return [{ kind: "occur" as const, category, recordDate: it.startDate, days: it.days ?? 1, reason: it.reason, expireDate: it.expireDate }];
    if (it.days !== null) return [{ kind: "use" as const, category, recordDate: it.startDate, endDate: it.endDate > it.startDate ? it.endDate : undefined, days: it.days, reason: it.reason, expireDate: null }];
    return workingSegments(it.startDate, it.endDate, workDays).segments.map((g) => ({
      kind: "use" as const, category, recordDate: g.start, endDate: g.end, days: g.days,
      reason: [it.reason, g.end !== g.start ? `${g.start.slice(5)}~${g.end.slice(5)}` : ""].filter(Boolean).join(" · "), expireDate: null,
    }));
  };
  const rows = items.flatMap(rowsOf);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{emp.name} · 채팅으로 휴가 입력</DialogTitle>
          <DialogDescription>말하듯이 적으면 휴가 기록으로 정리해 드립니다. 확인한 뒤 반영돼요.</DialogDescription>
        </DialogHeader>
        <Textarea value={text} onChange={(e) => setText(e.target.value)} className="min-h-[110px] text-sm"
          placeholder={"예) 12월 1일 출산휴가 하루 썼어\n기타휴가 출산 20일 발생 11월 30일, 기한 없음\n연차 3시간 11월 20일 사용\n대체휴무 1일 발생 10월 5일 (개천절)"} />
        <Button onClick={() => text.trim() ? parse.mutate({ employeeId: emp.id, text: text.trim() }) : toast.error("내용을 적어 주세요.")} disabled={parse.isPending}>
          {parse.isPending ? "정리 중…" : "기록으로 정리"}
        </Button>
        {items.length > 0 && (
          <div className="space-y-1.5 border-t pt-3">
            <p className="text-xs text-muted-foreground">이렇게 반영됩니다. 틀린 줄은 지우고 다시 적어도 돼요.</p>
            {items.map((it, i) => {
              const rs = rowsOf(it);
              const total = r3(rs.reduce((n, r) => n + r.days, 0));
              return (
                <div key={i} className="flex items-center gap-2 text-sm border rounded-md px-2.5 py-1.5">
                  <span className={`text-xs px-1.5 py-0.5 rounded ${it.kind === "occur" ? "bg-emerald-100 text-emerald-800" : "bg-rose-100 text-rose-800"}`}>{it.kind === "occur" ? "발생" : "사용"}</span>
                  <span className="shrink-0">{CATEGORY_LABEL[catOf(it.category)]}</span>
                  <span className="flex-1 min-w-0 truncate text-muted-foreground">
                    {it.startDate}{it.endDate !== it.startDate ? `~${it.endDate.slice(5)}` : ""} · {fmtDays(total)}{it.reason ? ` · ${it.reason}` : ""}{it.expireDate ? ` · ${it.expireDate}까지` : ""}
                  </span>
                  <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setItems(items.filter((_, j) => j !== i))}><Trash2 className="w-3.5 h-3.5" /></Button>
                </div>
              );
            })}
          </div>
        )}
        <label className="flex items-start gap-2 text-xs text-muted-foreground">
          <input type="checkbox" className="mt-0.5" checked={replaceUses} onChange={(e) => setReplaceUses(e.target.checked)} />
          <span>이 직원의 기존 사용 기록을 모두 지우고 이 내용으로 바꾸기 (발생 기록은 유지). 예전에 반올림되어 저장된 값을 다시 넣을 때 쓰세요.</span>
        </label>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>닫기</Button>
          <Button disabled={rows.length === 0 || add.isPending} onClick={() => { if (!replaceUses || window.confirm("기존 사용 기록을 모두 지우고 바꿉니다. 계속할까요?")) add.mutate({ employeeId: emp.id, rows, replaceUses }); }}>{rows.length}건 반영</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Stat({ title, s, year, curYear, hint }: { title: string; s: CategorySummary; year: number; curYear: number; hint?: string }) {
  const sumIn = (t: "earn" | "use") => r3(s.events.filter((e) => e.type === t && e.date.startsWith(String(year))).reduce((n, e) => n + Math.abs(e.amount), 0));
  // 만료 안내는 보고 있는 해에 만료된 것만 (지난해 이전 소멸분은 숨김)
  const expiredNow = s.events.filter((e) => e.type === "expire" && e.expireDate?.startsWith(String(year)));
  const expiredDays = r3(expiredNow.reduce((n, e) => n + Math.abs(e.amount), 0));
  const expiredDate = expiredNow.map((e) => e.expireDate).sort()[0];
  const label = year === curYear ? "남음" : year < curYear ? "연말 기준" : "연말 예상";
  return (
    <Card>
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{title}</p>
        <p className="text-2xl font-bold mt-1">{fmtDays(s.remain)}<span className="ml-1 text-xs font-normal text-muted-foreground">{label}</span></p>
        <p className="text-xs text-muted-foreground mt-1">{year}년 발생 {fmtDays(sumIn("earn"))} · 사용 {fmtDays(sumIn("use"))}</p>
        {year === curYear && s.overdraft > 0 && <p className="text-xs text-red-600 mt-1">발생한 일수보다 {fmtDays(s.overdraft)} 더 사용했습니다</p>}
        {expiredDays > 0 && <p className="text-xs text-amber-700 mt-1">만료일이 지나 쓰지 못한 휴가가 {fmtDays(expiredDays)} 있어요{expiredDate ? ` (${expiredDate} 만료)` : ""}</p>}
        {year === curYear && s.early > 0 && <p className="text-xs text-amber-700 mt-1">발생일보다 먼저 쓴 휴가가 {fmtDays(s.early)} 있어요 (발생일 확인)</p>}
        {hint && <p className="text-xs text-muted-foreground mt-1">{hint}</p>}
      </CardContent>
    </Card>
  );
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const ROWS: { label: string; match: (r: LeaveRecordLike) => boolean }[] = [
  { label: "연차", match: (r) => r.kind === "use" && (r.category === "annual" || r.category === "monthly") },
  { label: "대체보상발생", match: (r) => r.kind === "occur" && (r.category === "replace" || r.category === "comp") },
  { label: "대체보상사용", match: (r) => r.kind === "use" && (r.category === "replace" || r.category === "comp") },
  { label: "장기근속", match: (r) => r.kind === "use" && r.category === "longterm" },
  { label: "기타", match: (r) => r.kind === "use" && r.category === "other" },
];

/** 월별 일자 표: 엑셀처럼 월마다 연차·대체보상발생·대체보상사용·장기근속·기타 줄, 1~31일 칸 */
type Cell = { date: string; days: number; rec: LeaveRecordLike };
/** 여러 날짜 사용(예: 5일)은 시작일에 몰아 두지 않고, 공휴일·쉬는 요일을 건너뛰며 하루씩 펼친다 */
function expandUseCells(records: LeaveRecordLike[], workDays: number[]): Cell[] {
  const work = new Set(workDays);
  const cells: Cell[] = [];
  for (const r of records) {
    if (r.kind !== "use" || r.days <= 1) { cells.push({ date: r.recordDate, days: r.days, rec: r }); continue; }
    let left = r.days;
    const d = new Date(`${r.recordDate}T00:00:00`);
    for (let guard = 0; left > 0.0005 && guard < 400; guard++, d.setDate(d.getDate() + 1)) {
      const ds = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      if (guard > 0 && (!work.has(d.getDay()) || holidayName(ds))) continue;
      const t = Math.min(1, left);
      cells.push({ date: ds, days: r3(t), rec: r });
      left = r3(left - t);
    }
  }
  return cells;
}

const CHART_SERIES = [
  { key: "main", label: "연차", color: "#3b82f6", match: (c: LeaveCategory) => c === "annual" || c === "monthly" },
  { key: "replace", label: "대체·보상", color: "#10b981", match: (c: LeaveCategory) => c === "replace" || c === "comp" },
  { key: "longterm", label: "장기근속", color: "#f59e0b", match: (c: LeaveCategory) => c === "longterm" },
  { key: "other", label: "기타", color: "#a855f7", match: (c: LeaveCategory) => c === "other" },
];

/** 월별 사용 일수를 휴가 종류별로 쌓은 막대그래프 */
function MonthlyChart({ year, records, workDays }: { year: number; records: LeaveRecordLike[]; workDays: number[] }) {
  const data = Array.from({ length: 12 }, (_, i) => ({ name: `${i + 1}월`, main: 0, replace: 0, longterm: 0, other: 0 } as Record<string, number | string>));
  for (const c of expandUseCells(records.filter((r) => r.kind === "use"), workDays)) {
    if (!c.date.startsWith(String(year))) continue;
    const row = data[Number(c.date.slice(5, 7)) - 1];
    const ser = CHART_SERIES.find((x) => x.match(c.rec.category));
    if (ser) row[ser.key] = r3(Number(row[ser.key]) + c.days);
  }
  const total = r3(data.reduce((n, d) => n + CHART_SERIES.reduce((m, x) => m + Number(d[x.key]), 0), 0));
  return (
    <div className="px-2 py-4">
      <p className="text-xs text-muted-foreground px-2 mb-2">{year}년 사용 합계 {fmtDays(total)} · 막대에 마우스를 올리면 일수가 보입니다</p>
      <div style={{ width: "100%", height: 260 }}>
        <ResponsiveContainer>
          <BarChart data={data} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="name" tick={{ fontSize: 12 }} />
            <YAxis tick={{ fontSize: 12 }} allowDecimals />
            <Tooltip formatter={(v: number, n: string) => [`${r3(v)}일`, n]} />
            <Legend wrapperStyle={{ fontSize: 12 }} />
            {CHART_SERIES.map((x) => <Bar key={x.key} dataKey={x.key} name={x.label} stackId="u" fill={x.color} />)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function MonthlyGrid({ year, records, workDays }: { year: number; records: LeaveRecordLike[]; workDays: number[] }) {
  const work = new Set(workDays);
  const cells = expandUseCells(records, workDays);
  const inYear = cells.filter((c) => c.date.startsWith(String(year)));
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(r3(n)));
  return (
    <div className="overflow-x-auto">
      <table className="text-xs border-collapse min-w-full">
        <thead>
          <tr className="text-muted-foreground">
            <th style={{ left: 0, width: 40, minWidth: 40, maxWidth: 40 }} className="sticky z-10 bg-card px-1 py-1.5 font-normal border-b">월</th>
            <th style={{ left: 40, width: 100, minWidth: 100, maxWidth: 100 }} className="sticky z-10 bg-card px-2 py-1.5 font-normal text-left border-b whitespace-nowrap">구분</th>
            {Array.from({ length: 31 }, (_, i) => <th key={i} className="w-7 min-w-7 px-0 py-1.5 font-normal border-b">{i + 1}</th>)}
            <th className="px-2 py-1.5 font-normal border-b whitespace-nowrap">합계</th>
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: 12 }, (_, mi) => {
            const m = mi + 1;
            const days = new Date(year, m, 0).getDate();
            return ROWS.map((row, ri) => {
              const list = inYear.filter((c) => Number(c.date.slice(5, 7)) === m && row.match(c.rec));
              const byDay = new Map<number, Cell[]>();
              for (const c of list) { const d = Number(c.date.slice(8, 10)); byDay.set(d, [...(byDay.get(d) ?? []), c]); }
              const total = r3(list.reduce((n, c) => n + c.days, 0));
              return (
                <tr key={`${m}-${ri}`} className={ri === ROWS.length - 1 ? "border-b-2 border-border" : "border-b border-border/40"}>
                  {ri === 0 && <td rowSpan={ROWS.length} style={{ left: 0, width: 40, minWidth: 40, maxWidth: 40 }} className="sticky z-10 bg-card text-center font-medium align-middle border-r">{m}월</td>}
                  <td style={{ left: 40, width: 100, minWidth: 100, maxWidth: 100 }} className="sticky z-10 bg-card px-2 py-1 whitespace-nowrap text-muted-foreground">{row.label}</td>
                  {Array.from({ length: 31 }, (_, di) => {
                    const d = di + 1;
                    if (d > days) return <td key={d} className="bg-muted" />;
                    const ds = `${year}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                    const off = !work.has(new Date(year, m - 1, d).getDay());
                    const hol = holidayName(ds);
                    const cell = byDay.get(d);
                    const sum = cell ? r3(cell.reduce((n, c) => n + c.days, 0)) : 0;
                    const tip = cell ? cell.map((c) => `${CATEGORY_LABEL[c.rec.category]} ${fmt(c.days)}일${c.rec.reason ? ` · ${c.rec.reason}` : ""}`).join("\n") : hol ?? "";
                    return (
                      <td key={d} title={tip} className={`text-center px-0 py-1 ${hol ? "bg-red-50" : off ? "bg-muted/60" : ""} ${cell ? (row.label === "대체보상발생" ? "bg-green-100 font-semibold text-green-800" : "bg-primary/15 font-semibold text-foreground") : ""}`}>
                        {cell ? fmt(sum) : ""}
                      </td>
                    );
                  })}
                  <td className={`px-2 text-right whitespace-nowrap ${total ? "font-semibold" : "text-muted-foreground"}`}>{fmt(total)}</td>
                </tr>
              );
            });
          })}
        </tbody>
      </table>
    </div>
  );
}

/** 이 해의 기록 목록 (삭제용) */
function RecordList({ year, records, onDelete }: { year: number; records: LeaveRecordLike[]; onDelete: (id: number) => void }) {
  const list = records.filter((r) => r.recordDate.startsWith(String(year))).sort((a, b) => b.recordDate.localeCompare(a.recordDate) || b.id - a.id);
  return (
    <details className="rounded-lg border bg-card">
      <summary className="cursor-pointer px-4 py-2.5 text-sm font-medium">{year}년 기록 목록 ({list.length}건) — 삭제할 때 열어 보세요</summary>
      {list.length === 0 ? <p className="px-4 py-4 text-sm text-muted-foreground">기록이 없습니다.</p> : list.map((r) => (
        <div key={r.id} className="flex items-center gap-3 px-4 py-2 border-t text-sm">
          <span className="whitespace-nowrap">{r.recordDate}</span>
          <span className="whitespace-nowrap w-28">{r.kind === "occur" ? "발생" : "사용"} · {CATEGORY_LABEL[r.category]}</span>
          <span className={`whitespace-nowrap ${r.kind === "occur" ? "text-green-700" : "text-red-600"}`}>{r.kind === "occur" ? "+" : "-"}{fmtDays(r.days)}</span>
          <span className="flex-1 text-muted-foreground truncate">{r.reason}{r.expireDate ? ` · ${r.expireDate}까지` : ""}</span>
          <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" title="삭제"
            onClick={() => { if (window.confirm("이 기록을 삭제할까요?")) onDelete(r.id); }}><Trash2 className="w-3.5 h-3.5" /></Button>
        </div>
      ))}
    </details>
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
  const [chatDlg, setChatDlg] = useState(false);
  const [view, setView] = useState<"table" | "chart">("table");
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
  const curYear = Number(today.slice(0, 4));
  const [year, setYear] = useState(curYear);
  const { data: workData } = trpc.localAuth.workDays.useQuery();
  const workDays = workData?.days ?? DEFAULT_WORK_DAYS;
  const empRecords = useMemo(() => (sel_ ? records.filter((r) => r.employeeId === sel_.id) : []), [records, sel_]);
  // 선택한 해 기준 요약(올해면 오늘 기준, 다른 해면 그해 12월 31일 기준)
  const ySum = useMemo(() => {
    if (!sel_) return null;
    const asOf = year === curYear ? today : `${year}-12-31`;
    return summarizeLeave({ joinDate: sel_.joinDate, contractEnd: sel_.contractEnd, leaveType: sel_.leaveType as LeaveType }, empRecords, asOf);
  }, [sel_, empRecords, year, curYear, today]);
  const firstYear = sel_ ? Number(sel_.joinDate.slice(0, 4)) : curYear;

  return (
    <div className="p-4 sm:p-6 max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold">연차 관리</h1>
          <p className="text-sm text-muted-foreground">직원별 연차휴가·대체 및 보상휴가·장기근속휴가·기타휴가의 발생과 사용, 남은 일수를 관리합니다.</p>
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
                  <Button size="sm" variant="outline" onClick={() => setChatDlg(true)}>채팅으로 입력</Button>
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

              <div className="flex items-center justify-center gap-2">
                <Button size="icon" variant="outline" className="h-8 w-8" disabled={year <= firstYear} onClick={() => setYear(year - 1)}>‹</Button>
                <span className="text-base font-semibold w-24 text-center">{year}년</span>
                <Button size="icon" variant="outline" className="h-8 w-8" disabled={year >= curYear + 1} onClick={() => setYear(year + 1)}>›</Button>
                {year !== curYear && <Button size="sm" variant="ghost" onClick={() => setYear(curYear)}>올해로</Button>}
              </div>

              {ySum && (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {ySum.main && <Stat title={CATEGORY_LABEL[mainCat]} s={ySum.main} year={year} curYear={curYear} hint={mainCat === "annual" ? "연말에 소멸" : undefined} />}
                  <Stat title="대체 및 보상휴가" s={ySum.replace} year={year} curYear={curYear} />
                  <Stat title="장기근속휴가" s={ySum.longterm} year={year} curYear={curYear} />
                  <Stat title="기타휴가" s={ySum.other} year={year} curYear={curYear} />
                </div>
              )}

              <Card>
                <CardContent className="p-0">
                  <div className="px-4 py-2.5 border-b text-sm font-medium flex items-center justify-between">
                    <span>{year}년 월별 사용 내역</span>
                    <div className="flex items-center gap-3">
                      {view === "table" && <span className="text-xs font-normal text-muted-foreground hidden md:inline">칸에 마우스를 올리면 사유 · 회색=쉬는 요일, 붉은색=공휴일</span>}
                      <div className="inline-flex rounded-md border overflow-hidden text-xs font-normal">
                        <button className={`px-2.5 py-1 ${view === "table" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setView("table")}>표</button>
                        <button className={`px-2.5 py-1 ${view === "chart" ? "bg-primary text-primary-foreground" : ""}`} onClick={() => setView("chart")}>그래프</button>
                      </div>
                    </div>
                  </div>
                  {view === "table"
                    ? <MonthlyGrid year={year} records={empRecords} workDays={workDays} />
                    : <MonthlyChart year={year} records={empRecords} workDays={workDays} />}
                </CardContent>
              </Card>
              <RecordList year={year} records={empRecords} onDelete={(id) => delRec.mutate({ id })} />
            </div>
          )}
        </div>
      )}

      {empDlg.open && <EmployeeDialog open emp={empDlg.emp} onClose={() => setEmpDlg({ open: false, emp: null })} />}
      {useDlg && sel_ && <UseDialog open emp={sel_} mainCat={mainCat} onClose={() => setUseDlg(false)} />}
      {chatDlg && sel_ && <ChatDialog emp={sel_} mainCat={mainCat} onClose={() => setChatDlg(false)} />}
      {importDlg && sel_ && <ImportDialog emp={sel_} mainCat={mainCat} existing={records} onClose={() => setImportDlg(false)} />}
      {occurDlg && sel_ && <OccurDialog open emp={sel_} onClose={() => setOccurDlg(false)} />}
    </div>
  );
}

