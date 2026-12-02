"use client";

import React, { useState } from "react";
import { ArrowRight, CheckSquare, ShieldCheck, AlertTriangle } from "lucide-react";
import { PartnerInvitation } from "./types";

interface WelcomeStepProps {
  invitation: PartnerInvitation;
  onStart: () => void;
  onDecline: (reason: string) => Promise<void>;
}

export function WelcomeStep({ invitation, onStart, onDecline }: WelcomeStepProps) {
  const [showDeclineModal, setShowDeclineModal] = useState(false);
  const [declineReason, setDeclineReason] = useState("");
  const [isDeclining, setIsDeclining] = useState(false);
  const handleConfirmDecline = async () => {
    setIsDeclining(true);
    await onDecline(declineReason);
    setIsDeclining(false);
    setShowDeclineModal(false);
  };

  return (
    <div className="space-y-8 animate-in fade-in duration-300">
      {/* Title & Introduction Card */}
      <div className="inv-card p-6 sm:p-10 border-[#E7DFD3] space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F3EEE6] text-[#9A4A2E] text-xs font-semibold tracking-wide uppercase">
            <span>Part A · Brand Onboarding</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-serif text-[#1E1A16] font-normal tracking-tight">
            Varna Enterprise Assessment
          </h1>
          <p className="text-base text-[#6B6259]">
            Prepared for <strong className="text-[#1E1A16]">{invitation.enterprise_name}</strong>
            {invitation.brand_name && ` (${invitation.brand_name})`}
          </p>
        </div>

        {/* Welcome Letter Verbatim */}
        <div className="p-6 bg-[#FAF7F2] rounded-xl border border-[#E7DFD3] space-y-4">
          <p className="font-serif italic text-lg text-[#1E1A16]">Dear Partner,</p>
          <div className="space-y-3 text-sm text-[#3D3630] leading-relaxed">
            <p>
              At Varna one of the things we've been working on developing is a proprietary
              Sustainability Standard framework that we believe is global in its methodology and
              rigor yet captures the nuances of the Indian context and the various kinds of
              businesses that are different in their approaches to sustainability.
            </p>
            <p>
              The idea is not to grade, but to evaluate our partner capabilities using a transparent
              scientific process which will enable us to showcase your brands for a global appeal
              and build consumer confidence while preserving the nuances of your businesses.
            </p>
            <p>
              Thank you for taking the time out to do this. This is a one time exercise and a part of
              our brand onboarding process. We've tried to simplify the questions as much as we can as
              well as add prompts for understanding, however if at any point you need assistance
              please reach out to our Impact Lead, Yuvraj at{" "}
              <a
                href="mailto:yuvraj@varnacollective.com"
                className="text-[#9A4A2E] underline font-medium"
              >
                yuvraj@varnacollective.com
              </a>{" "}
              and he'd be happy to assist.
            </p>
            <p className="font-medium text-[#1E1A16] pt-1">
              Thank You, <br />
              <span className="font-serif italic">Team Varna</span>
            </p>
          </div>
        </div>

        {/* Things to Keep in Mind Verbatim */}
        <div className="space-y-3">
          <h3 className="text-sm font-bold tracking-wide uppercase text-[#1E1A16] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#9A4A2E]" />
            Things to keep in mind while answering the questionnaire:
          </h3>
          <ul className="space-y-2 text-sm text-[#6B6259] pl-1">
            <li className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#9A4A2E] mt-2 flex-shrink-0" />
              <span>
                This form is designed to be completed by anyone in your team, you do not need to be a
                sustainability expert.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[#9A4A2E] mt-2 flex-shrink-0" />
              <span>
                Every question has plain language and at least one example. If you are unsure of an
                answer, give your best estimate and tell us so. An honest approximate answer is always
                better than leaving a question blank.
              </span>
            </li>
          </ul>
        </div>

        {/* Keep These Handy Checklist */}
        <div className="p-5 bg-[#F3EEE6]/60 rounded-xl border border-[#E7DFD3] space-y-3">
          <h3 className="text-xs font-bold tracking-wider uppercase text-[#1E1A16] flex items-center gap-2">
            <CheckSquare className="w-4 h-4 text-[#9A4A2E]" />
            Keep these handy (recommended documents):
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#3D3630]">
            <div className="flex items-center gap-2">
              <span className="text-[#9A4A2E]">✓</span>
              <span>GST & Udyam registration certificates</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#9A4A2E]">✓</span>
              <span>Environmental or organic certificates (if any)</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#9A4A2E]">✓</span>
              <span>Social or Fair Trade certificates, ESI records</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[#9A4A2E]">✓</span>
              <span>Ethics or responsible sourcing policy (if written)</span>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <span className="text-[#9A4A2E]">✓</span>
              <span>Production process video and workspace photos (for craft enterprises)</span>
            </div>
          </div>
          <p className="text-[11px] text-[#9A8E84] italic pt-1">
            Don't worry if you don't have all of these right now. You can upload them later or mark
            "I'll add this later".
          </p>
        </div>

        {/* One main action. Declining is a quiet link, so it isn't pressed by mistake. */}
        <div className="flex flex-col-reverse items-center gap-4 border-t border-[#E7DFD3] pt-6 sm:flex-row sm:justify-between">
          <button
            type="button"
            onClick={() => setShowDeclineModal(true)}
            className="py-2 text-[15px] text-[#6B6259] underline underline-offset-2 hover:text-[#C0392B]"
          >
            Not a supplier to this hotel?
          </button>
          <button
            type="button"
            onClick={onStart}
            className="inv-btn-primary group w-full !px-8 !py-3.5 !text-[16px] font-medium sm:w-auto"
          >
            <span>Start the assessment</span>
            <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Decline Modal */}
      {showDeclineModal && (
        <div role="dialog" aria-modal="true" aria-label="Not a supplier to this hotel?" className="fixed inset-0 z-50 bg-[#1E1A16]/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-[#FFFFFF] border border-[#E7DFD3] rounded-2xl max-w-md w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3 text-[#C0392B]">
              <div className="p-2 rounded-full bg-[#FEE2E2]">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <h3 className="font-serif text-lg font-medium text-[#1E1A16]">
                Not a supplier to this hotel?
              </h3>
            </div>
            <p className="text-[15px] leading-relaxed text-[#6B6259]">
              Let us know and we won&apos;t ask again. You won&apos;t be able to fill in the
              assessment from this link afterwards.
            </p>
            <div>
              <label htmlFor="decline-reason" className="block text-[15px] font-semibold text-[#1E1A16] mb-1">
                Reason (optional)
              </label>
              <textarea
                id="decline-reason"
                value={declineReason}
                onChange={(e) => setDeclineReason(e.target.value)}
                rows={3}
                placeholder="e.g. We no longer supply this hotel"
                className="inv-textarea text-[15px]"
              />
            </div>
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
              <button
                type="button"
                onClick={() => setShowDeclineModal(false)}
                className="inv-btn-secondary w-full !py-2.5 !text-[15px] sm:w-auto"
              >
                Go back
              </button>
              <button
                type="button"
                onClick={handleConfirmDecline}
                disabled={isDeclining}
                className="bg-[#C0392B] hover:bg-[#991B1B] text-[#FFFFFF] w-full sm:w-auto text-[15px] font-medium px-4 py-2.5 rounded-lg transition-colors disabled:opacity-60"
              >
                {isDeclining ? "Sending…" : "Yes, we don’t supply them"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
