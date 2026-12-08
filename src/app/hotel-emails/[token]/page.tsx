import type { Metadata } from "next";
import "../../invitation/invitation-styles.css";
import SupplierLogin from "@/components/invitation/SupplierLogin";
import { isHotelSignedIn } from "@/lib/list-uploads/hotel-login";
import { requestForToken } from "@/lib/list-uploads/hotel-request-service";
import { maskAddress } from "@/lib/supplier-login/login";
import HotelEmailsForm from "./HotelEmailsForm";

export const metadata: Metadata = { title: "Missing supplier emails | Varna Collective", robots: { index: false, follow: false } };

const helpEmail = process.env.VARNA_HELP_EMAIL || "yuvraj@varnacollective.com";

/** The hotel's page from the "missing supplier emails" email: download, fill in, upload. */
export default async function HotelEmailsPage({ params }: PageProps<"/hotel-emails/[token]">) {
  const { token } = await params;
  const open = await requestForToken(token);
  const signedIn = open ? await isHotelSignedIn(open) : false;

  return (
    <div className="inv-root flex min-h-[100dvh] flex-col bg-[#FAF7F2] text-[#1E1A16] antialiased">
      <header className="w-full border-b border-[#E7DFD3] bg-white">
        <div className="flex h-14 w-full items-center px-4 sm:px-8">
          <span className="text-[21px] font-semibold leading-none tracking-wide text-[#9A4A2E]" style={{ fontFamily: "var(--font-serif)" }}>
            Varna Collective
          </span>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
        {open && !signedIn ? (
          <SupplierLogin
            slug=""
            hotelName={null}
            maskedEmail={maskAddress(open.sentTo)}
            apiBase={`/api/hotel-emails/${encodeURIComponent(token)}/login`}
            intro={
              <>
                Varna needs the missing supplier emails for <strong className="text-[#1E1A16]">{open.hotel.name}</strong>.
              </>
            }
          />
        ) : (
          <div className="rounded-xl border border-[#E7DFD3] bg-white p-5 sm:p-8">
            {open ? (
              <>
                <p className="text-[15px] text-[#6B6259]">{open.hotel.name}</p>
                <h1 className="mt-1 text-[24px] font-semibold normal-case leading-tight tracking-normal" style={{ fontFamily: "var(--font-serif)" }}>
                  Missing supplier emails
                </h1>
                <HotelEmailsForm token={token} missing={open.missing} expiresAt={open.expiresAt} />
              </>
            ) : (
              <>
                <h1 className="text-[24px] font-semibold normal-case leading-tight tracking-normal" style={{ fontFamily: "var(--font-serif)" }}>
                  This link doesn&apos;t work any more
                </h1>
                <p className="mt-3 text-[16px] leading-relaxed text-[#3D3630]">
                  It has expired or isn&apos;t complete. Please ask Varna for a new link.
                </p>
              </>
            )}
          </div>
        )}
      </main>

      <footer className="w-full border-t border-[#E7DFD3] bg-white">
        <p className="mx-auto w-full max-w-2xl px-4 pt-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-center text-[15px] text-[#6B6259] sm:px-6">
          Questions? Email{" "}
          <a href={`mailto:${helpEmail}`} className="font-medium text-[#9A4A2E] underline underline-offset-2">
            {helpEmail}
          </a>
        </p>
      </footer>
    </div>
  );
}
