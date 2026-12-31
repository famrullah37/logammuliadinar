"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import AdminNav from "@/components/admin/AdminNav";
import PeriodPicker, { currentMonth, downloadCsv } from "@/components/admin/PeriodPicker";
import { api, ApiError } from "@/lib/api";
import { ACTION_GROUPS, actionLabel, isRiskyAction } from "@/lib/audit-labels";

interface Entry {
  id: string;
  at: string;
  action: string;
  target: string | null;
  target_label: string | null;
  ip: string | null;
  detail: Record<string, unknown> | null;
  email: string | null;
  user_id: string | null;
  user_name: string | null;
  user_role: string | null;
}
interface User { id: string; email: string; name: string | null; role: string }
interface Page { entries: Entry[]; more: boolean; users: User[] }

const fmtTime = (s: string) =>
  new Date(s).toLocaleString("id-ID", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });

const KEY_LABEL: Record<string, string> = {
  status: "status", total_final: "nilai final", ongkir: "ongkir", total: "total", quantity: "jumlah",
  payment_method: "bayar", custom_price: "harga khusus", role: "role", active: "aktif", fields: "kolom",
  direction: "jenis", category: "kategori", amount: "nominal", entry_date: "tanggal", value: "jumlah",
  unit_cost: "modal", note: "catatan", stock: "stok", count: "baris", email: "email", name: "nama",
  vendor: "vendor", show_when_empty: "tampil saat kosong", backorder_limit: "batas inden", bank: "bank", account_number: "no. rekening", holder: "atas nama", harga_beli: "harga jual", harga_buyback: "harga buyback",
};

/** Ringkasan detail satu baris (tanpa daftar panjang). */
function detailText(d: Record<string, unknown> | null): string {
  if (!d) return "";
  return Object.entries(d)
    .filter(([k, v]) => v !== null && v !== undefined && k !== "items" && k !== "price_id" && !k.endsWith("_id"))
    .map(([k, v]) => {
      const val = Array.isArray(v) ? v.join(", ") : typeof v === "number" ? v.toLocaleString("id-ID") : typeof v === "boolean" ? (v ? "ya" : "tidak") : String(v);
      return `${KEY_LABEL[k] ?? k}: ${val}`;
    })
    .join(" · ");
}

const who = (e: Entry) => e.user_name || e.email || (e.action === "order.auto_cancel" ? "Sistem" : "—");

export default function AdminLogPage() {
  const router = useRouter();
  const [period, setPeriod] = useState(currentMonth);
  const [group, setGroup] = useState("");
  const [user, setUser] = useState("");
  const [risky, setRisky] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [more, setMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  const qs = (before?: string) => {
    const p = new URLSearchParams({ from: period.from, to: period.to });
    if (group) p.set("group", group);
    if (user) p.set("user", user);
    if (risky) p.set("risky", "1");
    if (before) p.set("before", before);
    return p.toString();
  };

  const onError = (err: unknown) => {
    if (err instanceof ApiError && err.status === 401) { router.push("/login"); return; }
    toast.error(err instanceof Error ? err.message : "Gagal memuat log");
  };

  useEffect(() => {
    let ignore = false;
    api<Page>(`/api/admin/audit?${qs()}`)
      .then((d) => { if (!ignore) { setEntries(d.entries); setMore(d.more); setUsers(d.users); } })
      .catch((err) => { if (!ignore) onError(err); })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, group, user, risky]);

  const loadMore = async () => {
    const last = entries[entries.length - 1];
    if (!last) return;
    setLoadingMore(true);
    try {
      const d = await api<Page>(`/api/admin/audit?${qs(last.id)}`);
      setEntries((prev) => [...prev, ...d.entries]);
      setMore(d.more);
    } catch (err) {
      onError(err);
    } finally {
      setLoadingMore(false);
    }
  };

  const refilter = (fn: () => void) => { setLoading(true); fn(); };

  const exportCsv = () =>
    downloadCsv(`log_aktivitas_${period.from}_${period.to}.csv`, [
      ["Waktu", "Pengguna", "Email", "Aksi", "Data", "IP", "Detail"],
      ...entries.map((e) => [fmtTime(e.at), who(e), e.email, actionLabel(e.action), e.target_label ?? e.target, e.ip, detailText(e.detail)]),
    ]);

  const selectCls = "px-3 py-2 border border-[#908974]/40 rounded-lg bg-white text-sm";

  return (
    <div className="min-h-screen bg-[#f7f4ed]">
      <header className="bg-white border-b border-[#908974]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <h1 className="text-2xl font-bold text-gray-900">Log <span className="text-[#1c424f]">Aktivitas</span></h1>
          <p className="text-sm text-gray-500">Catatan login dan perubahan data oleh admin, kasir, dan sistem. Baris berwarna perlu diperhatikan.</p>
        </div>
      </header>
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <PeriodPicker from={period.from} to={period.to} onChange={(from, to) => refilter(() => setPeriod({ from, to }))} />
          <button onClick={exportCsv} disabled={!entries.length}
            className="px-4 py-2 rounded-lg text-sm font-semibold bg-white border border-[#908974]/40 text-[#1c424f] disabled:opacity-50">
            Unduh CSV
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <label className="text-xs text-gray-500">
            Jenis
            <select value={group} onChange={(e) => refilter(() => setGroup(e.target.value))} className={`block ${selectCls}`}>
              <option value="">Semua aktivitas</option>
              {Object.entries(ACTION_GROUPS).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
            </select>
          </label>
          <label className="text-xs text-gray-500">
            Pengguna
            <select value={user} onChange={(e) => refilter(() => setUser(e.target.value))} className={`block ${selectCls}`}>
              <option value="">Semua pengguna</option>
              {users.map((u) => <option key={u.id} value={u.id}>{u.name || u.email} ({u.role === "admin" ? "Admin" : "Kasir"})</option>)}
            </select>
          </label>
          <label className="flex items-center gap-2 pb-2 text-sm font-semibold text-gray-700">
            <input type="checkbox" checked={risky} onChange={(e) => refilter(() => setRisky(e.target.checked))} className="h-4 w-4 accent-[#1c424f]" />
            Hanya yang perlu diperhatikan
          </label>
        </div>

        <section className="bg-white rounded-2xl border border-[#908974]/30 overflow-x-auto">
          {loading ? (
            <p className="py-16 text-center text-gray-500">Memuat log...</p>
          ) : entries.length === 0 ? (
            <p className="py-16 text-center text-gray-500">Tidak ada aktivitas pada periode dan filter ini.</p>
          ) : (
            <table className="w-full min-w-[900px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-[#908974]/20">
                  <th className="px-4 py-3">Waktu</th>
                  <th className="px-4 py-3">Pengguna</th>
                  <th className="px-4 py-3">Aksi</th>
                  <th className="px-4 py-3">Data</th>
                  <th className="px-4 py-3">Detail</th>
                  <th className="px-4 py-3">IP</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => {
                  const warn = isRiskyAction(e.action);
                  return (
                    <tr key={e.id} className={`border-b border-[#f2ece0] last:border-0 align-top ${warn ? "bg-amber-50" : ""}`}>
                      <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-gray-600">{fmtTime(e.at)}</td>
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-gray-900">{who(e)}</span>
                        {e.user_role && <span className="ml-1.5 rounded bg-[#f2ece0] px-1.5 py-0.5 text-xs text-gray-600">{e.user_role === "admin" ? "Admin" : "Kasir"}</span>}
                        {e.user_name && e.email && <span className="block text-xs text-gray-400">{e.email}</span>}
                      </td>
                      <td className={`px-4 py-2.5 whitespace-nowrap font-semibold ${warn ? "text-amber-800" : "text-[#1c424f]"}`}>{actionLabel(e.action)}</td>
                      <td className="px-4 py-2.5 font-mono text-xs text-gray-600">{e.target_label ?? (e.target && e.target.length > 20 ? `${e.target.slice(0, 8)}…` : e.target) ?? ""}</td>
                      <td className="px-4 py-2.5 text-gray-600">{detailText(e.detail)}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap font-mono text-xs text-gray-500">{e.ip ?? ""}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </section>

        {more && !loading && (
          <div className="text-center">
            <button onClick={loadMore} disabled={loadingMore}
              className="px-5 py-2 rounded-lg text-sm font-semibold bg-white border border-[#908974]/40 text-[#1c424f] disabled:opacity-50">
              {loadingMore ? "Memuat..." : "Muat lebih banyak"}
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
