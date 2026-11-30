import Link from "next/link";
import { Fragment } from "react";
import { parseBlocks, type Inline } from "./markdown";

/** The assistant's text, with its little markdown. Never renders HTML from text. */
export default function Markdown({ text }: { text: string }) {
  return (
    <div className="flex flex-col gap-2">
      {parseBlocks(text).map((block, i) =>
        block.kind === "paragraph" ? (
          <p key={i}>
            <Inlines inline={block.inline} />
          </p>
        ) : block.ordered ? (
          <ol key={i} className="ml-5 list-decimal space-y-1">
            {block.items.map((item, j) => (
              <li key={j}>
                <Inlines inline={item} />
              </li>
            ))}
          </ol>
        ) : (
          <ul key={i} className="ml-5 list-disc space-y-1">
            {block.items.map((item, j) => (
              <li key={j}>
                <Inlines inline={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </div>
  );
}

function Inlines({ inline }: { inline: Inline[] }) {
  return (
    <>
      {inline.map((part, i) => {
        if (part.kind === "bold") return <strong key={i} className="font-semibold">{part.text}</strong>;
        if (part.kind === "text") return <Fragment key={i}>{part.text}</Fragment>;
        const className = "font-medium text-[var(--sa-accent)] underline underline-offset-2 hover:text-[var(--sa-accent-hover)]";
        // Downloads go through the API; pages through the router.
        return part.href.startsWith("/api/") ? (
          <a key={i} href={part.href} download className={className}>
            {part.text}
          </a>
        ) : (
          <Link key={i} href={part.href} className={className}>
            {part.text}
          </Link>
        );
      })}
    </>
  );
}
