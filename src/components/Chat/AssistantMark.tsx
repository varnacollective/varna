/**
 * The assistant's mark: a large four-point spark with a small one beside it,
 * drawn in the current text colour. Decorative; buttons carry their own label.
 */
export default function AssistantMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d="M10.5 3c.3 0 .55.2.62.49l.86 3.42a4.2 4.2 0 0 0 3.06 3.06l3.42.86a.64.64 0 0 1 0 1.24l-3.42.86a4.2 4.2 0 0 0-3.06 3.06l-.86 3.42a.64.64 0 0 1-1.24 0l-.86-3.42a4.2 4.2 0 0 0-3.06-3.06l-3.42-.86a.64.64 0 0 1 0-1.24l3.42-.86a4.2 4.2 0 0 0 3.06-3.06l.86-3.42A.64.64 0 0 1 10.5 3Z" />
      <path
        opacity=".75"
        d="M18.5 2.5c.16 0 .3.11.34.27l.33 1.32a1.8 1.8 0 0 0 1.31 1.31l1.32.33a.35.35 0 0 1 0 .68l-1.32.33a1.8 1.8 0 0 0-1.31 1.31l-.33 1.32a.35.35 0 0 1-.68 0l-.33-1.32a1.8 1.8 0 0 0-1.31-1.31l-1.32-.33a.35.35 0 0 1 0-.68l1.32-.33a1.8 1.8 0 0 0 1.31-1.31l.33-1.32a.35.35 0 0 1 .34-.27Z"
      />
    </svg>
  );
}
