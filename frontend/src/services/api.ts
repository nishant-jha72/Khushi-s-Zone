const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000/api";

export interface Product {
  id: string;
  uid?: string | null;
  itemId?: number;
  name: string;
  slug?: string;
  brandName?: string;
  status?: string;
  category: string;
  price: number;
  originalPrice?: number;
  image: string;
  badge?: string;
  isNew?: boolean;
  rating?: number;
  description?: string;
  sizes?: string[];
  type?: string;
}

export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export function isApiError(error: unknown): error is ApiError {
  return error instanceof ApiError;
}

export function isNotFoundError(error: unknown): boolean {
  return isApiError(error) && error.status === 404;
}

export function isNetworkError(error: unknown): boolean {
  if (error instanceof TypeError) return true;
  return (
    error instanceof Error && /failed to fetch|network/i.test(error.message)
  );
}

let accessToken: string | null = localStorage.getItem("kz_access_token");
let refreshToken: string | null = localStorage.getItem("kz_refresh_token");

export const setTokens = (access: string | null, refresh: string | null) => {
  accessToken = access;
  refreshToken = refresh;
  if (access) {
    localStorage.setItem("kz_access_token", access);
  } else {
    localStorage.removeItem("kz_access_token");
  }
  if (refresh) {
    localStorage.setItem("kz_refresh_token", refresh);
  } else {
    localStorage.removeItem("kz_refresh_token");
  }
};

export const getAccessToken = () =>
  accessToken || localStorage.getItem("kz_access_token");
export const getRefreshToken = () =>
  refreshToken || localStorage.getItem("kz_refresh_token");

export async function apiFetch(
  endpoint: string,
  options: RequestInit = {},
): Promise<any> {
  const token = getAccessToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  let response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401 && getRefreshToken()) {
    const refreshResult = await refreshTokens();
    if (refreshResult.success) {
      headers["Authorization"] = `Bearer ${refreshResult.accessToken}`;
      response = await fetch(`${API_BASE_URL}${endpoint}`, {
        ...options,
        headers,
      });
    } else {
      setTokens(null, null);
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new ApiError(
      data.message || `Request failed with status ${response.status}`,
      response.status,
      data,
    );
  }
  return data;
}

async function refreshTokens(): Promise<{
  success: boolean;
  accessToken?: string;
}> {
  try {
    const curRefresh = getRefreshToken();
    if (!curRefresh) return { success: false };

    const res = await fetch(`${API_BASE_URL}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: curRefresh }),
    });

    const data = await res.json();
    if (res.ok && data.accessToken) {
      setTokens(data.accessToken, data.refreshToken || curRefresh);
      return { success: true, accessToken: data.accessToken };
    }
  } catch (err) {
    console.error("Failed to refresh token:", err);
  }
  return { success: false };
}

export async function registerApi(payload: {
  name: string;
  email: string;
  password: string;
}) {
  return apiFetch("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function verifyEmailApi(token: string) {
  const res = await apiFetch("/auth/verify-email", {
    method: "POST",
    body: JSON.stringify({ token }),
  });
  if (res.accessToken && res.refreshToken) {
    setTokens(res.accessToken, res.refreshToken);
  }
  return res;
}

export async function loginApi(payload: { email: string; password: string }) {
  const res = await apiFetch("/auth/login", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (res.accessToken && res.refreshToken) {
    setTokens(res.accessToken, res.refreshToken);
  }
  return res;
}

export async function googleLoginApi(credential: string) {
  const res = await apiFetch("/auth/google", {
    method: "POST",
    body: JSON.stringify({ credential }),
  });
  if (res.accessToken && res.refreshToken) {
    setTokens(res.accessToken, res.refreshToken);
  }
  return res;
}

export async function logoutApi() {
  const curRefresh = getRefreshToken();
  try {
    if (curRefresh) {
      await apiFetch("/auth/logout", {
        method: "POST",
        body: JSON.stringify({ refreshToken: curRefresh }),
      });
    }
  } finally {
    setTokens(null, null);
  }
}

export async function getMeApi() {
  return apiFetch("/auth/me");
}

export async function getProfileApi() {
  return apiFetch("/user/profile");
}

export async function updateProfileApi(profileData: {
  name?: string;
  phone?: string;
  address?: string;
  city?: string;
  state?: string;
  pincode?: string;
}) {
  return apiFetch("/user/profile", {
    method: "PUT",
    body: JSON.stringify(profileData),
  });
}

export async function getOrdersApi() {
  return apiFetch("/orders");
}

export async function placeOrderApi(orderData: {
  items: any[];
  shippingAddress: string;
  paymentMethod: string;
  promoCode?: string;
}) {
  return apiFetch("/orders", {
    method: "POST",
    body: JSON.stringify(orderData),
  });
}

export async function getCartApi() {
  return apiFetch("/cart");
}

export async function addToCartApi(
  itemId: string | number,
  quantity: number = 1,
  size: string = "M",
) {
  return apiFetch("/cart", {
    method: "POST",
    body: JSON.stringify({ itemId, quantity, size }),
  });
}

export async function updateCartItemApi(cartItemId: number, quantity: number) {
  return apiFetch(`/cart/${cartItemId}`, {
    method: "PUT",
    body: JSON.stringify({ quantity }),
  });
}

export async function removeFromCartApi(cartItemId: number) {
  return apiFetch(`/cart/${cartItemId}`, {
    method: "DELETE",
  });
}

export async function getWishlistApi() {
  return apiFetch("/wishlist");
}

export async function toggleWishlistApi(itemId: string | number) {
  return apiFetch("/wishlist/toggle", {
    method: "POST",
    body: JSON.stringify({ itemId }),
  });
}

const CACHE_PREFIX = "kz_cache_";
const inFlightRequests = new Map<string, Promise<any>>();

/**
 * Reads cached API JSON from localStorage with TTL, and deduplicates
 * concurrent in-flight requests for the same key.
 */
async function fetchWithLocalCache<T>(
  key: string,
  fetcher: () => Promise<T>,
  ttlMs: number = 5 * 60 * 1000,
): Promise<T> {
  const storageKey = `${CACHE_PREFIX}${key}`;

  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as { data: T; timestamp: number };
      if (parsed && Date.now() - parsed.timestamp < ttlMs) {
        return parsed.data;
      }
    }
  } catch {
    // Ignore localStorage read/parse errors
  }

  const existing = inFlightRequests.get(storageKey);
  if (existing) {
    return existing as Promise<T>;
  }

  const promise = fetcher()
    .then((data) => {
      try {
        localStorage.setItem(
          storageKey,
          JSON.stringify({ data, timestamp: Date.now() }),
        );
      } catch {
        // Ignore quota/storage errors
      }
      return data;
    })
    .finally(() => {
      inFlightRequests.delete(storageKey);
    });

  inFlightRequests.set(storageKey, promise);
  return promise;
}

export function invalidateCatalogCache() {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(CACHE_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage errors
  }
}

export async function getProductsApi(category?: string, search?: string) {
  const params = new URLSearchParams();
  if (category) params.append("category", category);
  if (search) params.append("search", search);
  const queryString = params.toString() ? `?${params.toString()}` : "";

  if (search) {
    return apiFetch(`/products${queryString}`);
  }

  return fetchWithLocalCache(
    `products_uid_${category || "all"}`,
    () => apiFetch(`/products${queryString}`),
    5 * 60 * 1000,
  );
}

export async function getCategoriesApi() {
  return fetchWithLocalCache(
    "categories",
    () => apiFetch("/categories"),
    10 * 60 * 1000,
  );
}

export async function getProductDetailApi(id: string | number) {
  return apiFetch(`/product/${encodeURIComponent(String(id))}`);
}

export function productPublicRef(product: { uid?: string | null; id: string | number }) {
  return product.uid || String(product.id);
}

export async function getMyOrdersApi() {
  return apiFetch("/orders/my-orders");
}

export async function getOrderByIdApi(orderId: string | number) {
  return apiFetch(`/orders/${orderId}`);
}

export async function getOrderTrackingApi(orderId: string | number) {
  return apiFetch(`/orders/${orderId}/tracking`);
}

export async function getUserOrdersApi() {
  return apiFetch("/user/orders");
}

export async function getLatestProductsApi(limit: number = 10) {
  return fetchWithLocalCache(
    `products_latest_${limit}`,
    () => apiFetch(`/products/latest?limit=${limit}`),
    5 * 60 * 1000,
  );
}

export interface PromoCode {
  id: number;
  code: string;
  description?: string;
  discountType: "FIXED" | "PERCENTAGE";
  discountValue: number;
  maxDiscount?: number | null;
  minOrderAmount: number;
  expiryDate?: string;
  isActive?: boolean;
}

export interface PromoValidationResponse {
  success: boolean;
  message: string;
  promo: PromoCode;
  calculation: {
    subtotal: number;
    discountAmount: number;
    finalAmount: number;
    [key: string]: any;
  };
}

export async function validatePromoApi(
  code: string,
  cartItems: any[],
): Promise<PromoValidationResponse> {
  return apiFetch("/promo/validate", {
    method: "POST",
    body: JSON.stringify({ code, cartItems }),
  });
}

export async function getAvailablePromosApi(): Promise<{
  success: boolean;
  promos: PromoCode[];
}> {
  return apiFetch("/promo/available");
}

// ─── Reviews & Ratings ────────────────────────────────────────────────────────
export async function getProductReviewsApi(productId: string | number, page = 1) {
  return apiFetch(`/products/${productId}/reviews?page=${page}`);
}

export async function submitProductReviewApi(
  productId: string | number,
  rating: number,
  reviewText: string,
  orderItemId?: number,
) {
  return apiFetch(`/products/${productId}/reviews`, {
    method: "POST",
    body: JSON.stringify({ rating, reviewText, orderItemId }),
  });
}

// ─── Product Funnel Analytics ──────────────────────────────────────────────────
export async function trackProductEventApi(
  productId: string | number,
  eventType: string,
  sessionId?: string,
) {
  return apiFetch("/events", {
    method: "POST",
    body: JSON.stringify({ productId, eventType, sessionId }),
  });
}

// ─── Vertical Advertisement Board ─────────────────────────────────────────────
export interface VerticalAdSlide {
  id: number;
  productId: number | null;
  targetUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageFit: "cover" | "contain";
  title: string;
  price: number;
  compareAtPrice: number | null;
  discountLabel: string | null;
  isActive: boolean;
  sortOrder: number;
  createdAt?: string;
  updatedAt?: string;
}

export async function getVerticalAdsApi(): Promise<{
  success: boolean;
  slides: VerticalAdSlide[];
  intervalMs: number;
}> {
  return apiFetch("/vertical-ads");
}

// ─── Popular Creators ─────────────────────────────────────────────────────────
export interface Creator {
  uid: string;
  name: string;
  handle?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  platform?: string | null;
}

export interface CreatorProfile extends Creator {
  id: string;
  dressCount: number;
  itemCount?: number;
  featuredProduct?: {
    uid: string;
    name: string;
    image: string;
    price: number;
  } | null;
}

export interface CreatorDressProduct extends Product {
  creator?: Creator;
}

export interface Pagination {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface CreatorDressesResponse {
  success: boolean;
  creator: CreatorProfile;
  pagination: Pagination;
  products: CreatorDressProduct[];
}

export interface CreatorDressCatalogResponse {
  success: boolean;
  pagination: Pagination;
  products: CreatorDressProduct[];
}

export async function getCreatorsApi() {
  return fetchWithLocalCache(
    "creators",
    () => apiFetch("/creators"),
    5 * 60 * 1000,
  );
}

export async function getCreatorDressCatalogApi(
  page: number = 1,
  limit: number = 100,
): Promise<CreatorDressCatalogResponse> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiFetch(`/creators/dresses?${params.toString()}`);
}

export async function getCreatorDressesApi(
  uid: string,
  page: number = 1,
  limit: number = 24,
): Promise<CreatorDressesResponse> {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return apiFetch(`/creators/${encodeURIComponent(uid)}/dresses?${params.toString()}`);
}

export async function getCreatorApi(
  uid: string,
): Promise<{ success: boolean; creator: CreatorProfile }> {
  return apiFetch(`/creators/${encodeURIComponent(uid)}`);
}
