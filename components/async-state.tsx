import type { ReactNode } from "react";

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden />;
}

export function Spinner({ className = "" }: { className?: string }) {
  return <span className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-stone-200 border-t-wine ${className}`} />;
}

export function LoadingState({ label = "Loading...", rows = 0 }: { label?: string; rows?: number }) {
  if (rows > 0) {
    return (
      <div className="card divide-y divide-stone-100 overflow-hidden" role="status" aria-label={label}>
        {Array.from({ length: rows }).map((_, index) => (
          <div key={index} className="flex items-center gap-4 px-4 py-3.5">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
            <Skeleton className="h-5 w-16" />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="card flex items-center justify-center gap-3 p-10 text-sm text-muted" role="status">
      <Spinner />
      {label}
    </div>
  );
}

export function ErrorState({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-5 text-sm text-red-800" role="alert">
      <p className="font-medium">{message}</p>
      {retry && (
        <button type="button" className="btn-secondary btn-sm mt-4" onClick={retry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  message,
  title,
  action,
}: {
  message: string;
  title?: string;
  /** @deprecated empty states no longer show an icon */
  icon?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="card px-6 py-12 text-center">
      {title && <p className="text-[15px] font-semibold text-ink">{title}</p>}
      <p className={`mx-auto max-w-md text-sm leading-relaxed text-muted ${title ? "mt-1" : ""}`}>{message}</p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export function InlineMessage({ message, tone = "error" }: { message: string; tone?: "error" | "success" }) {
  const colors = tone === "error" ? "border-red-200 bg-red-50 text-red-800" : "border-emerald-200 bg-emerald-50 text-emerald-800";
  return (
    <p className={`rounded-md border px-3 py-2.5 text-sm ${colors}`} role={tone === "error" ? "alert" : "status"}>
      {message}
    </p>
  );
}
