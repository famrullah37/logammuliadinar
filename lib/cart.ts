"use client";

import { useSyncExternalStore } from "react";

// Keranjang pembeli online, disimpan di browser (tanpa akun). Harga TIDAK disimpan di sini:
// server selalu memakai harga saat pesanan dibuat. Batas sama dengan /api/orders.
export const CART_MAX_LINES = 10;
export const CART_MAX_QTY = 20;

export interface CartItem {
  variant_id: string;
  brand_id: string;
  quantity: number;
}

const KEY = "lmd:cart";
const EVENT = "lmd:cart-changed";
const EMPTY: CartItem[] = [];
let cache: { raw: string | null; items: CartItem[] } = { raw: null, items: EMPTY };

function read(): CartItem[] {
  let raw: string | null = null;
  try { raw = localStorage.getItem(KEY); } catch { return EMPTY; }
  if (raw === cache.raw) return cache.items;
  let items: CartItem[] = EMPTY;
  try {
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) {
      items = parsed
        .filter((x) => x && typeof x.variant_id === "string" && typeof x.brand_id === "string" && Number.isInteger(x.quantity) && x.quantity > 0)
        .slice(0, CART_MAX_LINES)
        .map((x) => ({ variant_id: x.variant_id, brand_id: x.brand_id, quantity: Math.min(x.quantity, CART_MAX_QTY) }));
    }
  } catch { /* data rusak → keranjang kosong */ }
  cache = { raw, items };
  return items;
}

function write(items: CartItem[]) {
  try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* mode privat */ }
  window.dispatchEvent(new Event(EVENT));
}

export const getCart = read;

/** Tambah produk; jumlah digabung bila sudah ada. Mengembalikan pesan bila batas tercapai. */
export function addToCart(variantId: string, brandId: string, quantity: number): string | null {
  const items = [...read()];
  const i = items.findIndex((x) => x.variant_id === variantId && x.brand_id === brandId);
  if (i >= 0) {
    const q = items[i].quantity + quantity;
    if (q > CART_MAX_QTY) {
      items[i] = { ...items[i], quantity: CART_MAX_QTY };
      write(items);
      return `Maksimal ${CART_MAX_QTY} keping per produk untuk pesanan online.`;
    }
    items[i] = { ...items[i], quantity: q };
  } else {
    if (items.length >= CART_MAX_LINES) return `Keranjang maksimal ${CART_MAX_LINES} jenis produk.`;
    items.push({ variant_id: variantId, brand_id: brandId, quantity: Math.min(quantity, CART_MAX_QTY) });
  }
  write(items);
  return null;
}

export function setCartQuantity(variantId: string, brandId: string, quantity: number) {
  const items = read()
    .map((x) => (x.variant_id === variantId && x.brand_id === brandId ? { ...x, quantity: Math.max(1, Math.min(quantity, CART_MAX_QTY)) } : x));
  write(items);
}

export function removeFromCart(variantId: string, brandId: string) {
  write(read().filter((x) => !(x.variant_id === variantId && x.brand_id === brandId)));
}

export function clearCart() {
  write([]);
}

function subscribe(cb: () => void) {
  const onStorage = (e: StorageEvent) => { if (e.key === KEY) cb(); };
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", onStorage);
  return () => { window.removeEventListener(EVENT, cb); window.removeEventListener("storage", onStorage); };
}

/** Isi keranjang (ikut berubah di semua komponen & tab). Di server selalu kosong. */
export function useCart(): CartItem[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
