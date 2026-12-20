// Nama produk yang rapi untuk judul, H1, dan data terstruktur (tanpa kata berulang).
//   ("Dinar", "1/4 Dinar")          → "1/4 Dinar"
//   ("Dinar Emas", "1 dinar")       → "1 Dinar Emas"
//   ("Emas Batangan", "0.025")      → "Emas Batangan 0,025 gram"
//   ("Emas Batangan", "5 gram")     → "Emas Batangan 5 gram"

const clean = (t: string) => t.replace(/\s*[⁄∕]\s*/g, "/").replace(/\s+/g, " ").trim();

export function itemLabel(productName: string, typeName: string): string {
  const product = clean(productName);
  const type = clean(typeName);
  // Pecahan berupa angka saja (mis. "0.025") → tambahkan satuan gram.
  if (/^\d+(?:[.,]\d+)?$/.test(type)) return `${product} ${type.replace(".", ",")} gram`;
  // Pecahan dinar ("1/4 dinar") di produk dinar → "1/4 Dinar" + sisa nama produk ("Emas").
  if (/dinar/i.test(type) && /dinar/i.test(product)) {
    const rest = product.replace(/dinar/i, "").trim();
    const t = type.replace(/dinar/i, "Dinar");
    return rest ? `${t} ${rest}` : t;
  }
  return `${product} ${type}`;
}

/** Apakah label sudah menyebut berat dalam gram (agar berat tidak ditulis dua kali). */
export const mentionsGram = (label: string) => /gram\b/i.test(label);

export const formatGramId = (w: number) => `${Number(w).toLocaleString("id-ID", { maximumFractionDigits: 5 })} gram`;
