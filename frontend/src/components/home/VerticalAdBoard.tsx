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
      ((slide.compareAtPrice - slide.price) / slide.compareAtPrice) * 100,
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
  const [displayPrice, setDisplayPrice] = useState(
    reducedMotion ? price : Math.round(price * 0.72),
  );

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

interface VerticalAdBoardProps {
  onLoaded?: () => void;
}

export default function VerticalAdBoard({ onLoaded }: VerticalAdBoardProps = {}) {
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
      onLoaded?.();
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
        if (mounted) {
          setLoaded(true);
          onLoaded?.();
        }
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

  return (
    <section
      aria-label="Featured Advertisement"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
      onKeyDown={handleKeyDown}
      className="relative w-full max-w-none min-h-[26svh] aspect-[16/9] md:min-h-0 md:aspect-[21/6] bg-[#4A1C1C] overflow-hidden"
    >
      <style>{`
        @keyframes kzFadeIn {
          from { opacity: 0.35; }
          to { opacity: 1; }
        }
      `}</style>

      {external ? (
        <a
          href={activeSlide.targetUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={activeSlide.title || "View featured product"}
          className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FBF6F0]"
        >
          <img
            key={`banner-${activeSlide.id}`}
            src={activeSlide.imageUrl}
            alt={
              activeSlide.imageAlt ||
              activeSlide.title ||
              "Featured Khushi's Zone product"
            }
            className={`w-full h-full ${
              activeSlide.imageFit === "contain"
                ? "object-contain bg-[#FBF6F0]"
                : "object-cover object-center"
            } transition-opacity duration-700 ${
              reducedMotion ? "" : "animate-[kzFadeIn_500ms_ease-out]"
            }`}
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#241210]/70 via-[#241210]/15 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 lg:p-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-6 text-[#FBF6F0]">
            <div className="min-w-0">
              <h3 className="font-serif text-lg sm:text-2xl lg:text-4xl leading-tight tracking-tight drop-shadow-sm line-clamp-2">
                {activeSlide.title || "Live on Khushi's Zone Only"}
              </h3>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5 sm:gap-3 shrink-0">
              <span className="font-sans text-base sm:text-xl lg:text-2xl font-bold text-white tabular-nums">
                <AnimatedPrice
                  price={activeSlide.price}
                  slideKey={`banner-${activeSlide.id}`}
                  reducedMotion={reducedMotion}
                />
              </span>
              {hasCompareAt && activeSlide.compareAtPrice !== null && (
                <span className="font-sans text-xs sm:text-sm text-[#F5EFE6]/80 line-through tabular-nums">
                  ₹{formatINR(activeSlide.compareAtPrice)}
                </span>
              )}
              {discountText && (
                <span className="font-sans text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] px-2.5 py-0.5 rounded-full bg-[#4A1C1C] text-[#FBF6F0] border border-[#FBF6F0]/25">
                  {discountText}
                </span>
              )}
            </div>
          </div>
        </a>
      ) : (
        <Link
          to={activeSlide.targetUrl}
          aria-label={activeSlide.title || "View featured product"}
          className="block w-full h-full focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#FBF6F0]"
        >
          <img
            key={`banner-${activeSlide.id}`}
            src={activeSlide.imageUrl}
            alt={
              activeSlide.imageAlt ||
              activeSlide.title ||
              "Featured Khushi's Zone product"
            }
            className={`w-full h-full ${
              activeSlide.imageFit === "contain"
                ? "object-contain bg-[#FBF6F0]"
                : "object-cover object-center"
            } transition-opacity duration-700 ${
              reducedMotion ? "" : "animate-[kzFadeIn_500ms_ease-out]"
            }`}
          />
          <div
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#241210]/70 via-[#241210]/15 to-transparent"
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 bottom-0 p-4 sm:p-6 lg:p-10 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2 sm:gap-6 text-[#FBF6F0]">
            <div className="min-w-0">
              <h3 className="font-serif text-lg sm:text-2xl lg:text-4xl leading-tight tracking-tight drop-shadow-sm line-clamp-2">
                {activeSlide.title || "Live on Khushi's Zone Only"}
              </h3>
            </div>
            <div className="flex flex-wrap items-baseline gap-2.5 sm:gap-3 shrink-0">
              <span className="font-sans text-base sm:text-xl lg:text-2xl font-bold text-white tabular-nums">
                <AnimatedPrice
                  price={activeSlide.price}
                  slideKey={`banner-${activeSlide.id}`}
                  reducedMotion={reducedMotion}
                />
              </span>
              {hasCompareAt && activeSlide.compareAtPrice !== null && (
                <span className="font-sans text-xs sm:text-sm text-[#F5EFE6]/80 line-through tabular-nums">
                  ₹{formatINR(activeSlide.compareAtPrice)}
                </span>
              )}
              {discountText && (
                <span className="font-sans text-[10px] sm:text-xs font-semibold uppercase tracking-[0.1em] px-2.5 py-0.5 rounded-full bg-[#4A1C1C] text-[#FBF6F0] border border-[#FBF6F0]/25">
                  {discountText}
                </span>
              )}
            </div>
          </div>
        </Link>
      )}

      {slides.length > 1 && (
        <>
          <button
            type="button"
            onClick={goPrev}
            aria-label="Previous slide"
            className="flex items-center justify-center absolute left-3 sm:left-5 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#FBF6F0]/85 border border-[#D9CEB9] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer shadow-sm"
          >
            ‹
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label="Next slide"
            className="flex items-center justify-center absolute right-3 sm:right-5 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-[#FBF6F0]/85 border border-[#D9CEB9] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer shadow-sm"
          >
            ›
          </button>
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
                      ? "w-6 bg-[#FBF6F0]"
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
