/**
 * Rules for files suppliers upload to their assessment. Used by the browser
 * (to refuse a file before uploading it) and by the server (which decides).
 * No Next.js or Supabase code here, so it can be tested and run anywhere.
 */

export const MB = 1024 * 1024;
export const MAX_FILE_BYTES = 10 * MB;
export const MAX_VIDEO_BYTES = 50 * MB;
export const BUCKET = "partner-documents";

const DOCUMENTS = ["pdf", "doc", "docx", "xls", "xlsx", "csv"];
const IMAGES = ["jpg", "jpeg", "png", "webp", "heic", "heif"];
const VIDEOS = ["mp4", "mov", "webm", "mkv", "m4v", "3gp"];

export interface FileFacts {
  name: string;
  size: number;
}

function extension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot < 0 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isVideo(name: string): boolean {
  return VIDEOS.includes(extension(name));
}

export function maxBytesFor(name: string): number {
  return isVideo(name) ? MAX_VIDEO_BYTES : MAX_FILE_BYTES;
}

/** The limit as people read it: "10 MB". */
export function limitLabel(bytes: number): string {
  return `${String(Math.round(bytes / MB))} MB`;
}

/** A file's size as people read it: "10.5 MB". */
export function sizeLabel(bytes: number): string {
  return `${String(Number((bytes / MB).toFixed(1)))} MB`;
}

/** Null when the file may be uploaded, otherwise a message for the supplier. */
export function fileProblem(file: FileFacts): string | null {
  const ext = extension(file.name);
  if (![...DOCUMENTS, ...IMAGES, ...VIDEOS].includes(ext)) {
    return `"${file.name}" can't be uploaded. Use a PDF, photo, Word or Excel file, or a video.`;
  }
  if (file.size <= 0) return `"${file.name}" is empty.`;
  const max = maxBytesFor(file.name);
  if (file.size > max) {
    const kind = isVideo(file.name) ? "Videos" : "Files";
    return `"${file.name}" is ${sizeLabel(file.size)}. ${kind} can be up to ${limitLabel(max)}.`;
  }
  return null;
}

/** Where a file is stored: inside the invitation's folder, with a safe name. */
export function storagePath(invitationId: string, fileName: string, now: Date, nonce: string): string {
  const clean = fileName
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/\.{2,}/g, "_")
    .slice(-120);
  return `${invitationId}/${String(now.getTime())}_${nonce}_${clean}`;
}

/** A path the browser sends back must be one of this invitation's files. */
export function pathBelongsTo(path: string, invitationId: string): boolean {
  const prefix = `${invitationId}/`;
  return path.startsWith(prefix) && !path.includes("..") && !path.slice(prefix.length).includes("/");
}
