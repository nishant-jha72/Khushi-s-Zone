import type { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import LoadingSpinner from "../common/LoadingSpinner";

interface ProtectedRouteProps {
  children: ReactNode;
  adminOnly?: boolean;
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F7F2EA]">
      <LoadingSpinner size="lg" label="Loading your account..." />
    </div>
  );
}

function AccessDenied() {
  return (
    <div className="flex min-h-[70vh] items-center justify-center px-4 py-16">
      <div className="w-full max-w-md rounded-3xl border border-[#E6DCCB] bg-[#FAF7F2] px-8 py-12 text-center shadow-sm">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[#EDE5D5] text-[#4A2925]">
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            className="h-6 w-6"
            aria-hidden="true"
          >
            <rect x="4" y="10" width="16" height="11" rx="2" />
            <path d="M8 10V7a4 4 0 0 1 8 0v3" />
          </svg>
        </div>
        <h1 className="mt-5 font-serif text-2xl font-bold text-[#2C211C]">
          Admin Access Required
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[#6E493F]">
          Your account is signed in, but it doesn&apos;t have permission to
          manage the storefront. Please contact the Khushi&apos;s Zone team if
          you believe this is a mistake.
        </p>
        <a
          href="/"
          className="mt-6 inline-flex items-center justify-center rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
        >
          Return to Homepage
        </a>
      </div>
    </div>
  );
}

export default function ProtectedRoute({
  children,
  adminOnly = false,
}: ProtectedRouteProps) {
  const { isAuthenticated, isLoading, user } = useAuth();
  const location = useLocation();

  if (isLoading) return <FullScreenLoader />;

  if (!isAuthenticated) {
    const redirect = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?redirect=${encodeURIComponent(redirect)}`} replace />;
  }

  if (adminOnly && !user?.isAdmin) {
    return <AccessDenied />;
  }

  return <>{children}</>;
}