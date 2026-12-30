import { Link } from "react-router-dom";
import MemberCatalogSections from "./MemberCatalogSections";
import PopularCreatorsTeaser from "../../components/popularCreators/PopularCreatorsTeaser";
import type { Product } from "../../services/api";

interface MemberHomeViewProps {
  firstName: string;
  wishlistCount: number;
  cartCount: number;
  products: Product[];
  productsLoading: boolean;
  wishlist: string[];
  onOpenAccount?: (tab?: string) => void;
  onOpenCart?: () => void;
  onSelectCategory: (slug: string) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onSelectProduct: (productId: string) => void;
}

export default function MemberHomeView({
  firstName,
  wishlistCount,
  cartCount,
  products,
  productsLoading,
  wishlist,
  onOpenAccount,
  onOpenCart,
  onSelectCategory,
  onToggleWishlist,
  onAddToCart,
  onSelectProduct,
}: MemberHomeViewProps) {
  return (
    <div className="bg-[#FBF6F0]">
      <section className="border-b border-[#E6DAC6] bg-[#F5EFE6]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#8C7A6B]">
              Welcome back
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl text-[#4A1C1C]">
              Hi, {firstName}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {onOpenAccount ? (
              <button
                type="button"
                onClick={() => onOpenAccount("profile")}
                className="px-4 py-2 rounded-full border border-[#D9CEB9] bg-[#FBF6F0] text-xs font-semibold uppercase tracking-[0.1em] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer"
              >
                Account
              </button>
            ) : (
              <Link
                to="/account"
                className="px-4 py-2 rounded-full border border-[#D9CEB9] bg-[#FBF6F0] text-xs font-semibold uppercase tracking-[0.1em] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors"
              >
                Account
              </Link>
            )}

            {onOpenAccount ? (
              <button
                type="button"
                onClick={() => onOpenAccount("wishlist")}
                className="px-4 py-2 rounded-full border border-[#D9CEB9] bg-[#FBF6F0] text-xs font-semibold uppercase tracking-[0.1em] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors cursor-pointer"
              >
                Wishlist ({wishlistCount})
              </button>
            ) : (
              <Link
                to="/account?tab=wishlist"
                className="px-4 py-2 rounded-full border border-[#D9CEB9] bg-[#FBF6F0] text-xs font-semibold uppercase tracking-[0.1em] text-[#4A1C1C] hover:bg-[#4A1C1C] hover:text-[#FBF6F0] transition-colors"
              >
                Wishlist ({wishlistCount})
              </Link>
            )}

            <button
              type="button"
              onClick={onOpenCart}
              className="px-4 py-2 rounded-full bg-[#4A1C1C] text-xs font-semibold uppercase tracking-[0.1em] text-[#FBF6F0] hover:bg-[#5C2424] transition-colors cursor-pointer"
            >
              Bag ({cartCount})
            </button>
          </div>
        </div>
      </section>

      <MemberCatalogSections
        products={products}
        productsLoading={productsLoading}
        wishlist={wishlist}
        onSelectCategory={onSelectCategory}
        onToggleWishlist={onToggleWishlist}
        onAddToCart={onAddToCart}
        onSelectProduct={onSelectProduct}
      />
      <PopularCreatorsTeaser />
    </div>
  );
}
