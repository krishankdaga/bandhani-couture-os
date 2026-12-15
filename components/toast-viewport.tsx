"use client";
import { useEffect, useState } from "react";
type Toast = { id: number; message: string; tone: "success" | "error" };
export function ToastViewport() {
  const [items, setItems] = useState<Toast[]>([]);
  useEffect(() => {
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<Omit<Toast, "id">>).detail, id = Date.now();
      setItems((current) => [...current, { ...detail, id }]);
      setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3500);
    };
    window.addEventListener("cbos:toast", listener);
    return () => window.removeEventListener("cbos:toast", listener);
  }, []);
  return <div className="fixed bottom-5 left-1/2 z-[100] flex -translate-x-1/2 flex-col gap-2" aria-live="polite">
    {items.map((item) => <div key={item.id} role={item.tone === "error" ? "alert" : "status"} className={`min-w-64 rounded-md px-4 py-2.5 text-sm text-white shadow-pop animate-slide-up ${item.tone === "success" ? "bg-ink" : "bg-red-700"}`}>{item.message}</div>)}
  </div>;
}
