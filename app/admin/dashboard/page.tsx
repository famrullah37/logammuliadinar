"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import AdminNav from "@/components/admin/AdminNav";
import { ORDERS_CHANGED_EVENT } from "@/components/admin/usePendingOrders";
import { api, ApiError } from "@/lib/api";
import { actionLabel } from "@/lib/audit-labels";

interface Counts { transaksi: number; keping: number; nilai: number | null; toko?: number; online?: number }
interface Dashboard {
  today: string;
  role: "admin" | "kasir";
  open: { orders_pending: number; orders_confirmed: number; need_ongkir: number; buyback_pending: number; buyback_confirmed: number };
  sales: Counts;
  buyback: Counts;
  cash: { masuk: number; keluar: number; saldo: number } | null;
  price: { updated_at: string | null; today: boolean };
  low_stock: { id: string; stock: number; brand_name: string; product_name: string; type_name: string }[];
  latest_orders: { id: string; order_number: string; buyer_name: string; quantity: number; item_count: number; total_bayar: number; payment_method: string; delivery_method: string; created_at: string; product_name: string; type_name: string; brand_name: string }[];
  latest_buyback: { id: string; request_number: string; seller_name: string; quantity: number; item_count: number; total_estimasi: number; created_at: string; product_name: string; type_name: string; brand_name: string }[];
  risky: { id: string; at: string; action: string; email: string | null; user_name: string | null }[];
}

const rp = (v: number) => `Rp ${Math.round(v).toLocaleString("id-ID")}`;
const ago = (s: string) => {
  const min = Math.round((Date.now() - new Date(s).getTime()) / 60000);
  if (min < 1) return "baru saja";
  if (min < 60) return `${min} menit lalu`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} jam lalu`;
  return new Date(s).toLocaleDateString("id-ID", { day: "numeric", month: "short" });
};
const fmtLong = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

function Stat({ label, value, sub, href, alert }: { label: string; value: string | number; sub?: string; href?: string; alert?: boolean }) {
  const body = (
    <div className={`h-full rounded-2xl border p-4 transition ${alert ? "border-red-300 bg-red-50" : "border-[#908974]/30 bg-white"} ${href ? "hover:border-[#1c424f]" : ""}`}>
      <p className="text-xs text-gray-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${alert ? "text-red-700" : "text-[#1c424f]"}`}>{value}</p>
      {sub && <p className="text-xs text-gray-400">{sub}</p>}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

function Card({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#908974]/30 bg-white p-5">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-bold text-gray-900">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const more = (href: string, label = "Lihat semua") => (
  <Link href={href} className="text-sm font-semibold text-[#1c424f] hover:underline">{label} →</Link>
);

export default function AdminDashboardPage() {
  const router = useRouter();
  const [d, setD] = useState<Dashboard | null>(null);

  const load = useCallback(() => {
    api<Dashboard>("/api/admin/dashboard")
      .then(setD)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) { router.push("/login"); return; }
        toast.error(err instanceof Error ? err.message : "Gagal memuat dashboard");
      });
  }, [router]);

  useEffect(() => {
    load();
    // Muat ulang tiap menit & saat tanda pesanan berubah.
    const t = window.setInterval(() => { if (document.visibilityState === "visible") load(); }, 60 * 1000);
    window.addEventListener(ORDERS_CHANGED_EVENT, load);
    return () => { window.clearInterval(t); window.removeEventListener(ORDERS_CHANGED_EVENT, load); };
  }, [load]);

  const isAdmin = d?.role === "admin";

  return (
    <div className="min-h-screen bg-[#f7f4ed]">
      <header className="bg-white border-b border-[#908974]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <h1 className="text-2xl font-bold text-gray-900">Dash<span className="text-[#1c424f]">board</span></h1>
          <p className="text-sm text-gray-500">{d ? fmtLong(d.today) : "Ringkasan toko hari ini"}</p>
        </div>
      </header>
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {!d ? (
          <p className="py-16 text-center text-gray-500">Memuat dashboard...</p>
        ) : (
          <>
            {isAdmin && !d.price.today && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-5 py-4">
                <p className="text-sm text-amber-900">
                  <span className="font-bold">Harga hari ini belum diperbarui / dikonfirmasi.</span>
                  {d.price.updated_at && <> Terakhir: {new Date(d.price.updated_at).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}.</>}
                </p>
                <Link href="/admin/harga" className="rounded-lg bg-[#1c424f] px-4 py-2 text-sm font-semibold text-white">Buka Harga Harian</Link>
              </div>
            )}

            <div>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-gray-500">Perlu ditindaklanjuti</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Pesanan online menunggu" value={d.open.orders_pending} sub="belum dikonfirmasi" href="/admin/orders" alert={d.open.orders_pending > 0} />
                <Stat label="Pesanan dikonfirmasi" value={d.open.orders_confirmed} sub="belum selesai" href="/admin/orders" />
                <Stat label="Buyback online menunggu" value={d.open.buyback_pending} sub={`${d.open.buyback_confirmed} dikonfirmasi`} href="/admin/buyback" alert={d.open.buyback_pending > 0} />
                <Stat label="Menunggu ongkir" value={d.open.need_ongkir} sub="pesanan dikirim" href="/admin/orders" alert={d.open.need_ongkir > 0} />
              </div>
            </div>

            <div>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wider text-gray-500">Hari ini</h2>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Stat label="Penjualan selesai" value={d.sales.nilai === null ? d.sales.transaksi : rp(d.sales.nilai)}
                  sub={`${d.sales.transaksi} transaksi · ${d.sales.keping} keping (toko ${d.sales.toko ?? 0}, online ${d.sales.online ?? 0})`} />
                <Stat label="Buyback selesai" value={d.buyback.nilai === null ? d.buyback.transaksi : rp(d.buyback.nilai)}
                  sub={`${d.buyback.transaksi} transaksi · ${d.buyback.keping} keping`} />
                {d.cash && (
                  <>
                    <Stat label="Kas masuk / keluar" value={rp(d.cash.masuk - d.cash.keluar)} sub={`masuk ${rp(d.cash.masuk)} · keluar ${rp(d.cash.keluar)}`} href="/admin/kas" />
                    <Stat label="Saldo kas" value={rp(d.cash.saldo)} sub="seluruh periode" href="/admin/kas" />
                  </>
                )}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card title="Pesanan online menunggu" action={more("/admin/orders")}>
                {d.latest_orders.length === 0 ? <p className="text-sm text-gray-500">Tidak ada pesanan yang menunggu.</p> : (
                  <ul className="divide-y divide-[#f2ece0]">
                    {d.latest_orders.map((o) => (
                      <li key={o.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                        <div>
                          <p className="font-semibold text-gray-900">{o.buyer_name}</p>
                          <p className="text-xs text-gray-500">{o.product_name} {o.type_name} · {o.brand_name}{o.item_count > 1 ? ` + ${o.item_count - 1} produk lain` : ""} · {o.quantity} pcs · {o.payment_method === "cod" ? "COD" : "Transfer"}</p>
                          <p className="font-mono text-xs text-gray-400">{o.order_number}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold tabular-nums text-[#1c424f]">{rp(o.total_bayar)}</p>
                          <p className="text-xs text-gray-400">{ago(o.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Buyback online menunggu" action={more("/admin/buyback")}>
                {d.latest_buyback.length === 0 ? <p className="text-sm text-gray-500">Tidak ada pengajuan yang menunggu.</p> : (
                  <ul className="divide-y divide-[#f2ece0]">
                    {d.latest_buyback.map((r) => (
                      <li key={r.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                        <div>
                          <p className="font-semibold text-gray-900">{r.seller_name}</p>
                          <p className="text-xs text-gray-500">{r.product_name} {r.type_name} · {r.brand_name}{r.item_count > 1 ? ` + ${r.item_count - 1} produk lain` : ""} · {r.quantity} pcs</p>
                          <p className="font-mono text-xs text-gray-400">{r.request_number}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-semibold tabular-nums text-[#1c424f]">{rp(r.total_estimasi)}</p>
                          <p className="text-xs text-gray-400">{ago(r.created_at)}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Stok menipis (≤ 3 keping)" action={more("/admin/stok", "Buka Stok")}>
                {d.low_stock.length === 0 ? <p className="text-sm text-gray-500">Semua stok yang dilacak masih aman.</p> : (
                  <ul className="divide-y divide-[#f2ece0]">
                    {d.low_stock.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                        <span>{s.product_name} {s.type_name} · <span className="text-gray-500">{s.brand_name}</span></span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${s.stock === 0 ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-800"}`}>
                          {s.stock === 0 ? "Habis" : `Sisa ${s.stock}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              {isAdmin && (
                <Card title="Aktivitas perlu diperhatikan (7 hari)" action={more("/admin/log", "Buka Log")}>
                  {d.risky.length === 0 ? <p className="text-sm text-gray-500">Tidak ada aktivitas berisiko.</p> : (
                    <ul className="divide-y divide-[#f2ece0]">
                      {d.risky.map((a) => (
                        <li key={a.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                          <span><span className="font-semibold text-amber-800">{actionLabel(a.action)}</span> · <span className="text-gray-600">{a.user_name || a.email || "—"}</span></span>
                          <span className="whitespace-nowrap text-xs text-gray-400">{ago(a.at)}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
