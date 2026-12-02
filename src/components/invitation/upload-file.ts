import { fileProblem } from "@/lib/supplier-uploads/rules";
import type { PartnerDocument } from "./types";

/**
 * Uploads one file: the server checks it and gives a one-time link, the
 * browser sends the file straight to storage (reporting progress), then the
 * server records it. XMLHttpRequest, not fetch, because only it reports
 * upload progress.
 */
export async function uploadFile(
  slug: string,
  questionRef: string,
  file: File,
  onProgress: (fraction: number) => void,
): Promise<PartnerDocument> {
  const problem = fileProblem({ name: file.name, size: file.size });
  if (problem) throw new Error(problem);

  const base = `/api/invitation/${encodeURIComponent(slug)}/upload`;
  const start = await postJson(`${base}/start`, { questionRef, fileName: file.name, size: file.size });
  const signedUrl = start.signedUrl;
  const path = start.path;
  if (typeof signedUrl !== "string" || typeof path !== "string") throw new Error("The upload couldn't start. Please try again.");

  await sendToStorage(signedUrl, file, onProgress);

  const finish = await postJson(`${base}/finish`, {
    questionRef,
    fileName: file.name,
    path,
    contentType: file.type,
  });
  if (typeof finish.document !== "object" || finish.document === null) throw new Error("The upload couldn't be saved.");
  return finish.document as PartnerDocument;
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

function sendToStorage(signedUrl: string, file: File, onProgress: (fraction: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const form = new FormData();
    form.append("cacheControl", "3600");
    form.append("", file);
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", signedUrl);
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) onProgress(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error("The upload failed. Please try again."));
    };
    xhr.onerror = () => reject(new Error("The upload stopped. Please check your internet and try again."));
    xhr.send(form);
  });
}
