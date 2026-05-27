import { NextResponse } from "next/server";
import { getNotionPageBlocks } from "@/lib/notion";

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const pageId = searchParams.get("pageId");

    if (!pageId) {
      return NextResponse.json({ error: "pageId is required" }, { status: 400 });
    }

    const blocks = await getNotionPageBlocks(pageId);
    return NextResponse.json({ blocks });
  } catch (error) {
    console.error("API /api/notion/page GET failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
