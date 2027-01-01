import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Check,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  assignAdminCreatorDressesApi,
  getAdminCreatorDressesApi,
  getAssignableCreatorDressesApi,
  removeAdminCreatorDressApi,
  type AdminCreator,
  type AdminCreatorDress,
  type AdminCreatorPagination,
  type AssignableProduct,
} from "../../services/adminApi";

interface ManageCreatorDressesProps {
  creator: AdminCreator;
  onClose: () => void;
  onUpdated: () => void;
  notify: (type: "success" | "error", text: string) => void;
}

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

function formatPrice(value: number): string {
  return `₹${value.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export const ManageCreatorDresses: React.FC<ManageCreatorDressesProps> = ({
  creator,
  onClose,
  onUpdated,
  notify,
}) => {
  const [assigned, setAssigned] = useState<AdminCreatorDress[]>([]);
  const [assignable, setAssignable] = useState<AssignableProduct[]>([]);
  const [assignedPage, setAssignedPage] = useState(1);
  const [assignablePage, setAssignablePage] = useState(1);
  const [assignedPagination, setAssignedPagination] =
    useState<AdminCreatorPagination | null>(null);
  const [assignablePagination, setAssignablePagination] =
    useState<AdminCreatorPagination | null>(null);
  const [assignedLoading, setAssignedLoading] = useState(true);
  const [assignableLoading, setAssignableLoading] = useState(true);
  const [assignedError, setAssignedError] = useState<string | null>(null);
  const [assignableError, setAssignableError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState(false);
  const [removingUid, setRemovingUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const assignedRequestId = useRef(0);
  const assignableRequestId = useRef(0);
  const mountedRef = useRef(true);
  const addPanelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadAssigned = useCallback(
    async (page = 1, append = false) => {
      const requestId = ++assignedRequestId.current;
      setAssignedLoading(true);
      setAssignedError(null);
      try {
        const response = await getAdminCreatorDressesApi(creator.uid, page, 100);
        if (!mountedRef.current || requestId !== assignedRequestId.current) return;
        if (response.success) {
          setAssigned((previous) =>
            append ? [...previous, ...(response.products || [])] : response.products || [],
          );
          setAssignedPagination(response.pagination || null);
          setAssignedPage(page);
        } else {
          setAssignedError(response.message || "Failed to load assigned dresses.");
        }
      } catch (error: any) {
        if (mountedRef.current && requestId === assignedRequestId.current) {
          setAssignedError(error.message || "Failed to load assigned dresses.");
        }
      } finally {
        if (mountedRef.current && requestId === assignedRequestId.current) {
          setAssignedLoading(false);
        }
      }
    },
    [creator.uid],
  );

  const loadAssignable = useCallback(
    async (page = 1, append = false) => {
      const requestId = ++assignableRequestId.current;
      setAssignableLoading(true);
      setAssignableError(null);
      try {
        const response = await getAssignableCreatorDressesApi(creator.uid, {
          q: debouncedSearch || undefined,
          page,
          limit: 50,
        });
        if (!mountedRef.current || requestId !== assignableRequestId.current) return;
        if (response.success) {
          setAssignable((previous) =>
            append ? [...previous, ...(response.products || [])] : response.products || [],
          );
          setAssignablePagination(response.pagination || null);
          setAssignablePage(page);
        } else {
          setAssignableError(response.message || "Failed to load assignable dresses.");
        }
      } catch (error: any) {
        if (mountedRef.current && requestId === assignableRequestId.current) {
          setAssignableError(error.message || "Failed to load assignable dresses.");
        }
      } finally {
        if (mountedRef.current && requestId === assignableRequestId.current) {
          setAssignableLoading(false);
        }
      }
    },
    [creator.uid, debouncedSearch],
  );

  useEffect(() => {
    void loadAssigned(1, false);
  }, [loadAssigned]);

  useEffect(() => {
    setSelected(new Set());
    void loadAssignable(1, false);
  }, [loadAssignable]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  const visibleUids = useMemo(() => assignable.map((product) => product.uid), [
    assignable,
  ]);
  const allVisibleSelected = useMemo(
    () => visibleUids.length > 0 && visibleUids.every((uid) => selected.has(uid)),
    [visibleUids, selected],
  );

  const toggleSelect = (uid: string) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(uid)) next.delete(uid);
      else next.add(uid);
      return next;
    });
  };

  const handleSelectAll = () => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (allVisibleSelected) {
        visibleUids.forEach((uid) => next.delete(uid));
      } else {
        visibleUids.forEach((uid) => next.add(uid));
      }
      return next;
    });
  };

  const focusAddPanel = () => {
    addPanelRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    window.setTimeout(() => searchRef.current?.focus(), 350);
  };

  const handleAssign = async () => {
    if (selected.size === 0 || assigning) return;
    setAssigning(true);
    setActionError(null);
    try {
      const response = await assignAdminCreatorDressesApi(creator.uid, [
        ...selected,
      ]);
      if (!response.success) {
        throw new Error(response.message || "Failed to assign dresses.");
      }
      notify(
        "success",
        response.added > 0
          ? `${response.added} dress${response.added === 1 ? "" : "es"} assigned to ${creator.name}.`
          : "All selected dresses are already assigned to this creator.",
      );
      setSelected(new Set());
      await loadAssigned(1, false);
      await loadAssignable(1, false);
      onUpdated();
    } catch (error: any) {
      setActionError(error.message || "Failed to assign dresses. Please try again.");
    } finally {
      setAssigning(false);
    }
  };

  const handleRemove = async (item: AdminCreatorDress) => {
    if (removingUid || assigning) return;
    setRemovingUid(item.uid);
    setActionError(null);
    try {
      const response = await removeAdminCreatorDressApi(creator.uid, item.uid);
      if (!response.success) {
        throw new Error(response.message || "Failed to unlink this dress.");
      }
      notify(
        "success",
        `"${item.name}" unlinked from ${creator.name}. The product remains in your store catalog.`,
      );
      await loadAssigned(1, false);
      await loadAssignable(1, false);
      onUpdated();
    } catch (error: any) {
      setActionError(error.message || "Failed to unlink this dress. Please try again.");
    } finally {
      setRemovingUid(null);
    }
  };

  const loadAssignedMore = () => {
    if (assignedLoading || !assignedPagination?.hasNextPage) return;
    void loadAssigned(assignedPage + 1, true);
  };

  const loadAssignableMore = () => {
    if (assignableLoading || !assignablePagination?.hasNextPage) return;
    void loadAssignable(assignablePage + 1, true);
  };

  const clearSearch = () => {
    setSearch("");
    setDebouncedSearch("");
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-dresses-title"
      className="fixed inset-0 z-50"
    >
      <div
        className="absolute inset-0 bg-black/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside className="absolute right-0 top-0 flex h-full w-full flex-col bg-[#FAF5EE] shadow-2xl sm:max-w-3xl lg:max-w-4xl">
        <header className="flex items-start justify-between gap-4 border-b border-[#E6DAC6] px-5 py-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F0E8DA] text-sm font-bold text-[#4A1C1C]">
              {creator.avatarUrl ? (
                <img
                  src={creator.avatarUrl}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                initials(creator.name)
              )}
            </div>
            <div className="min-w-0">
              <h2
                id="manage-dresses-title"
                className="truncate font-serif text-xl text-[#4A1C1C]"
              >
                {creator.name}
              </h2>
              <p className="truncate text-[11px] text-[#8C7A6B]">
                {creator.handle ? `@${creator.handle}` : "No handle"} ·{" "}
                {creator.dressCount} public · {creator.assignedCount} linked
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close manage dresses"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#D9CEB9] bg-white text-[#4A1C1C] transition hover:bg-[#F0E8DA] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {actionError && (
            <div className="mb-4 flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
              <span className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                {actionError}
              </span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="font-bold opacity-60 hover:opacity-100 cursor-pointer"
                aria-label="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          <section className="space-y-3">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg text-[#4A1C1C]">
                  Currently Assigned Dresses
                </h3>
                <p className="text-[11px] text-[#8C7A6B]">
                  Unlinking here does not delete the product from your store.
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#F0E8DA] px-2.5 py-1 text-[10px] font-bold text-[#4A1C1C]">
                {assignedPagination?.total ?? assigned.length}
              </span>
            </div>

            {assignedLoading && assigned.length === 0 ? (
              <div className="space-y-2">
                {[0, 1, 2].map((index) => (
                  <div
                    key={index}
                    className="h-[74px] animate-pulse rounded-xl bg-[#EAE0D2]/70"
                  />
                ))}
              </div>
            ) : assignedError ? (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <span className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {assignedError}
                </span>
                <button
                  type="button"
                  onClick={() => void loadAssigned(1, false)}
                  className="font-bold underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : assigned.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D9CEB9] bg-white/60 p-6 text-center">
                <Users className="mx-auto h-6 w-6 text-[#A99687]" />
                <p className="mt-2 text-xs font-bold text-[#4A1C1C]">
                  No dresses assigned yet
                </p>
                <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-[#8C7A6B]">
                  Add active Dresses from your store to this creator's collection.
                </p>
                <button
                  type="button"
                  onClick={focusAddPanel}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-[#4A2925] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add dresses
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                {assigned.map((item) => (
                  <div
                    key={item.uid}
                    className="flex items-center gap-3 rounded-xl border border-[#E6DAC6] bg-white p-3"
                  >
                    <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F0E8DA] text-[10px] font-bold text-[#4A1C1C]">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials(item.name)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-xs font-bold text-[#3B1F1B]">
                          {item.name}
                        </p>
                        {!item.isActive && (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-900">
                            Product hidden
                          </span>
                        )}
                        {!item.linkActive && (
                          <span className="rounded-full bg-[#F0E8DA] px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide text-[#6B5446]">
                            Inactive link
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#8C7A6B]">
                        {item.categoryName || "Dresses"} ·{" "}
                        {formatPrice(item.price)}
                        {item.originalPrice && item.originalPrice > item.price
                          ? ` · ${formatPrice(item.originalPrice)}`
                          : ""}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleRemove(item)}
                      disabled={removingUid === item.uid || assigning}
                      aria-label={`Remove ${item.name} from ${creator.name}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-1.5 text-[10px] font-bold text-red-700 transition hover:bg-red-100 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                    >
                      {removingUid === item.uid ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Trash2 className="h-3 w-3" />
                      )}
                      Remove
                    </button>
                  </div>
                ))}
                {assignedPagination?.hasNextPage && (
                  <button
                    type="button"
                    onClick={loadAssignedMore}
                    disabled={assignedLoading}
                    className="w-full rounded-xl border border-dashed border-[#D9CEB9] bg-white/60 px-4 py-2.5 text-[11px] font-bold text-[#4A1C1C] transition hover:bg-white disabled:opacity-60 cursor-pointer"
                  >
                    {assignedLoading ? (
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading...
                      </span>
                    ) : (
                      "Load more"
                    )}
                  </button>
                )}
              </div>
            )}
          </section>

          <section
            ref={addPanelRef}
            className="mt-6 scroll-mt-4 space-y-3 border-t border-[#E6DAC6] pt-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-serif text-lg text-[#4A1C1C]">
                  Add Dresses to Creator
                </h3>
                <p className="text-[11px] text-[#8C7A6B]">
                  Search active Dresses not linked to this creator.
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-[#4A2925] px-2.5 py-1 text-[10px] font-bold text-white">
                {selected.size} selected
              </span>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7A6B]" />
              <input
                ref={searchRef}
                type="text"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search by name, SKU, or brand..."
                className="w-full rounded-xl border border-[#D9CEB9] bg-white py-2.5 pl-9 pr-3 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 focus:ring-[#4A2925]"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleSelectAll}
                disabled={assignable.length === 0 || assignableLoading}
                className="text-[11px] font-semibold text-[#4A2925] hover:underline disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {allVisibleSelected ? "Clear selection" : "Select all visible"}
              </button>
              {selected.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="text-[11px] font-semibold text-[#8C7A6B] hover:text-[#4A1C1C] cursor-pointer"
                >
                  Clear
                </button>
              )}
            </div>

            {assignableLoading && assignable.length === 0 ? (
              <div className="space-y-2">
                {[0, 1, 2, 3].map((index) => (
                  <div
                    key={index}
                    className="h-[68px] animate-pulse rounded-xl bg-[#EAE0D2]/70"
                  />
                ))}
              </div>
            ) : assignableError ? (
              <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                <span className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  {assignableError}
                </span>
                <button
                  type="button"
                  onClick={() => void loadAssignable(1, false)}
                  className="font-bold underline cursor-pointer"
                >
                  Retry
                </button>
              </div>
            ) : assignable.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#D9CEB9] bg-white/60 p-6 text-center">
                <Package className="mx-auto h-6 w-6 text-[#A99687]" />
                <p className="mt-2 text-xs font-bold text-[#4A1C1C]">
                  {debouncedSearch ? "No matching dresses" : "No additional dresses available"}
                </p>
                <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-[#8C7A6B]">
                  {debouncedSearch
                    ? "Try a different search term."
                    : "Every active dress in the Dresses category is already linked to this creator, or the store has no active dresses."}
                </p>
                {debouncedSearch && (
                  <button
                    type="button"
                    onClick={clearSearch}
                    className="mt-3 text-[11px] font-bold text-[#4A2925] underline cursor-pointer"
                  >
                    Clear search
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {assignable.map((product) => (
                  <label
                    key={product.uid}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border bg-white p-3 transition ${
                      selected.has(product.uid)
                        ? "border-[#4A2925] ring-1 ring-[#4A2925]"
                        : "border-[#E6DAC6] hover:border-[#D9CEB9]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected.has(product.uid)}
                      onChange={() => toggleSelect(product.uid)}
                      className="h-4 w-4 shrink-0 accent-[#4A2925]"
                    />
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#F0E8DA] text-[10px] font-bold text-[#4A1C1C]">
                      {product.imageUrl ? (
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        initials(product.name)
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-[#3B1F1B]">
                        {product.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[#8C7A6B]">
                        {product.categoryName || "Dresses"} ·{" "}
                        {formatPrice(product.price)}
                        {product.originalPrice && product.originalPrice > product.price
                          ? ` · ${formatPrice(product.originalPrice)}`
                          : ""}
                      </p>
                      {(product.brand || product.sku) && (
                        <p className="text-[10px] text-[#A99687]">
                          {[product.brand, product.sku].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    <Check
                      className={`h-4 w-4 shrink-0 ${
                        selected.has(product.uid)
                          ? "text-[#4A2925]"
                          : "text-transparent"
                      }`}
                    />
                  </label>
                ))}
                {assignablePagination?.hasNextPage && (
                  <button
                    type="button"
                    onClick={loadAssignableMore}
                    disabled={assignableLoading}
                    className="w-full rounded-xl border border-dashed border-[#D9CEB9] bg-white/60 px-4 py-2.5 text-[11px] font-bold text-[#4A1C1C] transition hover:bg-white disabled:opacity-60 cursor-pointer"
                  >
                    {assignableLoading ? (
                      <span className="inline-flex items-center gap-2">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Loading...
                      </span>
                    ) : (
                      "Load more"
                    )}
                  </button>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2 rounded-xl border border-[#E6DAC6] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[11px] text-[#6B5446]">
                {selected.size > 0 ? (
                  <>
                    <span className="font-bold text-[#4A1C1C]">{selected.size}</span>{" "}
                    selected{" "}
                    {selected.size === 1 ? "dress" : "dresses"}
                  </>
                ) : (
                  "Select one or more dresses to assign in bulk."
                )}
              </p>
              <button
                type="button"
                onClick={handleAssign}
                disabled={selected.size === 0 || assigning}
                className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#4A2925] px-4 py-2 text-[10px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
              >
                {assigning ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {assigning ? "Assigning..." : `Assign ${selected.size} selected`}
              </button>
            </div>
          </section>
        </div>
      </aside>
    </div>
  );
};

export default ManageCreatorDresses;