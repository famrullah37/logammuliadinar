"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";

const POLL_MS = 30 * 1000;
/** Dikirim halaman Pesanan/Buyback setelah status diubah agar tanda di menu langsung diperbarui. */
export const ORDERS_CHANGED_EVENT = "lmd:orders-changed";
export const notifyOrdersChanged = () => window.dispatchEvent(new Event(ORDERS_CHANGED_EVENT));

const TITLE_PREFIX = /^\(\d+\) /;

export interface PendingCounts {
  /** pesanan online "Menunggu" */
  orders: number;
  /** pengajuan buyback online "Menunggu" */
  buyback: number;
}

/** Bunyi "ding" pendek tanpa file audio. Diabaikan bila browser menolak (belum ada interaksi). */
function ding() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.setValueAtTime(1320, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.45);
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.5);
    osc.onended = () => ctx.close();
  } catch {
    /* tanpa suara */
  }
}

/**
 * Jumlah pesanan & buyback online "Menunggu"; null bila belum dimuat.
 * Bila jumlahnya bertambah (ada yang baru masuk) → notifikasi + bunyi.
 */
export function usePendingOrders(enabled: boolean): PendingCounts | null {
  const [counts, setCounts] = useState<PendingCounts | null>(null);
  const prev = useRef<PendingCounts | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    const load = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/api/admin/orders/pending-count", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d: { pending?: number; buyback?: number } | null) => {
          if (stopped || !d || typeof d.pending !== "number") return;
          const next = { orders: d.pending, buyback: d.buyback ?? 0 };
          const before = prev.current;
          if (before) {
            const newOrders = next.orders - before.orders;
            const newBuyback = next.buyback - before.buyback;
            const parts = [
              newOrders > 0 ? `${newOrders} pesanan baru` : "",
              newBuyback > 0 ? `${newBuyback} pengajuan buyback baru` : "",
            ].filter(Boolean);
            if (parts.length) {
              toast(`🔔 ${parts.join(" & ")} masuk`, { duration: 8000 });
              ding();
            }
          }
          prev.current = next;
          setCounts(next);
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
  const total = counts ? counts.orders + counts.buyback : null;
  useEffect(() => {
    if (total === null) return;
    const base = document.title.replace(TITLE_PREFIX, "");
    document.title = total > 0 ? `(${total}) ${base}` : base;
  }, [total]);

  return counts;
}
