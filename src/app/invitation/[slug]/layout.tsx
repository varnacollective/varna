import React from "react";
import "../invitation-styles.css";
import SignOutButton from "@/components/invitation/SignOutButton";
import { invitationForSlug, isSignedIn } from "@/lib/supplier-login/server";

export const metadata = {
  title: "Varna Enterprise Assessment | Partner Onboarding",
  description: "Proprietary Sustainability Standard framework for partner evaluation.",
};

const helpEmail = process.env.VARNA_HELP_EMAIL || "yuvraj@varnacollective.com";

/** Signed in for this link? Then the header offers "Sign out". */
async function signedInFor(slug: string): Promise<boolean> {
  try {
    const invitation = await invitationForSlug(slug);
    return invitation !== null && (await isSignedIn(invitation));
  } catch {
    return false;
  }
}

export default async function InvitationLayout({ children, params }: LayoutProps<"/invitation/[slug]">) {
  const { slug } = await params;
  const signedIn = await signedInFor(slug);
  return (
    <div className="inv-root min-h-screen flex flex-col bg-[#FAF7F2] text-[#1E1A16] antialiased">
      {/* Top Header */}
      <header className="w-full border-b border-[#E7DFD3] bg-[#FFFFFF]/90 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
          {/* Text, not an image: the logo file is square with a tiny wordmark. */}
          <div className="flex items-baseline gap-3">
            <span
              className="text-[22px] font-semibold leading-none tracking-wide text-[#9A4A2E]"
              style={{ fontFamily: "var(--font-serif)" }}
            >
              Varna Collective
            </span>
            <span className="hidden sm:inline-block text-[12px] uppercase tracking-widest text-[#6B6259] font-medium border-l border-[#E7DFD3] pl-3">
              Enterprise Assessment
            </span>
          </div>
          {signedIn && <SignOutButton slug={slug} />}
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10">
        {children}
      </main>

      <footer className="w-full border-t border-[#E7DFD3] bg-[#FAF7F2] py-6 mt-auto">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2 text-[14px] text-[#6B6259] text-center">
          <p className="italic text-[15px] text-[#1E1A16]" style={{ fontFamily: "var(--font-serif)" }}>
            Varna Collective · Evidence to Impact
          </p>
          <p>
            Questions? Email{" "}
            <a href={`mailto:${helpEmail}`} className="text-[#9A4A2E] underline underline-offset-2 font-medium">
              {helpEmail}
            </a>
          </p>
        </div>
      </footer>
    </div>
  );
}
