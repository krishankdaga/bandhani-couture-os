export function AccessDenied() {
  return <div className="mx-auto mt-16 max-w-md rounded-lg border border-line bg-white p-8">
    <h1 className="text-xl font-semibold">Access denied</h1>
    <p className="mt-2 text-sm leading-relaxed text-muted">Your account doesn&rsquo;t have permission to open this page. Ask the owner to change your role or access in Roles &amp; access.</p>
  </div>;
}
