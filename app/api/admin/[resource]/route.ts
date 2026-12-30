import { NextRequest, NextResponse } from "next/server";
import { queryOne } from "@/lib/db";
import { requireAdmin } from "@/lib/auth";
import { dbErrorResponse, getResource, parseBody } from "@/lib/admin-resources";
import { audit } from "@/lib/audit";
import { requirePasswordConfirm } from "@/lib/reauth";

// Admin: tambah brand / produk / varian / harga.
export async function POST(req: NextRequest, { params }: { params: Promise<{ resource: string }> }) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const resource = getResource((await params).resource);
  if (!resource) return NextResponse.json({ error: "Tidak ditemukan" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  if (resource.confirmPassword) {
    const denied = await requirePasswordConfirm(req, body?.confirm_password, `${resource.table}.create`);
    if (denied) return denied;
  }
  const parsed = parseBody(resource, body);
  if ("error" in parsed) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const placeholders = parsed.values.map((_, i) => `$${i + 1}`).join(", ");
  try {
    const row = await queryOne(
      `INSERT INTO ${resource.table} (${parsed.columns.join(", ")}) VALUES (${placeholders}) RETURNING *`,
      parsed.values,
    );
    const created = row as { id?: string } | null;
    await audit(req, `${resource.table}.create`, { target: created?.id ?? null, detail: Object.fromEntries(parsed.columns.map((c, i) => [c, parsed.values[i]])) });
    return NextResponse.json(row, { status: 201 });
  } catch (err) {
    return dbErrorResponse(err, `POST /api/admin/${resource.table}`);
  }
}
