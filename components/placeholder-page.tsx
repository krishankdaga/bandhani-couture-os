import { PageHeader } from "@/components/page-header";
export function PlaceholderPage({ title, description }: { title: string; description: string }) {
  return <><PageHeader title={title} description={description} /><div className="card px-6 py-12"><h2 className="text-lg font-semibold">Not available yet</h2><p className="mt-2 max-w-xl text-sm leading-relaxed text-muted">This module is planned for a later release. Your current customers, orders and production work are not affected.</p></div></>;
}
