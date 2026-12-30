import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Sparkles } from "lucide-react";
import CreatorDressCard from "./CreatorDressCard";
import {
  getCreatorDressCatalogApi,
  getCreatorsApi,
  type CreatorDressProduct,
  type CreatorProfile,
} from "../../services/api";

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export default function PopularCreatorsTeaser() {
  const [creators, setCreators] = useState<CreatorProfile[]>([]);
  const [products, setProducts] = useState<CreatorDressProduct[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [failed, setFailed] = useState<boolean>(false);

  useEffect(() => {
    let active = true;

    const load = async () => {
      try {
        const [creatorsRes, catalogRes] = await Promise.all([
          getCreatorsApi(),
          getCreatorDressCatalogApi(1, 8),
        ]);
        if (!active) return;
        setCreators(creatorsRes.creators || []);
        setProducts(catalogRes.products || []);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, []);

  if (failed && creators.length === 0) return null;

  return (
    <section className="w-full bg-[#F7F2EA] px-4 py-12 sm:px-6 sm:py-16 lg:px-12">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <p className="inline-flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#6E493F]">
              <Sparkles className="h-3.5 w-3.5" />
              Curated collections
            </p>
            <h2 className="font-serif text-2xl font-bold text-[#2C211C] sm:text-4xl">
              Dresses from Popular Creators
            </h2>
            <p className="max-w-xl text-xs leading-relaxed text-[#8C7A6B] sm:text-sm">
              Pieces styled by the creators you follow, gathered in one place.
            </p>
          </div>

          <Link
            to="/dresses-from-popular-creators"
            className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-full bg-[#4A2925] px-5 py-3 text-[10px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E] sm:self-auto"
          >
            Explore all collections
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="mt-7 rounded-3xl border border-[#E6DCCB] bg-white p-3 shadow-sm sm:p-5">
          {loading ? (
            <div className="flex gap-2 overflow-hidden">
              {[0, 1, 2, 3].map((index) => (
                <div
                  key={index}
                  className="h-10 w-40 animate-pulse shrink-0 rounded-full bg-[#EDE5D5]"
                />
              ))}
            </div>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {creators.map((item) => (
                <Link
                  key={item.uid}
                  to={`/creators/${item.uid}/dresses`}
                  className="flex shrink-0 items-center gap-2.5 rounded-full border border-[#D9CEB9] bg-[#FBF7F1] py-1.5 pl-1.5 pr-4 transition-colors hover:border-[#4A2925] hover:bg-white"
                >
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#4A2925] text-[10px] font-bold text-white">
                    {initials(item.name)}
                  </span>
                  <span className="flex flex-col leading-tight">
                    <span className="text-[11px] font-bold text-[#4A2925]">
                      {item.name}
                    </span>
                    <span className="text-[9px] font-medium text-[#8C7A6B]">
                      {item.dressCount} dress{item.dressCount === 1 ? "" : "s"}
                    </span>
                  </span>
                </Link>
              ))}
              {creators.length === 0 && (
                <p className="flex items-center px-2 text-xs text-[#8C7A6B]">
                  Curator collections are coming soon.
                </p>
              )}
            </div>
          )}
        </div>

        {products.length > 0 && (
          <div className="mt-5 flex gap-4 overflow-x-auto pb-2">
            {products.map((product) => (
              <div
                key={`${product.uid}-${product.creator?.uid || "all"}`}
                className="w-[210px] shrink-0 sm:w-[240px]"
              >
                <CreatorDressCard
                  product={product}
                  creator={product.creator}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}