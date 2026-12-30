import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getProductDetailApi, isNotFoundError } from "../services/api";
import {
  Heart,
  ShoppingBag,
  ArrowLeft,
  Truck,
  ShieldCheck,
  RotateCcw,
  Check,
  Share2,
  ChevronLeft,
  ChevronRight,
  Star,
  Play,
} from "lucide-react";
import { useLayout } from "../components/layout/useLayout";
import ProductErrorPage from "../components/products/ProductErrorPage";

interface ProductDetailsPageProps {
  productId?: string | number;
  onBack?: () => void;
  onOpenAccount?: (tab?: string) => void;
  onOpenAdmin?: () => void;
  onSelectCategory?: (slug: string) => void;
}

interface GalleryImage {
  url: string;
  alt: string;
}

interface CreatorPost {
  id: number | string;
  creatorName: string;
  creatorHandle?: string | null;
  title?: string | null;
  description?: string | null;
  reelUrl?: string | null;
  thumbnailUrl?: string | null;
  platform?: string | null;
}

function textOf(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value);
}

function firstText(...values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.length > 0) return value;
    if (typeof value === "number") return String(value);
  }
  return "";
}

function parseReel(url: string):
  | { kind: "youtube"; src: string }
  | { kind: "file"; src: string }
  | { kind: "link"; src: string } {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return { kind: "link", src: url };
    }
    const host = parsed.hostname.replace(/^www\./, "");
    if (host === "youtu.be") {
      const id = parsed.pathname.split("/").filter(Boolean)[0];
      if (id) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}` };
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "music.youtube.com") {
      const watchId = parsed.searchParams.get("v");
      const pathId = parsed.pathname.match(/\/(?:shorts|embed)\/([^/?]+)/)?.[1];
      const id = watchId || pathId;
      if (id) return { kind: "youtube", src: `https://www.youtube.com/embed/${id}` };
    }
    if (/\.(mp4|webm|ogg)$/i.test(parsed.pathname)) {
      return { kind: "file", src: url };
    }
  } catch {
    return { kind: "link", src: url };
  }
  return { kind: "link", src: url };
}

export default function ProductDetailsPage({
  productId: propProductId,
  onBack,
}: ProductDetailsPageProps) {
  const params = useParams<{ id?: string; uid?: string }>();
  const navigate = useNavigate();
  const layout = useLayout();
  const { isAuthenticated, wishlist, toggleWishlist, addToCart } = useAuth();

  const routeRef = String(propProductId || params.uid || params.id || "");

  const [product, setProduct] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadNonce, setLoadNonce] = useState(0);
  const [imageIndex, setImageIndex] = useState(0);
  const [selectedSize, setSelectedSize] = useState<string>("");
  const [selectedColor, setSelectedColor] = useState<string>("");
  const [added, setAdded] = useState(false);
  const [copied, setCopied] = useState(false);
  const touchStartX = useRef<number | null>(null);

  const productUrl = window.location.href;

  const requireAuth = (action: () => void) => {
    if (!isAuthenticated) {
      layout?.openAuth("login");
      return;
    }
    action();
  };

  const handleToggleWishlist = (pId: string) => {
    requireAuth(async () => {
      try {
        await toggleWishlist(pId);
      } catch (err) {
        console.error(err);
        layout?.openAuth("login");
      }
    });
  };

  const handleShareClick = async (e: React.MouseEvent) => {
    e.stopPropagation();

    if (navigator.share) {
      try {
        await navigator.share({
          title: product?.name || "Khushi's Zone Product",
          text: `Check out ${product?.name} on Khushi's Zone!`,
          url: productUrl,
        });
        return;
      } catch (err) {
        console.log("Share dismissed or failed", err);
      }
    }

    navigator.clipboard.writeText(productUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  useEffect(() => {
    if (!routeRef) {
      setProduct(null);
      setLoadError(null);
      setLoading(false);
      return;
    }
    const fetchDetail = async () => {
      setLoading(true);
      setProduct(null);
      setLoadError(null);
      try {
        const res = await getProductDetailApi(routeRef);
        if (res.success && res.product) {
          const p = res.product;
          setProduct(p);
          setImageIndex(0);
          const sizes = (p.availableSizes || p.sizes || []) as string[];
          if (sizes.length > 0) setSelectedSize(sizes[0]);
          const colors = Array.isArray(p.colors) ? p.colors : [];
          if (colors.length > 0) {
            setSelectedColor(
              firstText(colors[0].colorName, colors[0].color_name),
            );
          }
          if (p.uid && routeRef !== String(p.uid)) {
            navigate(`/product/${p.uid}`, { replace: true });
          }
        } else {
          setProduct(null);
        }
      } catch (err) {
        if (isNotFoundError(err)) {
          setProduct(null);
          setLoadError(null);
        } else {
          setLoadError(
            err instanceof Error ? err.message : "Failed to load product details.",
          );
        }
      } finally {
        setLoading(false);
      }
    };
    fetchDetail();
  }, [routeRef, loadNonce, navigate]);

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate(-1);
    }
  };

  if (loading) {
    return (
      <div className="py-32 text-center space-y-4">
        <div className="w-10 h-10 border-3 border-[#4A2925] border-t-transparent rounded-full animate-spin mx-auto" />
        <p className="text-xs text-[#8C7A6B] font-semibold">
          Fetching product details from database...
        </p>
      </div>
    );
  }

  if (loadError) {
    const network = /failed to fetch|network|load failed/i.test(loadError);
    return (
      <ProductErrorPage
        message={
          network
            ? "We couldn't reach our product catalog right now. Check your connection and try again — your wishlist and saved pieces are still safe."
            : "Something went wrong while loading this product. Our team has been notified, and you're welcome to try again."
        }
        onRetry={() => {
          setLoadError(null);
          setLoadNonce((value) => value + 1);
        }}
      />
    );
  }

  if (!product) {
    return (
      <div className="py-24 text-center max-w-md mx-auto space-y-4 px-4">
        <p className="text-[10px] font-bold tracking-[0.2em] uppercase text-[#8C7A6B]">
          404
        </p>
        <h2 className="text-xl font-serif font-bold text-[#4A2925]">
          Product Not Found
        </h2>
        <p className="text-xs text-[#8C7A6B] leading-relaxed">
          This product link is invalid or the piece is no longer available.
        </p>
        <button
          onClick={() => navigate("/")}
          className="px-6 py-2 bg-[#4A2925] text-white text-xs font-semibold rounded-full hover:bg-[#3D211E] transition cursor-pointer"
        >
          Back to Store
        </button>
      </div>
    );
  }

  const galleryImages: GalleryImage[] = (() => {
    if (Array.isArray(product.images) && product.images.length > 0) {
      return product.images
        .map((img: any) => ({
          url: typeof img === "string" ? img : textOf(img?.url),
          alt: textOf(img?.altText || img?.alt_text || product.name),
        }))
        .filter((img: GalleryImage) => img.url);
    }
    const fallback = firstText(product.image, product.image_url);
    return fallback ? [{ url: fallback, alt: textOf(product.name) }] : [];
  })();

  const activeIndex =
    galleryImages.length === 0
      ? 0
      : Math.min(imageIndex, galleryImages.length - 1);
  const activeImage = galleryImages[activeIndex];

  const showPrevious = () => {
    if (galleryImages.length < 2) return;
    setImageIndex((current) =>
      current <= 0 ? galleryImages.length - 1 : current - 1,
    );
  };

  const showNext = () => {
    if (galleryImages.length < 2) return;
    setImageIndex((current) =>
      current >= galleryImages.length - 1 ? 0 : current + 1,
    );
  };

  const price = Number(product.price);
  const originalPrice = Number(
    product.originalPrice ?? product.original_price ?? 0,
  );
  const discountPercent =
    originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : null;

  const colors = Array.isArray(product.colors) ? product.colors : [];
  const sizes = (product.availableSizes || product.sizes || []) as string[];
  const description = product.description == null ? "" : String(product.description);
  const creators: CreatorPost[] = Array.isArray(product.creators)
    ? product.creators
    : [];
  const isWishlisted = wishlist.includes(String(product.id));
  const isBestseller = Boolean(product.isBestseller ?? product.is_bestseller);
  const brand = firstText(product.brandName, product.brand, "KHUSHIZONE EXCLUSIVE");
  const material = firstText(product.material);
  const care = firstText(product.careInstructions, product.care_instructions);
  const rating = Number(product.rating || 0);
  const categorySlug = product.category?.slug || product.category;
  const categoryName = product.category?.name || product.category;

  const handleAddToCart = () => {
    const formattedProd = {
      id: String(product.id),
      name: product.name,
      category: categorySlug || "dresses",
      price,
      originalPrice: originalPrice > price ? originalPrice : undefined,
      image: activeImage?.url || product.image || product.image_url || "/images/placeholder.png",
    };
    addToCart(formattedProd, 1, selectedSize || "M");
    setAdded(true);
    layout?.openCart();
    setTimeout(() => setAdded(false), 2000);
  };

  return (
    <div className="w-full bg-[#F4F1EA] pb-24 lg:pb-16">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 lg:px-12 pt-6 pb-3 flex items-center justify-between gap-4">
        <button
          onClick={handleBack}
          className="inline-flex items-center space-x-2 text-xs font-semibold text-[#8C7A6B] hover:text-[#4A2925] transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>

        {categorySlug && (
          <Link
            to={`/category/${categorySlug}`}
            className="text-[11px] font-semibold text-[#8C7A6B] hover:text-[#4A2925] uppercase tracking-wider transition-colors text-right"
          >
            {categoryName} &rarr;
          </Link>
        )}
      </div>

      <div className="max-w-7xl w-full mx-auto px-4 sm:px-8 lg:px-12">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 lg:gap-8 items-start">
          <section className="lg:sticky lg:top-24 bg-white rounded-2xl border border-[#E6DCCB] p-3 sm:p-4">
            <div className="flex flex-col sm:flex-row gap-3">
              {galleryImages.length > 1 && (
                <div className="order-2 sm:order-1 flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto sm:max-h-[560px] sm:w-[72px] pb-1 sm:pb-0">
                  {galleryImages.map((img, idx) => (
                    <button
                      key={`${img.url}-${idx}`}
                      type="button"
                      onClick={() => setImageIndex(idx)}
                      className={`relative w-16 h-20 sm:w-full sm:h-[84px] rounded-md overflow-hidden border-2 flex-shrink-0 cursor-pointer bg-[#F7F2EA] ${
                        activeIndex === idx
                          ? "border-[#4A2925]"
                          : "border-transparent opacity-80 hover:opacity-100"
                      }`}
                      aria-label={`Show photo ${idx + 1}`}
                    >
                      <img
                        src={img.url}
                        alt=""
                        className="w-full h-full object-cover"
                      />
                    </button>
                  ))}
                </div>
              )}

              <div
                className="order-1 sm:order-2 relative flex-1 min-h-[320px] sm:min-h-[520px] bg-[#FBF9F6] rounded-xl overflow-hidden"
                onTouchStart={(event) => {
                  touchStartX.current = event.changedTouches[0]?.clientX ?? null;
                }}
                onTouchEnd={(event) => {
                  if (touchStartX.current == null) return;
                  const endX = event.changedTouches[0]?.clientX ?? touchStartX.current;
                  const delta = endX - touchStartX.current;
                  if (delta > 48) showPrevious();
                  if (delta < -48) showNext();
                  touchStartX.current = null;
                }}
              >
                {activeImage ? (
                  <img
                    src={activeImage.url}
                    alt={activeImage.alt || product.name}
                    className="w-full h-[420px] sm:h-[560px] object-contain"
                  />
                ) : (
                  <div className="h-[420px] sm:h-[560px] flex items-center justify-center text-xs text-[#8C7A6B]">
                    No product photo yet
                  </div>
                )}

                {isBestseller && (
                  <span className="absolute top-3 left-3 bg-[#4A2925] text-white text-[10px] font-bold tracking-widest uppercase px-2.5 py-1">
                    Bestseller
                  </span>
                )}

                {galleryImages.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={showPrevious}
                      aria-label="Previous photo"
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 text-[#4A2925] shadow-md flex items-center justify-center cursor-pointer hover:bg-white"
                    >
                      <ChevronLeft className="w-5 h-5" />
                    </button>
                    <button
                      type="button"
                      onClick={showNext}
                      aria-label="Next photo"
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 text-[#4A2925] shadow-md flex items-center justify-center cursor-pointer hover:bg-white"
                    >
                      <ChevronRight className="w-5 h-5" />
                    </button>
                    <span className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-black/55 text-white text-[11px] font-semibold px-2.5 py-1 rounded-full">
                      {activeIndex + 1} / {galleryImages.length}
                    </span>
                  </>
                )}

                <div className="absolute top-3 right-3 flex flex-col gap-2">
                  <button
                    onClick={() => handleToggleWishlist(String(product.id))}
                    className="p-2.5 rounded-full bg-white/90 hover:bg-white text-[#4A2925] shadow-md transition cursor-pointer"
                    aria-label="Wishlist"
                  >
                    <Heart
                      className={`w-5 h-5 ${
                        isWishlisted ? "fill-[#4A2925] text-[#4A2925]" : ""
                      }`}
                    />
                  </button>
                  <button
                    onClick={handleShareClick}
                    aria-label="Share product"
                    className="p-2.5 rounded-full bg-white/90 hover:bg-white text-[#4A2925] shadow-md transition cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-5 h-5 text-emerald-700" />
                    ) : (
                      <Share2 className="w-5 h-5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <section className="bg-white rounded-2xl border border-[#E6DCCB] p-5 sm:p-8 space-y-5">
            <div>
              <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#8C7A6B]">
                {brand}
              </p>
              <h1 className="font-serif text-2xl sm:text-[2rem] leading-tight font-bold text-[#2C211C] mt-1">
                {product.name}
              </h1>
              {rating > 0 && (
                <p className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#4A2925]">
                  <span className="inline-flex items-center gap-1 bg-[#4A2925] text-white px-1.5 py-0.5 rounded-sm">
                    {rating.toFixed(1)}
                    <Star className="w-3 h-3 fill-white" />
                  </span>
                  <span className="text-[#8C7A6B] font-medium">Store rating</span>
                </p>
              )}
              {product.sku && (
                <p className="text-[11px] text-[#8C7A6B] mt-2 font-mono">
                  SKU: {product.sku}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
              <span className="text-3xl font-bold text-[#2C211C]">
                ₹{price.toLocaleString("en-IN")}
              </span>
              {originalPrice > price && (
                <span className="text-base text-[#8C7A6B] line-through">
                  ₹{originalPrice.toLocaleString("en-IN")}
                </span>
              )}
              {discountPercent ? (
                <span className="text-sm font-bold text-emerald-700">
                  {discountPercent}% off
                </span>
              ) : null}
            </div>
            <p className="text-[11px] text-[#8C7A6B] -mt-3">Inclusive of all taxes</p>

            {colors.length > 0 && (
              <div>
                <p className="text-xs font-bold uppercase tracking-wider text-[#4A2925] mb-2">
                  Color: <span className="font-semibold normal-case">{selectedColor}</span>
                </p>
                <div className="flex flex-wrap gap-3">
                  {colors.map((color: any, index: number) => {
                    const name = firstText(color.colorName, color.color_name, `Color ${index + 1}`);
                    const hex = firstText(color.hexCode, color.hex_code, "#000000");
                    return (
                      <button
                        key={`${name}-${index}`}
                        type="button"
                        onClick={() => setSelectedColor(name)}
                        className={`w-8 h-8 rounded-full border-2 p-0.5 transition cursor-pointer ${
                          selectedColor === name
                            ? "border-[#4A2925] scale-110"
                            : "border-transparent"
                        }`}
                        title={name}
                      >
                        <span
                          className="block w-full h-full rounded-full border border-black/10"
                          style={{ backgroundColor: hex }}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {sizes.length > 0 && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-[#4A2925]">
                    Select size
                  </p>
                  <Link
                    to="/contact#size-guide"
                    className="text-[11px] text-[#6E493F] hover:underline"
                  >
                    Size Guide
                  </Link>
                </div>
                <div className="flex flex-wrap gap-2">
                  {sizes.map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => setSelectedSize(size)}
                      className={`min-w-12 px-4 py-2 rounded-md text-xs font-bold border transition cursor-pointer ${
                        selectedSize === size
                          ? "bg-[#4A2925] text-white border-[#4A2925]"
                          : "bg-white text-[#4A2925] border-[#D9CEB9] hover:border-[#4A2925]"
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleAddToCart}
              className={`hidden lg:flex w-full py-3.5 px-6 rounded-md text-sm font-bold tracking-wide uppercase items-center justify-center space-x-2 transition shadow-sm cursor-pointer ${
                added
                  ? "bg-emerald-800 text-white"
                  : "bg-[#F5B400] hover:bg-[#E0A500] text-[#2C211C]"
              }`}
            >
              {added ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>Added to bag</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to bag</span>
                </>
              )}
            </button>

            <div className="grid grid-cols-3 gap-2 pt-2 text-center text-[10px] text-[#6E493F]">
              <div className="flex flex-col items-center space-y-1 p-2 bg-[#F7F2EA] rounded-lg">
                <Truck className="w-4 h-4 text-[#4A2925]" />
                <span className="font-semibold">Free shipping</span>
              </div>
              <div className="flex flex-col items-center space-y-1 p-2 bg-[#F7F2EA] rounded-lg">
                <ShieldCheck className="w-4 h-4 text-[#4A2925]" />
                <span className="font-semibold">Genuine quality</span>
              </div>
              <div className="flex flex-col items-center space-y-1 p-2 bg-[#F7F2EA] rounded-lg">
                <RotateCcw className="w-4 h-4 text-[#4A2925]" />
                <span className="font-semibold">7-day returns</span>
              </div>
            </div>

            <div className="pt-4 border-t border-[#EDE5D5] space-y-3">
              <h2 className="text-sm font-bold text-[#2C211C]">Description</h2>
              <div className="text-sm text-[#3F342E] leading-relaxed whitespace-pre-wrap break-words">
                {description}
              </div>
              {material && (
                <p className="text-xs text-[#4A2925]">
                  <span className="font-bold">Fabric / Material:</span> {material}
                </p>
              )}
              {care && (
                <p className="text-xs text-[#4A2925] whitespace-pre-wrap">
                  <span className="font-bold">Care:</span> {care}
                </p>
              )}
            </div>
          </section>
        </div>

        {creators.length > 0 && (
          <section className="mt-8 bg-white rounded-2xl border border-[#E6DCCB] p-5 sm:p-8">
            <div className="mb-5">
              <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#8C7A6B]">
                Creator section
              </p>
              <h2 className="font-serif text-2xl text-[#2C211C] mt-1">
                Styled by creators
              </h2>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {creators.map((creator) => {
                const reel = creator.reelUrl ? parseReel(creator.reelUrl) : null;
                return (
                  <article
                    key={creator.id}
                    className="border border-[#EDE5D5] rounded-xl overflow-hidden bg-[#FBF9F6]"
                  >
                    {reel?.kind === "youtube" && (
                      <div className="aspect-video bg-black">
                        <iframe
                          src={reel.src}
                          title={creator.title || creator.creatorName}
                          className="w-full h-full"
                          allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                          allowFullScreen
                        />
                      </div>
                    )}
                    {reel?.kind === "file" && (
                      <video
                        src={reel.src}
                        poster={creator.thumbnailUrl || undefined}
                        controls
                        playsInline
                        className="w-full aspect-video bg-black object-contain"
                      />
                    )}
                    {reel?.kind === "link" && creator.thumbnailUrl && (
                      <a href={reel.src} target="_blank" rel="noreferrer">
                        <img
                          src={creator.thumbnailUrl}
                          alt=""
                          className="w-full aspect-video object-cover"
                        />
                      </a>
                    )}
                    <div className="p-4 space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-bold text-[#2C211C]">
                            {creator.creatorName}
                          </p>
                          {creator.creatorHandle && (
                            <p className="text-xs text-[#8C7A6B]">
                              {creator.creatorHandle}
                            </p>
                          )}
                        </div>
                        {creator.platform && (
                          <span className="text-[10px] font-bold uppercase tracking-wider text-[#6E493F] bg-white px-2 py-1 rounded-full border border-[#EDE5D5]">
                            {creator.platform}
                          </span>
                        )}
                      </div>
                      {creator.title && (
                        <h3 className="text-sm font-semibold text-[#4A2925]">
                          {creator.title}
                        </h3>
                      )}
                      {creator.description && (
                        <p className="text-sm text-[#3F342E] leading-relaxed whitespace-pre-wrap break-words">
                          {creator.description}
                        </p>
                      )}
                      {reel?.kind === "link" && (
                        <a
                          href={reel.src}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#4A2925] hover:underline"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Watch reel
                        </a>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}
      </div>

      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E6DCCB] px-4 py-3 flex items-center gap-3">
        <div className="min-w-0">
          <p className="text-base font-bold text-[#2C211C]">
            ₹{price.toLocaleString("en-IN")}
          </p>
          {discountPercent ? (
            <p className="text-[11px] font-bold text-emerald-700">{discountPercent}% off</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={handleAddToCart}
          className={`flex-1 py-3 rounded-md text-sm font-bold uppercase tracking-wide cursor-pointer ${
            added ? "bg-emerald-800 text-white" : "bg-[#F5B400] text-[#2C211C]"
          }`}
        >
          {added ? "Added" : "Add to bag"}
        </button>
      </div>
    </div>
  );
}
