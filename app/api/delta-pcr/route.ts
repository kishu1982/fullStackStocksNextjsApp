import { NextRequest, NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const p = req.nextUrl.searchParams;

  const asset = p.get("asset");
  const expiry = p.get("expiry") || "ALL"; // never mix expiries
  const days = Math.min(Math.max(Number(p.get("days") || 3), 1), 7);
  const bucketSec = Math.min(Math.max(Number(p.get("bucket") || 60), 10), 3600);

  if (!asset) {
    return NextResponse.json({ success: false, data: [] }, { status: 400 });
  }

  try {
    const repo = await getDeltaPcrSnapshotRepository();

    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const bucketMs = bucketSec * 1000;

    // Uses the { underlying, expiry, timestamp } index.
    // Keeps the LAST snapshot of each time bucket (and its real timestamp).
    const rows = await repo
      .aggregate([
        { $match: { underlying: asset, expiry, timestamp: { $gte: since } } },
        { $sort: { timestamp: 1 } },
        {
          $group: {
            _id: { $floor: { $divide: [{ $toLong: "$timestamp" }, bucketMs] } },
            timestamp: { $last: "$timestamp" },
            pcr: { $last: "$pcr" },
            totalCallOI: { $last: "$totalCallOI" },
            totalPutOI: { $last: "$totalPutOI" },
            spotPrice: { $last: "$spotPrice" },
          },
        },
        { $sort: { timestamp: 1 } },
      ])
      .toArray();

    const data = rows.map((r: any) => ({
      id: `${asset}-${expiry}-${r._id}`,
      symbol: asset,
      expiry,
      timestamp: r.timestamp,
      pcr: r.pcr,
      totalCallOI: r.totalCallOI,
      totalPutOI: r.totalPutOI,
      maxPainStrike: 0,
      futuresLTP: r.spotPrice,
    }));

    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error("DELTA PCR API FAILED:", error);
    return NextResponse.json(
      {
        success: false,
        data: [],
        message: error instanceof Error ? error.message : "Unknown API error",
      },
      { status: 500 },
    );
  }
}
