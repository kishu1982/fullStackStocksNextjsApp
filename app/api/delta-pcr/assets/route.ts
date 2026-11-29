import { NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const repo = await getDeltaPcrSnapshotRepository();

    const data = ((await repo.distinct("underlying", {})) as string[]).sort();

    return NextResponse.json({
      success: true,
      data,
    });
  } catch (error) {
    console.error("Delta PCR assets API error:", error);

    return NextResponse.json(
      {
        success: false,
        data: [],
        message: "Failed to fetch assets",
      },
      { status: 500 },
    );
  }
}
