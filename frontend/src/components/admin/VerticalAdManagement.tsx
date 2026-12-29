import React, { useEffect, useState, useRef } from "react";
import {
  getVerticalAdsAdminApi,
  createVerticalAdApi,
  updateVerticalAdApi,
  toggleVerticalAdStatusApi,
  reorderVerticalAdsApi,
  updateVerticalAdSettingsApi,
  deleteVerticalAdApi,
  uploadVerticalAdImageApi,
  type VerticalAdAdminSlide,
} from "../../services/adminApi";
import type { ProductItem } from "./ProductTable";
import { clearVerticalAdsCache } from "../home/VerticalAdBoard";
import LoadingSpinner from "../common/LoadingSpinner";

interface VerticalAdManagementProps {
  products: ProductItem[];
}

interface FormState {
  productId: string;
  targetUrl: string;
  imageUrl: string;
  imageAlt: string;
  imageFit: "cover" | "contain";
  title: string;
  price: string;
  compareAtPrice: string;
  discountLabel: string;
  isActive: boolean;
}

const EMPTY_FORM: FormState = {
  productId: "",
  targetUrl: "",
  imageUrl: "",
  imageAlt: "",
  imageFit: "cover",
  title: "",
  price: "",
  compareAtPrice: "",
  discountLabel: "",
  isActive: true,
};

function formatINR(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(
    Math.round(value)
  );
}

function computePreviewDiscount(
  priceStr: string,
  compareAtStr: string,
  overrideLabel: string
): string | null {
  if (overrideLabel.trim()) return overrideLabel.trim();
  const price = parseFloat(priceStr);
  const compareAt = parseFloat(compareAtStr);
  if (!isNaN(price) && !isNaN(compareAt) && compareAt > price && compareAt > 0) {
    const pct = Math.round(((compareAt - price) / compareAt) * 100);
    if (pct > 0) return `${pct}% OFF`;
  }
  return null;
}

export const VerticalAdManagement: React.FC<VerticalAdManagementProps> = ({
  products,
}) => {
  const [slides, setSlides] = useState<VerticalAdAdminSlide[]>([]);
  const [intervalSec, setIntervalSec] = useState<string>("5");
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [uploading, setUploading] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadSlides = async () => {
    try {
      setLoading(true);
      const res = await getVerticalAdsAdminApi();
      if (res.success) {
        setSlides(res.slides || []);
        setIntervalSec(String(Math.round((res.intervalMs || 5000) / 1000 * 10) / 10));
      }
    } catch (err: any) {
      setNotice({
        type: "error",
        text: err.message || "Failed to load vertical ad slides.",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSlides();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const handleProductPick = (productIdStr: string) => {
    setForm((prev) => {
      if (!productIdStr) {
        return { ...prev, productId: "" };
      }
      const picked = products.find((p) => String(p.id) === productIdStr);
      if (!picked) return { ...prev, productId: productIdStr };

      const anyPicked = picked as any;
      const slugOrId = anyPicked.uid || anyPicked.slug || picked.id;
      return {
        ...prev,
        productId: String(picked.id),
        targetUrl: `/product/${slugOrId}`,
        title: picked.name || prev.title,
        price: picked.price !== undefined ? String(picked.price) : prev.price,
        compareAtPrice:
          anyPicked.originalPrice !== undefined && anyPicked.originalPrice !== null
            ? String(anyPicked.originalPrice)
            : prev.compareAtPrice,
        imageUrl: anyPicked.imageUrl || anyPicked.image || prev.imageUrl,
        imageAlt: picked.name || prev.imageAlt,
      };
    });
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setNotice(null);
      const res = await uploadVerticalAdImageApi(file);
      if (res.success && res.imageUrl) {
        setForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
        setNotice({ type: "success", text: "Image uploaded successfully." });
      }
    } catch (err: any) {
      setNotice({
        type: "error",
        text: err.message || "Failed to upload image.",
      });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);

    if (!form.targetUrl.trim()) {
      setNotice({ type: "error", text: "Target URL is required." });
      return;
    }
    if (!form.imageUrl.trim()) {
      setNotice({ type: "error", text: "Image URL (or uploaded image) is required." });
      return;
    }
    const priceNum = parseFloat(form.price);
    if (isNaN(priceNum) || priceNum < 0) {
      setNotice({ type: "error", text: "Enter a valid non-negative price (INR)." });
      return;
    }

    const payload = {
      productId: form.productId ? parseInt(form.productId, 10) : null,
      targetUrl: form.targetUrl.trim(),
      imageUrl: form.imageUrl.trim(),
      imageAlt: form.imageAlt.trim(),
      imageFit: form.imageFit,
      title: form.title.trim(),
      price: priceNum,
      compareAtPrice: form.compareAtPrice.trim()
        ? parseFloat(form.compareAtPrice)
        : null,
      discountLabel: form.discountLabel.trim() || null,
      isActive: form.isActive,
    };

    try {
      setSaving(true);
      if (editingId !== null) {
        await updateVerticalAdApi(editingId, payload);
        setNotice({ type: "success", text: "Slide updated successfully." });
      } else {
        await createVerticalAdApi(payload);
        setNotice({ type: "success", text: "Slide created successfully." });
      }
      clearVerticalAdsCache();
      resetForm();
      await loadSlides();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to save slide." });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (slide: VerticalAdAdminSlide) => {
    setEditingId(slide.id);
    setForm({
      productId: slide.productId ? String(slide.productId) : "",
      targetUrl: slide.targetUrl || "",
      imageUrl: slide.imageUrl || "",
      imageAlt: slide.imageAlt || "",
      imageFit: slide.imageFit === "contain" ? "contain" : "cover",
      title: slide.title || "",
      price: String(slide.price ?? ""),
      compareAtPrice:
        slide.compareAtPrice !== null && slide.compareAtPrice !== undefined
          ? String(slide.compareAtPrice)
          : "",
      discountLabel: slide.discountLabel || "",
      isActive: Boolean(slide.isActive),
    });
  };

  const handleToggleActive = async (slide: VerticalAdAdminSlide) => {
    try {
      await toggleVerticalAdStatusApi(slide.id, !slide.isActive);
      clearVerticalAdsCache();
      setNotice({
        type: "success",
        text: `Slide ${!slide.isActive ? "activated" : "deactivated"}.`,
      });
      await loadSlides();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to toggle status." });
    }
  };

  const handleDelete = async (id: number) => {
    if (!window.confirm("Delete this vertical ad slide permanently?")) return;
    try {
      await deleteVerticalAdApi(id);
      clearVerticalAdsCache();
      setNotice({ type: "success", text: "Slide deleted." });
      if (editingId === id) resetForm();
      await loadSlides();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to delete slide." });
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= slides.length) return;

    const next = [...slides];
    const [moved] = next.splice(index, 1);
    next.splice(targetIdx, 0, moved);
    setSlides(next);

    try {
      await reorderVerticalAdsApi(next.map((s) => s.id));
      clearVerticalAdsCache();
      setNotice({ type: "success", text: "Slide order saved." });
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to reorder slides." });
      await loadSlides();
    }
  };

  const handleSaveInterval = async () => {
    const sec = parseFloat(intervalSec);
    if (isNaN(sec) || sec < 1.5 || sec > 30) {
      setNotice({
        type: "error",
        text: "Transition interval must be between 1.5 and 30 seconds.",
      });
      return;
    }
    try {
      await updateVerticalAdSettingsApi(Math.round(sec * 1000));
      clearVerticalAdsCache();
      setNotice({
        type: "success",
        text: `Auto-advance interval set to ${sec}s.`,
      });
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to save interval." });
    }
  };

  const previewDiscount = computePreviewDiscount(
    form.price,
    form.compareAtPrice,
    form.discountLabel
  );
  const previewPrice = parseFloat(form.price);
  const previewCompareAt = parseFloat(form.compareAtPrice);

  return (
    <div className="space-y-6">
      {/* Header + Global Interval */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Vertical Advertisement Board
          </h2>
          <p className="text-xs text-gray-500 mt-0.5">
            Manage full-screen 9:16 storefront showcase slides. Only active slides appear on the homepage.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-gray-700 whitespace-nowrap">
            Interval (sec):
          </label>
          <input
            type="number"
            min="1.5"
            max="30"
            step="0.5"
            value={intervalSec}
            onChange={(e) => setIntervalSec(e.target.value)}
            className="w-20 px-2.5 py-1.5 border border-gray-300 rounded-lg text-sm"
          />
          <button
            type="button"
            onClick={handleSaveInterval}
            className="px-3.5 py-1.5 bg-[#4A1C1C] text-white text-xs font-semibold rounded-lg hover:bg-[#5C2424] cursor-pointer"
          >
            Save
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-lg text-sm flex items-center justify-between ${
            notice.type === "success"
              ? "bg-green-50 text-green-800 border border-green-200"
              : "bg-red-50 text-red-800 border border-red-200"
          }`}
        >
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="font-bold text-xs ml-4 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {/* Editor + Live 9:16 Preview */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-xl border border-gray-200 p-5 space-y-4"
        >
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h3 className="text-sm font-bold text-gray-900">
              {editingId !== null ? `Edit Slide #${editingId}` : "Add New Slide"}
            </h3>
            {editingId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-gray-500 hover:text-gray-800 underline cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Product Link Helper */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Product Link Helper (optional — auto-fills fields)
            </label>
            <select
              value={form.productId}
              onChange={(e) => handleProductPick(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white"
            >
              <option value="">— Select a product to auto-fill —</option>
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} (₹{formatINR(Number(p.price || 0))})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Target Purchase URL *
              </label>
              <input
                type="text"
                required
                placeholder="/product/banarasi-dupatta"
                value={form.targetUrl}
                onChange={(e) => setForm({ ...form, targetUrl: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Short Label / Title
              </label>
              <input
                type="text"
                placeholder="Handwoven Banarasi Dupatta"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          </div>

          {/* Image URL + Upload */}
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              Product Image URL (exact chosen image) *
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                placeholder="https://res.cloudinary.com/..."
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="px-3.5 py-2 border border-gray-300 rounded-lg text-xs font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {uploading ? "Uploading..." : "Upload Image"}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Image Alt Text
              </label>
              <input
                type="text"
                placeholder="Describe the garment cleanly"
                value={form.imageAlt}
                onChange={(e) => setForm({ ...form, imageAlt: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Image Framing
              </label>
              <div className="flex gap-2">
                {(["cover", "contain"] as const).map((fit) => (
                  <button
                    key={fit}
                    type="button"
                    onClick={() => setForm({ ...form, imageFit: fit })}
                    className={`flex-1 py-2 rounded-lg text-xs font-semibold border cursor-pointer capitalize ${
                      form.imageFit === fit
                        ? "bg-[#4A1C1C] text-white border-[#4A1C1C]"
                        : "bg-white text-gray-700 border-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    object-{fit}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Price (₹ INR) *
              </label>
              <input
                type="number"
                required
                min="0"
                step="1"
                placeholder="2499"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Compare At / MRP (₹)
              </label>
              <input
                type="number"
                min="0"
                step="1"
                placeholder="3999"
                value={form.compareAtPrice}
                onChange={(e) =>
                  setForm({ ...form, compareAtPrice: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-gray-700 mb-1">
                Discount Label Override
              </label>
              <input
                type="text"
                placeholder="FLAT 30% OFF"
                value={form.discountLabel}
                onChange={(e) =>
                  setForm({ ...form, discountLabel: e.target.value })
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
          </div>

          <div className="flex items-center justify-between pt-2">
            <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="rounded border-gray-300 text-[#4A1C1C]"
              />
              Active on storefront
            </label>

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#4A1C1C] text-white text-sm font-semibold rounded-lg hover:bg-[#5C2424] disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? "Saving..."
                : editingId !== null
                ? "Update Slide"
                : "Create Slide"}
            </button>
          </div>
        </form>

        {/* Live 9:16 Vertical Preview */}
        <div className="lg:col-span-5 bg-[#FBF6F0] rounded-xl border border-[#D9CEB9] p-5 flex flex-col items-center justify-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#4A1C1C] mb-3">
            Live 9:16 Storefront Preview
          </p>
          <div className="relative w-full max-w-[260px] aspect-[9/16] rounded-[18px] overflow-hidden bg-[#F5EFE6] border border-[#D9CEB9] shadow-lg">
            {form.imageUrl ? (
              <img
                src={form.imageUrl}
                alt={form.imageAlt || form.title || "Preview"}
                className={`w-full h-full ${
                  form.imageFit === "contain"
                    ? "object-contain bg-[#FBF6F0]"
                    : "object-cover"
                }`}
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xs text-[#8C7A6B] px-6 text-center">
                Paste an image URL or upload an image to preview
              </div>
            )}

            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#241210]/85 via-[#241210]/40 to-transparent" />

            {previewDiscount && (
              <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#4A1C1C] text-[#FBF6F0] text-[10px] font-semibold uppercase tracking-[0.12em]">
                {previewDiscount}
              </div>
            )}

            <div className="absolute inset-x-0 bottom-0 p-4 text-[#FBF6F0]">
              {form.title && (
                <p className="font-serif text-base leading-snug mb-1.5">
                  {form.title}
                </p>
              )}
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="text-lg font-bold">
                  ₹{!isNaN(previewPrice) ? formatINR(previewPrice) : "0"}
                </span>
                {!isNaN(previewCompareAt) &&
                  !isNaN(previewPrice) &&
                  previewCompareAt > previewPrice && (
                    <span className="text-xs line-through text-[#F5EFE6]/80">
                      ₹{formatINR(previewCompareAt)}
                    </span>
                  )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Slides List */}
      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between">
          <h3 className="text-sm font-bold text-gray-900">
            Configured Slides ({slides.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-10 flex items-center justify-center">
            <LoadingSpinner size="md" label="Loading slides..." />
          </div>
        ) : slides.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">
            No vertical ad slides yet. Create your first slide above.
          </div>
        ) : (
          <div className="divide-y divide-gray-100">
            {slides.map((slide, idx) => {
              const badge = computePreviewDiscount(
                String(slide.price),
                slide.compareAtPrice ? String(slide.compareAtPrice) : "",
                slide.discountLabel || ""
              );
              return (
                <div
                  key={slide.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center gap-4 hover:bg-gray-50/70"
                >
                  <img
                    src={slide.imageUrl}
                    alt={slide.imageAlt || slide.title || "Slide"}
                    className={`w-14 h-24 rounded-lg border border-gray-200 shrink-0 ${
                      slide.imageFit === "contain"
                        ? "object-contain bg-[#FBF6F0]"
                        : "object-cover"
                    }`}
                  />

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-semibold text-gray-900 truncate">
                        {slide.title || `Slide #${slide.id}`}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase ${
                          slide.isActive
                            ? "bg-green-100 text-green-700"
                            : "bg-gray-200 text-gray-600"
                        }`}
                      >
                        {slide.isActive ? "Active" : "Inactive"}
                      </span>
                      {badge && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[#4A1C1C]/10 text-[#4A1C1C]">
                          {badge}
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-gray-500 truncate mt-0.5">
                      {slide.targetUrl}
                    </p>
                    <p className="text-xs font-semibold text-gray-800 mt-1">
                      ₹{formatINR(slide.price)}
                      {slide.compareAtPrice && slide.compareAtPrice > slide.price && (
                        <span className="ml-2 font-normal line-through text-gray-400">
                          ₹{formatINR(slide.compareAtPrice)}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => handleMove(idx, -1)}
                      title="Move up"
                      className="px-2 py-1.5 border border-gray-300 rounded text-xs disabled:opacity-30 cursor-pointer"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={idx === slides.length - 1}
                      onClick={() => handleMove(idx, 1)}
                      title="Move down"
                      className="px-2 py-1.5 border border-gray-300 rounded text-xs disabled:opacity-30 cursor-pointer"
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => handleToggleActive(slide)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-xs font-medium hover:bg-gray-100 cursor-pointer"
                    >
                      {slide.isActive ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEdit(slide)}
                      className="px-2.5 py-1.5 border border-gray-300 rounded text-xs font-medium hover:bg-gray-100 cursor-pointer"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(slide.id)}
                      className="px-2.5 py-1.5 border border-red-200 text-red-600 rounded text-xs font-medium hover:bg-red-50 cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
