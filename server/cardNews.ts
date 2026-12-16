// 카드뉴스 제작기(client/public/cardnews-tool)의 서버 쪽: 센터 정보 정리와 AI 문구 요청 만들기.
// 사진 얼굴 가림·카드 그리기·소식지 HTML 만들기는 모두 브라우저에서 하고, 서버는 로고 보관과 AI 호출만 맡는다.

export type CardCenter = {
  name: string;
  color: string;
  handle: string;
  logoData: string;
  logoPos: "tl" | "tr" | "bl" | "br";
  logoSize: number;
};

/** 로고 PNG(data URI) 최대 길이. 제작기는 로고를 줄여서 저장하므로 보통 수백 KB 이하다. */
export const MAX_LOGO_CHARS = 1_500_000;
/** AI에 함께 보낼 수 있는 사진 수와 한 장의 최대 길이(data URI). 제작기는 1024px JPEG로 줄여 보낸다. */
export const MAX_AI_IMAGES = 6;
export const MAX_AI_IMAGE_CHARS = 2_000_000;

const DEFAULT_CENTER: CardCenter = { name: "", color: "#1a7f6b", handle: "", logoData: "", logoPos: "tl", logoSize: 100 };
const POS = new Set(["tl", "tr", "bl", "br"]);
const PNG_RE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max) : "");

/** 브라우저가 보낸 센터 정보를 저장해도 되는 모양으로 고친다. 모르는 값은 기본값으로 바꾼다. */
export function sanitizeCenter(input: unknown): CardCenter {
  const o = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const color = typeof o.color === "string" && /^#[0-9a-fA-F]{6}$/.test(o.color) ? o.color.toLowerCase() : DEFAULT_CENTER.color;
  const logo = typeof o.logoData === "string" && o.logoData.length <= MAX_LOGO_CHARS && PNG_RE.test(o.logoData) ? o.logoData : "";
  const pos = typeof o.logoPos === "string" && POS.has(o.logoPos) ? (o.logoPos as CardCenter["logoPos"]) : DEFAULT_CENTER.logoPos;
  const n = Number(o.logoSize);
  const size = Number.isFinite(n) ? Math.min(160, Math.max(60, Math.round(n))) : DEFAULT_CENTER.logoSize;
  return { name: str(o.name, 60), color, handle: str(o.handle, 60), logoData: logo, logoPos: pos, logoSize: size };
}

/** DB에 저장된 JSON을 다시 읽는다. 깨진 값이면 null. */
export function parseCenterJson(json: string | null | undefined): CardCenter | null {
  if (!json) return null;
  try {
    return sanitizeCenter(JSON.parse(json));
  } catch {
    return null;
  }
}

const AI_SYSTEM =
  "너는 복지관·지역 센터의 SNS와 소식지 담당자를 돕는다. 사용자가 적은 규칙을 그대로 지키고, 요청한 JSON 한 개만 답한다. 설명이나 코드 블록 표시는 붙이지 않는다.";

/** 제작기의 AI 요청을 LLM 메시지로 바꾼다. 사진은 얼굴을 가린 뒤 줄인 JPEG만 받는다. */
export function buildCardNewsMessages(prompt: string, images: string[]) {
  const pics = images.filter((u) => /^data:image\/(jpeg|png);base64,/.test(u)).slice(0, MAX_AI_IMAGES);
  const user = pics.length
    ? [{ type: "text" as const, text: prompt }, ...pics.map((url) => ({ type: "image_url" as const, image_url: { url } }))]
    : prompt;
  return [
    { role: "system" as const, content: AI_SYSTEM },
    { role: "user" as const, content: user },
  ];
}
