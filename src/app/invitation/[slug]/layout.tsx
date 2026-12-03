import React from "react";
import type { Viewport } from "next";
import "../invitation-styles.css";
import SignOutButton from "@/components/invitation/SignOutButton";
import { invitationForSlug, isSignedIn } from "@/lib/supplier-login/server";

export const metadata = {
  title: "Varna Enterprise Assessment | Partner Onboarding",
  description: "Proprietary Sustainability Standard framework for partner evaluation.",
};

// On Android, the page shrinks when the keyboard opens, so full-screen panels
// (the help chat) stay above it. iPhones ignore this; the chat handles them.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  interactiveWidget: "resizes-content",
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
    // 100dvh, not 100vh: on phones the browser bar would otherwise push the footer off screen.
    <div className="inv-root flex min-h-[100dvh] flex-col bg-[#FAF7F2] text-[#1E1A16] antialiased">
      {/* Same header on every screen size: the name, and Sign out when signed in. */}
      <header className="sticky top-0 z-30 w-full border-b border-[#E7DFD3] bg-white">
        <div className="flex h-14 w-full items-center justify-between gap-3 px-4 sm:px-8">
          {/* Text, not an image: the logo file is square with a tiny wordmark. */}
          <span
            className="text-[21px] font-semibold leading-none tracking-wide text-[#9A4A2E]"
            style={{ fontFamily: "var(--font-serif)" }}
          >
            Varna Collective
          </span>
          {signedIn && <SignOutButton slug={slug} />}
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col px-4 py-6 sm:px-6 sm:py-10">{children}</main>

      <footer className="w-full border-t border-[#E7DFD3] bg-white">
        <p className="mx-auto w-full max-w-4xl px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-[15px] text-[#6B6259] sm:px-6">
          Questions? Email{" "}
          <a href={`mailto:${helpEmail}`} className="font-medium text-[#9A4A2E] underline underline-offset-2">
            {helpEmail}
          </a>
        </p>
      </footer>
    </div>
  );
}
