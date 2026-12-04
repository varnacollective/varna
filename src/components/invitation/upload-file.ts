import { fileProblem } from "@/lib/supplier-uploads/rules";
import type { PartnerDocument } from "./types";

export const CANT_OPEN =
  "We couldn't open this file. Please save it to your device first (for example in Downloads), then choose it from there.";
const STOPPED = "The upload stopped. Please check your internet and try again.";

/**
 * Uploads one file: the server checks it and gives a one-time link, the
 * browser sends the file straight to storage (reporting progress), then the
 * server records it. XMLHttpRequest, not fetch, because only it reports
 * upload progress.
 *
 * The file is copied into memory first. On Android the browser otherwise
 * reads it from the app that holds it (Recent, Drive…) only while sending,
 * and cancels the upload ("file changed") when that app's answer differs.
 * An upload that fails after it started is cancelled on the server at once,
 * so it never counts as still running.
 */
export async function uploadFile(
  slug: string,
  questionRef: string,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<PartnerDocument> {
  const problem = fileProblem({ name: file.name, size: file.size });
  if (problem) throw new Error(problem);

  const copy = await readIntoMemory(file);

  const base = `/api/invitation/${encodeURIComponent(slug)}/upload`;
  const start = await postJson(`${base}/start`, { questionRef, fileName: file.name, size: copy.size });
  const signedUrl = start.signedUrl;
  const path = start.path;
  if (typeof signedUrl !== "string" || typeof path !== "string") throw new Error("The upload couldn't start. Please try again.");

  try {
    await sendWithRetry(signedUrl, copy, file.name, onProgress);
    const finish = await postJson(`${base}/finish`, {
      questionRef,
      fileName: file.name,
      path,
      contentType: file.type,
    });
    if (typeof finish.document !== "object" || finish.document === null) throw new Error("The upload couldn't be saved.");
    return finish.document as PartnerDocument;
  } catch (err) {
    // Best effort: if this fails too, the server's clean-up removes it later.
    await postJson(`${base}/cancel`, { path }).catch(() => undefined);
    throw err;
  }
}

/** The file's bytes, read now, while the browser may still open it. */
async function readIntoMemory(file: File): Promise<Blob> {
  try {
    return new Blob([await file.arrayBuffer()], { type: file.type });
  } catch {
    throw new Error(CANT_OPEN);
  }
}

async function postJson(url: string, body: unknown): Promise<Record<string, unknown>> {
  let res: Response;
  try {
    res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw new Error("No connection. Please check your internet and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(typeof data.error === "string" ? data.error : "The upload failed. Please try again.");
  return data;
}

/** One more try when the connection drops; a refusal from storage isn't retried. */
async function sendWithRetry(signedUrl: string, data: Blob, name: string, onProgress: (fraction: number) => void): Promise<void> {
  try {
    await sendToStorage(signedUrl, data, name, onProgress);
  } catch (err) {
    if (!(err instanceof Error) || err.message !== STOPPED) throw err;
    onProgress(0);
    await sendToStorage(signedUrl, data, name, onProgress, true);
  }
}

/**
 * On a retry, "already exists" means the first try did arrive (only its
 * answer was lost); finishing checks the stored copy anyway.
 */
function sendToStorage(
  signedUrl: string,
  data: Blob,
  name: string,
  onProgress: (fraction: number) => void,
  retry = false,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", data, name);
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else if (retry && /duplicate|already exists/i.test(xhr.responseText)) resolve();
      else reject(new Error("The upload failed. Please try again."));
    };
    xhr.onerror = () => reject(new Error(STOPPED));
    xhr.send(form);
  });
}
