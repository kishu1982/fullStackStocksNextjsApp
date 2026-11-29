import { NextRequest, NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const asset = req.nextUrl.searchParams.get("asset");
  if (!asset)
    return NextResponse.json({ success: false, data: [] }, { status: 400 });

  const repo = await getDeltaPcrSnapshotRepository();
  const all = (await repo.distinct("expiry", {
    underlying: asset,
  })) as string[];
  const dated = all.filter((e) => e !== "ALL").sort();
  return NextResponse.json({ success: true, data: ["ALL", ...dated] });
}
