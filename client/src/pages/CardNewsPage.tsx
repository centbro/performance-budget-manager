import { useEffect, useState } from "react";
import { ExternalLink, Newspaper } from "lucide-react";
import DashboardLayout from "@/components/DashboardLayout";
import { Spinner } from "@/components/ui/spinner";
import { trpc } from "@/lib/trpc";
import { useAuthContext } from "../App";

/** 제작기 화면(정적 파일). 사진 얼굴 가림·카드·소식지 만들기는 모두 이 안에서 브라우저로 처리한다. */
const TOOL_URL = "/cardnews-tool/index.html";
const CENTER_KEY = "cn.center.v1";
const OWNER_KEY = "cn.owner.v1";
/** 계정이 바뀌면 지우는 브라우저 저장값(소식지 글·연락처, 화면 설정) */
const PER_ACCOUNT_KEYS = ["cn.nl.v1", "cn.prefs.v1", "cn.mode.v1"];

/** 제작기를 열기 전에 이 계정의 센터 정보(로고 포함)를 브라우저 저장소에 넣어 둔다. */
function prepareStorage(userId: number | undefined, center: unknown | null) {
  try {
    const owner = userId ? String(userId) : "";
    if (localStorage.getItem(OWNER_KEY) !== owner) {
      PER_ACCOUNT_KEYS.forEach((k) => localStorage.removeItem(k));
      localStorage.setItem(OWNER_KEY, owner);
    }
    if (center) localStorage.setItem(CENTER_KEY, JSON.stringify(center));
    else localStorage.removeItem(CENTER_KEY);
  } catch {
    /* 저장소를 못 쓰는 브라우저: 제작기는 기본값으로 열린다 */
  }
}

export default function CardNewsPage() {
  const { user } = useAuthContext();
  const q = trpc.cardNews.getCenter.useQuery(undefined, { refetchOnWindowFocus: false, staleTime: Infinity, retry: 1 });
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (ready || q.isLoading) return;
    prepareStorage(user?.id, q.data?.center ?? null);
    setReady(true);
  }, [ready, q.isLoading, q.data, user?.id]);

  return (
    <DashboardLayout>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Newspaper className="h-5 w-5" />
          <h1 className="text-xl font-bold">카드뉴스·소식지</h1>
          <a href={TOOL_URL} target="_blank" rel="noopener" className="ml-auto inline-flex items-center gap-1 text-sm text-muted-foreground hover:underline">
            새 창에서 열기 <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
        <p className="text-sm text-muted-foreground">
          행사 사진을 넣으면 얼굴을 가리고 SNS용 카드뉴스와 메일용 월간 소식지를 만들어요. 사진은 이 컴퓨터 안에서만 처리하고, AI 문구를 만들 때만 얼굴을 가린 사진을 보내요. 센터 로고는 계정에 저장돼요.
        </p>
        {q.isError && (
          <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900">
            저장해 둔 센터 정보를 불러오지 못했어요. 새로고침해 보시고, 계속되면 의견 게시판에 알려 주세요.
          </p>
        )}
        {ready ? (
          <iframe
            src={TOOL_URL}
            title="카드뉴스·소식지 제작기"
            className="w-full rounded-lg border bg-white"
            style={{ height: "calc(100vh - 170px)", minHeight: 600 }}
            allow="clipboard-read; clipboard-write"
          />
        ) : (
          <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
            <Spinner /> 센터 정보를 불러오는 중…
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
