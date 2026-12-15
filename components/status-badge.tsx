import { humanize } from "@/lib/text";

type Tone = "success" | "warning" | "danger" | "info" | "neutral" | "accent";

const toneClasses: Record<Tone, string> = {
  success: "bg-emerald-50 text-emerald-800",
  warning: "bg-amber-50 text-amber-800",
  danger: "bg-red-50 text-red-700",
  info: "bg-slate-100 text-slate-700",
  neutral: "bg-stone-100 text-stone-600",
  accent: "bg-tint text-wine",
};

// Maps every known status/enum value across the app to a semantic tone.
const statusTone: Record<string, Tone> = {
  // Delay states
  GREEN: "success", YELLOW: "warning", RED: "danger",
  // Lead status
  NEW: "info", CONTACTED: "info", FOLLOW_UP: "warning", QUALIFIED: "accent", CONVERTED: "success", LOST: "neutral",
  // Order status
  DRAFT: "neutral", CONFIRMED: "info", IN_PRODUCTION: "info", READY: "success", DELIVERED: "success", CANCELLED: "neutral",
  // Production stage status
  NOT_STARTED: "neutral", IN_PROGRESS: "info", BLOCKED: "danger", COMPLETED: "success",
  // Purchase status
  REQUESTED: "warning", ORDERED: "info", RECEIVED: "success",
  // Incentive / pardon status
  PENDING: "warning", APPROVED: "info", PAID: "success", REJECTED: "danger",
  // Company status & roles
  OWNER: "accent", MANAGER: "info", EMPLOYEE: "neutral", PARTNER: "accent",
  // Account state
  ACTIVE: "success", INACTIVE: "danger",
};

// Human-readable labels for values whose enum name is not what a user should read.
// Delay states are stored as colours internally but always shown by their meaning.
export const statusLabel: Record<string, string> = {
  GREEN: "On track",
  YELLOW: "At risk",
  RED: "Delayed",
};

export function StatusBadge({ value }: { value: string; /** @deprecated badges no longer show a dot */ dot?: boolean }) {
  const tone = statusTone[value] ?? "neutral";
  const label = statusLabel[value] ?? humanize(value);
  return <span className={`badge ${toneClasses[tone]}`}>{label}</span>;
}
