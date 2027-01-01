const API_BASE_URL = import.meta.env.VITE_API_URL || "http://localhost:5000/api";

// --- Helper to get the auth token ---
function getAuthToken(): string | null {
  return localStorage.getItem("kz_access_token");
}

async function adminFetch(endpoint: string, options: RequestInit = {}): Promise<any> {
  const token = getAuthToken();
  const isFormData = options.body instanceof FormData;

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  // Don't set Content-Type for FormData — browser sets it with boundary
  if (!isFormData) {
    headers["Content-Type"] = "application/json";
  }

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || `Request failed with status ${response.status}`);
  }
  return data;
}

// ─── Product CRUD ────────────────────────────────────────────────────────────

export interface CreateProductPayload {
  name: string;
  categoryId: number | null;
  description: string;
  price: number;
  originalPrice?: number | null;
  sizes?: string[];
  type?: string;
  imageUrl?: string;
  rating?: number;
  isBestseller?: boolean;
  sku?: string;
  brand?: string;
  material?: string;
  careInstructions?: string;
  stockStatus?: string;
}

export async function createProductApi(data: CreateProductPayload) {
  return adminFetch("/products", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateProductApi(id: number, data: Partial<CreateProductPayload>) {
  return adminFetch(`/products/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function deleteProductApi(id: number) {
  return adminFetch(`/products/${id}`, {
    method: "DELETE",
  });
}

export async function setProductStatusApi(id: number, isActive: boolean) {
  return adminFetch(`/products/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function getAllProductsAdminApi(page = 1, limit = 50) {
  return adminFetch(`/products?page=${page}&limit=${limit}`);
}

// ─── Media ───────────────────────────────────────────────────────────────────

export async function uploadProductMediaApi(productId: number, files: File[]) {
  const formData = new FormData();
  files.forEach((file) => formData.append("media", file));

  return adminFetch(`/products/${productId}/media`, {
    method: "POST",
    body: formData,
  });
}

export async function deleteProductMediaApi(productId: number, mediaId: number) {
  return adminFetch(`/products/${productId}/media/${mediaId}`, {
    method: "DELETE",
  });
}

export async function getProductMediaApi(productId: number) {
  return adminFetch(`/products/${productId}/media`);
}

// ─── Colors ──────────────────────────────────────────────────────────────────

export async function addProductColorApi(productId: number, colorName: string, hexCode?: string) {
  return adminFetch(`/products/${productId}/colors`, {
    method: "POST",
    body: JSON.stringify({ colorName, hexCode }),
  });
}

// ─── Variants ────────────────────────────────────────────────────────────────

export interface VariantPayload {
  colorId?: number | null;
  size: string;
  sku?: string;
  price?: number;
  originalPrice?: number;
  stockQuantity?: number;
  supplierSku?: string;
}

export async function upsertVariantApi(productId: number, data: VariantPayload) {
  return adminFetch(`/products/${productId}/variants`, {
    method: "POST",
    body: JSON.stringify(data),
  });
}

// ─── Categories ──────────────────────────────────────────────────────────────

export async function getCategoriesApi() {
  return adminFetch("/categories");
}

// ─── Promo Codes ─────────────────────────────────────────────────────────────

export interface AdminPromoCode {
  id: number;
  code: string;
  discountType: "FIXED" | "PERCENTAGE";
  discountValue: number;
  maxDiscount: number | null;
  minOrderAmount: number;
  usageLimit: number | null;
  usageCount: number;
  actualRedemptionsCount?: number;
  totalDiscountGiven?: number;
  perUserLimit: number;
  startDate: string;
  expiryDate: string;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreatePromoPayload {
  code: string;
  discountType: "FIXED" | "PERCENTAGE";
  discountValue: number;
  maxDiscount?: number | null;
  minOrderAmount?: number;
  usageLimit?: number | null;
  perUserLimit?: number;
  startDate?: string;
  expiryDate: string;
  isActive?: boolean;
}

export async function getAllPromosAdminApi(): Promise<{
  success: boolean;
  promos: AdminPromoCode[];
  total: number;
}> {
  return adminFetch("/admin/promo");
}

export async function getPromoByIdAdminApi(id: number) {
  return adminFetch(`/admin/promo/${id}`);
}

export async function createPromoAdminApi(data: CreatePromoPayload) {
  return adminFetch("/admin/promo", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updatePromoAdminApi(
  id: number,
  data: Partial<CreatePromoPayload>,
) {
  return adminFetch(`/admin/promo/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function setPromoStatusAdminApi(id: number, isActive: boolean) {
  return adminFetch(`/admin/promo/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function deletePromoAdminApi(id: number) {
  return adminFetch(`/admin/promo/${id}`, {
    method: "DELETE",
  });
}

// ─── Admin Creators ───────────────────────────────────────────────────────────

export interface AdminCreator {
  id: string;
  uid: string;
  name: string;
  handle: string | null;
  bio: string | null;
  avatarUrl: string | null;
  platform: string | null;
  isActive: boolean;
  sortOrder: number;
  dressCount: number;
  assignedCount: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface AdminCreatorSummary {
  uid: string;
  name: string;
  handle: string | null;
  dressCount: number;
  assignedCount: number;
  isActive: boolean;
}

export interface AdminCreatorPagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface AdminCreatorListResponse {
  success: boolean;
  creators: AdminCreator[];
  pagination: AdminCreatorPagination;
}

export interface AdminCreatorPayload {
  name: string;
  handle?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  platform?: string | null;
  isActive?: boolean;
  sortOrder?: number | null;
}

export interface AdminCreatorDress {
  uid: string;
  itemId: string;
  name: string;
  price: number;
  originalPrice: number | null;
  imageUrl: string | null;
  isActive: boolean;
  linkActive: boolean;
  categoryName: string | null;
  categorySlug: string | null;
  sku: string | null;
  brand: string | null;
}

export interface AdminCreatorDressesResponse {
  success: boolean;
  creator: AdminCreatorSummary;
  pagination: AdminCreatorPagination;
  products: AdminCreatorDress[];
}

export interface AssignableProduct {
  uid: string;
  itemId: string;
  name: string;
  price: number;
  originalPrice: number | null;
  imageUrl: string | null;
  sku: string | null;
  brand: string | null;
  brandName: string | null;
  categoryName: string | null;
  categorySlug: string | null;
}

export interface AssignableDressesResponse {
  success: boolean;
  creator: AdminCreatorSummary;
  pagination: AdminCreatorPagination;
  products: AssignableProduct[];
}

export async function getAdminCreatorsApi(options: {
  q?: string;
  status?: "all" | "active" | "hidden";
  page?: number;
  limit?: number;
} = {}) {
  const params = new URLSearchParams();
  if (options.q) params.set("q", options.q);
  if (options.status) params.set("status", options.status);
  params.set("page", String(options.page ?? 1));
  params.set("limit", String(options.limit ?? 50));
  return adminFetch(`/admin/creators?${params.toString()}`);
}

export async function getAdminCreatorApi(uid: string) {
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}`);
}

export async function createAdminCreatorApi(data: AdminCreatorPayload) {
  return adminFetch("/admin/creators", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateAdminCreatorApi(uid: string, data: AdminCreatorPayload) {
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function setAdminCreatorStatusApi(uid: string, isActive: boolean) {
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function deleteAdminCreatorApi(uid: string) {
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}`, {
    method: "DELETE",
  });
}

export async function uploadCreatorAvatarApi(file: File) {
  const formData = new FormData();
  formData.append("image", file);
  return adminFetch("/admin/creators/upload-image", {
    method: "POST",
    body: formData,
  });
}

export async function getAdminCreatorDressesApi(
  uid: string,
  page = 1,
  limit = 100,
) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}/dresses?${params.toString()}`);
}

export async function getAssignableCreatorDressesApi(
  uid: string,
  options: { q?: string; page?: number; limit?: number } = {},
) {
  const params = new URLSearchParams();
  if (options.q) params.set("q", options.q);
  params.set("page", String(options.page ?? 1));
  params.set("limit", String(options.limit ?? 50));
  return adminFetch(
    `/admin/creators/${encodeURIComponent(uid)}/dresses/assignable?${params.toString()}`,
  );
}

export async function assignAdminCreatorDressesApi(uid: string, itemUids: string[]) {
  return adminFetch(`/admin/creators/${encodeURIComponent(uid)}/dresses`, {
    method: "POST",
    body: JSON.stringify({ itemUids }),
  });
}

export async function removeAdminCreatorDressApi(uid: string, itemUid: string) {
  return adminFetch(
    `/admin/creators/${encodeURIComponent(uid)}/dresses/${encodeURIComponent(itemUid)}`,
    { method: "DELETE" },
  );
}

// ─── Global Lookups & Suppliers (PDF Blueprint) ──────────────────────────────

export async function getColorsApi() {
  return adminFetch("/colors");
}

export async function getSizesApi() {
  return adminFetch("/sizes");
}

export async function getSuppliersApi() {
  return adminFetch("/suppliers");
}

export async function createSupplierApi(data: {
  name: string;
  contactEmail?: string;
  contactPhone?: string;
  status?: string;
}) {
  return adminFetch("/suppliers", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function getFunnelAnalyticsApi(startDate?: string, endDate?: string, productId?: number) {
  const params = new URLSearchParams();
  if (startDate) params.append("startDate", startDate);
  if (endDate) params.append("endDate", endDate);
  if (productId) params.append("productId", productId.toString());
  return adminFetch(`/admin/events/funnel?${params.toString()}`);
}

// ─── Orders & Payments Management ────────────────────────────────────────────

export interface AdminOrder {
  id: number;
  orderNumber: string;
  userId: number;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  totalAmount: number;
  subtotal: number;
  discountAmount: number;
  promoCode: string | null;
  currency: string;
  orderStatus: string;
  paymentMethod: string;
  paymentStatus: string;
  razorpayOrderId: string | null;
  razorpayPaymentId: string | null;
  paymentFailureReason: string | null;
  refundedAmountPaise: number;
  createdAt: string;
  updatedAt: string;
}

export async function getAllOrdersAdminApi(limit = 100): Promise<{
  success: boolean;
  orders: AdminOrder[];
  total: number;
}> {
  return adminFetch(`/orders/admin/all?limit=${limit}`);
}

export async function updateOrderStatusAdminApi(
  orderId: number,
  status: string,
  notes?: string
) {
  return adminFetch(`/orders/admin/orders/${orderId}/status`, {
    method: "PATCH",
    body: JSON.stringify({ status, notes }),
  });
}

// ─── Vertical Advertisement Board (Admin) ────────────────────────────────────

export interface VerticalAdPayload {
  productId?: number | null;
  targetUrl: string;
  imageUrl: string;
  imageAlt?: string;
  imageFit?: "cover" | "contain";
  title?: string;
  price: number;
  compareAtPrice?: number | null;
  discountLabel?: string | null;
  isActive?: boolean;
  sortOrder?: number;
}

export interface VerticalAdAdminSlide extends VerticalAdPayload {
  id: number;
  productId: number | null;
  imageAlt: string;
  imageFit: "cover" | "contain";
  title: string;
  compareAtPrice: number | null;
  discountLabel: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export async function getVerticalAdsAdminApi(): Promise<{
  success: boolean;
  slides: VerticalAdAdminSlide[];
  intervalMs: number;
}> {
  return adminFetch("/admin/vertical-ads");
}

export async function createVerticalAdApi(data: VerticalAdPayload) {
  return adminFetch("/admin/vertical-ads", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateVerticalAdApi(id: number, data: Partial<VerticalAdPayload>) {
  return adminFetch(`/admin/vertical-ads/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function toggleVerticalAdStatusApi(id: number, isActive: boolean) {
  return adminFetch(`/admin/vertical-ads/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function reorderVerticalAdsApi(orderedIds: number[]) {
  return adminFetch("/admin/vertical-ads/reorder", {
    method: "PATCH",
    body: JSON.stringify({ orderedIds }),
  });
}

export async function updateVerticalAdSettingsApi(intervalMs: number) {
  return adminFetch("/admin/vertical-ads/settings", {
    method: "PUT",
    body: JSON.stringify({ intervalMs }),
  });
}

export async function deleteVerticalAdApi(id: number) {
  return adminFetch(`/admin/vertical-ads/${id}`, {
    method: "DELETE",
  });
}

export async function uploadVerticalAdImageApi(file: File): Promise<{
  success: boolean;
  imageUrl: string;
  publicId?: string;
}> {
  const formData = new FormData();
  formData.append("image", file);
  return adminFetch("/admin/vertical-ads/upload-image", {
    method: "POST",
    body: formData,
  });
}

// ─── Categories (Admin) ──────────────────────────────────────────────────────

export interface AdminCategory {
  id: number;
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  isActive: boolean;
  sortOrder: number;
  productCount: number;
}

export interface CategoryPayload {
  name: string;
  slug?: string;
  description?: string;
  imageUrl?: string;
  isActive?: boolean;
  sortOrder?: number;
}

export async function getAdminCategoriesApi(): Promise<{
  success: boolean;
  categories: AdminCategory[];
}> {
  return adminFetch("/admin/categories");
}

export async function createCategoryApi(data: CategoryPayload) {
  return adminFetch("/admin/categories", {
    method: "POST",
    body: JSON.stringify(data),
  });
}

export async function updateCategoryApi(id: number, data: Partial<CategoryPayload>) {
  return adminFetch(`/admin/categories/${id}`, {
    method: "PUT",
    body: JSON.stringify(data),
  });
}

export async function toggleCategoryStatusApi(id: number, isActive: boolean) {
  return adminFetch(`/admin/categories/${id}/status`, {
    method: "PATCH",
    body: JSON.stringify({ isActive }),
  });
}

export async function deleteCategoryApi(id: number) {
  return adminFetch(`/admin/categories/${id}`, {
    method: "DELETE",
  });
}

export async function uploadCategoryImageApi(file: File): Promise<{
  success: boolean;
  imageUrl: string;
  publicId?: string;
}> {
  const formData = new FormData();
  formData.append("image", file);
  return adminFetch("/admin/categories/upload-image", {
    method: "POST",
    body: formData,
  });
}
