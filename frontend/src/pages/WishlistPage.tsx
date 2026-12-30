import { Link } from "react-router-dom";
import { Heart, ShoppingBag } from "lucide-react";
import ProductCard from "../components/products/ProductCard";
import { useAuth } from "../context/AuthContext";
import type { Product } from "../services/api";

export default function WishlistPage() {
  const { wishlistedProducts, wishlist, toggleWishlist, addToCart } = useAuth();

  const products: Product[] = wishlistedProducts || [];

  return (
    <div className="min-h-screen bg-[#F7F2EA] text-[#4A2925]">
      <div className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-8 lg:px-12">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#8C7A6B]">
              Your saved pieces
            </p>
            <h1 className="mt-1 font-serif text-3xl font-bold text-[#2C211C] sm:text-4xl">
              Wishlist ({products.length})
            </h1>
          </div>
          <Link
            to="/category/dresses"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#6E493F] hover:underline"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            Browse the shop
          </Link>
        </div>

        {products.length === 0 ? (
          <div className="mx-auto mt-10 max-w-lg rounded-3xl border border-[#EDE5D5] bg-white px-6 py-14 text-center shadow-sm">
            <Heart className="mx-auto h-10 w-10 text-[#8C7A6B]" />
            <h2 className="mt-4 font-serif text-2xl font-bold text-[#2C211C]">
              Your wishlist is empty
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[#8C7A6B]">
              Tap the heart on any dress to save it here for later.
            </p>
            <Link
              to="/category/dresses"
              className="mt-6 inline-flex items-center justify-center rounded-full bg-[#4A2925] px-6 py-3 text-[11px] font-bold uppercase tracking-widest text-white transition-colors hover:bg-[#3D211E]"
            >
              Discover Dresses
            </Link>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
            {products.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                isWishlisted={wishlist.includes(String(product.id))}
                onToggleWishlist={(productId) => toggleWishlist(productId)}
                onAddToCart={(product) => addToCart(product)}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}