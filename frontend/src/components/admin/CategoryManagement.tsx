import React, { useEffect, useState, useRef } from "react";
import {
  getAdminCategoriesApi,
  createCategoryApi,
  updateCategoryApi,
  toggleCategoryStatusApi,
  deleteCategoryApi,
  uploadCategoryImageApi,
  type AdminCategory,
} from "../../services/adminApi";
import LoadingSpinner from "../common/LoadingSpinner";

function toSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

interface FormState {
  name: string;
  slug: string;
  description: string;
  imageUrl: string;
  isActive: boolean;
  sortOrder: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  slug: "",
  description: "",
  imageUrl: "",
  isActive: true,
  sortOrder: "0",
};

export const CategoryManagement: React.FC = () => {
  const [categories, setCategories] = useState<AdminCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [slugTouched, setSlugTouched] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadCategories = async () => {
    try {
      setLoading(true);
      const res = await getAdminCategoriesApi();
      if (res.success) {
        setCategories(res.categories || []);
      }
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to load categories." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCategories();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setSlugTouched(false);
    setForm(EMPTY_FORM);
  };

  const handleNameChange = (value: string) => {
    setForm((prev) => ({
      ...prev,
      name: value,
      slug: slugTouched ? prev.slug : toSlug(value),
    }));
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setUploading(true);
      setNotice(null);
      const res = await uploadCategoryImageApi(file);
      if (res.success && res.imageUrl) {
        setForm((prev) => ({ ...prev, imageUrl: res.imageUrl }));
        setNotice({ type: "success", text: "Category image uploaded to Cloudinary." });
      }
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Image upload failed." });
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    if (!form.name.trim()) {
      setNotice({ type: "error", text: "Category name is required." });
      return;
    }

    const payload = {
      name: form.name.trim(),
      slug: form.slug.trim() || toSlug(form.name),
      description: form.description.trim(),
      imageUrl: form.imageUrl.trim(),
      isActive: form.isActive,
      sortOrder: parseInt(form.sortOrder, 10) || 0,
    };

    try {
      setSaving(true);
      if (editingId !== null) {
        await updateCategoryApi(editingId, payload);
        setNotice({ type: "success", text: "Category updated successfully." });
      } else {
        await createCategoryApi(payload);
        setNotice({ type: "success", text: "Category created successfully." });
      }
      resetForm();
      await loadCategories();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to save category." });
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = (cat: AdminCategory) => {
    setEditingId(cat.id);
    setSlugTouched(true);
    setForm({
      name: cat.name,
      slug: cat.slug,
      description: cat.description || "",
      imageUrl: cat.imageUrl || "",
      isActive: Boolean(cat.isActive),
      sortOrder: String(cat.sortOrder ?? 0),
    });
  };

  const handleToggle = async (cat: AdminCategory) => {
    try {
      await toggleCategoryStatusApi(cat.id, !cat.isActive);
      setNotice({
        type: "success",
        text: `Category "${cat.name}" ${!cat.isActive ? "activated" : "deactivated"}.`,
      });
      await loadCategories();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to update status." });
    }
  };

  const handleDelete = async (cat: AdminCategory) => {
    if (cat.productCount > 0) {
      setNotice({
        type: "error",
        text: `Cannot delete "${cat.name}" because ${cat.productCount} product(s) are assigned to it. Reassign or deactivate it instead.`,
      });
      return;
    }
    if (!window.confirm(`Delete category "${cat.name}" permanently?`)) return;
    try {
      await deleteCategoryApi(cat.id);
      setNotice({ type: "success", text: `Category "${cat.name}" deleted.` });
      if (editingId === cat.id) resetForm();
      await loadCategories();
    } catch (err: any) {
      setNotice({ type: "error", text: err.message || "Failed to delete category." });
    }
  };

  return (
    <div className="space-y-6">
      {notice && (
        <div
          className={`px-4 py-3 rounded-xl text-sm flex items-center justify-between border ${
            notice.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-red-50 text-red-800 border-red-200"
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-7 bg-white rounded-xl border border-[#E6DAC6] p-6 space-y-4 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-[#F0E8DA] pb-3">
            <h2 className="font-serif text-lg text-[#4A1C1C]">
              {editingId !== null ? `Edit Category #${editingId}` : "Add New Category"}
            </h2>
            {editingId !== null && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs text-[#6B5446] hover:text-[#4A1C1C] underline cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#6B5446] mb-1">
                Category Name *
              </label>
              <input
                type="text"
                required
                placeholder="Sarees"
                value={form.name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="w-full px-3 py-2 border border-[#D9CEB9] rounded-lg text-sm bg-[#FBF6F0]/50 focus:outline-none focus:border-[#4A1C1C]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#6B5446] mb-1">
                URL Slug *
              </label>
              <input
                type="text"
                required
                placeholder="sarees"
                value={form.slug}
                onChange={(e) => {
                  setSlugTouched(true);
                  setForm({ ...form, slug: toSlug(e.target.value) });
                }}
                className="w-full px-3 py-2 border border-[#D9CEB9] rounded-lg text-sm bg-[#FBF6F0]/50 focus:outline-none focus:border-[#4A1C1C]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6B5446] mb-1">
              Description (optional)
            </label>
            <textarea
              rows={2}
              placeholder="Short editorial line for this collection..."
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3 py-2 border border-[#D9CEB9] rounded-lg text-sm bg-[#FBF6F0]/50 focus:outline-none focus:border-[#4A1C1C]"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#6B5446] mb-1">
              Category Image (Cloudinary Upload or URL)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="https://res.cloudinary.com/..."
                value={form.imageUrl}
                onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
                className="flex-1 px-3 py-2 border border-[#D9CEB9] rounded-lg text-sm bg-[#FBF6F0]/50 focus:outline-none focus:border-[#4A1C1C]"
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
                className="px-3.5 py-2 border border-[#D9CEB9] rounded-lg text-xs font-semibold text-[#4A1C1C] bg-[#FAF5EE] hover:bg-[#EDE5D5] disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {uploading ? "Uploading..." : "Upload"}
              </button>
              {form.imageUrl && (
                <button
                  type="button"
                  onClick={() => setForm({ ...form, imageUrl: "" })}
                  className="px-2.5 py-2 border border-red-200 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
            <div>
              <label className="block text-xs font-semibold text-[#6B5446] mb-1">
                Sort Order
              </label>
              <input
                type="number"
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                className="w-full px-3 py-2 border border-[#D9CEB9] rounded-lg text-sm bg-[#FBF6F0]/50 focus:outline-none focus:border-[#4A1C1C]"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-sm text-[#4A1C1C] cursor-pointer pt-5">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                className="rounded border-[#D9CEB9] text-[#4A1C1C]"
              />
              Active on storefront
            </label>
          </div>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 bg-[#4A1C1C] text-[#FBF6F0] text-sm font-semibold rounded-lg hover:bg-[#5C2424] disabled:opacity-50 cursor-pointer"
            >
              {saving
                ? "Saving..."
                : editingId !== null
                ? "Update Category"
                : "Create Category"}
            </button>
          </div>
        </form>

        <div className="lg:col-span-5 bg-[#FAF5EE] rounded-xl border border-[#E6DAC6] p-6 flex flex-col items-center justify-center">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#6B5446] mb-3">
            Live Category Card Preview
          </p>
          <div className="relative w-full max-w-[260px] aspect-[4/5] rounded-2xl overflow-hidden border border-[#D9CEB9] bg-[#F5EFE6] shadow-md">
            {form.imageUrl ? (
              <img
                src={form.imageUrl}
                alt={form.name || "Category preview"}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-[#6E493F] to-[#4A1C1C] flex items-center justify-center text-[#FBF6F0]/75 text-xs px-4 text-center">
                Upload an image or paste a URL to preview
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#241210]/80 via-transparent to-transparent" />
            <div className="absolute inset-x-0 bottom-0 p-4 text-[#FBF6F0]">
              <p className="font-serif text-xl">{form.name || "Category Name"}</p>
              <p className="text-[11px] text-[#F5EFE6]/80">/{form.slug || "category-slug"}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-[#E6DAC6] shadow-sm overflow-hidden">
        <div className="px-5 py-3.5 bg-[#FAF5EE] border-b border-[#E6DAC6]">
          <h3 className="text-sm font-bold text-[#4A1C1C]">
            All Categories ({categories.length})
          </h3>
        </div>

        {loading ? (
          <div className="p-10 flex justify-center">
            <LoadingSpinner size="md" label="Loading categories..." />
          </div>
        ) : categories.length === 0 ? (
          <div className="p-10 text-center text-sm text-[#8C7A6B]">
            No categories created yet. Add your first category above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FBF6F0] border-b border-[#E6DAC6] text-xs font-semibold text-[#6B5446] uppercase tracking-wider">
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Slug</th>
                  <th className="py-3 px-4">Products</th>
                  <th className="py-3 px-4">Order</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0E8DA] text-sm">
                {categories.map((cat) => (
                  <tr key={cat.id} className="hover:bg-[#FBF6F0]/70 transition-colors">
                    <td className="py-3 px-4 flex items-center gap-3">
                      {cat.imageUrl ? (
                        <img
                          src={cat.imageUrl}
                          alt={cat.name}
                          className="w-11 h-11 rounded-lg object-cover border border-[#E6DAC6] flex-shrink-0"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-[#F5EFE6] border border-[#D9CEB9] flex items-center justify-center font-serif font-bold text-[#4A1C1C] flex-shrink-0">
                          {cat.name.charAt(0).toUpperCase()}
                        </div>
                      )}
                      <div>
                        <div className="font-semibold text-[#3B1F1B]">{cat.name}</div>
                        {cat.description && (
                          <div className="text-xs text-[#8C7A6B] line-clamp-1 max-w-xs">
                            {cat.description}
                          </div>
                        )}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6B5446] font-mono">{cat.slug}</td>
                    <td className="py-3 px-4 text-[#3B1F1B] font-medium">{cat.productCount}</td>
                    <td className="py-3 px-4 text-[#6B5446]">{cat.sortOrder}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full uppercase ${
                          cat.isActive
                            ? "bg-emerald-100 text-emerald-700"
                            : "bg-gray-200 text-gray-600"
                        }`}
                      >
                        {cat.isActive ? "Active" : "Inactive"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => handleToggle(cat)}
                        className="px-2.5 py-1 border border-[#D9CEB9] rounded text-xs font-medium text-[#4A1C1C] hover:bg-[#F5EFE6] cursor-pointer"
                      >
                        {cat.isActive ? "Pause" : "Activate"}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEdit(cat)}
                        className="px-2.5 py-1 border border-[#D9CEB9] rounded text-xs font-medium text-[#4A1C1C] hover:bg-[#F5EFE6] cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDelete(cat)}
                        className="px-2.5 py-1 border border-red-200 text-red-600 rounded text-xs font-medium hover:bg-red-50 cursor-pointer"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
