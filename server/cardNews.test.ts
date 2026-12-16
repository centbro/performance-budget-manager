import { describe, expect, it } from "vitest";
import { buildCardNewsMessages, MAX_AI_IMAGES, MAX_LOGO_CHARS, parseCenterJson, sanitizeCenter } from "./cardNews";
import { AI_FEATURES, checkAiAccess } from "../shared/plans";

const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

describe("sanitizeCenter", () => {
  it("keeps valid values", () => {
    const c = sanitizeCenter({ name: " 화성시외국인복지센터 ", color: "#1A7F6B", handle: "@hwaseong", logoData: PNG, logoPos: "br", logoSize: 120 });
    expect(c).toEqual({ name: "화성시외국인복지센터", color: "#1a7f6b", handle: "@hwaseong", logoData: PNG, logoPos: "br", logoSize: 120 });
  });

  it("replaces bad values with defaults", () => {
    const c = sanitizeCenter({ name: 5, color: "red", logoData: "data:image/svg+xml;base64,PHN2Zz4=", logoPos: "middle", logoSize: "x" });
    expect(c).toEqual({ name: "", color: "#1a7f6b", handle: "", logoData: "", logoPos: "tl", logoSize: 100 });
  });

  it("drops a logo that is not a PNG data URI or is too long", () => {
    expect(sanitizeCenter({ logoData: "https://example.com/logo.png" }).logoData).toBe("");
    expect(sanitizeCenter({ logoData: "data:image/png;base64," + "A".repeat(MAX_LOGO_CHARS) }).logoData).toBe("");
    expect(sanitizeCenter({ logoData: PNG + "<script>" }).logoData).toBe("");
  });

  it("clamps logo size and trims long text", () => {
    expect(sanitizeCenter({ logoSize: 999 }).logoSize).toBe(160);
    expect(sanitizeCenter({ logoSize: 1 }).logoSize).toBe(60);
    expect(sanitizeCenter({ name: "가".repeat(100) }).name.length).toBe(60);
    expect(sanitizeCenter(null).color).toBe("#1a7f6b");
  });
});

describe("parseCenterJson", () => {
  it("reads saved JSON and rejects broken JSON", () => {
    expect(parseCenterJson(JSON.stringify({ name: "센터", logoData: PNG }))?.name).toBe("센터");
    expect(parseCenterJson("{oops")).toBeNull();
    expect(parseCenterJson("")).toBeNull();
  });
});

describe("buildCardNewsMessages", () => {
  it("sends text only when there are no photos", () => {
    const m = buildCardNewsMessages("문구 써 줘", []);
    expect(m[1]).toEqual({ role: "user", content: "문구 써 줘" });
  });

  it("attaches only jpeg/png data URIs, up to the limit", () => {
    const jpg = "data:image/jpeg;base64,/9j/AA==";
    const imgs = [jpg, "https://example.com/a.jpg", ...Array(MAX_AI_IMAGES + 2).fill(jpg)];
    const m = buildCardNewsMessages("사진 설명", imgs);
    const parts = m[1].content as Array<{ type: string }>;
    expect(parts[0]).toEqual({ type: "text", text: "사진 설명" });
    expect(parts.filter((p) => p.type === "image_url")).toHaveLength(MAX_AI_IMAGES);
  });
});

describe("card_news AI policy", () => {
  it("is open to pro with a monthly cap", () => {
    expect(AI_FEATURES.card_news.premiumOnly).toBe(false);
    const cap = AI_FEATURES.card_news.monthly.pro!;
    expect(checkAiAccess({ role: "user", plan: "pro", accessUntil: null, feature: "card_news", usedThisFeature: cap - 1, usedTotal: 0 }).ok).toBe(true);
    expect(checkAiAccess({ role: "user", plan: "pro", accessUntil: null, feature: "card_news", usedThisFeature: cap, usedTotal: 0 }).ok).toBe(false);
    expect(checkAiAccess({ role: "user", plan: "premium", accessUntil: null, feature: "card_news", usedThisFeature: 999, usedTotal: 0 }).ok).toBe(true);
  });
});
