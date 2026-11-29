import { NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";
export const dynamic = "force-dynamic";

export async function GET() {
  const repo = await getDeltaPcrSnapshotRepository();
  const data = ((await repo.distinct("underlying", {})) as string[]).sort();
  return NextResponse.json({ success: true, data });
}
