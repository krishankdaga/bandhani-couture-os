export function PageHeader({ title, description, action }: { title: string; description?: string; action?: React.ReactNode; /** @deprecated no longer shown */ eyebrow?: string }) {
  return <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
    <div className="min-w-0">
      <h1 className="text-[26px] font-semibold leading-tight tracking-[-0.01em]">{title}</h1>
      {description && <p className="mt-1 max-w-2xl text-sm leading-relaxed text-muted">{description}</p>}
    </div>
    {action && <div className="flex shrink-0 flex-wrap items-center gap-2">{action}</div>}
  </div>;
}
