import React, { useEffect, useRef } from "react";
import { AlertTriangle, Loader2, X } from "lucide-react";
import type { AdminCreator } from "../../services/adminApi";

interface ConfirmDeleteModalProps {
  creator: AdminCreator | null;
  isDeleting: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDeleteModal: React.FC<ConfirmDeleteModalProps> = ({
  creator,
  isDeleting,
  error,
  onConfirm,
  onCancel,
}) => {
  const propsRef = useRef({ onCancel, isDeleting });
  useEffect(() => {
    propsRef.current = { onCancel, isDeleting };
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !propsRef.current.isDeleting) {
        propsRef.current.onCancel();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  if (!creator) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isDeleting) onCancel();
      }}
    >
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="remove-creator-title"
        className="w-full max-w-md rounded-3xl border border-[#E6DAC6] bg-[#FAF5EE] p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            aria-label="Close remove creator confirmation"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[#8C7A6B] transition hover:bg-[#F0E8DA] disabled:opacity-50 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <h2
          id="remove-creator-title"
          className="mt-4 font-serif text-2xl text-[#4A1C1C]"
        >
          Remove creator?
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-[#6B5446]">
          This will remove <span className="font-bold text-[#3B1F1B]">{creator.name}</span>{" "}
          from the public Popular Creators section and unlink their{" "}
          {creator.assignedCount} linked item
          {creator.assignedCount === 1 ? "" : "s"}. The products themselves will
          not be deleted from your store catalog.
        </p>

        {creator.assignedCount === 0 ? (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] leading-relaxed text-emerald-900">
            This creator has no linked items, so no products will be affected.
          </p>
        ) : (
          <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-[11px] leading-relaxed text-amber-900">
            <p className="font-bold">What happens to their dresses?</p>
            <p className="mt-1">
              Their {creator.dressCount} active public dress
              {creator.dressCount === 1 ? "" : "s"} and any other linked items
              will be unlinked from this creator. The products stay in the main
              store catalog, and the creator will disappear from the public
              section immediately.
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </div>
        )}

        <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={onCancel}
            disabled={isDeleting}
            className="w-full rounded-full border border-[#D9CEB9] bg-white px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#4A1C1C] transition hover:bg-[#F0E8DA] disabled:opacity-50 sm:w-auto cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isDeleting}
            aria-busy={isDeleting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-red-700 px-4 py-2.5 text-[11px] font-bold uppercase tracking-wider text-white transition hover:bg-red-800 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto cursor-pointer"
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Removing...
              </>
            ) : (
              "Remove Creator"
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmDeleteModal;