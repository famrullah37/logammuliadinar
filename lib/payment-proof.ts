import "server-only";

/** Ukuran maksimum satu file bukti transfer (2 MB) dan jumlah file per pesanan. */
export const PROOF_MAX_BYTES = 2 * 1024 * 1024;
export const PROOF_MAX_PER_ORDER = 3;

export type ProofType = "image/jpeg" | "image/png" | "image/webp" | "application/pdf";
export const PROOF_EXT: Record<ProofType, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf",
};

/**
 * Jenis file ditentukan dari isi (magic bytes), bukan dari nama file atau Content-Type kiriman klien.
 * File lain (HTML, SVG, skrip, arsip, dll.) ditolak.
 */
export function detectProofType(b: Uint8Array): ProofType | null {
  const at = (i: number, ...bytes: number[]) => bytes.every((x, k) => b[i + k] === x);
  if (b.length >= 3 && at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (b.length >= 8 && at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (b.length >= 12 && at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  if (b.length >= 5 && at(0, 0x25, 0x50, 0x44, 0x46, 0x2d)) return "application/pdf";
  return null;
}
