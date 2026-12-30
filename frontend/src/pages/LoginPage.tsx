import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, Lock, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLayout } from "../components/layout/useLayout";

function safeRedirect(value: string | null): string {
  if (!value) return "/account";
  if (
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.startsWith("/\\")
  ) {
    return "/account";
  }
  if (value.startsWith("/login")) return "/account";
  return value;
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { login, isAuthenticated } = useAuth();
  const { openAuth } = useLayout();

  const redirect = safeRedirect(searchParams.get("redirect"));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (isAuthenticated) {
      navigate(redirect, { replace: true });
    }
  }, [isAuthenticated, redirect, navigate]);

  if (isAuthenticated) return null;

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setErrorMessage("");

    try {
      const res = await login({ email, password });
      if (res?.success) {
        navigate(redirect, { replace: true });
      } else {
        setErrorMessage(
          res?.message || "We couldn't sign you in. Please check your details.",
        );
      }
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : "We couldn't sign you in. Please try again.",
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-[78vh] items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
      <div className="grid w-full max-w-4xl overflow-hidden rounded-3xl border border-[#E6DCCB] bg-white shadow-sm md:grid-cols-2">
        <div className="relative hidden overflow-hidden bg-[#4A2925] p-10 text-[#F7F2EA] md:flex md:flex-col md:justify-between">
          <div className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#5E3631]" />
          <div className="absolute -bottom-20 -left-10 h-64 w-64 rounded-full border border-[#6E493F]" />
          <div className="relative space-y-4">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#EDE5D5]">
              <ShieldCheck className="h-3.5 w-3.5" />
              Khushi&apos;s Zone
            </span>
            <h1 className="font-serif text-4xl font-bold leading-tight">
              Welcome back to your curated closet.
            </h1>
            <p className="text-xs leading-relaxed text-[#E5DDD0]/80">
              Sign in to manage your orders, wishlist, and saved collections.
            </p>
          </div>
          <div className="relative space-y-3 text-[11px] font-medium text-[#E5DDD0]/85">
            <p>· Free shipping on order</p>
            <p>· 7-day easy returns</p>
            <p>· Secure checkout</p>
          </div>
        </div>

        <div className="p-6 sm:p-10">
          <div className="mb-6">
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#8C7A6B]">
              Account access
            </p>
            <h2 className="mt-1 font-serif text-3xl font-bold text-[#2C211C]">
              Sign in
            </h2>
            <p className="mt-1 text-xs text-[#8C7A6B]">
              Use your email and password to continue.
            </p>
          </div>

          {errorMessage && (
            <div className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-xs font-medium text-red-700">
              <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-red-600" />
              <span>{errorMessage}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#4A2925]"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7A6B]" />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[#EDE5D5] bg-[#FBF8F3] py-2.5 pl-10 pr-4 text-xs text-[#4A2925] placeholder-[#A89689] outline-none transition focus:border-[#4A2925] focus:ring-1 focus:ring-[#4A2925]"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#4A2925]"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3.5 top-3 h-4 w-4 text-[#8C7A6B]" />
                <input
                  id="login-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[#EDE5D5] bg-[#FBF8F3] py-2.5 pl-10 pr-4 text-xs text-[#4A2925] placeholder-[#A89689] outline-none transition focus:border-[#4A2925] focus:ring-1 focus:ring-[#4A2925]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="flex w-full items-center justify-center gap-2 rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white shadow-sm transition-colors hover:bg-[#3D211E] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? "Signing in..." : "Sign In"}
              {!loading && <ArrowRight className="h-4 w-4" />}
            </button>
          </form>

          <div className="relative my-6">
            <hr className="border-[#EDE5D5]" />
            <span className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-white px-3 text-[9px] font-bold uppercase tracking-widest text-[#8C7A6B]">
              New here?
            </span>
          </div>

          <button
            type="button"
            onClick={() => openAuth("signup")}
            className="w-full rounded-full border border-[#D9CEB9] bg-[#FBF7F1] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-[#4A2925] transition-colors hover:border-[#4A2925] hover:bg-white"
          >
            Create an Account
          </button>

          <p className="mt-5 text-center text-[10px] leading-relaxed text-[#9A8679]">
            By signing in, you agree to our Terms of Service and Privacy Policy.
            Need help?{" "}
            <a
              href="/contact"
              className="font-semibold text-[#4A2925] hover:underline"
            >
              Contact support
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}