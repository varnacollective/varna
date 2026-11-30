/**
 * The little markdown the assistant writes: paragraphs, bullet and numbered
 * lists, **bold**, and [links](/path). Only links inside the dashboard are
 * kept; anything else stays plain text. No HTML is ever produced from text.
 */

export type Inline = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "link"; text: string; href: string };

export type Block = { kind: "paragraph"; inline: Inline[] } | { kind: "list"; ordered: boolean; items: Inline[][] };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d+[.)]\s+(.*)$/;

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", inline: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  for (const line of text.split("\n")) {
    const bullet = BULLET.exec(line);
    const numbered = bullet ? null : NUMBERED.exec(line);
    const item = bullet?.[1] ?? numbered?.[1];
    if (item !== undefined) {
      flush();
      const ordered = numbered !== null;
      const last = blocks.at(-1);
      if (last?.kind === "list" && last.ordered === ordered) last.items.push(parseInline(item));
      else blocks.push({ kind: "list", ordered, items: [parseInline(item)] });
    } else if (line.trim() === "") {
      flush();
    } else {
      paragraph.push(line.trim().replace(/^#+\s*/, ""));
    }
  }
  flush();
  return blocks;
}

/** Links that stay inside the dashboard (pages and its own downloads). */
export function isSafeHref(href: string): boolean {
  return /^\/(superadmin|api\/superadmin)(\/|\?|$)/.test(href) && !href.includes("//");
}

const TOKEN = /\*\*([^*]+)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g;

export function parseInline(text: string): Inline[] {
  const out: Inline[] = [];
  let at = 0;
  for (const m of text.matchAll(TOKEN)) {
    if (m.index > at) out.push({ kind: "text", text: text.slice(at, m.index) });
    const [whole, bold, label, href] = m;
    if (bold !== undefined) out.push({ kind: "bold", text: bold });
    else if (label !== undefined && href !== undefined && isSafeHref(href)) out.push({ kind: "link", text: label, href });
    else out.push({ kind: "text", text: label ?? whole });
    at = m.index + whole.length;
  }
  if (at < text.length) out.push({ kind: "text", text: text.slice(at) });
  return out;
}
