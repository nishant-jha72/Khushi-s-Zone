import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { productPublicRef, type Product } from "../../services/api";

export interface CreatorBadge {
  name: string;
  handle?: string | null;
  avatarUrl?: string | null;
}

interface CreatorDressCardProps {
  product: Product;
  creator?: CreatorBadge | null;
  onSelectProduct?: (productRef: string) => void;
  priority?: boolean;
}

function discountPercent(product: Product): number | null {
  const price = Number(product.price);
  const original = Number(
    product.originalPrice ?? (product as Product & { original_price?: number }).original_price ?? 0,
  );
  if (!Number.isFinite(price) || !Number.isFinite(original) || original <= price) {
    return null;
  }
  return Math.round(((original - price) / original) * 100);
}

function price(value: number): string {
  return `₹${Number.isFinite(value) ? Math.round(value).toLocaleString("en-IN") : "0"}`;
}

function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
}

export default function CreatorDressCard({
  product,
  creator,
  onSelectProduct,
  priority = false,
}: CreatorDressCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const ref = productPublicRef(product);
  const percent = discountPercent(product);
  const creatorName = creator?.name || "Khushi's Zone";

  return (
    <Link
      to={`/product/${ref}`}
      onClick={() => onSelectProduct?.(ref)}
      className="group flex flex-col overflow-hidden rounded-2xl border border-[#EDE5D5] bg-white transition-all duration-300 hover:-translate-y-0.5 hover:border-[#4A2925]/30 hover:shadow-lg hover:shadow-[#4A2925]/10"
      aria-label={`View ${product.name}`}
    >
      <div className="relative aspect-[3/4] overflow-hidden bg-[#F1EAE0]">
        {imageFailed ? (
          <div className="flex h-full w-full flex-col items-center justify-center space-y-2 bg-[#EDE5D5] text-[#8C7A6B]">
            <Sparkles className="h-6 w-6" />
            <span className="text-[10px] font-semibold uppercase tracking-widest">
              Image soon
            </span>
          </div>
        ) : (
          <img
            src={product.image}
            alt={product.name}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover object-center transition-transform duration-500 ease-out group-hover:scale-105"
          />
        )}

        {percent ? (
          <span className="absolute left-2.5 top-2.5 rounded-sm bg-[#4A2925] px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-white shadow-sm">
            {percent}% off
          </span>
        ) : (product as Product & { isBestseller?: boolean }).isBestseller ? (
          <span className="absolute left-2.5 top-2.5 rounded-sm bg-[#F5B400] px-2 py-1 text-[9px] font-bold uppercase tracking-widest text-[#2C211C] shadow-sm">
            Bestseller
          </span>
        ) : null}

        {creator && (
          <span className="absolute bottom-2.5 left-2.5 flex max-w-[85%] items-center gap-1.5 rounded-full bg-white/90 py-1 pl-1 pr-2.5 text-[10px] font-semibold text-[#4A2925] shadow-sm backdrop-blur-sm">
            {creator.avatarUrl ? (
              <img
                src={creator.avatarUrl}
                alt=""
                className="h-5 w-5 rounded-full object-cover"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-[#4A2925] text-[9px] font-bold text-white">
                {initials(creatorName)}
              </span>
            )}
            <span className="truncate">{creatorName}</span>
          </span>
        )}

        <span className="absolute right-2.5 top-2.5 flex h-7 w-7 translate-y-2 items-center justify-center rounded-full bg-white/95 text-[#4A2925] opacity-0 shadow-sm transition-all duration-300 group-hover:translate-y-0 group-hover:opacity-100">
          <ArrowUpRight className="h-4 w-4" />
        </span>
      </div>

      <div className="flex flex-1 flex-col gap-1.5 p-3.5">
        <h3 className="line-clamp-1 font-serif text-[13px] font-semibold leading-snug text-[#2C211C] transition-colors group-hover:text-[#6E493F]">
          {product.name}
        </h3>

        <div className="mt-auto flex flex-wrap items-baseline gap-x-2 gap-y-0.5 pt-1">
          <span className="text-xs font-bold text-[#4A2925]">
            {price(Number(product.price))}
          </span>
          {product.originalPrice &&
            Number(product.originalPrice) > Number(product.price) && (
              <span className="text-[10px] text-[#8C7A6B] line-through">
                {price(Number(product.originalPrice))}
              </span>
            )}
          {percent ? (
            <span className="text-[10px] font-bold text-emerald-700">
              Save {percent}%
            </span>
          ) : null}
        </div>
      </div>
    </Link>
  );
}

export function CreatorDressCardSkeleton() {
  return (
    <div
      aria-hidden="true"
      className="flex flex-col overflow-hidden rounded-2xl border border-[#EDE5D5] bg-white"
    >
      <div className="aspect-[3/4] animate-pulse bg-[#EAE1D4]" />
      <div className="flex flex-1 flex-col gap-3 p-3.5">
        <div className="h-3 w-3/4 animate-pulse rounded bg-[#EAE1D4]" />
        <div className="h-2.5 w-full animate-pulse rounded bg-[#F0E9DF]" />
        <div className="mt-auto flex items-center gap-2 pt-1">
          <div className="h-3.5 w-16 animate-pulse rounded bg-[#EAE1D4]" />
          <div className="h-2.5 w-12 animate-pulse rounded bg-[#F0E9DF]" />
        </div>
      </div>
    </div>
  );
}