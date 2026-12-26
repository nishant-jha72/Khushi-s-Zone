import { useEffect, useState, useRef, useMemo } from "react";
import { Link } from "react-router-dom";
import { getVerticalAdsApi, type VerticalAdSlide } from "../../services/api";

const CACHE_KEY = "kz_vertical_ads_cache_v1";
const CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

interface CachedAds {
  slides: VerticalAdSlide[];
  intervalMs: number;
  cachedAt: number;
}

function readAdsCache(): CachedAds | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedAds;
    if (
      !parsed ||
      !Array.isArray(parsed.slides) ||
      typeof parsed.cachedAt !== "number"
    ) {
      return null;
    }
    if (Date.now() - parsed.cachedAt > CACHE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeAdsCache(slides: VerticalAdSlide[], intervalMs: number): void {
  try {
    const payload: CachedAds = { slides, intervalMs, cachedAt: Date.now() };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearVerticalAdsCache(): void {
  try {
    localStorage.removeItem(CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", {
    maximumFractionDigits: 0,
  }).format(Math.round(value));
}

function getDiscountText(slide: VerticalAdSlide): string | null {
  if (slide.discountLabel && slide.discountLabel.trim()) {
    return slide.discountLabel.trim();
  }
  if (
    slide.compareAtPrice !== null &&
    slide.compareAtPrice !== undefined &&
    slide.compareAtPrice > slide.price &&
    slide.compareAtPrice > 0
  ) {
    const pct = Math.round(
      ((slide.compareAtPrice - slide.price) / slide.compareAtPrice) * 100
    );
    if (pct > 0) return `${pct}% OFF`;
  }
  return null;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return reduced;
}

function AnimatedPrice({
  price,
  slideKey,
  reducedMotion,
}: {
  price: number;
  slideKey: string | number;
  reducedMotion: boolean;
}) {
  const [displayPrice, setDisplayPrice] = useState(reducedMotion ? price : Math.round(price * 0.72));

  useEffect(() => {
    if (reducedMotion) {
      setDisplayPrice(price);
      return;
    }

    const startValue = Math.round(price * 0.72);
    const duration = 520;
    const startTime = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      // Ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = startValue + (price - startValue) * eased;
      setDisplayPrice(current);
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      } else {
        setDisplayPrice(price);
      }
    };

    setDisplayPrice(startValue);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [price, slideKey, reducedMotion]);

  return <span>₹{formatINR(displayPrice)}</span>;
}

function isExternalUrl(url: string): boolean {
  return /^https:\/\//i.test(url.trim());
}

export default function VerticalAdBoard() {
  const [slides, setSlides] = useState<VerticalAdSlide[]>([]);
  const [intervalMs, setIntervalMs] = useState<number>(5000);
  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [loaded, setLoaded] = useState<boolean>(false);
  const reducedMotion = usePrefersReducedMotion();
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const cached = readAdsCache();
    if (cached) {
      setSlides(cached.slides.filter((s) => s.isActive));
      if (cached.intervalMs && cached.intervalMs >= 1500) {
        setIntervalMs(cached.intervalMs);
      }
      setActiveIndex(0);
      setLoaded(true);
      return;
    }

    let mounted = true;
    const load = async () => {
      try {
        const res = await getVerticalAdsApi();
        if (mounted && res.success) {
          const activeSlides = (res.slides || []).filter((s) => s.isActive);
          const nextInterval =
            res.intervalMs && res.intervalMs >= 1500 ? res.intervalMs : 5000;
          setSlides(activeSlides);
          setIntervalMs(nextInterval);
          setActiveIndex(0);
          writeAdsCache(activeSlides, nextInterval);
        }
      } catch (err) {
        console.error("Failed to load vertical ads:", err);
      } finally {
        if (mounted) setLoaded(true);
      }
    };
    load();
    return () => {
      mounted = false;
    };
  }, []);

  // Auto-advance only when there are 2+ slides and not paused
  useEffect(() => {
    if (slides.length < 2 || isPaused) {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    timerRef.current = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, intervalMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [slides.length, intervalMs, isPaused]);

  const activeSlide = useMemo(() => {
    if (slides.length === 0) return null;
    return slides[activeIndex % slides.length];
  }, [slides, activeIndex]);

  // Collapse cleanly when loading finishes with 0 active slides
  if (!loaded || slides.length === 0 || !activeSlide) {
    return null;
  }

  const discountText = getDiscountText(activeSlide);
  const hasCompareAt =
    activeSlide.compareAtPrice !== null &&
    activeSlide.compareAtPrice > activeSlide.price;
  const external = isExternalUrl(activeSlide.targetUrl);

  const goPrev = () => {
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const goNext = () => {
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLElement>) => {
    if (slides.length < 2) return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      goPrev();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      goNext();
    }
  };

  const cardInner = (
    <div className="relative w-full h-full overflow-hidden bg-[#F5EFE6]">
      {/* Strictly render the exact admin-selected image */}
      <img
        key={activeSlide.id}
        src={activeSlide.imageUrl}
        alt={activeSlide.imageAlt || activeSlide.title || "Featured Khushi's Zone product"}
        className={`w-full h-full ${
          activeSlide.imageFit === "contain" ? "object-contain bg-[#FBF6F0]" : "object-cover object-center"
        } transition-all duration-700 ${
          reducedMotion ? "" : "animate-[kzFadeIn_600ms_ease-out]"
        }`}
      />

      {/* Subtle bottom editorial gradient for crisp typography readability */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#241210]/70 via-[#241210]/15 to-transparent"
        aria-hidden="true"
      />

      {/* Top discount pill (only if discount exists) */}
      {discountText && (
        <div
          key={`badge-${activeSlide.id}`}
          className={`absolute top-4 left-4 sm:top-6 sm:left-8 px-3.5 py-1.5 rounded-full bg-[#4A1C1C] text-[#FBF6F0] text-[11px] font-semibold tracking-[0.14em] uppercase shadow-md border border-[#FBF6F0]/25 ${
            reducedMotion ? "" : "animate-[kzPopIn_420ms_cubic-bezier(0.22,1,0.36,1)]"
          }`}
        >
          {discountText}
        </div>
      )}

      {/* Bottom centered/editorial info & animated price block */}
      <div
        key={`info-${activeSlide.id}`}
        className={`absolute inset-x-0 bottom-0 px-6 pb-8 pt-12 sm:px-12 sm:pb-10 flex flex-col items-center text-center text-[#FBF6F0] ${
          reducedMotion ? "" : "animate-[kzSlideUp_480ms_cubic-bezier(0.22,1,0.36,1)]"
        }`}
      >
        {activeSlide.title && (
          <h3 className="font-serif text-2xl sm:text-4xl lg:text-[42px] leading-tight tracking-tight mb-2.5 drop-shadow-sm">
            {activeSlide.title}
          </h3>
        )}

        <div className="flex flex-wrap items-baseline justify-center gap-3">
          <span className="font-sans text-xl sm:text-2xl lg:text-3xl font-bold tracking-tight text-white tabular-nums">
            <AnimatedPrice
              price={activeSlide.price}
              slideKey={activeSlide.id}
              reducedMotion={reducedMotion}
            />
          </span>

          {hasCompareAt && activeSlide.compareAtPrice !== null && (
            <span className="font-sans text-sm sm:text-base text-[#F5EFE6]/85 line-through decoration-[#F5EFE6]/70 tabular-nums">
              ₹{formatINR(activeSlide.compareAtPrice)}
            </span>
          )}

          {discountText && (
            <span className="font-sans text-[11px] font-semibold uppercase tracking-[0.12em] px-2.5 py-0.5 rounded-full bg-[#FBF6F0]/20 backdrop-blur-sm border border-[#FBF6F0]/35 text-[#FBF6F0]">
              {discountText}
            </span>
          )}
        </div>

        <div className="mt-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-[#FBF6F0] border-b border-[#FBF6F0]/60 pb-0.5">
          <span>Shop Now</span>
          <span aria-hidden="true">→</span>
        </div>
      </div>
    </div>
  );

  return (
    <section
      aria-label="Featured Showcase"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onKeyDown={handleKeyDown}
      className="relative w-full h-[260px] sm:h-[360px] md:h-[420px] lg:h-[460px] bg-[#FBF6F0] border-b border-[#E6DAC6] overflow-hidden"
    >
      {/* Inline keyframes scoped for smooth entrance animations */}
      <style>{`
        @keyframes kzFadeIn {
          from { opacity: 0.25; }
          to { opacity: 1; }
        }
        @keyframes kzSlideUp {
          from { opacity: 0; transform: translateY(14px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes kzPopIn {
          from { opacity: 0; transform: scale(0.86) translateY(-6px); }
          to { opacity: 1; transform: scale(1) translateY(0); }
        }
      `}</style>

      {external ? (
        <a
          href={activeSlide.targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={activeSlide.title || "View featured product"}
          className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4A1C1C]"
        >
          {cardInner}
        </a>
      ) : (
        <Link
          to={activeSlide.targetUrl}
          aria-label={activeSlide.title || "View featured product"}
          className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#4A1C1C]"
        >
          {cardInner}
        </Link>
      )}

      {/* Sibling arrow controls (outside main link to avoid nested interactive elements) */}
      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous slide"
            className="flex items-center justify-center absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FBF6F0]/85 border border-[#D9CEB9] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer shadow-sm"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next slide"
            className="flex items-center justify-center absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#FBF6F0]/85 border border-[#D9CEB9] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer shadow-sm"
          >
            ›
          </button>

          {/* Overlaid pagination dots */}
          <div
            className="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-2 pointer-events-none"
            role="tablist"
            aria-label="Slide selector"
          >
            {slides.map((slide, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={slide.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={`Go to slide ${idx + 1}${slide.title ? `: ${slide.title}` : ""}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`pointer-events-auto h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    isActive
                      ? "w-7 bg-[#FBF6F0]"
                      : "w-1.5 bg-[#FBF6F0]/45 hover:bg-[#FBF6F0]/75"
                  }`}
                />
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
