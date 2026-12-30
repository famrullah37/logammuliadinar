// A-06: nomor HP pembeli tidak dimasukkan ke URL (riwayat browser, log proxy, tautan yang dibagikan).
// Disimpan sementara di sessionStorage tab ini, dikunci per nomor pesanan.
const key = (orderNumber: string) => `lmd:order-phone:${orderNumber.trim().toUpperCase()}`;

export function rememberOrderPhone(orderNumber: string, phone: string) {
  try { sessionStorage.setItem(key(orderNumber), phone); } catch { /* mode privat / penyimpanan penuh */ }
}

export function recallOrderPhone(orderNumber: string): string {
  try { return sessionStorage.getItem(key(orderNumber)) ?? ""; } catch { return ""; }
}
