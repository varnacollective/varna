import { describe, expect, it } from "vitest";
import {
  LIMITS,
  MAX_FILE_BYTES,
  MAX_VIDEO_BYTES,
  MB,
  contentMatches,
  fileProblem,
  isVideo,
  limitLabel,
  limitMessage,
  pathBelongsTo,
  storagePath,
} from "@/lib/supplier-uploads/rules";

describe("supplier upload rules", () => {
  it("allows documents and photos up to 10 MB", () => {
    expect(fileProblem({ name: "gst.pdf", size: MAX_FILE_BYTES })).toBeNull();
    expect(fileProblem({ name: "photo.JPG", size: 3 * MB })).toBeNull();
    expect(fileProblem({ name: "scan.pdf", size: 10.5 * MB })).toBe('"scan.pdf" is 10.5 MB. Files can be up to 10 MB.');
    expect(fileProblem({ name: "big.pdf", size: 24 * MB })).toBe('"big.pdf" is 24 MB. Files can be up to 10 MB.');
  });

  it("allows videos up to 50 MB", () => {
    expect(isVideo("process.MOV")).toBe(true);
    expect(fileProblem({ name: "process.mp4", size: MAX_VIDEO_BYTES })).toBeNull();
    expect(fileProblem({ name: "process.mp4", size: 80 * MB })).toBe('"process.mp4" is 80 MB. Videos can be up to 50 MB.');
  });

  it("refuses other file types and empty files", () => {
    expect(fileProblem({ name: "run.exe", size: 100 })).toMatch(/can't be uploaded/);
    expect(fileProblem({ name: "noextension", size: 100 })).toMatch(/can't be uploaded/);
    expect(fileProblem({ name: "empty.pdf", size: 0 })).toBe('"empty.pdf" is empty.');
  });

  it("labels limits in whole MB", () => {
    expect(limitLabel(MAX_FILE_BYTES)).toBe("10 MB");
    expect(limitLabel(MAX_VIDEO_BYTES)).toBe("50 MB");
  });

  it("stores files inside the invitation's folder with a safe name", () => {
    const path = storagePath("inv-1", "../My GST (final).pdf", new Date(1000), "abc");
    expect(path).toBe("inv-1/1000_abc___My_GST__final_.pdf");
    expect(pathBelongsTo(path, "inv-1")).toBe(true);
    expect(pathBelongsTo("inv-1/../inv-2/x.pdf", "inv-1")).toBe(false);
    const ok = storagePath("inv-1", "gst.pdf", new Date(1000), "abc");
    expect(pathBelongsTo(ok, "inv-1")).toBe(true);
  });

  it("refuses paths from another invitation or a sub-folder", () => {
    expect(pathBelongsTo("inv-2/1_a_gst.pdf", "inv-1")).toBe(false);
    expect(pathBelongsTo("inv-1/sub/gst.pdf", "inv-1")).toBe(false);
    expect(pathBelongsTo("inv-10/1_a_gst.pdf", "inv-1")).toBe(false);
  });
});

describe("content check", () => {
  const bytes = (...b: number[]) => new Uint8Array(b);
  const text = (s: string) => new TextEncoder().encode(s);

  it("accepts files whose content matches their name", () => {
    expect(contentMatches("gst.pdf", text("%PDF-1.7\n..."))).toBe(true);
    expect(contentMatches("photo.JPG", bytes(0xff, 0xd8, 0xff, 0xe0))).toBe(true);
    expect(contentMatches("photo.png", bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(true);
    expect(contentMatches("photo.webp", text("RIFF\0\0\0\0WEBPVP8 "))).toBe(true);
    expect(contentMatches("photo.heic", text("\0\0\0\x18ftypheic"))).toBe(true);
    expect(contentMatches("video.mp4", text("\0\0\0\x20ftypisom"))).toBe(true);
    expect(contentMatches("video.mov", text("\0\0\0\x08wide"))).toBe(true);
    expect(contentMatches("video.webm", bytes(0x1a, 0x45, 0xdf, 0xa3, 1))).toBe(true);
    expect(contentMatches("report.docx", bytes(0x50, 0x4b, 0x03, 0x04, 0x14))).toBe(true);
    expect(contentMatches("data.csv", text("name,amount\r\nWater,12\n"))).toBe(true);
  });

  it("refuses a harmful file renamed to look harmless", () => {
    const windowsProgram = text("MZ\x90\0\x03\0\0\0");
    expect(contentMatches("certificate.pdf", windowsProgram)).toBe(false);
    expect(contentMatches("photo.jpg", windowsProgram)).toBe(false);
    expect(contentMatches("report.docx", windowsProgram)).toBe(false);
    expect(contentMatches("data.csv", windowsProgram)).toBe(false);
    expect(contentMatches("video.mp4", windowsProgram)).toBe(false);
  });

  it("refuses old Office formats, which can carry macros", () => {
    expect(fileProblem({ name: "policy.doc", size: 1000 })).toMatch(/can't be uploaded/);
    expect(fileProblem({ name: "sheet.xls", size: 1000 })).toMatch(/can't be uploaded/);
    expect(contentMatches("policy.doc", bytes(0xd0, 0xcf, 0x11, 0xe0))).toBe(false);
  });
});

describe("per-supplier limits", () => {
  it("explains each limit plainly", () => {
    expect(limitMessage("files")).toBe(`You've reached the limit of ${String(LIMITS.maxFiles)} files. Remove a file you don't need, or email us.`);
    expect(limitMessage("bytes")).toBe("You've reached the 200 MB limit for your files. Remove a file you don't need, or email us.");
    expect(limitMessage("links_per_hour")).toMatch(/last hour/);
    expect(limitMessage("open_uploads")).toMatch(/other uploads to finish/);
  });
});
