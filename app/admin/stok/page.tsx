"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import toast from "react-hot-toast";
import AdminNav from "@/components/admin/AdminNav";
import { useMe } from "@/components/admin/useMe";
import { api, ApiError } from "@/lib/api";

interface StockRow {
  id: string;
  stock: number | null;
  /** barang kosong tetap tampil di website (tabel harga, kategori, brand) */
  show_when_empty: boolean;
  /** keping inden yang boleh dipesan melebihi stok: null = tanpa batas, 0 = tidak boleh */
  backorder_limit: number | null;
  harga_beli: number;
  harga_buyback: number;
  brand_name: string;
  product_name: string;
  type_name: string;
  weight: number;
  last_movement: string | null;
  nilai_modal: number;
  modal_berikutnya: number | null;
}

interface Lot {
  id: string;
  source: string;
  /** nama vendor (stok masuk dari pusat) */
  vendor: string | null;
  unit_cost: number | null;
  qty_in: number;
  qty_remaining: number;
  ref: string | null;
  note: string | null;
  created_at: string;
}

interface Movement {
  id: string;
  change: number;
  stock_after: number;
  reason: string;
  ref: string | null;
  note: string | null;
  created_at: string;
}

const REASON_LABEL: Record<string, string> = {
  order: "Pesanan",
  order_cancel: "Pesanan batal",
  buyback: "Buyback masuk",
  buyback_cancel: "Buyback batal",
  adjust: "Penyesuaian",
  set: "Set stok",
  purchase: "Masuk dari pusat",
};

const LOT_SOURCE: Record<string, string> = {
  pusat: "Pusat", buyback: "Buyback", koreksi: "Koreksi", awal: "Saldo awal", retur: "Retur",
};

type EditMode = "set" | "adjust" | "purchase";

// 1 dinar emas = 4,25 gram (standar dinar syar'i).
const GRAM_PER_DINAR = 4.25;
const isDinar = (productName: string) => /dinar/i.test(productName);
const formatNum = (v: number, maxFrac: number) => v.toLocaleString("id-ID", { maximumFractionDigits: maxFrac });

const formatRupiah = (v: number) => `Rp ${v.toLocaleString("id-ID")}`;
const formatDate = (iso: string) =>
  new Date(iso).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function AdminStockPage() {
  const router = useRouter();
  const isAdmin = useMe()?.role === "admin";
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [editing, setEditing] = useState<{ id: string; mode: EditMode; value: string; unitCost: string; note: string } | null>(null);
  const [history, setHistory] = useState<{ id: string; items: Movement[]; lots: Lot[] } | null>(null);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState("");
  // Formulir utama: input stok baru + harga pembelian per keping.
  // Stok masuk dari pusat: satu faktur, banyak baris produk.
  const emptyLine = () => ({ key: Math.random().toString(36).slice(2), priceId: "", qty: "", cost: "" });
  const [incoming, setIncoming] = useState<{ key: string; priceId: string; qty: string; cost: string }[]>(() => [emptyLine()]);
  const [incomingNote, setIncomingNote] = useState("");
  const [incomingVendor, setIncomingVendor] = useState("");
  const [vendors, setVendors] = useState<string[]>([]);
  const incomingIdem = useRef("");
  const setIncomingLine = (key: string, patch: Partial<{ priceId: string; qty: string; cost: string }>) =>
    setIncoming((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const incomingTotal = incoming.reduce((s, l) => s + (Number(l.qty) > 0 && Number(l.cost) > 0 ? Number(l.qty) * Number(l.cost) : 0), 0);
  const [savingIncoming, setSavingIncoming] = useState(false);

  const onError = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 401) { router.push("/login"); return; }
    toast.error(err instanceof Error ? err.message : fallback);
  };

  useEffect(() => {
    let ignore = false;
    api<StockRow[]>("/api/admin/stock")
      .then((d) => { if (!ignore) setRows(d); })
      .catch((err) => {
        if (ignore) return;
        if (err instanceof ApiError && err.status === 401) { router.push("/login"); return; }
        toast.error(err instanceof Error ? err.message : "Gagal memuat stok");
      })
      .finally(() => { if (!ignore) setLoading(false); });
    return () => { ignore = true; };
  }, [router, reloadKey]);

  const visible = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return q ? rows.filter((r) => `${r.product_name} ${r.type_name} ${r.brand_name}`.toLowerCase().includes(q)) : rows;
  }, [rows, filter]);

  const tracked = rows.filter((r) => r.stock !== null);
  // Ringkasan fisik: dinar dalam satuan dinar, emas batangan dalam gram.
  const sumBy = (list: StockRow[], f: (r: StockRow) => number) => list.reduce((s, r) => s + f(r), 0);
  const gramsOf = (r: StockRow) => (r.stock ?? 0) * Number(r.weight);
  const dinarRows = tracked.filter((r) => isDinar(r.product_name));
  const barRows = tracked.filter((r) => !isDinar(r.product_name));
  const dinarGram = sumBy(dinarRows, gramsOf);
  const barGram = sumBy(barRows, gramsOf);
  const dinarPcs = sumBy(dinarRows, (r) => r.stock ?? 0);
  const barPcs = sumBy(barRows, (r) => r.stock ?? 0);
  const totalValue = tracked.reduce((s, r) => s + Number(r.nilai_modal ?? 0), 0);
  const outOfStock = tracked.filter((r) => r.stock === 0).length;

  // Saran nama vendor dari faktur sebelumnya (admin).
  useEffect(() => {
    if (!isAdmin) return;
    api<{ vendors: string[] }>("/api/admin/stock/purchase").then((d) => setVendors(d.vendors)).catch(() => undefined);
  }, [isAdmin]);

  const submitIncoming = async (e: React.FormEvent) => {
    e.preventDefault();
    const filled = incoming.filter((l) => l.priceId || l.qty || l.cost);
    if (!incomingVendor.trim()) { toast.error("Nama vendor wajib diisi"); return; }
    if (filled.length === 0) { toast.error("Isi minimal satu produk"); return; }
    for (const l of filled) {
      if (!l.priceId) { toast.error("Pilih produk di setiap baris"); return; }
      if (!Number.isInteger(Number(l.qty)) || Number(l.qty) <= 0) { toast.error("Jumlah harus bilangan bulat lebih dari 0"); return; }
      if (!(Number(l.cost) > 0)) { toast.error("Harga pembelian per keping wajib diisi di setiap baris"); return; }
    }
    const pieces = filled.reduce((s, l) => s + Number(l.qty), 0);
    if (!window.confirm(`Simpan stok masuk dari ${incomingVendor.trim()}: ${filled.length} produk (${pieces} keping), total ${formatRupiah(incomingTotal)}?\nKas keluar "Pembelian stok" dicatat sekali sebesar total ini.`)) return;
    try {
      setSavingIncoming(true);
      const res = await api<{ ref: string; total: number }>("/api/admin/stock/purchase", {
        method: "POST",
        headers: { "Idempotency-Key": (incomingIdem.current ||= crypto.randomUUID()) },
        body: { items: filled.map((l) => ({ price_id: l.priceId, quantity: Number(l.qty), unit_cost: Number(l.cost) })), note: incomingNote, vendor: incomingVendor },
      });
      incomingIdem.current = "";
      toast.success(`Stok masuk ${pieces} keping dicatat (${res.ref}) · kas keluar ${formatRupiah(res.total)}`);
      setIncoming([emptyLine()]);
      setIncomingNote("");
      if (!vendors.includes(incomingVendor.trim())) setVendors((v) => [incomingVendor.trim(), ...v]);
      setIncomingVendor("");
      setHistory(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      onError(err, "Gagal menyimpan stok masuk");
    } finally {
      setSavingIncoming(false);
    }
  };


  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    try {
      setSaving(true);
      await api(`/api/admin/stock/${editing.id}`, {
        method: "PATCH",
        body: {
          mode: editing.mode,
          value: Number(editing.value),
          unit_cost: editing.unitCost === "" ? undefined : Number(editing.unitCost),
          note: editing.note,
        },
      });
      if (history?.id === editing.id) setHistory(null);
      toast.success(editing.mode === "purchase" ? "Stok masuk dicatat — kas keluar otomatis tercatat" : "Stok diperbarui");
      setReloadKey((k) => k + 1); // muat ulang nilai modal FIFO dari server
      setEditing(null);
    } catch (err) {
      onError(err, "Gagal menyimpan stok");
    } finally {
      setSaving(false);
    }
  };

  const untrack = async (row: StockRow) => {
    if (!confirm(`Berhenti melacak stok ${row.brand_name} ${row.product_name} ${row.type_name}?\n\n- Produk bisa dipesan tanpa batas jumlah.\n- Sisa stok & catatan modal (FIFO) baris ini dikosongkan.\n\nGunakan "Lacak stok" untuk mulai menghitung lagi.`)) return;
    try {
      await api(`/api/admin/stock/${row.id}`, { method: "PATCH", body: { mode: "untrack" } });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, stock: null } : r)));
      toast.success("Stok tidak lagi dilacak");
    } catch (err) {
      onError(err, "Gagal mengubah");
    }
  };

  /** Admin: barang ini tetap tampil di website saat stoknya kosong, atau disembunyikan. */
  const setVisibility = async (row: StockRow, show: boolean) => {
    try {
      await api(`/api/admin/stock/${row.id}`, { method: "PATCH", body: { mode: "visibility", show_when_empty: show } });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, show_when_empty: show } : r)));
      toast.success(show ? "Tetap tampil di website saat stok kosong" : "Disembunyikan dari website saat stok kosong");
    } catch (err) {
      onError(err, "Gagal menyimpan");
    }
  };

  /** Admin: batas inden (pesanan online saat stok kurang). Kosong = tanpa batas, 0 = tidak boleh. */
  const setBackorderLimit = async (row: StockRow) => {
    const input = window.prompt(
      `Pesanan online melebihi stok — ${row.brand_name} ${row.product_name} ${row.type_name}\n\n` +
        "Berapa keping boleh dipesan melebihi stok?\n- Kosongkan = boleh tanpa batas (stok tidak membatasi)\n- 0 = dibatasi sesuai stok (stok kosong → tidak bisa dipesan)\n- Contoh 10: stok 100 → penjualan online berhenti di 110",
      row.backorder_limit === null ? "" : String(row.backorder_limit),
    );
    if (input === null) return;
    const value = input.trim() === "" ? null : Number(input.trim());
    if (value !== null && (!Number.isInteger(value) || value < 0)) { toast.error("Isi bilangan bulat ≥ 0, atau kosongkan"); return; }
    try {
      await api(`/api/admin/stock/${row.id}`, { method: "PATCH", body: { mode: "backorder", backorder_limit: value } });
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, backorder_limit: value } : r)));
      toast.success(value === null ? "Pesanan tidak dibatasi stok" : value === 0 ? "Pesanan dibatasi sesuai stok" : `Boleh melebihi stok maks. ${value} keping`);
    } catch (err) {
      onError(err, "Gagal menyimpan");
    }
  };

  const showHistory = async (row: StockRow) => {
    if (history?.id === row.id) { setHistory(null); return; }
    try {
      const d = await api<{ movements: Movement[]; lots: Lot[] }>(`/api/admin/stock?price_id=${row.id}`);
      setHistory({ id: row.id, items: d.movements, lots: d.lots });
    } catch (err) {
      onError(err, "Gagal memuat riwayat");
    }
  };

  return (
    <div className="min-h-screen bg-[#f7f4ed]">
      <header className="bg-white border-b border-[#908974]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <h1 className="text-2xl font-bold text-gray-900">Stok <span className="text-[#1c424f]">Produk</span></h1>
          <p className="text-sm text-gray-500">Stok per brand × pecahan dengan modal FIFO. Kosong = tidak dilacak (bisa dipesan tanpa batas).</p>
        </div>
      </header>
      <AdminNav />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {isAdmin && (
          <p className="rounded-xl border border-[#908974]/30 bg-white px-4 py-3 text-xs text-gray-600">
            <span className="font-semibold text-emerald-700">+ Masuk dari pusat</span> = toko membeli barang → stok bertambah <span className="font-semibold">dan kas keluar tercatat</span>.{" "}
            <span className="font-semibold text-[#1c424f]">Lacak stok / Set</span> dan <span className="font-semibold text-[#b87f2d]">± Sesuaikan</span> = mencatat jumlah stok <span className="font-semibold">tanpa transaksi kas</span> (stok awal, opname, koreksi).
            Stok tidak pernah ditampilkan ke pembeli.
          </p>
        )}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            ["Stok dinar", `${formatNum(dinarGram / GRAM_PER_DINAR, 4)} dinar`,
              `${formatNum(dinarPcs, 0)} keping · ${formatNum(dinarGram, 4)} gram`],
            ["Stok emas batangan", `${formatNum(barGram, 3)} gram`, `${formatNum(barPcs, 0)} keping`],
            ["Total emas", `${formatNum(dinarGram + barGram, 3)} gram`,
              `setara ${formatNum((dinarGram + barGram) / GRAM_PER_DINAR, 2)} dinar`],
            ...(isAdmin ? [["Nilai stok (modal FIFO)", formatRupiah(totalValue)]] : []),
            ["Dilacak", `${tracked.length} dari ${rows.length}`],
            ["Stok habis", String(outOfStock)],
          ].map(([k, v, sub]) => (
            <div key={k} className="bg-white rounded-2xl border border-[#908974]/30 p-4">
              <p className="text-xs text-gray-500">{k}</p>
              <p className="mt-1 text-lg font-bold text-[#1c424f] tabular-nums">{v}</p>
              {sub && <p className="text-xs text-gray-500 tabular-nums">{sub}</p>}
            </div>
          ))}
        </div>

        {/* ── Input stok baru (admin) ───────────────────────────── */}
        {isAdmin && <form onSubmit={submitIncoming} className="bg-white rounded-2xl border-2 border-emerald-600/30 p-5 space-y-4">
          <div>
            <h2 className="font-bold text-gray-900">Input stok baru</h2>
            <p className="text-sm text-gray-500">
              Barang masuk dari pusat beserta harga pembeliannya. Stok bertambah, modal dicatat (FIFO), dan kas keluar tercatat otomatis.
            </p>
          </div>
          <div className="space-y-2">
            {incoming.map((l, i) => (
              <div key={l.key} className="grid gap-2 md:grid-cols-[2.2fr_1fr_1.3fr_1fr_auto] md:items-end">
                <label className="block text-xs font-semibold text-gray-600">
                  {i === 0 ? "Produk" : <span className="md:sr-only">Produk</span>}
                  <select value={l.priceId} onChange={(e) => setIncomingLine(l.key, { priceId: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 border border-[#908974]/40 rounded-lg bg-white text-sm">
                    <option value="">Pilih produk & brand</option>
                    {[...new Set(rows.map((r) => r.product_name))].map((product) => (
                      <optgroup key={product} label={product}>
                        {rows.filter((r) => r.product_name === product).map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.product_name} {r.type_name} — {r.brand_name}{r.stock !== null ? ` (stok ${r.stock})` : ""}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold text-gray-600">
                  {i === 0 ? "Jumlah (keping)" : <span className="md:sr-only">Jumlah (keping)</span>}
                  <input type="number" min={1} step={1} value={l.qty} onChange={(e) => setIncomingLine(l.key, { qty: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 border border-[#908974]/40 rounded-lg bg-white text-sm" placeholder="5" />
                </label>
                <label className="block text-xs font-semibold text-gray-600">
                  {i === 0 ? "Harga pembelian / keping (Rp)" : <span className="md:sr-only">Harga pembelian / keping (Rp)</span>}
                  <input type="number" min={1} step={1} value={l.cost} onChange={(e) => setIncomingLine(l.key, { cost: e.target.value })}
                    className="mt-1 w-full px-3 py-2.5 border border-[#908974]/40 rounded-lg bg-white text-sm" placeholder="6250000" />
                </label>
                <p className="pb-2.5 text-right text-sm font-semibold tabular-nums text-gray-700">
                  {Number(l.qty) > 0 && Number(l.cost) > 0 ? formatRupiah(Number(l.qty) * Number(l.cost)) : "—"}
                </p>
                <button type="button" onClick={() => setIncoming((ls) => (ls.length > 1 ? ls.filter((x) => x.key !== l.key) : [emptyLine()]))}
                  aria-label="Hapus baris" className="pb-2.5 text-xs font-semibold text-red-600 hover:underline">Hapus</button>
              </div>
            ))}
            <button type="button" onClick={() => setIncoming((ls) => [...ls, emptyLine()])} disabled={incoming.length >= 50}
              className="text-sm font-semibold text-emerald-700 hover:underline disabled:opacity-50">+ Tambah baris produk</button>
          </div>
          <div className="grid gap-3 md:grid-cols-[1.5fr_1.5fr_auto] md:items-end">
            <label className="block text-xs font-semibold text-gray-600">
              Nama vendor <span className="text-red-500">*</span>
              <input value={incomingVendor} maxLength={120} list="vendor-list" onChange={(e) => setIncomingVendor(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 border border-[#908974]/40 rounded-lg bg-white text-sm" placeholder="mis. CV Emas Jaya / Pusat" />
              <datalist id="vendor-list">
                {vendors.map((v) => <option key={v} value={v} />)}
              </datalist>
            </label>
            <label className="block text-xs font-semibold text-gray-600">
              Keterangan (satu untuk semua baris)
              <input value={incomingNote} maxLength={200} onChange={(e) => setIncomingNote(e.target.value)}
                className="mt-1 w-full px-3 py-2.5 border border-[#908974]/40 rounded-lg bg-white text-sm" placeholder="No. faktur pusat" />
            </label>
            <button type="submit" disabled={savingIncoming}
              className="px-5 py-2.5 rounded-lg font-semibold bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-60 whitespace-nowrap">
              {savingIncoming ? "Menyimpan..." : "Simpan stok masuk"}
            </button>
          </div>
          {incomingTotal > 0 && (
            <p className="text-sm text-gray-700">
              Total faktur: <span className="font-bold tabular-nums">{formatRupiah(incomingTotal)}</span>
              <span className="text-gray-500"> — dicatat sekali sebagai kas keluar &quot;Pembelian stok&quot;</span>
            </p>
          )}
        </form>}

        <div className="flex flex-wrap gap-3">
          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Cari produk / brand..."
            className="w-full sm:w-72 px-4 py-2.5 border border-[#908974]/40 rounded-xl bg-white focus:outline-none focus:border-[#1c424f]"
          />
          <button onClick={() => { setLoading(true); setReloadKey((k) => k + 1); }}
            className="ml-auto px-4 py-2 rounded-lg text-sm font-semibold bg-white border border-[#908974]/40 text-[#1c424f] hover:bg-white/70 transition">
            Muat ulang
          </button>
        </div>

        <div className="bg-white rounded-2xl border border-[#908974]/30 overflow-x-auto">
          {loading ? (
            <p className="p-10 text-center text-gray-500">Memuat stok...</p>
          ) : (
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="text-left text-xs uppercase tracking-wider text-gray-500 border-b border-[#908974]/20">
                  <th className="px-4 py-3">Produk</th>
                  <th className="px-4 py-3">Brand</th>
                  <th className="px-4 py-3 text-right">Stok</th>
                  {isAdmin && <th className="px-4 py-3 text-right">Nilai modal</th>}
                  <th className="px-4 py-3">Terakhir berubah</th>
                  <th className="px-4 py-3"></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <FragmentRow key={r.id}>
                    <tr className="border-b border-[#f2ece0] align-middle">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-gray-900">{r.product_name} {r.type_name}</p>
                        <p className="text-xs text-gray-500">{r.weight} gram</p>
                      </td>
                      <td className="px-4 py-3 text-gray-800">{r.brand_name}</td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        {r.stock === null ? (
                          <span className="text-gray-400">tidak dilacak</span>
                        ) : r.stock === 0 ? (
                          <>
                            <span className="rounded-full bg-red-100 px-2.5 py-1 text-xs font-semibold text-red-700">Habis</span>
                            <span className={`mt-1 block text-xs ${r.show_when_empty ? "text-gray-500" : "font-semibold text-amber-700"}`}>
                              {r.show_when_empty ? "tampil di website" : "disembunyikan dari website"}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className={`font-bold ${r.stock <= 5 ? "text-amber-600" : "text-gray-900"}`}>{r.stock} keping</span>
                            <span className="block text-xs text-gray-500">
                              {isDinar(r.product_name)
                                ? `${formatNum(gramsOf(r) / GRAM_PER_DINAR, 4)} dinar · ${formatNum(gramsOf(r), 4)} g`
                                : `${formatNum(gramsOf(r), 3)} gram`}
                            </span>
                          </>
                        )}
                      </td>
                      {isAdmin && (
                      <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                        {r.stock ? formatRupiah(Number(r.nilai_modal)) : "—"}
                        {r.stock && r.modal_berikutnya !== null ? (
                          <span className="block text-[11px] text-gray-400">keluar berikutnya @ {formatRupiah(r.modal_berikutnya)}</span>
                        ) : null}
                      </td>
                      )}
                      <td className="px-4 py-3 text-xs text-gray-500">{r.last_movement ? formatDate(r.last_movement) : "—"}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {isAdmin && <>
                          <button onClick={() => setEditing({ id: r.id, mode: "purchase", value: "", unitCost: "", note: "" })}
                            title="Toko membeli barang dari pusat: stok bertambah DAN kas keluar tercatat (Pembelian stok)"
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700">
                            + Masuk dari pusat
                          </button>
                          <button onClick={() => setEditing({ id: r.id, mode: "set", value: String(r.stock ?? 0), unitCost: "", note: "" })}
                            title="Stock opname / stok awal: tetapkan jumlah stok TANPA transaksi kas"
                            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#1c424f] text-white hover:bg-[#15323c]">
                            {r.stock === null ? "Lacak stok" : "Set"}
                          </button>
                          </>}
                          {r.stock !== null && (
                            <>
                              {isAdmin && (
                              <button onClick={() => setEditing({ id: r.id, mode: "adjust", value: "", unitCost: "", note: "" })}
                                title="Koreksi stok (tambah/kurang) TANPA transaksi kas"
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#ce9233] text-white hover:bg-[#b87f2d]">
                                ± Sesuaikan
                              </button>
                              )}
                              <button onClick={() => showHistory(r)}
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-[#908974]/40 text-[#1c424f] hover:bg-[#f7f4ed]">
                                Riwayat
                              </button>
                              {isAdmin && (
                              <button onClick={() => untrack(r)}
                                title="Berhenti menghitung stok: produk bisa dipesan tanpa batas"
                                className="px-3 py-1.5 rounded-lg text-xs font-semibold text-gray-500 hover:text-red-600">
                                Berhenti lacak
                              </button>
                              )}
                              {isAdmin && (
                              <label className="flex cursor-pointer items-center gap-1.5 px-1 text-xs font-semibold text-gray-600"
                                title="Bila stok habis: tetap tampil di tabel harga, kategori & brand (pembeli diberi tahu saat memesan), atau disembunyikan. Halaman detail tetap bisa dibuka.">
                                <input type="checkbox" checked={r.show_when_empty} onChange={(e) => setVisibility(r, e.target.checked)}
                                  className="h-3.5 w-3.5 accent-[#1c424f]" />
                                Tampil di web saat kosong
                              </label>
                              )}
                              {isAdmin && (
                              <button onClick={() => setBackorderLimit(r)}
                                title="Pesanan online saat stok kurang. Bawaan: boleh (stok tidak membatasi). 0 = dibatasi sesuai stok."
                                className="px-2 py-1.5 rounded-lg text-xs font-semibold text-[#1c424f] hover:bg-[#f7f4ed]">
                                Pesan melebihi stok: {r.backorder_limit === null ? "boleh" : r.backorder_limit === 0 ? "tidak boleh" : `maks. ${r.backorder_limit}`}
                              </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                    {editing?.id === r.id && (
                      <tr className="bg-[#f7f4ed]">
                        <td colSpan={isAdmin ? 6 : 5} className="px-4 py-4">
                          <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
                            <label className="text-sm">
                              <span className="block text-xs font-semibold text-gray-600 mb-1">
                                {editing.mode === "purchase" ? "Jumlah masuk (keping)" : editing.mode === "set" ? "Jumlah stok" : "Tambah (+) / kurangi (−)"}
                              </span>
                              <input type="number" step={1} required autoFocus value={editing.value}
                                min={editing.mode === "adjust" ? undefined : editing.mode === "purchase" ? 1 : 0}
                                onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                                className="w-36 px-3 py-2 border border-[#908974]/40 rounded-lg bg-white" />
                            </label>
                            <label className="text-sm">
                              <span className="block text-xs font-semibold text-gray-600 mb-1">
                                {editing.mode === "purchase" ? "Harga beli dari pusat / keping" : "Harga modal / keping (opsional)"}
                              </span>
                              <input type="number" step={1} min={editing.mode === "purchase" ? 1 : 0}
                                required={editing.mode === "purchase"} value={editing.unitCost}
                                onChange={(e) => setEditing({ ...editing, unitCost: e.target.value })}
                                placeholder={editing.mode === "purchase" ? "6250000" : "kosong = modal terakhir"}
                                className="w-48 px-3 py-2 border border-[#908974]/40 rounded-lg bg-white" />
                            </label>
                            {editing.mode === "purchase" && Number(editing.value) > 0 && Number(editing.unitCost) > 0 && (
                              <p className="text-xs text-gray-600 pb-2">
                                Kas keluar otomatis: <span className="font-semibold">{formatRupiah(Number(editing.value) * Number(editing.unitCost))}</span>
                              </p>
                            )}
                            <label className="text-sm flex-1 min-w-48">
                              <span className="block text-xs font-semibold text-gray-600 mb-1">Catatan (opsional)</span>
                              <input value={editing.note} maxLength={300}
                                onChange={(e) => setEditing({ ...editing, note: e.target.value })}
                                placeholder={editing.mode === "purchase" ? "No. faktur pusat" : editing.mode === "set" ? "Hitung fisik" : "Koreksi"}
                                className="w-full px-3 py-2 border border-[#908974]/40 rounded-lg bg-white" />
                            </label>
                            <button type="submit" disabled={saving}
                              className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#1c424f] text-white disabled:opacity-60">
                              {saving ? "Menyimpan..." : "Simpan"}
                            </button>
                            <button type="button" onClick={() => setEditing(null)} className="px-4 py-2 rounded-lg text-sm text-gray-600">
                              Batal
                            </button>
                          </form>
                        </td>
                      </tr>
                    )}
                    {history?.id === r.id && (
                      <tr className="bg-[#fcfaf6]">
                        <td colSpan={isAdmin ? 6 : 5} className="px-4 py-4">
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Lot tersisa (FIFO: atas keluar lebih dulu)</p>
                          {history.lots.length === 0 ? (
                            <p className="mb-4 text-sm text-gray-500">Tidak ada lot tersisa.</p>
                          ) : (
                            <table className="mb-4 w-full text-xs">
                              <tbody>
                                {history.lots.map((l) => (
                                  <tr key={l.id} className="border-b border-[#f2ece0] last:border-0">
                                    <td className="py-1.5 pr-3 text-gray-500 whitespace-nowrap">{formatDate(l.created_at)}</td>
                                    <td className="py-1.5 pr-3">
                                      {LOT_SOURCE[l.source] ?? l.source}
                                      {l.vendor && <span className="block text-xs text-gray-500">{l.vendor}{l.note ? ` · ${l.note}` : ""}</span>}
                                    </td>
                                    <td className="py-1.5 pr-3 text-right font-semibold tabular-nums">{l.qty_remaining} / {l.qty_in} keping</td>
                                    <td className="py-1.5 pr-3 text-right tabular-nums">{!isAdmin ? "" : l.unit_cost === null ? "modal ?" : `@ ${formatRupiah(Number(l.unit_cost))}`}</td>
                                    <td className="py-1.5 font-mono text-gray-500">{l.ref ?? ""}</td>
                                    <td className="py-1.5 text-gray-500">{l.note ?? ""}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                          <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-500">Riwayat perubahan</p>
                          {history.items.length === 0 ? (
                            <p className="text-sm text-gray-500">Belum ada riwayat.</p>
                          ) : (
                            <table className="w-full text-xs">
                              <tbody>
                                {history.items.map((m) => (
                                  <tr key={m.id} className="border-b border-[#f2ece0] last:border-0">
                                    <td className="py-1.5 pr-3 text-gray-500 whitespace-nowrap">{formatDate(m.created_at)}</td>
                                    <td className="py-1.5 pr-3">{REASON_LABEL[m.reason] ?? m.reason}</td>
                                    <td className={`py-1.5 pr-3 text-right font-semibold tabular-nums ${m.change > 0 ? "text-emerald-700" : "text-red-600"}`}>
                                      {m.change > 0 ? `+${m.change}` : m.change}
                                    </td>
                                    <td className="py-1.5 pr-3 text-right tabular-nums">→ {m.stock_after}</td>
                                    <td className="py-1.5 font-mono text-gray-500">{m.ref ?? ""}</td>
                                    <td className="py-1.5 text-gray-500">{m.note ?? ""}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </td>
                      </tr>
                    )}
                  </FragmentRow>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </main>
    </div>
  );
}

function FragmentRow({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
