"use client";

import { PERMISSION_GROUPS } from "@/lib/permissions";
import { humanize } from "@/lib/text";

export function PermissionChecklist({ value, onChange }: { value: string[]; onChange: (permissions: string[]) => void }) {
  const selected = new Set(value);
  const toggle = (permission: string) => onChange(selected.has(permission) ? value.filter((item) => item !== permission) : [...value, permission]);
  const toggleModule = (permissions: readonly string[], allOn: boolean) =>
    onChange(allOn ? value.filter((item) => !permissions.includes(item)) : [...new Set([...value, ...permissions])]);

  return (
    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      {PERMISSION_GROUPS.map((group) => {
        const count = group.permissions.filter((permission) => selected.has(permission)).length;
        const allOn = count === group.permissions.length;
        return (
          <div key={group.module} className="rounded-lg border border-line bg-white p-3.5">
            <div className="flex items-center justify-between gap-2 border-b border-stone-100 pb-2">
              <span className="text-sm font-medium text-ink">
                {group.module}
                <span className="ml-2 text-xs font-normal tabular-nums text-muted">{count} of {group.permissions.length}</span>
              </span>
              <button type="button" onClick={() => toggleModule(group.permissions, allOn)} className="text-xs font-medium text-wine hover:underline">
                {allOn ? "Clear" : "Select all"}
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {group.permissions.map((permission) => {
                const on = selected.has(permission);
                return (
                  <button
                    key={permission}
                    type="button"
                    onClick={() => toggle(permission)}
                    aria-pressed={on}
                    className={`rounded-md border px-2 py-1 text-xs transition-colors ${
                      on ? "border-wine bg-tint font-medium text-wine" : "border-line bg-white text-muted hover:border-stone-300 hover:text-ink"
                    }`}
                  >
                    {humanize(permission.split(".")[1])}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
