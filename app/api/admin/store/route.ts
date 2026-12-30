import { NextRequest, NextResponse } from "next/server";
import { getSessionUser, requireStaff } from "@/lib/auth";
import { BusinessError } from "@/lib/db";
import { UUID_RE } from "@/lib/queries";
import { createStoreBuyback, createStoreSale, DuplicateStoreRequest, type StoreLine } from "@/lib/store";

/** Maks. jenis produk (baris) dalam satu nota toko. */
const STORE_MAX_LINES = 30;
import { queryOne } from "@/lib/db";
import { isValidEmail, isValidPhone, LIMITS, normalizePhone, tooLong } from "@/lib/validate";
import { audit } from "@/lib/audit";

interface StorePayload {
  kind?: string;
  /** keranjang kasir; bentuk lama satu produk (price_id/quantity/unit_price) tetap diterima */
  items?: { price_id?: unknown; quantity?: unknown; unit_price?: unknown }[];
  price_id?: string;
  quantity?: unknown;
  unit_price?: unknown;
  name?: string;
  phone?: string;
  email?: string;
  notes?: string;
  payment_method?: string;
  bank?: string;
  account_number?: string;
  account_holder?: string;
  has_certificate?: boolean;
  has_packaging?: boolean;
}

const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

// Admin: transaksi langsung di toko (penjualan / buyback). Langsung selesai dan menerbitkan nota.
export async function POST(req: NextRequest) {
  const denied = await requireStaff();
  if (denied) return denied;

  const body = (await req.json().catch(() => null)) as StorePayload | null;
  if (!body) return bad("Body tidak valid");

  const kind = body.kind;
  if (kind !== "sale" && kind !== "buyback") return bad("Jenis transaksi tidak valid");
  // Kasir selalu memakai harga hari ini (ditetapkan server); harga khusus hanya untuk admin.
  const me = await getSessionUser();
  if (!me) return NextResponse.json({ error: "Tidak terautentikasi" }, { status: 401 });
  const isAdmin = me.role === "admin";
  const rawItems = Array.isArray(body.items)
    ? body.items
    : body.price_id !== undefined ? [{ price_id: body.price_id, quantity: body.quantity, unit_price: body.unit_price }] : [];
  if (rawItems.length === 0) return bad("Pilih produk");
  if (rawItems.length > STORE_MAX_LINES) return bad(`Maksimal ${STORE_MAX_LINES} jenis produk per nota`);
  const lines: StoreLine[] = [];
  for (const it of rawItems) {
    if (typeof it?.price_id !== "string" || !UUID_RE.test(it.price_id)) return bad("Pilih produk");
    const quantity = Number(it.quantity);
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > 1000) return bad("Jumlah harus bilangan bulat 1–1000");
    let unitPrice: number | undefined;
    if (isAdmin && it.unit_price !== undefined && it.unit_price !== null && it.unit_price !== "") {
      unitPrice = Number(it.unit_price);
      if (!Number.isFinite(unitPrice) || unitPrice <= 0 || unitPrice > 1e11) return bad("Harga per keping tidak valid");
    }
    const same = lines.find((l) => l.priceId === it.price_id);
    if (same) {
      if (same.unitPrice !== unitPrice) return bad("Produk yang sama muncul dua kali dengan harga berbeda");
      same.quantity += quantity;
      if (same.quantity > 1000) return bad("Jumlah harus bilangan bulat 1–1000");
    } else lines.push({ priceId: it.price_id, quantity, unitPrice });
  }
  const customPrice = lines.some((l) => l.unitPrice !== undefined);

  const name = str(body.name);
  const phone = str(body.phone);
  const email = str(body.email);
  const notes = str(body.notes);
  if (!name) return bad("Nama pelanggan wajib diisi");
  if (phone && !isValidPhone(phone)) return bad("Nomor HP tidak valid");
  if (email && !isValidEmail(email)) return bad("Email tidak valid");

  const method = body.payment_method;
  if (method !== "cash" && method !== "transfer") return bad("Metode pembayaran tidak valid");

  const bank = str(body.bank);
  const accountNumber = str(body.account_number).replace(/[\s-]/g, "");
  const holder = str(body.account_holder);
  const needsAccount = kind === "buyback" && method === "transfer";
  if (needsAccount) {
    if (!bank || !accountNumber || !holder) return bad("Isi bank, nomor rekening, dan nama pemilik rekening penjual");
    if (!/^\d{5,30}$/.test(accountNumber)) return bad("Nomor rekening hanya angka (5–30 digit)");
  }
  const lengthError = tooLong([
    ["Nama", name, LIMITS.name],
    ["Catatan", notes, LIMITS.notes],
    ["Bank", bank, 50],
    ["Nama pemilik rekening", holder, LIMITS.name],
  ]);
  if (lengthError) return bad(lengthError);

  // S-15: kunci idempotensi dari klien (UUID per transaksi; dikirim ulang saat jaringan putus / klik ganda).
  const idemHeader = req.headers.get("idempotency-key")?.trim() || null;
  if (idemHeader && !/^[A-Za-z0-9_-]{8,100}$/.test(idemHeader)) return bad("Idempotency-Key tidak valid");
  const idempotencyKey = idemHeader ? `${me.id}:${idemHeader}` : null;

  const customer = { actor: { id: me.id, role: me.role }, idempotencyKey, name, phone: phone ? normalizePhone(phone) : null, email: email || null, notes: notes || null };
  try {
    const result =
      kind === "sale"
        ? await createStoreSale({ ...customer, lines, paymentMethod: method })
        : await createStoreBuyback({
            ...customer,
            lines,
            payoutMethod: method,
            bank: needsAccount ? { bank, number: accountNumber, holder } : null,
            hasCertificate: body.has_certificate === true,
            hasPackaging: body.has_packaging === true,
          });
    await audit(req, `store.${kind}`, {
      userId: me.id, email: me.email, target: result.number,
      detail: { lines: lines.length, quantity: lines.reduce((s, l) => s + l.quantity, 0), total: result.total, payment_method: method, custom_price: customPrice },
    });
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof DuplicateStoreRequest) {
      const prev = await queryOne<{ result: unknown }>("SELECT result FROM store_idempotency WHERE key = $1", [idempotencyKey]);
      if (prev?.result) return NextResponse.json(prev.result, { status: 200 });
      return NextResponse.json({ error: "Transaksi yang sama sedang diproses. Muat ulang daftar transaksi." }, { status: 409 });
    }
    if (err instanceof BusinessError) return NextResponse.json({ error: err.message }, { status: err.status });
    console.error("POST /api/admin/store", err);
    return NextResponse.json({ error: "Gagal menyimpan transaksi" }, { status: 500 });
  }
}
