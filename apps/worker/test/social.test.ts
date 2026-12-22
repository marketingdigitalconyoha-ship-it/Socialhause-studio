import { describe, it, expect, vi } from "vitest";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ADAPTERS, PublishError, tiktokChunks, type PublishCtx } from "../src/social";

const json = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers: { "content-type": "application/json", ...headers } });
const dir = mkdtempSync(join(tmpdir(), "sh-social-"));
const file = join(dir, "v.mp4");
writeFileSync(file, Buffer.alloc(1024, 1));

function ctx(over: Partial<PublishCtx> = {}): PublishCtx {
  return {
    accessToken: "TOKEN",
    externalId: "ACC",
    settings: {},
    post: { id: "p1", title: "3 hábitos", format: "reel", caption: "Hola", hashtags: ["#ugc"], platform_options: {} },
    media: { video: { url: "https://signed/v.mp4", path: file, size: 1024 }, images: [] },
    fetchFn: vi.fn() as any,
    sleep: async () => {},
    ...over,
  };
}

describe("Instagram", () => {
  it("publishes a reel: container → wait FINISHED → publish → permalink", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ id: "C1" }))
      .mockResolvedValueOnce(json({ status_code: "IN_PROGRESS" }))
      .mockResolvedValueOnce(json({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(json({ id: "M1" }))
      .mockResolvedValueOnce(json({ permalink: "https://instagram.com/reel/M1" }));
    const r = await ADAPTERS.Instagram(ctx({ fetchFn }));
    expect(r).toEqual({ externalId: "M1", permalink: "https://instagram.com/reel/M1", note: null });
    const body = new URLSearchParams((fetchFn.mock.calls[0] as any)[1].body);
    expect(body.get("media_type")).toBe("REELS");
    expect(body.get("video_url")).toBe("https://signed/v.mp4");
    expect(body.get("caption")).toContain("#ugc");
  });
  it("carousel creates one child per image then a CAROUSEL container", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ id: "K1" })).mockResolvedValueOnce(json({ id: "K2" }))
      .mockResolvedValueOnce(json({ id: "C" })).mockResolvedValueOnce(json({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(json({ id: "M" })).mockResolvedValueOnce(json({ permalink: "https://instagram.com/p/M" }));
    await ADAPTERS.Instagram(ctx({ fetchFn, post: { ...ctx().post, format: "carrusel" }, media: { images: [{ url: "https://a" }, { url: "https://b" }] } }));
    const third = new URLSearchParams((fetchFn.mock.calls[2] as any)[1].body);
    expect(third.get("media_type")).toBe("CAROUSEL");
    expect(third.get("children")).toBe("K1,K2");
  });
  it("a container in ERROR is a permanent failure", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ id: "C1" })).mockResolvedValueOnce(json({ status_code: "ERROR" }));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "permanent" });
  });
  it("an expired token is an auth failure", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: { message: "Error validating access token", type: "OAuthException", code: 190 } }, 400));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "auth" });
  });
  it("a rate limit is transient", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: { message: "limit", code: 4 } }, 429));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "transient" });
  });
});

describe("Facebook", () => {
  it("photo post uses the page photos edge", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ id: "PH", post_id: "PAGE_POST" }));
    const r = await ADAPTERS.Facebook(ctx({ fetchFn, post: { ...ctx().post, format: "post" }, media: { images: [{ url: "https://img" }] } }));
    expect((fetchFn.mock.calls[0] as any)[0]).toContain("/ACC/photos");
    expect(r.externalId).toBe("PAGE_POST");
  });
  it("reel: start → upload by file_url → finish", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ video_id: "V1", upload_url: "https://rupload.facebook.com/video-upload/V1" }))
      .mockResolvedValueOnce(json({ success: true }))
      .mockResolvedValueOnce(json({ success: true }));
    const r = await ADAPTERS.Facebook(ctx({ fetchFn }));
    expect((fetchFn.mock.calls[1] as any)[1].headers.file_url).toBe("https://signed/v.mp4");
    expect((fetchFn.mock.calls[2] as any)[0]).toContain("upload_phase=finish");
    expect(r.permalink).toBe("https://www.facebook.com/reel/V1");
  });
});

describe("TikTok", () => {
  it("chunks: files up to 64 MB go whole; bigger ones use 10 MB chunks with the remainder in the last", () => {
    expect(tiktokChunks(3_000_000)).toEqual({ chunkSize: 3_000_000, total: 1 });
    expect(tiktokChunks(25 * 1024 * 1024)).toEqual({ chunkSize: 25 * 1024 * 1024, total: 1 });
    expect(tiktokChunks(75 * 1024 * 1024 + 5)).toEqual({ chunkSize: 10 * 1024 * 1024, total: 7 });
  });
  it("refuses a privacy level the creator does not offer", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ data: { privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }));
    await expect(ADAPTERS.TikTok(ctx({ fetchFn, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "PUBLIC_TO_EVERYONE" } } } }))).rejects.toMatchObject({ kind: "permanent" });
  });
  it("posts with FILE_UPLOAD and waits for PUBLISH_COMPLETE", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ data: { privacy_level_options: ["SELF_ONLY", "PUBLIC_TO_EVERYONE"] }, error: { code: "ok" } }))
      .mockResolvedValueOnce(json({ data: { publish_id: "PUB", upload_url: "https://upload.tiktok/x" }, error: { code: "ok" } }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(json({ data: { status: "PROCESSING_UPLOAD" }, error: { code: "ok" } }))
      .mockResolvedValueOnce(json({ data: { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [7123] }, error: { code: "ok" } }));
    const r = await ADAPTERS.TikTok(ctx({ fetchFn, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "PUBLIC_TO_EVERYONE", allow_comment: true } } } }));
    const init = JSON.parse((fetchFn.mock.calls[1] as any)[1].body);
    expect(init.source_info).toMatchObject({ source: "FILE_UPLOAD", video_size: 1024, total_chunk_count: 1 });
    expect(init.post_info).toMatchObject({ privacy_level: "PUBLIC_TO_EVERYONE", disable_comment: false });
    expect((fetchFn.mock.calls[2] as any)[1].headers["Content-Range"]).toBe("bytes 0-1023/1024");
    expect(r.externalId).toBe("7123");
  });
  it("unaudited client error explains the restriction", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ data: { privacy_level_options: ["PUBLIC_TO_EVERYONE"] }, error: { code: "ok" } }))
      .mockResolvedValueOnce(json({ error: { code: "unaudited_client_can_only_post_to_private_accounts", message: "x" } }, 403));
    await expect(ADAPTERS.TikTok(ctx({ fetchFn, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "PUBLIC_TO_EVERYONE" } } } }))).rejects.toThrow(/auditor/);
  });
});

describe("YouTube", () => {
  it("resumable upload and notes when YouTube keeps it private", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 200, headers: { location: "https://upload.youtube/session" } }))
      .mockResolvedValueOnce(json({ id: "YT1", status: { privacyStatus: "private" } }));
    const r = await ADAPTERS.YouTube(ctx({ fetchFn }));
    const meta = JSON.parse((fetchFn.mock.calls[0] as any)[1].body);
    expect(meta.status.privacyStatus).toBe("public");
    expect(meta.snippet.title.length).toBeLessThanOrEqual(100);
    expect(r).toMatchObject({ externalId: "YT1", permalink: "https://youtube.com/shorts/YT1" });
    expect(r.note).toMatch(/privad/);
  });
});

describe("Pinterest", () => {
  it("needs a board", async () => {
    await expect(ADAPTERS.Pinterest(ctx({ post: { ...ctx().post, format: "post" }, media: { images: [{ url: "https://img" }] } }))).rejects.toThrow(/tablero/);
  });
  it("carousel pin uses multiple_image_urls with at most 5 images", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ id: "PIN1" }));
    const imgs = Array.from({ length: 7 }, (_, i) => ({ url: `https://i/${i}` }));
    const r = await ADAPTERS.Pinterest(ctx({ fetchFn, settings: { board_id: "B1" }, post: { ...ctx().post, format: "carrusel" }, media: { images: imgs } }));
    const body = JSON.parse((fetchFn.mock.calls[0] as any)[1].body);
    expect(body.media_source.source_type).toBe("multiple_image_urls");
    expect(body.media_source.items).toHaveLength(5);
    expect(r.note).toMatch(/5/);
  });
  it("trial access error explains Standard access", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ code: 29, message: "Apps with Trial access may not create Pins in production" }, 403));
    await expect(ADAPTERS.Pinterest(ctx({ fetchFn, settings: { board_id: "B1" }, post: { ...ctx().post, format: "post" }, media: { images: [{ url: "https://img" }] } }))).rejects.toThrow(/estándar/);
  });
});

it("errors never leak the access token", async () => {
  const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: { message: "bad token TOKEN here" } }, 400));
  try {
    await ADAPTERS.Instagram(ctx({ fetchFn }));
  } catch (e) {
    expect(e).toBeInstanceOf(PublishError);
    expect((e as Error).message).not.toContain("TOKEN");
  }
});

describe("review fixes", () => {
  it("a failure after Instagram accepted the publish is uncertain, never retried", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ id: "C1" }))
      .mockResolvedValueOnce(json({ status_code: "FINISHED" }))
      .mockResolvedValueOnce(json({ error: { message: "oops" } }, 502));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "uncertain" });
  });
  it("TikTok: a status error after the upload is uncertain", async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ data: { privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 600 }, error: { code: "ok" } }))
      .mockResolvedValueOnce(json({ data: { publish_id: "PUB", upload_url: "https://upload.tiktok/x" }, error: { code: "ok" } }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockRejectedValueOnce(new Error("network"));
    await expect(ADAPTERS.TikTok(ctx({ fetchFn, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "SELF_ONLY" } } } }))).rejects.toMatchObject({ kind: "uncertain" });
  });
  it("TikTok refuses a video longer than the account allows", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ data: { privacy_level_options: ["SELF_ONLY"], max_video_post_duration_sec: 60 }, error: { code: "ok" } }));
    const media = { video: { url: "https://s/v.mp4", path: file, size: 1024, duration: 95 }, images: [] };
    await expect(ADAPTERS.TikTok(ctx({ fetchFn, media, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "SELF_ONLY" } } } }))).rejects.toThrow(/60 s/);
  });
  it("TikTok sends .mov files as video/quicktime", async () => {
    const mov = join(dir, "v.mov");
    writeFileSync(mov, Buffer.alloc(100, 1));
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(json({ data: { privacy_level_options: ["SELF_ONLY"] }, error: { code: "ok" } }))
      .mockResolvedValueOnce(json({ data: { publish_id: "PUB", upload_url: "https://upload.tiktok/x" }, error: { code: "ok" } }))
      .mockResolvedValueOnce(new Response(null, { status: 201 }))
      .mockResolvedValueOnce(json({ data: { status: "PUBLISH_COMPLETE", publicaly_available_post_id: [1] }, error: { code: "ok" } }));
    await ADAPTERS.TikTok(ctx({ fetchFn, media: { video: { url: "u", path: mov, size: 100 }, images: [] }, post: { ...ctx().post, platform_options: { tiktok: { privacy_level: "SELF_ONLY" } } } }));
    expect((fetchFn.mock.calls[2] as any)[1].headers["Content-Type"]).toBe("video/quicktime");
  });
  it("a Meta OAuthException with code 100 is a content error, not an expired session", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: { message: "Invalid parameter", type: "OAuthException", code: 100 } }, 400));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "permanent" });
  });
  it("a Meta error flagged is_transient is retried", async () => {
    const fetchFn = vi.fn().mockResolvedValueOnce(json({ error: { message: "temporary", type: "OAuthException", code: 2, is_transient: true } }, 400));
    await expect(ADAPTERS.Instagram(ctx({ fetchFn }))).rejects.toMatchObject({ kind: "transient" });
  });
});
