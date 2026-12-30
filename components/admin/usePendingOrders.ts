"use client";

import { useEffect, useState } from "react";

const POLL_MS = 30 * 1000;
/** Dikirim halaman Pesanan setelah status diubah agar tanda di menu langsung diperbarui. */
export const ORDERS_CHANGED_EVENT = "lmd:orders-changed";
export const notifyOrdersChanged = () => window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));

const TITLE_PREFIX = /^\(\d+\) /;

/** Jumlah pesanan online "Menunggu"; null bila belum dimuat / tidak berhak. */
export function usePendingOrders(enabled: boolean): number | null {
  const [count, setCount] = useState<number | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/admin/orders/pending-count", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { pending?: number } | null) => {
          if (!stopped && d && typeof d.pending === "number") setCount(d.pending);
        })
        .catch(() => undefined);
    };
    load();
    const timer = window.setInterval(load, POLL_MS);
    document.addEventListener("visibilitychange", load);
    window.addEventListener(ORDERS_CHANGED_EVENT, load);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
      window.removeEventListener(ORDERS_CHANGED_EVENT, load);
    };
  }, [enabled]);

  // Judul tab ikut menampilkan jumlah, terlihat walau tab sedang di belakang.
  useEffect(() => {
    if (count === null) return;
    const base = document.title.replace(TITLE_PREFIX, "");
    document.title = count > 0 ? `(${count}) ${base}` : base;
  }, [count]);

  return count;
}
