"use client";

import { useRef, useState } from "react";

const MAX_BYTES = 2 * 1024 * 1024; // sama dengan PROOF_MAX_BYTES di server
const MAX_FILES = 3;

/** Pembeli mengunggah bukti transfer (foto struk / tangkapan layar m-banking / PDF). */
export default function ProofUpload({ orderNumber, phone, initialCount = 0 }: { orderNumber: string; phone: string; initialCount?: number }) {
  const [count, setCount] = useState(initialCount);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setMessage(null);
    if (file.size > MAX_BYTES) { setMessage({ ok: false, text: "Ukuran file maksimal 2 MB. Coba tangkapan layar atau foto yang lebih kecil." }); return; }
    const form = new FormData();
    form.set("order_number", orderNumber);
    form.set("phone", phone);
    form.set("file", file);
    setBusy(true);
    try {
      const res = await fetch("/api/orders/proof", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(json.error ?? "Gagal mengunggah");
      setCount(json.count ?? count + 1);
      setMessage({ ok: true, text: "Bukti transfer terkirim. Admin akan mengecek dan mengonfirmasi pesanan Anda." });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : "Gagal mengunggah" });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <div className="rounded-2xl border border-[#908974]/30 bg-white p-5 text-left">
      <p className="font-semibold text-gray-900">Unggah bukti transfer</p>
      <p className="mt-1 text-sm text-gray-500">Foto struk atau tangkapan layar m-banking (JPG, PNG, WebP, atau PDF, maks. 2 MB).</p>
      {count > 0 && <p className="mt-2 text-sm font-semibold text-emerald-700">✓ {count} bukti sudah diterima</p>}
      {count < MAX_FILES ? (
        <label className={`mt-3 inline-flex cursor-pointer items-center rounded-xl px-4 py-2.5 text-sm font-semibold text-white ${busy ? "bg-gray-400" : "bg-[#1c424f] hover:bg-[#15323c]"}`}>
          {busy ? "Mengunggah…" : count > 0 ? "Unggah bukti lain" : "Pilih file bukti transfer"}
          <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,application/pdf" className="sr-only" disabled={busy}
            onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); }} />
        </label>
      ) : (
        <p className="mt-3 text-sm text-gray-500">Batas {MAX_FILES} file tercapai. Hubungi kami via WhatsApp bila perlu mengirim lagi.</p>
      )}
      {message && <p role="status" className={`mt-3 text-sm ${message.ok ? "text-emerald-700" : "text-red-600"}`}>{message.text}</p>}
    </div>
  );
}
