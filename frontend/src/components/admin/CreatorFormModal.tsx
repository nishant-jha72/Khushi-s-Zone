import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Loader2,
  Plus,
  Upload,
  X,
} from "lucide-react";
import {
  createAdminCreatorApi,
  updateAdminCreatorApi,
  uploadCreatorAvatarApi,
  type AdminCreator,
} from "../../services/adminApi";

interface CreatorFormModalProps {
  creator: AdminCreator | null;
  onClose: () => void;
  onSuccess: (creator: AdminCreator) => void;
}

const MAX_NAME = 150;
const MAX_HANDLE = 100;
const MAX_BIO = 1000;
const MAX_SORT_ORDER = 1000000;

function initials(name: string): string {
  return (
    name
      .trim()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "?"
  );
}

function isValidUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export const CreatorFormModal: React.FC<CreatorFormModalProps> = ({
  creator,
  onClose,
  onSuccess,
}) => {
  const isEditing = Boolean(creator);
  const [form, setForm] = useState(() => ({
    name: creator?.name || "",
    handle: creator?.handle || "",
    bio: creator?.bio || "",
    avatarUrl: creator?.avatarUrl || "",
    platform: creator?.platform || "",
    isActive: creator?.isActive ?? true,
    sortOrder: creator ? String(creator.sortOrder) : "",
  }));
  const [avatarPreview, setAvatarPreview] = useState<string | null>(
    creator?.avatarUrl || null,
  );
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const propsRef = useRef({ onClose, submitting });
  useEffect(() => {
    propsRef.current = { onClose, submitting };
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !propsRef.current.submitting) {
        propsRef.current.onClose();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    nameRef.current?.focus();
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    setAvatarFailed(false);
  }, [avatarPreview]);

  const clearError = (field: string) => {
    setErrors((previous) => {
      if (!previous[field]) return previous;
      const next = { ...previous };
      delete next[field];
      return next;
    });
  };

  const updateField = (
    field: "name" | "handle" | "bio" | "avatarUrl" | "platform" | "sortOrder",
    value: string,
  ) => {
    setForm((previous) => ({ ...previous, [field]: value }));
    clearError(field);
    setFormError(null);
  };

  const handleFileUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setFormError("Please choose an image file for the creator avatar.");
      event.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError("Avatar image must be 5MB or smaller.");
      event.target.value = "";
      return;
    }

    try {
      setUploading(true);
      setFormError(null);
      const result = await uploadCreatorAvatarApi(file);
      if (!result.success || !result.imageUrl) {
        throw new Error(result.message || "Avatar upload failed.");
      }
      setForm((previous) => ({ ...previous, avatarUrl: result.imageUrl }));
      setAvatarPreview(result.imageUrl);
      clearError("avatarUrl");
    } catch (error: any) {
      setFormError(error.message || "Avatar upload failed. Please try again.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleRemoveAvatar = () => {
    setForm((previous) => ({ ...previous, avatarUrl: "" }));
    setAvatarPreview(null);
    clearError("avatarUrl");
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || uploading) return;

    setFormError(null);
    const nextErrors: Record<string, string> = {};
    const name = form.name.trim();
    const handle = form.handle.trim();
    const bio = form.bio.trim();
    const avatarUrl = form.avatarUrl.trim();
    const sortOrder = form.sortOrder.trim();

    if (!name) nextErrors.name = "Creator name is required.";
    else if (name.length > MAX_NAME) {
      nextErrors.name = `Keep the name under ${MAX_NAME} characters.`;
    }
    if (handle.length > MAX_HANDLE) {
      nextErrors.handle = `Keep the handle or link under ${MAX_HANDLE} characters.`;
    }
    if (bio.length > MAX_BIO) {
      nextErrors.bio = `Keep the bio under ${MAX_BIO} characters.`;
    }
    if (avatarUrl && !isValidUrl(avatarUrl)) {
      nextErrors.avatarUrl = "Enter a valid http(s) image URL or leave it blank.";
    }
    if (
      sortOrder !== "" &&
      (!/^\d+$/.test(sortOrder) || Number(sortOrder) > MAX_SORT_ORDER)
    ) {
      nextErrors.sortOrder = "Enter a whole number of 0 or greater.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      nameRef.current?.focus();
      return;
    }

    const payload = {
      name,
      handle: handle || null,
      bio: bio || null,
      avatarUrl: avatarUrl || null,
      platform: form.platform.trim() || null,
      isActive: form.isActive,
      sortOrder: sortOrder === "" ? null : Number(sortOrder),
    };

    setSubmitting(true);
    try {
      const result = isEditing && creator
        ? await updateAdminCreatorApi(creator.uid, payload)
        : await createAdminCreatorApi(payload);

      if (!result?.creator) {
        throw new Error("Save finished but the creator could not be loaded.");
      }
      setSubmitting(false);
      onSuccess(result.creator);
    } catch (error: any) {
      setSubmitting(false);
      setFormError(error.message || "Failed to save creator. Please try again.");
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="creator-form-title"
        className="flex max-h-[92vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-[#FAF5EE] shadow-2xl sm:rounded-3xl"
      >
        <header className="flex items-start justify-between gap-4 border-b border-[#E6DAC6] px-5 py-4 sm:px-6">
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#8C7A6B]">
              {isEditing ? "Edit creator" : "New creator"}
            </p>
            <h2
              id="creator-form-title"
              className="mt-1 font-serif text-2xl text-[#4A1C1C]"
            >
              {isEditing ? "Edit creator" : "Add new creator"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close creator form"
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#D9CEB9] bg-white text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            {formError && (
              <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <span className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {formError}
                </span>
                <button
                  type="button"
                  onClick={() => setFormError(null)}
                  className="font-bold opacity-60 hover:opacity-100 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="space-y-4">
              <div className="flex flex-col gap-3 rounded-2xl border border-[#E6DAC6] bg-white p-4 sm:flex-row sm:items-start">
                <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-[#F0E8DA] text-lg font-bold text-[#4A1C1C]">
                  {avatarPreview && !avatarFailed ? (
                    <img
                      src={avatarPreview}
                      alt="Creator avatar preview"
                      className="h-full w-full object-cover"
                      onError={() => setAvatarFailed(true)}
                    />
                  ) : (
                    initials(form.name)
                  )}
                </div>
                <div className="flex-1 space-y-2">
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]">
                    Profile image / avatar
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={uploading || submitting}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#D9CEB9] bg-white px-3 py-1.5 text-[11px] font-bold text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 cursor-pointer"
                    >
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      {uploading
                        ? "Uploading..."
                        : avatarPreview
                          ? "Change image"
                          : "Upload image"}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                      onChange={handleFileUpload}
                      className="hidden"
                    />
                    {avatarPreview && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        disabled={uploading || submitting}
                        className="text-[11px] font-semibold text-red-600 hover:text-red-700 disabled:opacity-50 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] leading-relaxed text-[#8C7A6B]">
                    PNG, JPG, WEBP, GIF or AVIF up to 5MB. You can also paste an
                    image URL below.
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="creator-avatar-url"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                >
                  Avatar URL <span className="normal-case tracking-normal text-[#8C7A6B]">(optional)</span>
                </label>
                <input
                  id="creator-avatar-url"
                  type="url"
                  value={form.avatarUrl}
                  onChange={(event) => updateField("avatarUrl", event.target.value)}
                  placeholder="https://... or /uploads/avatar.png"
                  className={`w-full rounded-xl border bg-white px-3 py-2.5 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                    errors.avatarUrl
                      ? "border-red-400 focus:ring-red-500"
                      : "border-[#D9CEB9] focus:ring-[#4A2925]"
                  }`}
                  aria-invalid={Boolean(errors.avatarUrl)}
                />
                {errors.avatarUrl && (
                  <p className="mt-1 text-[11px] font-medium text-red-600">
                    {errors.avatarUrl}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="creator-name"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                >
                  Name <span className="text-red-600">*</span>
                </label>
                <input
                  id="creator-name"
                  ref={nameRef}
                  type="text"
                  value={form.name}
                  onChange={(event) => updateField("name", event.target.value)}
                  maxLength={MAX_NAME}
                  placeholder="e.g. Meera Kapoor"
                  className={`w-full rounded-xl border bg-white px-3 py-2.5 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                    errors.name
                      ? "border-red-400 focus:ring-red-500"
                      : "border-[#D9CEB9] focus:ring-[#4A2925]"
                  }`}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby="creator-name-error"
                />
                {errors.name && (
                  <p id="creator-name-error" className="mt-1 text-[11px] font-medium text-red-600">
                    {errors.name}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="creator-bio"
                  className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                >
                  Bio / tagline <span className="normal-case tracking-normal text-[#8C7A6B]">(optional)</span>
                </label>
                <textarea
                  id="creator-bio"
                  value={form.bio}
                  onChange={(event) => updateField("bio", event.target.value)}
                  rows={3}
                  maxLength={MAX_BIO}
                  placeholder="A short line about this creator's style."
                  className={`w-full resize-none rounded-xl border bg-white px-3 py-2.5 text-xs leading-relaxed text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                    errors.bio
                      ? "border-red-400 focus:ring-red-500"
                      : "border-[#D9CEB9] focus:ring-[#4A2925]"
                  }`}
                  aria-invalid={Boolean(errors.bio)}
                />
                <div className="mt-1 flex items-start justify-between gap-3">
                  {errors.bio ? (
                    <p className="text-[11px] font-medium text-red-600">{errors.bio}</p>
                  ) : (
                    <span />
                  )}
                  <span className="ml-auto shrink-0 text-[10px] text-[#A99687]">
                    {form.bio.length}/{MAX_BIO}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="creator-handle"
                    className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                  >
                    Social handle / link{" "}
                    <span className="normal-case tracking-normal text-[#8C7A6B]">(optional)</span>
                  </label>
                  <input
                    id="creator-handle"
                    type="text"
                    value={form.handle}
                    onChange={(event) => updateField("handle", event.target.value)}
                    maxLength={MAX_HANDLE}
                    placeholder="@meerastyles or https://..."
                    className={`w-full rounded-xl border bg-white px-3 py-2.5 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                      errors.handle
                        ? "border-red-400 focus:ring-red-500"
                        : "border-[#D9CEB9] focus:ring-[#4A2925]"
                    }`}
                    aria-invalid={Boolean(errors.handle)}
                  />
                  {errors.handle && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {errors.handle}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="creator-platform"
                    className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                  >
                    Platform <span className="normal-case tracking-normal text-[#8C7A6B]">(optional)</span>
                  </label>
                  <input
                    id="creator-platform"
                    type="text"
                    value={form.platform}
                    onChange={(event) => updateField("platform", event.target.value)}
                    maxLength={50}
                    placeholder="Instagram, Pinterest..."
                    list="platform-options"
                    className={`w-full rounded-xl border bg-white px-3 py-2.5 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                      errors.platform
                        ? "border-red-400 focus:ring-red-500"
                        : "border-[#D9CEB9] focus:ring-[#4A2925]"
                    }`}
                    aria-invalid={Boolean(errors.platform)}
                  />
                  <datalist id="platform-options">
                    <option value="Instagram" />
                    <option value="Pinterest" />
                    <option value="Other" />
                  </datalist>
                  {errors.platform && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {errors.platform}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="creator-status"
                    className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                  >
                    Status
                  </label>
                  <select
                    id="creator-status"
                    value={form.isActive ? "active" : "hidden"}
                    onChange={(event) => {
                      setForm((previous) => ({
                        ...previous,
                        isActive: event.target.value === "active",
                      }));
                      clearError("status");
                    }}
                    className="w-full rounded-xl border border-[#D9CEB9] bg-white px-3 py-2.5 text-xs text-[#3B1F1B] focus:outline-none focus:ring-1 focus:ring-[#4A2925]"
                  >
                    <option value="active">Active — visible publicly</option>
                    <option value="hidden">Hidden — hidden from public</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="creator-sort-order"
                    className="mb-1 block text-[11px] font-bold uppercase tracking-wider text-[#6B5446]"
                  >
                    Display order{" "}
                    <span className="normal-case tracking-normal text-[#8C7A6B]">(optional)</span>
                  </label>
                  <input
                    id="creator-sort-order"
                    type="number"
                    min={0}
                    step={1}
                    value={form.sortOrder}
                    onChange={(event) => updateField("sortOrder", event.target.value)}
                    placeholder="Auto"
                    className={`w-full rounded-xl border bg-white px-3 py-2.5 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 ${
                      errors.sortOrder
                        ? "border-red-400 focus:ring-red-500"
                        : "border-[#D9CEB9] focus:ring-[#4A2925]"
                    }`}
                    aria-invalid={Boolean(errors.sortOrder)}
                  />
                  {errors.sortOrder && (
                    <p className="mt-1 text-[11px] font-medium text-red-600">
                      {errors.sortOrder}
                    </p>
                  )}
                </div>
              </div>

              <p className="rounded-xl bg-[#F3ECE1] px-3 py-2 text-[11px] leading-relaxed text-[#6B5446]">
                Lower display order values appear first. Leave it blank for an
                automatic value: new creators are added last, and editing with a
                blank field keeps the current order.
              </p>

              <div className="flex items-center gap-2 rounded-xl border border-[#E6DAC6] bg-white px-3 py-2.5">
                <Plus className="h-4 w-4 shrink-0 text-[#8C7A6B]" />
                <p className="text-[11px] leading-relaxed text-[#6B5446]">
                  Creators and dresses use opaque UUIDs in the URL and API. The
                  public section updates immediately after you save.
                </p>
              </div>
            </div>
          </div>

          <footer className="flex flex-col-reverse gap-2 border-t border-[#E6DAC6] bg-[#FAF5EE] px-5 py-4 sm:flex-row sm:items-center sm:justify-end sm:px-6">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="w-full rounded-full border border-[#D9CEB9] bg-white px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 sm:w-auto cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              aria-busy={submitting || uploading}
              className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#4A2925] px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Saving...
                </>
              ) : isEditing ? (
                "Save changes"
              ) : (
                "Create creator"
              )}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
};

export default CreatorFormModal;