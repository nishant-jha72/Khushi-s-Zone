import React, { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import {
  getAllProductsAdminApi,
  deleteProductApi,
  setProductStatusApi,
} from "../../services/adminApi";
import { ProductTable, type ProductItem } from "../../components/admin/ProductTable";
import { AddEditProductForm } from "../../components/admin/AddEditProductForm";
import AdminCreatorDashboard from "../../components/admin/AdminCreatorDashboard";
import { CategoryManagement } from "../../components/admin/CategoryManagement";
import { PromoManagement } from "../../components/admin/PromoManagement";
import { OrdersManagement } from "../../components/admin/OrdersManagement";
import { VerticalAdManagement } from "../../components/admin/VerticalAdManagement";

type AdminTab =
  | "products"
  | "add_product"
  | "creators"
  | "categories"
  | "promos"
  | "orders"
  | "vertical_ads";

const VALID_TABS: AdminTab[] = [
  "products",
  "add_product",
  "creators",
  "categories",
  "promos",
  "orders",
  "vertical_ads",
];

const TAB_META: Record<AdminTab, { title: string; subtitle: string }> = {
  products: {
    title: "All Products",
    subtitle: "Manage catalog items, pricing, stock status, and visibility.",
  },
  add_product: {
    title: "Add New Product",
    subtitle: "Publish a new piece or update existing product details and media.",
  },
  creators: {
    title: "Popular Creators",
    subtitle: "Manage creator profiles, visibility, display order, and the dresses featured in the public section.",
  },
  categories: {
    title: "Categories",
    subtitle: "Organize storefront collections with Cloudinary images and display ordering.",
  },
  promos: {
    title: "Promo Codes",
    subtitle: "Create and manage promotional discounts and redemption limits.",
  },
  orders: {
    title: "Orders & Payments",
    subtitle: "Track customer orders, fulfillment status, and Razorpay payments.",
  },
  vertical_ads: {
    title: "Vertical Ads",
    subtitle: "Manage full-width homepage showcase banners and transition timing.",
  },
};

interface AdminPageProps {
  onBackToHome?: () => void;
}

export const AdminPage: React.FC<AdminPageProps> = ({ onBackToHome }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const handleBack = onBackToHome || (() => navigate("/"));
  const { user } = useAuth();

  const rawTab = searchParams.get("tab") as AdminTab | null;
  const activeTab: AdminTab = rawTab && VALID_TABS.includes(rawTab) ? rawTab : "products";

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [notification, setNotification] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  const setActiveTab = (tab: AdminTab) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", tab);
    setSearchParams(next, { replace: true });
    setMobileMenuOpen(false);
  };

  const fetchProducts = async () => {
    try {
      setIsLoading(true);
      const res = await getAllProductsAdminApi(1, 50);
      if (res.success && res.products) {
        setProducts(res.products);
      }
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to load products" });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const handleEdit = (product: ProductItem) => {
    setEditingProduct(product);
    setActiveTab("add_product");
  };

  const handleDelete = async (id: number) => {
    if (
      !window.confirm(
        "Are you sure you want to delete this product? This will also remove images from Cloudinary."
      )
    ) {
      return;
    }
    try {
      await deleteProductApi(id);
      setNotification({ type: "success", text: "Product deleted successfully." });
      fetchProducts();
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to delete product." });
    }
  };

  const handleToggleStatus = async (id: number, currentStatus: boolean) => {
    try {
      await setProductStatusApi(id, !currentStatus);
      setNotification({
        type: "success",
        text: `Product ${!currentStatus ? "activated" : "deactivated"} successfully.`,
      });
      fetchProducts();
    } catch (err: any) {
      setNotification({ type: "error", text: err.message || "Failed to update product status." });
    }
  };

  const handleFormSuccess = () => {
    setNotification({
      type: "success",
      text: editingProduct ? "Product updated successfully!" : "Product published successfully!",
    });
    setEditingProduct(null);
    setActiveTab("products");
    fetchProducts();
  };

  if (!user || !user.isAdmin) {
    return (
      <div className="min-h-screen bg-[#FBF6F0] flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-2xl border border-[#E6DAC6] text-center max-w-md shadow-sm">
          <div className="text-4xl mb-4">🔒</div>
          <h2 className="font-serif text-2xl text-[#4A1C1C] mb-2">Admin Access Required</h2>
          <p className="text-sm text-[#6B5446] mb-6">
            You don't have permission to access the seller panel. Please sign in as an admin user.
          </p>
          <button
            onClick={handleBack}
            className="px-5 py-2.5 bg-[#4A1C1C] text-[#FBF6F0] rounded-lg text-sm font-semibold hover:bg-[#5C2424] transition cursor-pointer"
          >
            Return to Store
          </button>
        </div>
      </div>
    );
  }

  const navItems: Array<{ id: AdminTab; label: string; badge?: number }> = [
    { id: "products", label: "All Products", badge: products.length },
    { id: "add_product", label: "Add New Product" },
    { id: "creators", label: "Popular Creators" },
    { id: "categories", label: "Categories" },
    { id: "promos", label: "Promo Codes" },
    { id: "orders", label: "Orders & Payments" },
    { id: "vertical_ads", label: "Vertical Ads" },
  ];

  const meta =
    activeTab === "add_product" && editingProduct
      ? { title: "Edit Product", subtitle: `Updating "${editingProduct.name}"` }
      : TAB_META[activeTab];

  return (
    <div className="min-h-screen bg-[#FBF6F0] text-[#3B1F1B] flex flex-col lg:flex-row">
      {/* Mobile Header */}
      <header className="lg:hidden bg-[#FAF5EE] border-b border-[#E6DAC6] px-4 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-2.5">
          <span className="font-serif text-lg font-bold text-[#4A1C1C]">Khushi's Zone</span>
          <span className="text-[9px] font-bold uppercase tracking-wider bg-[#4A1C1C]/10 text-[#4A1C1C] px-2 py-0.5 rounded-full">
            Admin
          </span>
        </div>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-label="Toggle admin menu"
          className="px-3 py-1.5 rounded-lg border border-[#D9CEB9] text-xs font-semibold text-[#4A1C1C] bg-white cursor-pointer"
        >
          {mobileMenuOpen ? "Close" : "Menu"}
        </button>
      </header>

      {/* Mobile Slide-Over Backdrop */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-[#241210]/40 backdrop-blur-[1px] z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Left Sidebar (Slide-over drawer on mobile, sticky rail on lg+) */}
      <aside
        className={`${
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        } fixed inset-y-0 left-0 w-72 max-w-[82vw] flex flex-col bg-[#FAF5EE] border-r border-[#E6DAC6] z-50 transition-transform duration-200 ease-out lg:translate-x-0 lg:static lg:w-64 lg:min-h-screen lg:sticky lg:top-0 lg:z-30 shrink-0`}
      >
        <div className="px-6 py-5 border-b border-[#E6DAC6] flex items-center justify-between lg:block">
          <div>
            <h1 className="font-serif text-2xl font-bold text-[#4A1C1C] leading-tight">
              Khushi's Zone
            </h1>
            <span className="inline-block mt-2 text-[10px] font-bold uppercase tracking-[0.16em] bg-[#4A1C1C]/10 text-[#4A1C1C] px-2.5 py-0.5 rounded-full">
              Admin Portal
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close admin menu"
            className="lg:hidden w-9 h-9 rounded-lg border border-[#D9CEB9] bg-white text-[#4A1C1C] flex items-center justify-center text-sm cursor-pointer"
          >
            ✕
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1.5" aria-label="Admin sections">
          {navItems.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id !== "add_product") setEditingProduct(null);
                  setActiveTab(item.id);
                }}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer ${
                  isActive
                    ? "bg-[#4A1C1C] text-[#FBF6F0] shadow-sm"
                    : "text-[#5A3E36] hover:bg-[#EDE5D5] hover:text-[#4A1C1C]"
                }`}
              >
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                      isActive
                        ? "bg-[#FBF6F0]/20 text-[#FBF6F0]"
                        : "bg-[#E6DAC6] text-[#4A1C1C]"
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#E6DAC6] space-y-3">
          <div className="px-2">
            <div className="text-xs font-semibold text-[#3B1F1B] truncate">{user.name}</div>
            <div className="text-[11px] text-[#8C7A6B] truncate">{user.email}</div>
          </div>
          <button
            type="button"
            onClick={handleBack}
            className="w-full px-3.5 py-2 rounded-lg border border-[#D9CEB9] bg-white hover:bg-[#F5EFE6] text-[#4A1C1C] text-xs font-semibold transition cursor-pointer"
          >
            Back to Storefront ↗
          </button>
        </div>
      </aside>

      {/* Right Main Workspace */}
      <main className="flex-1 min-w-0 px-4 sm:px-8 py-6 sm:py-8">
        <div className="max-w-6xl mx-auto">
          <div className="mb-6 pb-4 border-b border-[#E6DAC6]">
            <h2 className="font-serif text-2xl sm:text-3xl text-[#4A1C1C]">{meta.title}</h2>
            <p className="text-sm text-[#6B5446] mt-1">{meta.subtitle}</p>
          </div>

          {notification && (
            <div
              className={`mb-6 p-4 rounded-xl text-sm font-medium flex items-center justify-between shadow-sm border ${
                notification.type === "success"
                  ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                  : "bg-red-50 text-red-800 border-red-200"
              }`}
            >
              <span>{notification.text}</span>
              <button
                type="button"
                onClick={() => setNotification(null)}
                className="text-xs opacity-60 hover:opacity-100 font-bold ml-4 cursor-pointer"
              >
                ✕
              </button>
            </div>
          )}

          {activeTab === "products" ? (
            <ProductTable
              products={products}
              isLoading={isLoading}
              onEdit={handleEdit}
              onDelete={handleDelete}
              onToggleStatus={handleToggleStatus}
            />
          ) : activeTab === "add_product" ? (
            <AddEditProductForm
              initialProduct={editingProduct}
              onSuccess={handleFormSuccess}
              onCancel={() => {
                setEditingProduct(null);
                setActiveTab("products");
              }}
            />
          ) : activeTab === "creators" ? (
            <AdminCreatorDashboard />
          ) : activeTab === "categories" ? (
            <CategoryManagement />
          ) : activeTab === "promos" ? (
            <PromoManagement />
          ) : activeTab === "vertical_ads" ? (
            <VerticalAdManagement products={products} />
          ) : (
            <OrdersManagement />
          )}
        </div>
      </main>
    </div>
  );
};
