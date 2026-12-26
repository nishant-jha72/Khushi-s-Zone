import CategoryGrid from "../../components/home/CategoryGrid";
import FeaturedProducts from "../../components/home/FeaturedProducts";
import LoadingSpinner from "../../components/common/LoadingSpinner";
import type { Product } from "../../services/api";

interface MemberCatalogSectionsProps {
  products: Product[];
  productsLoading: boolean;
  wishlist: string[];
  onSelectCategory: (slug: string) => void;
  onToggleWishlist: (productId: string) => void;
  onAddToCart: (product: Product) => void;
  onSelectProduct: (productId: string) => void;
}

export default function MemberCatalogSections({
  products,
  productsLoading,
  wishlist,
  onSelectCategory,
  onToggleWishlist,
  onAddToCart,
  onSelectProduct,
}: MemberCatalogSectionsProps) {
  return (
    <div>
      <CategoryGrid onSelectCategory={onSelectCategory} />

      <div id="featured-products">
        {productsLoading ? (
          <div className="py-20 flex items-center justify-center">
            <LoadingSpinner size="md" label="Loading collection..." />
          </div>
        ) : products.length === 0 ? (
          <div className="py-20 text-center px-6">
            <p className="font-serif text-xl text-[#4A1C1C]">
              No pieces match your current filter
            </p>
            <p className="text-xs text-[#8C7A6B] mt-2">
              Try clearing the search or choosing another category.
            </p>
          </div>
        ) : (
          <FeaturedProducts
            products={products}
            wishlist={wishlist}
            onToggleWishlist={onToggleWishlist}
            onAddToCart={onAddToCart}
            onSelectProduct={onSelectProduct}
          />
        )}
      </div>
    </div>
  );
}
