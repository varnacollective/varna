"use client";

import type { ReactNode } from "react";
import { isShown, type Question, type Section } from "@/lib/assessment/questions";
import { QuestionField, type FieldContext } from "./QuestionField";

interface Props extends FieldContext {
  section: Section;
  /** A note under a question (e.g. "From your GST certificate"). */
  noteFor?: (question: Question) => ReactNode;
}

/** One section: its title, intro and the questions this supplier sees. */
export function SectionStep({ section, noteFor, ...ctx }: Props) {
  const questions = section.questions.filter((q) => isShown(section, q, ctx.answers));
  return (
    <div className="space-y-6">
      <div className="space-y-1 border-b border-[#E7DFD3] pb-4">
        <h2 className="font-serif text-2xl font-normal text-[#1E1A16]">
          {section.number}. {section.title}
        </h2>
        <p className="text-[15px] text-[#6B6259]">{section.intro}</p>
      </div>
      <div className="space-y-4">
        {questions.map((q) => (
          <QuestionField key={q.key} question={q} note={noteFor?.(q)} {...ctx} />
        ))}
      </div>
    </div>
  );
}
