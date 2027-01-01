import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";
import {
  deleteAdminCreatorApi,
  getAdminCreatorsApi,
  setAdminCreatorStatusApi,
  type AdminCreator,
  type AdminCreatorListResponse,
} from "../../services/adminApi";
import CreatorFormModal from "./CreatorFormModal";
import ManageCreatorDresses from "./ManageCreatorDresses";
import ConfirmDeleteModal from "./ConfirmDeleteModal";

const PAGE_SIZE = 24;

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

export const AdminCreatorDashboard: React.FC = () => {
  const [creators, setCreators] = useState<AdminCreator[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState<"all" | "active" | "hidden">("all");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState<
    AdminCreatorListResponse["pagination"] | null
  >(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingCreator, setEditingCreator] = useState<AdminCreator | null>(null);
  const [manageCreatorUid, setManageCreatorUid] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AdminCreator | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [togglingUid, setTogglingUid] = useState<string | null>(null);

  const [toast, setToast] = useState<{
    type: "success" | "error";
    text: string;
    id: number;
  } | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, status]);

  const notify = (type: "success" | "error", text: string) => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToast({ type, text, id: Date.now() });
    toastTimer.current = window.setTimeout(() => setToast(null), 4500);
  };

  useEffect(() => {
    return () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await getAdminCreatorsApi({
        q: debouncedSearch || undefined,
        status,
        page,
        limit: PAGE_SIZE,
      });
      if (response.success) {
        setCreators(response.creators || []);
        setPagination(response.pagination || null);
      } else {
        setError(response.message || "Failed to load creators.");
      }
    } catch (err: any) {
      setError(err.message || "Failed to load creators.");
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, status, page]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleStatusChange = (nextStatus: "all" | "active" | "hidden") => {
    setStatus(nextStatus);
    setPage(1);
  };

  const toggleStatus = async (creator: AdminCreator) => {
    if (togglingUid) return;
    setTogglingUid(creator.uid);
    try {
      const response = await setAdminCreatorStatusApi(creator.uid, !creator.isActive);
      if (response.success && response.creator) {
        setCreators((previous) =>
          previous.map((item) =>
            item.uid === creator.uid ? response.creator : item,
          ),
        );
        notify(
          "success",
          response.creator.isActive
            ? `${creator.name} is now visible in the public section.`
            : `${creator.name} is now hidden from the public section.`,
        );
      } else {
        notify("error", response.message || "Failed to update visibility.");
      }
    } catch (err: any) {
      notify("error", err.message || "Failed to update visibility.");
    } finally {
      setTogglingUid(null);
    }
  };

  const openCreate = () => {
    setEditingCreator(null);
    setFormOpen(true);
  };

  const openEdit = (creator: AdminCreator) => {
    setEditingCreator(creator);
    setFormOpen(true);
  };

  const openManage = (creator: AdminCreator) => {
    setManageCreatorUid(creator.uid);
  };

  const closeManage = () => {
    setManageCreatorUid(null);
  };

  const managedCreator = creators.find((item) => item.uid === manageCreatorUid) || null;

  const openDelete = (creator: AdminCreator) => {
    setDeleteError(null);
    setDeleteTarget(creator);
  };

  const closeDelete = () => {
    if (!deleting) {
      setDeleteTarget(null);
      setDeleteError(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const response = await deleteAdminCreatorApi(deleteTarget.uid);
      if (response.success) {
        notify(
          "success",
          `Creator removed. ${response.unlinkedCount ?? 0} linked item${
            response.unlinkedCount === 1 ? "" : "s"
          } were unlinked; products remain in the catalog.`,
        );
        setDeleteTarget(null);
        await load();
      } else {
        setDeleteError(response.message || "Failed to remove creator.");
      }
    } catch (err: any) {
      setDeleteError(err.message || "Failed to remove creator.");
    } finally {
      setDeleting(false);
    }
  };

  const handleFormSuccess = async () => {
    setFormOpen(false);
    setEditingCreator(null);
    notify(
      "success",
      editingCreator
        ? "Creator updated successfully."
        : "Creator created successfully.",
    );
    await load();
  };

  const handleManagedUpdated = async () => {
    await load();
  };

  const hasFilters = Boolean(debouncedSearch || status !== "all");

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-serif text-xl text-[#4A1C1C]">Popular Creators</h2>
          <p className="text-xs text-[#6B5446]">
            Manage creator profiles, visibility, display order, and the dresses shown
            in the public section.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex shrink-0 items-center gap-2 rounded-full bg-[#4A2925] px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          Add New Creator
        </button>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl border border-[#E6DAC6] bg-white p-4 shadow-sm md:flex-row md:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8C7A6B]" />
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search creators by name, handle, or bio..."
            className="w-full rounded-xl border border-[#D9CEB9] bg-white py-2.5 pl-9 pr-3 text-xs text-[#3B1F1B] placeholder:text-[#A99687] focus:outline-none focus:ring-1 focus:ring-[#4A2925]"
          />
        </div>
        <select
          value={status}
          onChange={(event) =>
            handleStatusChange(event.target.value as "all" | "active" | "hidden")
          }
          className="rounded-xl border border-[#D9CEB9] bg-white px-3 py-2.5 text-xs text-[#3B1F1B] focus:outline-none focus:ring-1 focus:ring-[#4A2925]"
          aria-label="Filter creators by status"
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="hidden">Hidden</option>
        </select>
      </div>

      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-xs text-red-800">
          <span className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </span>
          <button
            type="button"
            onClick={() => void load()}
            className="font-bold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-64 animate-pulse rounded-2xl bg-[#EAE0D2]/70"
            />
          ))}
        </div>
      ) : creators.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#D9CEB9] bg-white/60 p-10 text-center">
          <Users className="mx-auto h-8 w-8 text-[#A99687]" />
          <h3 className="mt-3 font-serif text-xl text-[#4A1C1C]">
            {hasFilters ? "No creators found" : "No creators yet"}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#8C7A6B]">
            {hasFilters
              ? "Try a different search term or status filter."
              : "Add your first creator to start building the Popular Creators section."}
          </p>
          {!hasFilters && (
            <button
              type="button"
              onClick={openCreate}
              className="mt-4 inline-flex items-center gap-2 rounded-full bg-[#4A2925] px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add New Creator
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {creators.map((creator) => (
            <article
              key={creator.uid}
              className="flex h-full flex-col rounded-2xl border border-[#E6DAC6] bg-white p-5 shadow-sm transition hover:shadow-md"
            >
              <div className="flex items-start gap-3">
                <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#F0E8DA] text-sm font-bold text-[#4A1C1C]">
                  {creator.avatarUrl ? (
                    <img
                      src={creator.avatarUrl}
                      alt={creator.name}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    initials(creator.name)
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="truncate font-serif text-lg text-[#4A1C1C]">
                      {creator.name}
                    </h3>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[9px] font-bold uppercase tracking-wide ${
                        creator.isActive
                          ? "bg-emerald-100 text-emerald-900"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {creator.isActive ? "Active" : "Hidden"}
                    </span>
                  </div>
                  <p className="truncate text-xs text-[#6B5446]">
                    {creator.handle ? `@${creator.handle}` : "No handle"}
                    {creator.platform ? ` · ${creator.platform}` : ""}
                  </p>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-[#8C7A6B]">
                    {creator.bio || "No bio yet."}
                  </p>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-[#FBF6F0] p-3 text-center text-xs">
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wide text-[#8C7A6B]">
                    Dresses
                  </p>
                  <p className="font-bold text-[#4A1C1C]">{creator.dressCount}</p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wide text-[#8C7A6B]">
                    Linked
                  </p>
                  <p className="font-bold text-[#4A1C1C]">
                    {creator.assignedCount}
                  </p>
                </div>
                <div>
                  <p className="text-[9px] font-bold uppercase tracking-wide text-[#8C7A6B]">
                    Order
                  </p>
                  <p className="font-bold text-[#4A1C1C]">{creator.sortOrder}</p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => openManage(creator)}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#4A2925] px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-white transition hover:bg-[#3D211E] cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" />
                  Manage Dresses
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(creator)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#D9CEB9] bg-white px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[#4A1C1C] transition hover:bg-[#F0E8DA] cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => openDelete(creator)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-red-50 px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-red-700 transition hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </button>
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-[#F0E8DA] pt-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={creator.isActive}
                    aria-label={`Toggle visibility for ${creator.name}`}
                    disabled={togglingUid === creator.uid}
                    onClick={() => void toggleStatus(creator)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition ${
                      creator.isActive ? "bg-[#4A2925]" : "bg-[#D9CEB9]"
                    } disabled:opacity-50`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition ${
                        creator.isActive ? "translate-x-4" : "translate-x-0.5"
                      }`}
                    />
                  </button>
                  <span className="text-[11px] text-[#6B5446]">
                    {creator.isActive ? "Visible" : "Hidden"}
                  </span>
                </div>
                <span className="text-[10px] uppercase tracking-wide text-[#A99687]">
                  {togglingUid === creator.uid ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Updating
                    </span>
                  ) : creator.isActive ? (
                    <span className="inline-flex items-center gap-1">
                      <Eye className="h-3 w-3" />
                      Public
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <EyeOff className="h-3 w-3" />
                      Hidden
                    </span>
                  )}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between rounded-2xl border border-[#E6DAC6] bg-white px-4 py-3 text-xs">
          <p className="text-[#6B5446]">
            Showing {(page - 1) * PAGE_SIZE + 1}–
            {Math.min(page * PAGE_SIZE, pagination.total)} of {pagination.total}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!pagination.hasPreviousPage}
              onClick={() => setPage((previous) => Math.max(1, previous - 1))}
              className="rounded-full border border-[#D9CEB9] bg-white px-3 py-1.5 font-bold text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={!pagination.hasNextPage}
              onClick={() => setPage((previous) => previous + 1)}
              className="rounded-full border border-[#D9CEB9] bg-white px-3 py-1.5 font-bold text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}

      {formOpen && (
        <CreatorFormModal
          creator={editingCreator}
          onClose={() => {
            setFormOpen(false);
            setEditingCreator(null);
          }}
          onSuccess={() => void handleFormSuccess()}
        />
      )}

      {managedCreator && (
        <ManageCreatorDresses
          creator={managedCreator}
          onClose={closeManage}
          onUpdated={() => void handleManagedUpdated()}
          notify={notify}
        />
      )}

      <ConfirmDeleteModal
        creator={deleteTarget}
        isDeleting={deleting}
        error={deleteError}
        onConfirm={() => void confirmDelete()}
        onCancel={closeDelete}
      />

      {toast && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-[70] flex max-w-sm items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-xl ${
            toast.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          {toast.type === "success" ? (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <p className="flex-1 text-xs leading-relaxed">{toast.text}</p>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="text-xs font-bold opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default AdminCreatorDashboard;