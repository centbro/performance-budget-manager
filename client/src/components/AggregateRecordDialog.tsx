import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

const pad = (n: number) => String(n).padStart(2, "0");
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const num = (v: string) => Math.max(0, Math.floor(Number(v) || 0));

/** 참여자 명단 없이 남·여 인원 숫자만 넣는 실적 입력(사업보고회·행사처럼 이름이 필요 없는 사업용) */
export default function AggregateRecordDialog({ sub, onClose }: { sub: { id: number; name: string } | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const projectId = sub?.id ?? 0;
  const { data: rows = [] } = trpc.performance.aggregate.list.useQuery({ projectId }, { enabled: !!sub });
  const [date, setDate] = useState(today());
  const [count, setCount] = useState("1");
  const [male, setMale] = useState("");
  const [female, setFemale] = useState("");
  const [unknown, setUnknown] = useState("");
  const [extended, setExtended] = useState("");
  const [note, setNote] = useState("");

  const refresh = () => { utils.performance.aggregate.list.invalidate(); utils.performance.dashboardOverviewByQuarter.invalidate(); utils.performance.dashboardOverview.invalidate(); };
  const addMut = trpc.performance.aggregate.add.useMutation({
    onSuccess: () => { refresh(); toast.success("실적을 입력했습니다."); setMale(""); setFemale(""); setUnknown(""); setExtended(""); setNote(""); },
    onError: (e) => toast.error(e.message || "저장하지 못했습니다."),
  });
  const delMut = trpc.performance.aggregate.delete.useMutation({ onSuccess: refresh, onError: () => toast.error("삭제하지 못했습니다.") });

  const total = num(male) + num(female) + num(unknown);
  const submit = () => {
    if (!date) return toast.error("날짜를 선택해 주세요.");
    if (total <= 0) return toast.error("인원을 입력해 주세요.");
    addMut.mutate({ projectId, recordDate: date, count: Math.max(1, num(count)), male: num(male), female: num(female), unknown: num(unknown), extended: num(extended), note });
  };

  return (
    <Dialog open={!!sub} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>숫자로 실적 입력 · {sub?.name}</DialogTitle>
          <DialogDescription>이름 없이 인원 숫자만 넣으면 종합현황에 바로 더해집니다. 명단으로 입력한 참여자와 중복되는지는 따져 주지 않으니, 한 사업은 한 방식으로 입력하는 게 좋아요.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5"><Label>날짜</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>진행 횟수</Label><Input type="number" min={1} value={count} onChange={(e) => setCount(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>남 (명)</Label><Input type="number" min={0} value={male} onChange={(e) => setMale(e.target.value)} /></div>
          <div className="space-y-1.5"><Label>여 (명)</Label><Input type="number" min={0} value={female} onChange={(e) => setFemale(e.target.value)} /></div>
          <div className="space-y-1.5 col-span-2">
            <Label>성별 구분 못 한 인원 (명, 선택)</Label>
            <Input type="number" min={0} placeholder="남·여를 모르면 여기에 전체 인원만 적어도 됩니다" value={unknown} onChange={(e) => setUnknown(e.target.value)} />
          </div>
          <div className="space-y-1.5 col-span-2">
            <Label>연인원 (선택)</Label>
            <Input type="number" min={0} placeholder={`비우면 ${total}명(남+여)으로 계산`} value={extended} onChange={(e) => setExtended(e.target.value)} />
            <p className="text-[11px] text-muted-foreground">같은 사람이 여러 회 참여해 누적 인원이 다를 때만 적으세요.</p>
          </div>
          <div className="space-y-1.5 col-span-2"><Label>메모 (선택)</Label><Input maxLength={300} placeholder="예: 2026 사업보고회" value={note} onChange={(e) => setNote(e.target.value)} /></div>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">실인원 <b className="text-foreground">{total}</b>명 (남 {num(male)} · 여 {num(female)}{num(unknown) > 0 ? ` · 미구분 ${num(unknown)}` : ""})</span>
          <Button onClick={submit} disabled={addMut.isPending}>입력</Button>
        </div>

        {rows.length > 0 && (
          <div className="border-t pt-3 space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground">이 방식으로 입력한 기록</p>
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-2 text-sm rounded-md border px-2.5 py-1.5">
                <span className="text-xs text-muted-foreground w-20 shrink-0">{String(r.recordDate).slice(0, 10)}</span>
                <span className="flex-1 min-w-0 truncate">{r.male + r.female + r.unknown}명({r.unknown > 0 ? `남 ${r.male}·여 ${r.female}·미구분 ${r.unknown}` : `남 ${r.male}·여 ${r.female}`}) · {r.count}회{r.note ? ` · ${r.note}` : ""}</span>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-muted-foreground hover:text-destructive" title="삭제"
                  onClick={() => { if (window.confirm("이 기록을 삭제할까요?")) delMut.mutate({ id: r.id }); }}><Trash2 className="w-3.5 h-3.5" /></Button>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
