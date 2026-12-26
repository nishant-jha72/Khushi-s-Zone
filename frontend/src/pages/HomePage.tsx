import { useState, useEffect, useMemo } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getProductsApi, type Product } from "../services/api";
import { useLayout } from "../components/layout/useLayout";
import { useHomeAuthState } from "../features/home/useHomeAuthState";
import GuestHomeView from "../features/home/GuestHomeView";
import MemberHomeView from "../features/home/MemberHomeView";
import LoadingSpinner from "../components/common/LoadingSpinner";

interface HomePageProps {
  onOpenAccount?: (tab?: string) => void;
  onOpenAdmin?: () => void;
  onSelectCategory?: (categorySlug: string) => void;
  onSelectProduct?: (productId: string) => void;
}

export default function HomePage({
  onOpenAccount,
  onSelectCategory,
  onSelectProduct,
}: HomePageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const layout = useLayout();
  const { wishlist, addToCart, toggleWishlist } = useAuth();
  const authState = useHomeAuthState();

  const [products, setProducts] = useState<Product[]>([]);
  const [productsLoading, setProductsLoading] = useState(true);
  const [adsLoaded, setAdsLoaded] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);

  const urlSearchQuery = searchParams.get("search") || "";
  const layoutSearchQuery = layout?.searchQuery ?? "";
  const [searchInputValue, setSearchInputValue] = useState(
    layoutSearchQuery || urlSearchQuery,
  );
  const [debouncedSearchQuery, setDebouncedSearchQuery] =
    useState(searchInputValue);

  useEffect(() => {
    if (
      layout?.searchQuery !== undefined &&
      layout.searchQuery !== searchInputValue
    ) {
      setSearchInputValue(layout.searchQuery);
    }
  }, [layout?.searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchQuery(searchInputValue);

      if (layout?.setSearchQuery && layout.searchQuery !== searchInputValue) {
        layout.setSearchQuery(searchInputValue);
      }

      const newParams = new URLSearchParams(searchParams);
      if (searchInputValue.trim()) {
        newParams.set("search", searchInputValue.trim());
      } else {
        newParams.delete("search");
      }
      setSearchParams(newParams, { replace: true });
    }, 400);

    return () => clearTimeout(timer);
  }, [searchInputValue]);

  useEffect(() => {
    if (authState.status !== "authenticated") return;
    let active = true;
    const loadProducts = async () => {
      setProductsLoading(true);
      try {
        const res = await getProductsApi(
          selectedCategory || undefined,
          debouncedSearchQuery || undefined,
        );
        if (active && res.success && res.products) {
          setProducts(res.products);
        }
      } catch (err) {
        console.error("Failed to load products:", err);
      } finally {
        if (active) setProductsLoading(false);
      }
    };
    loadProducts();
    return () => {
      active = false;
    };
  }, [authState.status, selectedCategory, debouncedSearchQuery]);

  const handleToggleWishlist = async (productId: string) => {
    if (authState.status !== "authenticated") {
      layout?.openAuth("login");
      return;
    }
    try {
      await toggleWishlist(productId);
    } catch {
      layout?.openAuth("login");
    }
  };

  const handleAddToCart = async (product: Product) => {
    if (authState.status !== "authenticated") {
      layout?.openAuth("login");
      return;
    }
    try {
      await addToCart(product);
      layout?.openCart();
    } catch {
      layout?.openAuth("login");
    }
  };

  const filteredProducts = useMemo(() => {
    return products.filter(
      (product) => !selectedCategory || product.category === selectedCategory,
    );
  }, [products, selectedCategory]);

  const handleCategorySelection = (slug: string) => {
    if (onSelectCategory) onSelectCategory(slug);
    else navigate(`/category/${slug}`);
  };

  const handleProductSelection = (productId: string) => {
    if (onSelectProduct) onSelectProduct(productId);
    else navigate(`/product/${productId}`);
  };

  const clearFilter = () => {
    setSelectedCategory(null);
    setSearchInputValue("");
    layout?.setSearchQuery("");
    const newParams = new URLSearchParams(searchParams);
    newParams.delete("search");
    setSearchParams(newParams);
  };

  const isPageLoading =
    authState.status === "loading" ||
    (authState.status === "guest" && !adsLoaded) ||
    (authState.status === "authenticated" && productsLoading);

  return (
    <div className="relative">
      {isPageLoading && (
        <div className="fixed inset-0 z-50 bg-[#FBF6F0]/95 flex items-center justify-center">
          <LoadingSpinner size="lg" label="Loading..." />
        </div>
      )}

      {(selectedCategory || debouncedSearchQuery) && (
        <div className="bg-[#EDE5D5] py-3 px-6 text-center text-xs font-semibold tracking-wider text-[#4A2925] flex items-center justify-center space-x-3 border-b border-[#D9CEB9]">
          <span>
            FILTERING BY:{" "}
            {selectedCategory ? selectedCategory.toUpperCase() : ""}{" "}
            {debouncedSearchQuery ? `"${debouncedSearchQuery}"` : ""}
          </span>
          <button
            onClick={clearFilter}
            className="px-2.5 py-0.5 bg-[#4A2925] text-white text-[10px] rounded-full uppercase hover:bg-[#3D211E] transition-colors cursor-pointer"
          >
            Clear Filter
          </button>
        </div>
      )}

      {authState.status === "loading" ? null : authState.status === "authenticated" ? (
        <MemberHomeView
          firstName={authState.firstName}
          wishlistCount={authState.wishlistCount}
          cartCount={authState.cartCount}
          products={filteredProducts}
          productsLoading={productsLoading}
          wishlist={wishlist}
          onOpenAccount={onOpenAccount}
          onOpenCart={layout?.openCart}
          onSelectCategory={handleCategorySelection}
          onToggleWishlist={handleToggleWishlist}
          onAddToCart={handleAddToCart}
          onSelectProduct={handleProductSelection}
        />
      ) : (
        <GuestHomeView
          onAdsLoaded={() => setAdsLoaded(true)}
          onExploreClick={() => {
            layout?.openAuth("login");
          }}
        />
      )}
    </div>
  );
}
