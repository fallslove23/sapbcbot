import { NextResponse } from "next/server";
import { addSAPKnowledge } from "@/lib/notion";

// GET: Fetch saved T-Codes from Notion with pagination and search
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q') || undefined;
  const cursor = searchParams.get('cursor') || undefined;

  const { getSAPKnowledgePaginated } = await import('@/lib/notion');
  const data = await getSAPKnowledgePaginated(q, cursor);
  
  return NextResponse.json(data);
}

// POST: Manually save a message to Notion
export async function POST(req: Request) {
  try {
    console.log("POST /api/notion hit!");
    const { content } = await req.json();
    if (!content) {
      console.log("No content provided");
      return NextResponse.json({ error: "Content is required" }, { status: 400 });
    }

    console.log("Extracting T-Code and Blocks from content...");
    const { generateText } = await import("ai");
    const { google } = await import("@ai-sdk/google");

    const extraction = await generateText({
      model: google("gemini-2.5-flash"),
      system: `You are a helpful assistant. The user wants to save this message to a knowledge base. Extract the following into a valid JSON object:
- 'tcode': A brief keyword or T-Code (max 20 chars, e.g. SU10).
- 'description': A concise summary.
- 'category': Choose the most fitting one from ["정보확인", "오류 해결", "시스템 설정", "권한 관리", "기타"].
- 'blocks': An array of objects for the Notion page body. Format the text nicely into sections. Each object must have:
    - 'type': one of "heading", "paragraph", "bullet", or "code".
    - 'text': the actual content.
Return ONLY valid JSON with keys: tcode, description, category, blocks.`,
      prompt: content,
    });

    console.log("Extraction raw output:", extraction.text);
    const jsonStr = extraction.text.replace(/```json/g, "").replace(/```/g, "").trim();
    const data = JSON.parse(jsonStr);
    if (data.tcode && data.description) {
      // Check for duplicates
      const { getSAPKnowledge } = await import("@/lib/notion");
      const allKnowledge = await getSAPKnowledge();
      const existing = allKnowledge.find((item: any) => 
        item.tcode.toLowerCase() === data.tcode.toLowerCase() || 
        (item.description.includes(data.description) && data.description.length > 5)
      );

      if (existing && existing.url) {
        console.log("Duplicate found, returning existing URL:", existing.tcode);
        return NextResponse.json({ success: true, tcode: existing.tcode, url: existing.url, duplicate: true });
      }

      const pageUrl = await addSAPKnowledge(data.tcode, data.description, "", data.category, data.blocks);
      if (pageUrl) {
        console.log("Successfully saved to Notion");
        return NextResponse.json({ success: true, tcode: data.tcode, url: pageUrl });
      } else {
        console.log("addSAPKnowledge returned null");
      }
    } else {
      console.log("Missing tcode or description in parsed data");
    }
    
    return NextResponse.json({ error: "Failed to save to Notion" }, { status: 500 });
  } catch (error) {
    console.error("Manual save failed:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
