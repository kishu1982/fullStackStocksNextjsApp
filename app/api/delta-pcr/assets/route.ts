import { NextResponse } from "next/server";
import { getDeltaPcrSnapshotRepository } from "@/lib/db/data-source";

export const dynamic = "force-dynamic";

export async function GET() {
  console.log("========== DELTA PCR ASSETS API START ==========");

  try {
    console.log("1. Connecting to Delta PCR repository...");

    const repo = await getDeltaPcrSnapshotRepository();

    console.log("2. Repository connected.");

    const data = (await repo.distinct("underlying", {})) as string[];

    console.log("3. Assets fetched:", data);

    return NextResponse.json({
      success: true,
      data: data.sort(),
    });
  } catch (error) {
    console.error("DELTA PCR ASSETS API FAILED:", error);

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
