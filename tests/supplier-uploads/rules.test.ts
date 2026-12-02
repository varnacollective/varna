import { describe, expect, it } from "vitest";
import {
  MAX_FILE_BYTES,
  MAX_VIDEO_BYTES,
  MB,
  fileProblem,
  isVideo,
  limitLabel,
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
