import { redirect } from "next/navigation";
import { AccessDenied } from "@/components/access-denied";
import { getCurrentUser } from "@/lib/auth";
import { canAccessPage, PAGE_ACCESS, type GuardedRoute } from "@/lib/page-access";

/**
 * Server-side page guard. Every app page.tsx is a thin server component:
 *
 *   export default async function Page() {
 *     return guardedPage("/orders", () => <ClientPage />);
 *   }
 *
 * It runs on the server on every request and navigation to the page. The page
 * is only *created* after the check passes, so on denial nothing of it (no
 * markup, no data, no component reference) is rendered or sent to the browser.
 *
 * Guarding in page.tsx rather than layout.tsx is deliberate: Next.js renders a
 * layout and its page in parallel and does not re-render layouts on client-side
 * navigation, so a layout check cannot stop a page from rendering.
 * APIs still authorise every call independently.
 */
export async function guardedPage(route: GuardedRoute, render: () => React.ReactNode, options: { targetUserId?: string } = {}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!canAccessPage(user, PAGE_ACCESS[route], options.targetUserId)) return <AccessDenied />;
  return render();
}
