import { describe, it, expect, vi } from "vitest";
import { validateFiles, startWhenReady } from "../lib/upload-rules";

const f = (over: object = {}) => ({ name: "a.mp4", type: "video/mp4", size: 1000, duration: 60, ...over });

describe("validateFiles", () => {
  it("accepts 1 to 6 MP4/MOV files", () => {
    expect(validateFiles([f()])).toBeNull();
    expect(validateFiles([f({ name: "b.MOV", type: "video/quicktime" })])).toBeNull();
  });
  it("rejects a 7-file selection", () => expect(validateFiles(Array.from({ length: 7 }, () => f()))).toMatch(/6/));
  it("rejects empty selection", () => expect(validateFiles([])).toMatch(/al menos/));
  it("rejects an 11-min file", () => expect(validateFiles([f({ duration: 660 })])).toMatch(/10 minutos/));
  it("rejects files over 1 GB", () => expect(validateFiles([f({ size: 1.1 * 1024 ** 3 })])).toMatch(/1 GB/));
  it("rejects other formats", () => expect(validateFiles([f({ name: "a.avi", type: "video/x-msvideo" })])).toMatch(/MP4 o MOV/));
});

describe("startWhenReady", () => {
  it("does not call start while one file has uploaded=false", async () => {
    const start = vi.fn();
    const r = await startWhenReady([{ uploaded: true }, { uploaded: false }], start);
    expect(start).not.toHaveBeenCalled();
    expect(r).toMatch(/subi[eé]ndo/);
  });
  it("calls start when all are uploaded", async () => {
    const start = vi.fn(async () => {});
    expect(await startWhenReady([{ uploaded: true }], start)).toBeNull();
    expect(start).toHaveBeenCalledOnce();
  });
});
