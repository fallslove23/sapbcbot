export async function searchSAPKnowledge(query: string) {
  try {
    // Perform server-side filtered query on Notion DB
    const res = await getSAPKnowledgePaginated(query);
    if (!res || !res.items || res.items.length === 0) return null;

    // Return top 5 matches
    return res.items.slice(0, 5).map((item: { tcode: string, description: string }) => `T-Code: ${item.tcode}\n설명: ${item.description}`).join("\n---\n");
  } catch (error) {
    console.error("Error searching Notion:", error);
    return null;
  }
}

export async function addSAPKnowledge(
  tcode: string, 
  description: string, 
  procedure: string, 
  category?: string, 
  contentBlocks?: any[]
) {
  const databaseId = process.env.NOTION_DATABASE_ID;
  const apiKey = process.env.NOTION_API_KEY;

  if (!databaseId || !apiKey) {
    console.error("Missing Notion DB ID or API Key");
    return false;
  }

  try {
    // 1. Fetch the DB schema to dynamically find the title, rich_text, and select property names
    const dbRes = await fetch(`https://api.notion.com/v1/databases/${databaseId}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
      }
    });
    if (!dbRes.ok) throw new Error("Failed to fetch DB schema");
    const dbData = await dbRes.json();
    
    const titleKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'title') || '이름';
    const richTextKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'rich_text') || '비고';
    const selectKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'select');

    const properties: any = {
      [titleKey]: {
        title: [
          { text: { content: tcode } }
        ]
      },
      [richTextKey]: {
        rich_text: [
          { text: { content: description + (procedure ? `\n\n[절차]\n${procedure}` : "") } }
        ]
      }
    };

    if (selectKey && category) {
      properties[selectKey] = { select: { name: category } };
    }

    let children: any[] = [];
    if (contentBlocks && contentBlocks.length > 0) {
      children = contentBlocks.map(block => {
        if (block.type === 'heading') {
          return {
            object: 'block',
            type: 'heading_2',
            heading_2: { rich_text: [{ type: 'text', text: { content: block.text } }] }
          };
        } else if (block.type === 'bullet') {
          return {
            object: 'block',
            type: 'bulleted_list_item',
            bulleted_list_item: { rich_text: [{ type: 'text', text: { content: block.text } }] }
          };
        } else if (block.type === 'code') {
          return {
            object: 'block',
            type: 'code',
            code: { rich_text: [{ type: 'text', text: { content: block.text } }], language: 'plain text' }
          };
        } else {
          return {
            object: 'block',
            type: 'paragraph',
            paragraph: { rich_text: [{ type: 'text', text: { content: block.text } }] }
          };
        }
      });
    }

    // 2. Add the page
    const response = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28'
      },
      body: JSON.stringify({
        parent: { database_id: databaseId },
        properties,
        ...(children.length > 0 ? { children } : {})
      })
    });

    if (!response.ok) {
      console.error("Notion API Error:", await response.text());
      return null;
    }

    const newPage = await response.json();
    return newPage.url as string;
  } catch (error) {
    console.error("Error adding to Notion:", error);
    return null;
  }
}

export async function getSAPKnowledge() {
  const databaseId = process.env.NOTION_DATABASE_ID;
  const apiKey = process.env.NOTION_API_KEY;
  
  if (!databaseId || !apiKey) {
    return [];
  }

  try {
    const response = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        sorts: [
          {
            timestamp: "created_time",
            direction: "descending"
          }
        ],
        page_size: 50,
      }),
    });

    if (!response.ok) {
      console.error("Notion API Get List Error:", await response.text());
      return [];
    }

    const data = await response.json();

    if (!data.results) return [];

    return data.results.map((page: any) => {
      const props = page.properties;
      
      const titleKey = Object.keys(props).find(k => props[k].type === 'title');
      const richTextKey = Object.keys(props).find(k => props[k].type === 'rich_text');
      const selectKey = Object.keys(props).find(k => props[k].type === 'select');
      
      const tcode = titleKey ? (props[titleKey]?.title?.[0]?.plain_text || "") : "";
      const desc = richTextKey ? (props[richTextKey]?.rich_text?.[0]?.plain_text || "") : "";
      const category = selectKey ? (props[selectKey]?.select?.name || "분류 없음") : "분류 없음";
      
      return {
        id: page.id,
        tcode,
        description: desc,
        category,
        url: page.url
      };
    }).filter((item: any) => item.tcode.trim() !== "");
  } catch (error) {
    console.error("Error fetching Notion list:", error);
    return [];
  }
}

export async function getSAPKnowledgePaginated(query?: string, cursor?: string) {
  const databaseId = process.env.NOTION_DATABASE_ID;
  const apiKey = process.env.NOTION_API_KEY;
  
  if (!databaseId || !apiKey) {
    return { items: [], nextCursor: null, hasMore: false };
  }

  try {
    let filter: any = undefined;
    
    // If a query is provided, we must fetch the DB schema to know which property keys to filter on
    if (query) {
      const dbRes = await fetch(`https://api.notion.com/v1/databases/${databaseId}`, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Notion-Version': '2022-06-28',
        }
      });
      if (dbRes.ok) {
        const dbData = await dbRes.json();
        const titleKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'title');
        const richTextKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'rich_text');
        
        const orConditions = [];
        if (titleKey) {
          orConditions.push({ property: titleKey, title: { contains: query } });
        }
        if (richTextKey) {
          orConditions.push({ property: richTextKey, rich_text: { contains: query } });
        }
        
        if (orConditions.length > 0) {
          filter = { or: orConditions };
        }
      }
    }

    const response = await fetch(`https://api.notion.com/v1/databases/${databaseId}/query`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...(cursor ? { start_cursor: cursor } : {}),
        ...(filter ? { filter } : {}),
        sorts: [
          {
            timestamp: "created_time",
            direction: "descending"
          }
        ],
        page_size: 20,
      }),
    });

    if (!response.ok) {
      console.error("Notion API Get Paginated Error:", await response.text());
      return { items: [], nextCursor: null, hasMore: false };
    }

    const data = await response.json();
    if (!data.results) return { items: [], nextCursor: null, hasMore: false };

    const items = data.results.map((page: any) => {
      const props = page.properties;
      const titleKey = Object.keys(props).find(k => props[k].type === 'title');
      const richTextKey = Object.keys(props).find(k => props[k].type === 'rich_text');
      const selectKey = Object.keys(props).find(k => props[k].type === 'select');
      
      const tcode = titleKey ? (props[titleKey]?.title?.[0]?.plain_text || "") : "";
      const desc = richTextKey ? (props[richTextKey]?.rich_text?.[0]?.plain_text || "") : "";
      const category = selectKey ? (props[selectKey]?.select?.name || "분류 없음") : "분류 없음";
      
      return {
        id: page.id,
        tcode,
        description: desc,
        category,
        url: page.url
      };
    }).filter((item: { tcode: string }) => item.tcode.trim() !== "");

    return {
      items,
      nextCursor: data.next_cursor,
      hasMore: data.has_more
    };
  } catch (error) {
    console.error("Error fetching Notion paginated list:", error);
    return { items: [], nextCursor: null, hasMore: false };
  }
}

export async function getNotionPageBlocks(pageId: string) {
  const apiKey = process.env.NOTION_API_KEY;
  if (!apiKey) return [];
  try {
    const response = await fetch(`https://api.notion.com/v1/blocks/${pageId}/children?page_size=100`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
      }
    });
    if (!response.ok) {
      console.error("Failed to fetch blocks:", await response.text());
      return [];
    }
    const data = await response.json();
    return data.results || [];
  } catch (error) {
    console.error("Error fetching Notion page blocks:", error);
    return [];
  }
}

function cleanBlockForNotionInsert(block: any) {
  const type = block.type;
  if (!type) return null;
  
  const cleanBlock: any = {
    object: 'block',
    type: type,
  };
  
  if (type === 'heading_1' || type === 'heading_2' || type === 'heading_3' || 
      type === 'paragraph' || type === 'bulleted_list_item' || 
      type === 'numbered_list_item' || type === 'code' || type === 'to_do' || type === 'quote') {
    
    const typeContent = block[type];
    if (typeContent) {
      const richText = typeContent.rich_text?.map((r: any) => ({
        type: 'text',
        text: { content: r.text?.content || r.plain_text || "" },
        annotations: r.annotations,
      })) || [];
      
      cleanBlock[type] = {
        rich_text: richText,
        ...(type === 'code' ? { language: typeContent.language || 'plain text' } : {}),
        ...(type === 'to_do' ? { checked: typeContent.checked } : {}),
      };
    }
  } else if (type === 'divider') {
    cleanBlock.divider = {};
  } else {
    return {
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [{ type: 'text', text: { content: `[미지원 블록 타입: ${type}]` } }]
      }
    };
  }
  
  return cleanBlock;
}

export async function addMergedNotionPage(
  title: string,
  pageIds: string[],
  category = "시스템 설정"
) {
  const databaseId = process.env.NOTION_DATABASE_ID;
  const apiKey = process.env.NOTION_API_KEY;

  if (!databaseId || !apiKey) {
    console.error("Missing Notion DB ID or API Key");
    return null;
  }

  try {
    const dbRes = await fetch(`https://api.notion.com/v1/databases/${databaseId}`, {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Notion-Version': '2022-06-28',
      }
    });
    if (!dbRes.ok) throw new Error("Failed to fetch DB schema");
    const dbData = await dbRes.json();
    
    const titleKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'title') || '이름';
    const richTextKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'rich_text') || '비고';
    const selectKey = Object.keys(dbData.properties).find(k => dbData.properties[k].type === 'select');

    const mergedBlocks: any[] = [];

    mergedBlocks.push({
      object: 'block',
      type: 'paragraph',
      paragraph: {
        rich_text: [
          { 
            type: 'text', 
            text: { content: `이 문서는 사내 T-Code 사전에서 병합 생성된 종합 가이드북입니다. (생성일자: ${new Date().toLocaleDateString()})` },
            annotations: { italic: true }
          }
        ]
      }
    });
    mergedBlocks.push({ object: 'block', type: 'divider', divider: {} });

    for (const pageId of pageIds) {
      const pageRes = await fetch(`https://api.notion.com/v1/pages/${pageId}`, {
        headers: {
          'Authorization': `Bearer ${apiKey}`,
          'Notion-Version': '2022-06-28',
        }
      });
      let pageTitle = "알 수 없는 가이드";
      if (pageRes.ok) {
        const pageData = await pageRes.json();
        const pProps = pageData.properties;
        const pTitleKey = Object.keys(pProps).find(k => pProps[k].type === 'title');
        if (pTitleKey) {
          pageTitle = pProps[pTitleKey]?.title?.[0]?.plain_text || pageTitle;
        }
      }

      mergedBlocks.push({
        object: 'block',
        type: 'heading_2',
        heading_2: {
          rich_text: [{ type: 'text', text: { content: `📖 ${pageTitle} 가이드` } }]
        }
      });

      const pageBlocks = await getNotionPageBlocks(pageId);
      if (pageBlocks && pageBlocks.length > 0) {
        pageBlocks.forEach((block: any) => {
          const cleaned = cleanBlockForNotionInsert(block);
          if (cleaned) mergedBlocks.push(cleaned);
        });
      } else {
        mergedBlocks.push({
          object: 'block',
          type: 'paragraph',
          paragraph: {
            rich_text: [{ type: 'text', text: { content: "상세 내용 없음" } }]
          }
        });
      }

      mergedBlocks.push({ object: 'block', type: 'divider', divider: {} });
    }

    const properties: any = {
      [titleKey]: {
        title: [
          { text: { content: title } }
        ]
      },
      [richTextKey]: {
        rich_text: [
          { text: { content: `선택한 ${pageIds.length}개의 가이드가 병합된 종합 가이드북입니다.` } }
        ]
      }
    };

    if (selectKey) {
      properties[selectKey] = { select: { name: category } };
    }

    const response = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'Notion-Version': '2022-06-28'
      },
      body: JSON.stringify({
        parent: { database_id: databaseId },
        properties,
        children: mergedBlocks.slice(0, 95) // Notion API has 100 block limit per request
      })
    });

    if (!response.ok) {
      console.error("Notion API Merging Error:", await response.text());
      return null;
    }

    const newPage = await response.json();
    return newPage.url as string;
  } catch (error) {
    console.error("Error creating merged Notion page:", error);
    return null;
  }
}
