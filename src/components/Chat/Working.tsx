import AssistantMark from "./AssistantMark";

/** Shown for the whole of a reply, from send to the last word: never a blank gap. */
export default function Working({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-2.5 self-start text-[12px] text-[var(--sa-muted)]">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--sa-accent-tint)] text-[var(--sa-accent)]">
        <AssistantMark className="h-3.5 w-3.5 animate-[pulse_1.6s_ease-in-out_infinite] motion-reduce:animate-none" />
      </span>
      <span>{label}</span>
      <span aria-hidden className="flex gap-1">
        {[0, 160, 320].map((delay) => (
          <span
            key={delay}
            className="h-1.5 w-1.5 animate-[bounce_1s_ease-in-out_infinite] rounded-full bg-[var(--sa-accent)] opacity-70 motion-reduce:animate-none"
            style={{ animationDelay: `${String(delay)}ms` }}
          />
        ))}
      </span>
    </div>
  );
}
