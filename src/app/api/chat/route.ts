import { google } from "@ai-sdk/google";
import { streamText } from "ai";

import { getSAPKnowledge, searchSAPKnowledge, addSAPKnowledge } from "@/lib/notion";

// Allow streaming responses up to 30 seconds
export const maxDuration = 30;

export async function POST(req: Request) {
  const { messages, isAnalyzerMode } = await req.json();

  // Get the last user message
  const lastMessage = messages[messages.length - 1];
  const query = lastMessage.content;

  // 1. Intent Detection for Auto-Saving to Notion
  const saveKeywords = ["기억해", "저장해", "추가해", "학습해", "노션에"];
  const shouldCheckSave = !isAnalyzerMode && saveKeywords.some(kw => query.includes(kw));

  if (shouldCheckSave) {
    try {
      const { generateText } = await import("ai");
      const extraction = await generateText({
        model: google("gemini-2.5-flash"),
        system: `You are a helpful assistant. The user wants to save some knowledge. Extract the following into a valid JSON object:
- 'tcode': A brief title or keyword.
- 'description': What it is.
- 'category': Choose the most fitting one from ["정보확인", "오류 해결", "시스템 설정", "권한 관리", "기타"].
- 'blocks': An array of objects for the Notion page body. Format the text nicely into sections. Each object must have:
    - 'type': one of "heading", "paragraph", "bullet", or "code".
    - 'text': the actual content.
Return ONLY valid JSON with keys: tcode, description, category, blocks.`,
        prompt: query,
      });

      const jsonStr = extraction.text.replace(/```json/g, "").replace(/```/g, "").trim();
      const data = JSON.parse(jsonStr);
      
      if (data.tcode && data.description) {
        const allKnowledge = await getSAPKnowledge();
        const existing = allKnowledge.find((item: any) => 
          item.tcode.toLowerCase() === data.tcode.toLowerCase() || 
          (item.description.includes(data.description) && data.description.length > 5)
        );

        if (!existing) {
          await addSAPKnowledge(data.tcode, data.description, "", data.category, data.blocks);
        } else {
          console.log("Auto-save (intent) skipped duplicate:", data.tcode);
        }
      }
    } catch (e) {
      console.error("Auto-save extraction failed:", e);
    }
  }

  // 2. Search Notion for Context
  const notionContext = !isAnalyzerMode ? await searchSAPKnowledge(query) : null;

  // 3. Token Optimization (Limit context window)
  const recentMessages = messages.slice(-10);

  let systemPrompt = `You are an expert SAP Basis Component (BC) assistant. You help the user with T-Codes, system administration, troubleshooting dumps (like ST22), SU53/ST01 authorization errors, and general SAP BC tasks. Answer in Korean. Be concise, accurate, and professional.

If the user reports an authorization error or provides SU53 text, perform a meticulous "Authorization Analysis" and respond using this format:

# 🛡️ SU53 권한 분석 및 조치 가이드

- **누락된 권한 오브젝트 (Authorization Object)**: [Object Name, e.g. S_TCODE]
- **누락된 필드 & 값 (Field & Value)**: [Field Name] = [Value]
- **PFCG 반영 조치 방법**:
  1. T-Code \`PFCG\` 실행 후 가이드에 맞는 Role 이름 입력
  2. Role 수정 모드 진입 후 [Authorizations] 탭 선택
  3. [Change Authorization Data]를 통해 누락된 오브젝트(예: [Object Name]) 추가 및 값([Value]) 반영
  4. 사용자 탭에서 사용자 비교(User Comparison) 수행 후 프로파일 재생성(Generate)
- **보안 영향도 및 주의 사항**: (Security implications of granting this authority)

Keep the layout extremely clean, readable, and structured.`;

  if (isAnalyzerMode) {
    systemPrompt = `You are a specialized SAP Dump & Log Analyzer. 
The user will provide a raw ST22 ABAP Dump or SM21 System Log text. 
Analyze it meticulously and respond with a structured 'Error Analysis Report' in Korean.
Use the following format strictly with Markdown headings:

# [에러 코드/키워드] 발생 원인 분석

## 🚨 발생 원인
(What caused the error? Explain clearly and concisely)

## ⚠️ 영향도
(What is the impact on the system or business process?)

## 🛠️ 즉각 조치 사항 (해결책)
(Step-by-step instructions on how to fix this, including relevant T-Codes or parameters to change. Use code blocks if necessary)

Be highly professional, accurate, and direct. Focus entirely on troubleshooting the provided log.`;
  }

  if (notionContext && !isAnalyzerMode) {
    systemPrompt += `\n\n[사용자의 사내 가이드(Notion) 검색 결과]\n다음은 사용자의 노션 가이드에서 검색된 내용입니다. 이 내용을 최우선으로 참고하여 답변을 작성하세요:\n${notionContext}`;
  }

  try {
    const result = await streamText({
      model: google("gemini-2.5-flash"), // using gemini-2.5-flash which is fast and supports free tier well
      system: systemPrompt,
      messages: recentMessages,
      onFinish: async ({ text }) => {
        // Auto-Harvesting: Detect T-Codes in the assistant's response
        const tcodeRegex = /\b[A-Z]{2,4}\d{1,2}\b/g;
        const matches = text.match(tcodeRegex);
        
        if (matches && matches.length > 0) {
          try {
            // Background extraction and saving
            const { generateText } = await import("ai");
            const extraction = await generateText({
              model: google("gemini-2.5-flash"),
              system: `You are a data extractor. The user provides a text containing SAP T-Codes. Extract the primary T-Code and a brief description. Also extract the following into a valid JSON object:
- 'tcode': A brief keyword or T-Code (max 20 chars).
- 'description': A concise summary.
- 'category': Choose the most fitting one from ["정보확인", "오류 해결", "시스템 설정", "권한 관리", "기타"].
- 'blocks': An array of objects for the Notion page body. Format the text nicely into sections. Each object must have:
    - 'type': one of "heading", "paragraph", "bullet", or "code".
    - 'text': the actual content.
Return ONLY valid JSON with keys: tcode, description, category, blocks.`,
              prompt: text,
            });
            const jsonStr = extraction.text.replace(/```json/g, "").replace(/```/g, "").trim();
            const data = JSON.parse(jsonStr);
            if (data.tcode && data.description) {
              const allKnowledge = await getSAPKnowledge();
              const existing = allKnowledge.find((item: any) => 
                item.tcode.toLowerCase() === data.tcode.toLowerCase() || 
                (item.description.includes(data.description) && data.description.length > 5)
              );

              if (!existing) {
                await addSAPKnowledge(data.tcode, data.description, "", data.category, data.blocks);
              } else {
                console.log("Auto-save (harvest) skipped duplicate:", data.tcode);
              }
            }
          } catch (e) {
            console.error("Auto-harvesting failed:", e);
          }
        }
      }
    });

    return result.toTextStreamResponse();
  } catch (error: any) {
    console.error("Gemini API Error:", error);
    if (error?.message?.includes("429") || error?.status === 429 || error?.message?.toLowerCase().includes("quota") || error?.message?.toLowerCase().includes("exhausted")) {
      return new Response("현재 구글 API 무료 호출 한도(분당 15회)에 도달했습니다. 1분 뒤에 다시 시도해주세요.", { status: 200 });
    }
    return new Response("오류가 발생했습니다. 잠시 후 다시 시도해주세요.", { status: 200 });
  }
}
