import { NextResponse } from "next/server";
import type { SessionUser } from "@/lib/auth";

export function storeScope(user: Pick<SessionUser, "companyStatus" | "storeId">) {
  return user.companyStatus !== "OWNER" && user.storeId ? { storeId: user.storeId } : {};
}

export function optionalStoreScope(user: Pick<SessionUser, "companyStatus" | "storeId">) {
  return user.companyStatus !== "OWNER" && user.storeId
    ? { OR: [{ storeId: user.storeId }, { storeId: null }] }
    : {};
}

/**
 * Resolve a store filter from a requested storeId while enforcing the caller's
 * permitted scope. Owners may target any specific store, or all stores when the
 * request is empty / "all". Non-owners are always pinned to their own store,
 * regardless of what was requested — they can never widen their scope.
 */
export function resolveStoreScope(
  user: Pick<SessionUser, "companyStatus" | "storeId">,
  requestedStoreId?: string | null,
) {
  if (user.companyStatus !== "OWNER") return storeScope(user);
  return requestedStoreId && requestedStoreId !== "all" ? { storeId: requestedStoreId } : {};
}

/**
 * Same permission rules as {@link resolveStoreScope}, but also includes records
 * with no store (storeId: null) — used for inventory/purchases that can be shared
 * across stores.
 */
export function resolveOptionalStoreScope(
  user: Pick<SessionUser, "companyStatus" | "storeId">,
  requestedStoreId?: string | null,
) {
  if (user.companyStatus !== "OWNER") return optionalStoreScope(user);
  return requestedStoreId && requestedStoreId !== "all"
    ? { OR: [{ storeId: requestedStoreId }, { storeId: null }] }
    : {};
}

/** True when the caller is pinned to a single store (non-owner with a store). */
export function isStorePinned(user: Pick<SessionUser, "companyStatus" | "storeId">) {
  return user.companyStatus !== "OWNER" && Boolean(user.storeId);
}

/**
 * Store-pinned users may only write records for their own store. Returns a 403
 * response when `requestedStoreId` points elsewhere, otherwise null.
 */
export function ownStoreViolation(
  user: Pick<SessionUser, "companyStatus" | "storeId">,
  requestedStoreId: string | null | undefined,
  message = "You can only work with records from your own store",
) {
  if (!isStorePinned(user) || requestedStoreId === undefined || requestedStoreId === user.storeId) return null;
  return NextResponse.json({ error: message }, { status: 403 });
}

/** Audit entries a non-owner may read: actions by non-owner staff of their own store, excluding company-level records. */
export const COMPANY_LEVEL_AUDIT_ENTITIES = ["Employee", "CompanyRole", "Store", "User", "Incentive", "AssistantQuery", "SystemSetting"];
export function auditScope(user: Pick<SessionUser, "companyStatus" | "storeId" | "id">) {
  if (user.companyStatus === "OWNER") return {};
  return {
    entity: { notIn: COMPANY_LEVEL_AUDIT_ENTITIES },
    user: user.storeId
      ? { is: { storeId: user.storeId, companyStatus: { not: "OWNER" as const } } }
      : { is: { id: user.id } },
  };
}
