import { NextRequest, NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;

  const asset = p.get("asset");
  const expiry = p.get("expiry"); // No default ALL

  const limit = Math.min(Number(p.get("limit") || 9000), 20000);

  if (!asset) {
    return NextResponse.json({ success: false, data: [] }, { status: 400 });
  }

  const repo = await getDeltaPcrSnapshotRepository();

  // If expiry is supplied, fetch only that expiry.
  // If expiry is omitted, fetch ALL expiry records.
  const where: any = {
    underlying: asset,
  };

  if (expiry) {
    where.expiry = expiry;
  }

  const rows = await repo.find({
    where,
    order: { timestamp: "DESC" },
    take: limit,
  });

  const data = rows.reverse().map((r) => ({
    id: String(r.id),
    symbol: r.underlying,
    expiry: r.expiry,
    timestamp: r.timestamp,
    pcr: r.pcr,
    totalCallOI: r.totalCallOI,
    totalPutOI: r.totalPutOI,
    maxPainStrike: 0,
    futuresLTP: r.spotPrice,
  }));

  return NextResponse.json({
    success: true,
    data,
  });
}
