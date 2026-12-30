import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Sparkles,
  Users,
  ChevronDown,
} from "lucide-react";
import CreatorDressCard, {
  CreatorDressCardSkeleton,
} from "./CreatorDressCard";
import ProductErrorPage from "../products/ProductErrorPage";
import {
  getCreatorDressCatalogApi,
  getCreatorDressesApi,
  getCreatorsApi,
  isApiError,
  isNotFoundError,
  type CreatorDressProduct,
  type CreatorProfile,
  type Pagination,
} from "../../services/api";

const PAGE_SIZE = 24;
const BROWSER_PAGE_SIZE = 100;

interface PopularCreatorDressesProps {
  uid?: string;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export default function PopularCreatorDresses({ uid }: PopularCreatorDressesProps) {
  const navigate = useNavigate();
  const creatorMode = Boolean(uid);

  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [creator, setCreator] = useState<CreatorProfile | null>(null);
  const [products, setProducts] = useState<CreatorDressProduct[]>([]);
  const [selectedCreator, setSelectedCreator] = useState<string>("all");
  const [pagination, setPagination] = useState<Pagination | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [retryNonce, setRetryNonce] = useState<number>(0);

  const load = useCallback(
    async (page: number, append: boolean) => {
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError(null);
      setNotFound(false);

      try {
        if (uid) {
          const res = await getCreatorDressesApi(uid, page, PAGE_SIZE);
          if (!append) {
            setCreator(res.creator);
            setCreators([res.creator]);
          }
          setProducts((prev) => (append ? [...prev, ...res.products] : res.products));
          setPagination(res.pagination);
        } else if (selectedCreator === "all") {
          const [creatorsRes, catalogRes] = await Promise.all([
            getCreatorsApi(),
            getCreatorDressCatalogApi(page, BROWSER_PAGE_SIZE),
          ]);
          setCreators(creatorsRes.creators || []);
          setProducts((prev) =>
            append ? [...prev, ...catalogRes.products] : catalogRes.products,
          );
          setPagination(catalogRes.pagination);
          setCreator(null);
        } else {
          const res = await getCreatorDressesApi(selectedCreator, page, PAGE_SIZE);
          if (!append) setCreator(res.creator);
          setCreators((prev) => {
            const exists = prev.some((item) => item.uid === res.creator.uid);
            return exists ? prev : [res.creator, ...prev];
          });
          setProducts((prev) => (append ? [...prev, ...res.products] : res.products));
          setPagination(res.pagination);
        }
      } catch (err) {
        if (isNotFoundError(err)) {
          setNotFound(true);
          setError(null);
        } else {
          setError(
            isApiError(err) || err instanceof Error
              ? err.message
              : "Something went wrong while loading this collection.",
          );
        }
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [uid, selectedCreator],
  );

  useEffect(() => {
    void load(1, false);
  }, [load, retryNonce]);

  const handleSelectCreator = (creatorUid: string) => {
    if (uid) {
      if (creatorUid === "all") {
        navigate("/dresses-from-popular-creators");
      } else {
        navigate(`/creators/${creatorUid}/dresses`);
      }
      return;
    }
    setSelectedCreator(creatorUid);
  };

  const handleRetry = () => {
    setRetryNonce((value) => value + 1);
  };

  const handleLoadMore = async () => {
    if (!pagination?.hasNextPage || loadingMore) return;
    await load(pagination.page + 1, true);
  };

  const showSkeletons = loading && products.length === 0;
  const skeletonCount = creatorMode ? 4 : 8;

  return (
    <div className="w-full bg-[#F7F2EA] text-[#4A2925]">
      <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 sm:px-8 lg:px-12">
        <button
          type="button"
          onClick={() => (creatorMode ? navigate("/dresses-from-popular-creators") : navigate("/"))}
          className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#8C7A6B] transition-colors hover:text-[#4A2925]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {creatorMode ? "All creator collections" : "Back to storefront"}
        </button>

        <header className="mt-5 overflow-hidden rounded-3xl border border-[#D9CEB9] bg-[#EDE5D5] px-5 py-8 sm:px-10 sm:py-12">
          <div className="relative z-10 max-w-3xl space-y-4">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6E493F]">
              <Sparkles className="h-3.5 w-3.5" />
              Curated by the stars you love
            </p>
            <h1 className="font-serif text-3xl font-bold leading-tight text-[#2C211C] sm:text-5xl">
              Dresses from Popular Creators
            </h1>
            <p className="max-w-2xl text-xs leading-relaxed text-[#5A4038] sm:text-sm">
              Step into the collections styled by India&apos;s most beloved
              creators. Browse curated dresses, save your favourites, and find
              your next occasion look.
            </p>
          </div>

          {creatorMode && creator && (
            <div className="relative z-10 mt-8 flex flex-col gap-5 rounded-2xl border border-[#D9CEB9] bg-[#FAF7F2]/85 p-5 sm:flex-row sm:items-center">
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#4A2925] font-serif text-2xl font-bold text-[#F7F2EA]">
                {initials(creator.name)}
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-2xl font-bold text-[#2C211C]">
                    {creator.name}
                  </h2>
                  {creator.handle && (
                    <span className="text-xs font-semibold text-[#8C7A6B]">
                      {creator.handle}
                    </span>
                  )}
                  {creator.platform && (
                    <span className="rounded-full border border-[#D9CEB9] bg-white px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#6E493F]">
                      {creator.platform}
                    </span>
                  )}
                </div>
                {creator.bio && (
                  <p className="max-w-2xl text-xs leading-relaxed text-[#5A4038]">
                    {creator.bio}
                  </p>
                )}
                <p className="text-[11px] font-semibold text-[#6E493F]">
                  {creator.dressCount} curated dress
                  {creator.dressCount === 1 ? "" : "s"} in this collection
                </p>
              </div>
              <Link
                to="/dresses-from-popular-creators"
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#4A2925] px-4 py-2.5 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
              >
                View all creators
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {!creatorMode && (
            <div className="relative z-10 mt-8">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectCreator("all")}
                  className={`rounded-full px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                    selectedCreator === "all"
                      ? "bg-[#4A2925] text-white"
                      : "bg-white/70 text-[#4A2925] hover:bg-white"
                  }`}
                >
                  All creators
                </button>
                {creators.map((item) => (
                  <button
                    key={item.uid}
                    type="button"
                    onClick={() => handleSelectCreator(item.uid)}
                    className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider transition-colors cursor-pointer ${
                      selectedCreator === item.uid
                        ? "border-[#4A2925] bg-[#4A2925] text-white"
                        : "border-[#D9CEB9] bg-white/70 text-[#4A2925] hover:bg-white"
                    }`}
                  >
                    <span
                      className={`flex h-5 w-5 items-center justify-center rounded-full text-[8px] font-bold ${
                        selectedCreator === item.uid
                          ? "bg-white/20 text-white"
                          : "bg-[#EDE5D5] text-[#4A2925]"
                      }`}
                    >
                      {initials(item.name)}
                    </span>
                    <span className="max-w-[10rem] truncate">{item.name}</span>
                    <span
                      className={`text-[9px] font-semibold ${
                        selectedCreator === item.uid
                          ? "text-white/70"
                          : "text-[#8C7A6B]"
                      }`}
                    >
                      {item.dressCount}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </header>

        {error ? (
          <div className="mt-8">
            <ProductErrorPage
              title="Oops! We couldn't load this collection"
              message={
                /failed to fetch|network|load failed/i.test(error)
                  ? "We couldn't reach our catalog right now. Check your connection and give it another try."
                  : "Something went wrong while fetching the product data. You're welcome to try again, or return home and browse another collection."
              }
              onRetry={handleRetry}
            />
          </div>
        ) : notFound ? (
          <ProductErrorPage
            title="This Creator Isn't Available"
            message="The collection you're looking for may have been moved or is temporarily unavailable. Return to the curated dresses to keep exploring."
            primaryLabel="Return to Homepage"
            showRetry={false}
          />
        ) : showSkeletons ? (
          <div className="mt-10">
            <div className="mb-4 flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C7A6B]">
                {creatorMode
                  ? "Curated pieces"
                  : selectedCreator === "all"
                    ? "All curated dresses"
                    : "Creator collection"}
              </p>
              <span className="text-[11px] font-medium text-[#8C7A6B]">
                Loading collection...
              </span>
            </div>
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
              {Array.from({ length: skeletonCount }).map((_, index) => (
                <CreatorDressCardSkeleton key={index} />
              ))}
            </div>
          </div>
        ) : products.length === 0 ? (
          <div className="mx-auto mt-10 max-w-xl rounded-3xl border border-[#EDE5D5] bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#EDE5D5] text-[#4A2925]">
              <Users className="h-7 w-7" />
            </div>
            <h2 className="mt-5 font-serif text-2xl font-bold text-[#2C211C]">
              {creatorMode || selectedCreator !== "all"
                ? "No dresses in this collection yet"
                : "No creator collections yet"}
            </h2>
            <p className="mx-auto mt-3 max-w-md text-xs leading-relaxed text-[#8C7A6B]">
              {creatorMode || selectedCreator !== "all"
                ? "This creator hasn't curated a dress for the storefront just yet. Check back soon, or explore other creators' collections."
                : "When popular creators curate their first dresses, they'll appear here. In the meantime, browse our latest arrivals."}
            </p>
            <div className="mt-6 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to="/category/dresses"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
              >
                Browse Dresses
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
              {!(creatorMode || selectedCreator !== "all") && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex items-center justify-center rounded-full border border-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-[#4A2925] transition-colors hover:bg-[#4A2925] hover:text-white"
                >
                  Refresh
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="mt-10">
              <div className="mb-4 flex items-center justify-between gap-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#8C7A6B]">
                  {creatorMode
                    ? "Curated pieces"
                    : selectedCreator === "all"
                      ? "All curated dresses"
                      : "Creator collection"}
                </p>
                <p className="text-[11px] font-medium text-[#8C7A6B]">
                  {products.length}
                  {pagination ? ` of ${pagination.total}` : ""} piece
                  {products.length === 1 && !pagination ? "" : "s"}
                </p>
              </div>

              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                {products.map((item) => (
                  <CreatorDressCard
                    key={`${item.uid}-${item.creator?.uid || "all"}`}
                    product={item}
                    creator={item.creator}
                  />
                ))}
              </div>
            </div>

            {pagination?.hasNextPage && (
              <div className="mt-12 text-center">
                <button
                  type="button"
                  onClick={handleLoadMore}
                  disabled={loadingMore}
                  className="inline-flex items-center justify-center gap-2 rounded-full border border-[#4A2925] bg-white px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-[#4A2925] transition-colors hover:bg-[#4A2925] hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loadingMore ? "Loading..." : "Load more dresses"}
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            )}
          </>
        )}

        <div className="mt-14 flex flex-col items-center justify-between gap-3 border-t border-[#D9CEB9] pt-6 text-[10px] font-medium uppercase tracking-widest text-[#8C7A6B] sm:flex-row">
          <span>
            <Sparkles className="mr-1.5 inline h-3.5 w-3.5 -translate-y-px" />
            Collections are updated as creators publish new looks
          </span>
          <button
            type="button"
            onClick={() => navigate("/category/dresses")}
            className="inline-flex items-center gap-1.5 font-bold uppercase tracking-widest text-[#4A2925] hover:underline"
          >
            Explore the full dress shop
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}