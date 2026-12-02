/**
 * Rules for files suppliers upload to their assessment. Used by the browser
 * (to refuse a file before uploading it) and by the server (which decides).
 * No Next.js or Supabase code here, so it can be tested and run anywhere.
 */

export const MB = 1024 * 1024;
export const MAX_FILE_BYTES = 10 * MB;
export const MAX_VIDEO_BYTES = 50 * MB;
export const BUCKET = "partner-documents";

/** Caps per supplier, so one account (even a hacked one) can't fill storage. */
export const LIMITS = {
  maxFiles: 50,
  maxBytes: 200 * MB,
  linksPerHour: 30,
  /** Uploads started but not finished, at once. */
  maxOpen: 5,
  /** An unfinished upload is deleted after this long (upload links last 2 hours). */
  openMinutes: 130,
} as const;

export type LimitHit = "links_per_hour" | "open_uploads" | "files" | "bytes";

/** What the supplier is told when a cap is reached. */
export function limitMessage(hit: LimitHit): string {
  switch (hit) {
    case "links_per_hour":
      return "You've uploaded a lot in the last hour. Please wait a while and try again.";
    case "open_uploads":
      return "Please wait for your other uploads to finish, then try again.";
    case "files":
      return `You've reached the limit of ${String(LIMITS.maxFiles)} files. Remove a file you don't need, or email us.`;
    case "bytes":
      return `You've reached the ${limitLabel(LIMITS.maxBytes)} limit for your files. Remove a file you don't need, or email us.`;
  }
}

// No .doc or .xls: the old Office formats can carry macros.
const DOCUMENTS = ["pdf", "docx", "xlsx", "csv"];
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
    return `"${file.name}" can't be uploaded. Use a PDF, photo, Word (.docx) or Excel (.xlsx) file, or a video.`;
  }
  if (file.size <= 0) return `"${file.name}" is empty.`;
  const max = maxBytesFor(file.name);
  if (file.size > max) {
    const kind = isVideo(file.name) ? "Videos" : "Files";
    return `"${file.name}" is ${sizeLabel(file.size)}. ${kind} can be up to ${limitLabel(max)}.`;
  }
  return null;
}

/** Bytes the content check reads from the start of a file. */
export const SNIFF_BYTES = 1024;

function startsWith(bytes: Uint8Array, at: number, ...expected: number[]): boolean {
  return expected.every((b, i) => bytes[at + i] === b);
}

/** Byte values of an ASCII marker such as "ftyp". */
function ascii(text: string): number[] {
  return Array.from({ length: text.length }, (_, i) => text.charCodeAt(i));
}

/**
 * Whether a file's first bytes match what its name says it is, so a harmful
 * file renamed to ".pdf" is refused. `bytes` is the start of the file.
 */
export function contentMatches(name: string, bytes: Uint8Array): boolean {
  const ftyp = startsWith(bytes, 4, ...ascii("ftyp"));
  switch (extension(name)) {
    case "pdf": {
      // The header may follow a little leading junk, as PDF readers allow.
      const head = String.fromCharCode(...bytes.slice(0, SNIFF_BYTES));
      return head.includes("%PDF-");
    }
    case "jpg":
    case "jpeg":
      return startsWith(bytes, 0, 0xff, 0xd8, 0xff);
    case "png":
      return startsWith(bytes, 0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
    case "webp":
      return startsWith(bytes, 0, ...ascii("RIFF")) && startsWith(bytes, 8, ...ascii("WEBP"));
    case "heic":
    case "heif":
    case "mp4":
    case "m4v":
    case "3gp":
      return ftyp;
    case "mov":
      return ftyp || ["moov", "mdat", "wide", "free", "skip", "pnot"].some((atom) => startsWith(bytes, 4, ...ascii(atom)));
    case "webm":
    case "mkv":
      return startsWith(bytes, 0, 0x1a, 0x45, 0xdf, 0xa3);
    case "docx":
    case "xlsx":
      return startsWith(bytes, 0, 0x50, 0x4b, 0x03, 0x04);
    case "csv":
      // Text: no control characters other than tab and line breaks.
      return bytes.length > 0 && bytes.every((b) => b >= 0x20 || b === 0x09 || b === 0x0a || b === 0x0d);
    default:
      return false;
  }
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
