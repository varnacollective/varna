import type { PartnerDocument } from "@/components/invitation/types";

/** A supplier's own file name that opens the file in a new tab. */
export function FileLink({ slug, doc, className = "" }: { slug: string; doc: PartnerDocument; className?: string }) {
  return (
    <a
      href={`/api/invitation/${encodeURIComponent(slug)}/files/${encodeURIComponent(doc.id)}`}
      target="_blank"
      rel="noopener noreferrer"
      className={`truncate underline decoration-[#C9BBAA] underline-offset-2 hover:text-[#9A4A2E] focus-visible:outline-2 focus-visible:outline-[#9A4A2E] ${className}`}
    >
      {doc.file_name}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  );
}
