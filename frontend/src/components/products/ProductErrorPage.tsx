import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Home, RefreshCw } from "lucide-react";

interface ProductErrorPageProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  primaryLabel?: string;
  showRetry?: boolean;
}

export default function ProductErrorPage({
  title = "Oops! We couldn't load this collection",
  message = "Something went wrong while fetching the product data. Please try again in a moment — your saved pieces and wishlist are still waiting for you.",
  onRetry,
  primaryLabel = "Return to Homepage",
  showRetry,
}: ProductErrorPageProps) {
  const [reference] = useState(() => `KZ-${Math.floor(100000 + Math.random() * 900000)}`);

  const showTryAgain = showRetry ?? Boolean(onRetry);

  return (
    <div
      role="alert"
      aria-live="assertive"
      className="flex min-h-[70vh] items-center justify-center px-4 py-14 sm:px-6 lg:px-8"
    >
      <div className="w-full max-w-2xl">
        <div className="overflow-hidden rounded-3xl border border-[#E6DCCB] bg-[#FAF7F2] px-6 py-10 text-center shadow-sm sm:px-12 sm:py-14">
          <div className="mx-auto w-full max-w-xs">
            <svg
              viewBox="0 0 220 170"
              role="img"
              aria-label="A dress on a hanger with a small sparkle"
              className="h-auto w-full"
            >
              <rect width="220" height="170" rx="24" fill="#F1EAE0" />
              <circle cx="176" cy="38" r="26" fill="#E4D6C1" opacity="0.7" />
              <path
                d="M112 22c-14 0-24 10-24 24v18l-12 18v9h72v-9l-12-18V46c0-14-10-24-24-24Z"
                fill="#FAF7F2"
                stroke="#4A2925"
                strokeWidth="3"
                strokeLinejoin="round"
              />
              <path
                d="M92 66h40l-6 34H98l-6-34Z"
                fill="#F5B400"
                opacity="0.9"
              />
              <path
                d="M100 100h24"
                stroke="#4A2925"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M84 132c10 8 38 8 48 0"
                fill="none"
                stroke="#4A2925"
                strokeWidth="3"
                strokeLinecap="round"
              />
              <path
                d="M160 58c0-6 4-10 10-10s10 4 10 10-4 10-10 10-10-4-10-10Z"
                fill="#D9A13B"
              />
              <path
                d="M58 48l3 6 7 1-5 5 1 7-6-4-6 4 1-7-5-5 7-1 3-6Z"
                fill="#B98546"
              />
              <path
                d="M176 86l2 4 5 1-4 3 1 5-4-3-4 3 1-5-4-3 5-1 2-4Z"
                fill="#B98546"
              />
            </svg>
          </div>

          <p className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#EDE5D5] px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6E493F]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#B98546]" />
            A small hiccup
          </p>

          <h1 className="mt-4 font-serif text-3xl font-bold leading-tight text-[#2C211C] sm:text-4xl">
            {title}
          </h1>

          <p className="mx-auto mt-3 max-w-lg text-xs leading-relaxed text-[#6E493F] sm:text-sm">
            {message}
          </p>

          <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row">
            <Link
              to="/"
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white shadow-sm transition-colors hover:bg-[#3D211E] sm:w-auto"
            >
              <Home className="h-4 w-4" />
              {primaryLabel}
            </Link>

            {showTryAgain && onRetry && (
              <button
                type="button"
                onClick={onRetry}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full border border-[#4A2925] bg-white px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-[#4A2925] transition-colors hover:bg-[#4A2925] hover:text-white sm:w-auto"
              >
                <RefreshCw className="h-4 w-4" />
                Try Again
              </button>
            )}
          </div>

          <p className="mt-6 text-[10px] font-medium tracking-wide text-[#9A8679]">
            Reference {reference} · If this keeps happening, contact
            us and we&apos;ll make it right.
          </p>
        </div>

        <div className="mt-5 flex items-center justify-center gap-2 text-[10px] font-medium uppercase tracking-widest text-[#8C7A6B]">
          <ArrowLeft className="h-3.5 w-3.5" />
          <Link to="/" className="hover:text-[#4A2925] hover:underline">
            Khushi&apos;s Zone
          </Link>
        </div>
      </div>
    </div>
  );
}