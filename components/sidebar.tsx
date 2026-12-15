"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { groupedNavigation } from "@/lib/navigation";

type SidebarProps = {
  permissions: string[];
  companyStatus: string;
  mobileOpen: boolean;
  onClose: () => void;
};

export function Sidebar({ permissions, companyStatus, mobileOpen, onClose }: SidebarProps) {
  const pathname = usePathname();
  const sections = groupedNavigation(permissions, companyStatus === "OWNER");
  const allHrefs = sections.flatMap((section) => section.items.map((item) => item.href));

  // Active = the single longest href that matches, so /production/command-center
  // highlights only Command Center, not Production.
  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    const matches = (h: string) => pathname === h || pathname.startsWith(`${h}/`);
    if (!matches(href)) return false;
    return !allHrefs.some((other) => other !== href && other.length > href.length && matches(other));
  };

  return (
    <>
      {mobileOpen && (
        <button aria-label="Close navigation" className="fixed inset-0 z-40 bg-ink/30 lg:hidden" onClick={onClose} />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-white transition-transform duration-200 lg:sticky lg:top-0 lg:z-20 lg:h-screen lg:w-60 lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-line px-5">
          <Link href="/" onClick={onClose} className="flex min-w-0 items-center" aria-label="Bandhani — Siddhartha Daga, Couture OS home">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-wordmark.png" alt="Bandhani — Siddhartha Daga" className="w-40 max-w-full object-contain" />
          </Link>
          <button aria-label="Close navigation" className="rounded-md p-1.5 text-muted hover:bg-stone-100 lg:hidden" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4" aria-label="Main navigation">
          {sections.map((section) => (
            <div key={section.group} className="mb-5 last:mb-0">
              {section.group !== "Workspace" && <p className="mb-1 px-3 text-xs font-medium text-stone-400">{section.group}</p>}
              <ul>
                {section.items.map((item) => {
                  const active = isActive(item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        onClick={onClose}
                        aria-current={active ? "page" : undefined}
                        className={`relative block rounded-md px-3 py-[7px] text-sm transition-colors ${
                          active ? "bg-tint font-medium text-wine" : "text-ink/75 hover:bg-stone-100 hover:text-ink"
                        }`}
                      >
                        {active && <span aria-hidden className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-wine" />}
                        {item.label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
