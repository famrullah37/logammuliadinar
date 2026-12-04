import { ImageResponse } from "next/og";

// Kartu pratinjau link (WhatsApp, Facebook, X, dll.) 1200×630 dengan warna merek.
export const OG_SIZE = { width: 1200, height: 630 };

interface Card {
  eyebrow: string;
  title: string;
  lines?: string[];
  footer?: string;
}

export function ogCard({ eyebrow, title, lines = [], footer = "logammuliadinar.com" }: Card) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "64px 72px",
          background: "linear-gradient(135deg, #0f2a33 0%, #1c424f 60%, #0f2a33 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 999,
              background: "linear-gradient(135deg, #f3dfb8, #ce9233)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#0f2a33",
              fontSize: 18,
              fontWeight: 800,
            }}
          >
            LMD
          </div>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#f3dfb8" }}>Logam Mulia Dinar</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div style={{ display: "flex", fontSize: 28, letterSpacing: 4, textTransform: "uppercase", color: "#ce9233", fontWeight: 700 }}>
            {eyebrow}
          </div>
          <div style={{ display: "flex", fontSize: 68, fontWeight: 800, lineHeight: 1.1 }}>{title}</div>
          {lines.map((l) => (
            <div key={l} style={{ display: "flex", fontSize: 34, color: "rgba(255,255,255,0.85)" }}>
              {l}
            </div>
          ))}
        </div>

        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 26, color: "rgba(255,255,255,0.6)" }}>
          <div style={{ display: "flex" }}>{footer}</div>
          <div style={{ display: "flex" }}>Dinar emas · Emas batangan · Buyback</div>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
