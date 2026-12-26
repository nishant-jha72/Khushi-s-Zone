interface LoadingSpinnerProps {
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<LoadingSpinnerProps["size"]>, string> = {
  sm: "w-4 h-4 border-2",
  md: "w-7 h-7 border-[2.5px]",
  lg: "w-10 h-10 border-[3px]",
};

export default function LoadingSpinner({
  label,
  size = "md",
  className = "",
}: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`inline-flex flex-col items-center justify-center gap-2.5 text-[#4A1C1C] ${className}`}
    >
      <span
        className={`${SIZE_CLASSES[size]} rounded-full border-[#D9CEB9] border-t-[#4A1C1C] animate-spin`}
        aria-hidden="true"
      />
      {label ? (
        <span className="text-xs font-medium tracking-[0.12em] uppercase text-[#6B5446]">
          {label}
        </span>
      ) : (
        <span className="sr-only">Loading...</span>
      )}
    </div>
  );
}
