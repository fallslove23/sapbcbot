import { NextResponse } from "next/server";
import { addMergedNotionPage } from "@/lib/notion";

export async function POST(req: Request) {
  try {
    const { title, pageIds, category } = await req.json();

    if (!title || !pageIds || !Array.isArray(pageIds) || pageIds.length === 0) {
      return NextResponse.json(
        { error: "title and non-empty pageIds array are required" },
        { status: 400 }
      );
    }

    const mergedPageUrl = await addMergedNotionPage(title, pageIds, category);
    
    if (mergedPageUrl) {
      return NextResponse.json({ success: true, url: mergedPageUrl });
    } else {
      return NextResponse.json(
        { error: "Failed to create merged page in Notion" },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error("API /api/notion/merge POST failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
