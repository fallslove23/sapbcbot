"use client";

import { Plus, MessageSquare, Trash2, X, Bookmark, ExternalLink, Search, ChevronDown, ChevronRight, Loader2 } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { useEffect, useState, useMemo, useCallback } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

export type ChatSession = {
  id: string;
  title: string;
  updatedAt: number;
};

export type NotionTCode = {
  id: string;
  tcode: string;
  description: string;
  category?: string;
  url?: string;
};

interface SidebarProps {
  sessions: ChatSession[];
  currentSessionId: string | null;
  onSelectSession: (id: string) => void;
  onNewSession: () => void;
  onDeleteSession: (id: string) => void;
  isOpen: boolean;
  onClose: () => void;
  onReferenceTCode: (tcode: string, description: string) => void;
  onViewNotionPage: (pageId: string, title: string) => void;
}

export default function Sidebar({ 
  sessions, 
  currentSessionId, 
  onSelectSession, 
  onNewSession, 
  onDeleteSession, 
  isOpen, 
  onClose,
  onReferenceTCode,
  onViewNotionPage
}: SidebarProps) {
  const [notionTCodes, setNotionTCodes] = useState<NotionTCode[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [isSelectionMode, setIsSelectionMode] = useState(false);
  const [selectedPages, setSelectedPages] = useState<Record<string, boolean>>({});
  const [isMerging, setIsMerging] = useState(false);
  const [isPreparingPrint, setIsPreparingPrint] = useState(false);
  
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  const toggleSelectionMode = () => {
    setIsSelectionMode(!isSelectionMode);
    setSelectedPages({});
  };

  const handleSelectPage = (pageId: string) => {
    setSelectedPages(prev => ({
      ...prev,
      [pageId]: !prev[pageId]
    }));
  };

  const selectedCount = Object.values(selectedPages).filter(Boolean).length;
  const selectedPageIds = Object.keys(selectedPages).filter(id => selectedPages[id]);

  const handleMergeSelected = async () => {
    if (selectedPageIds.length === 0) return;
    const title = prompt("새로운 병합 가이드북의 제목을 입력하세요:", "SAP BC 통합 운영 매뉴얼");
    if (!title) return;

    setIsMerging(true);
    try {
      const res = await fetch("/api/notion/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          pageIds: selectedPageIds,
          category: "시스템 설정"
        })
      });

      if (res.ok) {
        const data = await res.json();
        alert(`가이드북이 성공적으로 병합되었습니다!\n노션 주소: ${data.url}`);
        fetchNotionData(debouncedQuery, null, false);
        setIsSelectionMode(false);
        setSelectedPages({});
      } else {
        alert("병합 중 오류가 발생했습니다.");
      }
    } catch (error) {
      console.error("Merge error:", error);
      alert("병합 실패: 네트워크 오류");
    } finally {
      setIsMerging(false);
    }
  };

  const handlePrintSelected = async () => {
    if (selectedPageIds.length === 0) return;
    setIsPreparingPrint(true);
    try {
      const compiledGuides = [];
      for (const pageId of selectedPageIds) {
        const item = notionTCodes.find(n => n.id === pageId);
        const tcode = item?.tcode || "T-Code";
        const desc = item?.description || "";
        
        const res = await fetch(`/api/notion/page?pageId=${pageId}`);
        let blocksHtml = "<p>세부 내용 없음</p>";
        if (res.ok) {
          const data = await res.json();
          const blocks = data.blocks || [];
          if (blocks.length > 0) {
            blocksHtml = blocks.map((block: any) => {
              const type = block.type;
              const typeData = block[type];
              const textContent = typeData?.rich_text?.map((r: any) => {
                let txt = r.plain_text || "";
                if (r.annotations?.bold) txt = `<strong>${txt}</strong>`;
                if (r.annotations?.italic) txt = `<em>${txt}</em>`;
                if (r.annotations?.code) txt = `<code style="background:#f3f4f6;padding:2px 4px;border-radius:4px;font-family:monospace;font-size:0.9em">${txt}</code>`;
                return txt;
              }).join("") || "";
              
              if (type === 'heading_1') return `<h1 style="font-size:1.6em;margin-top:1.5em;margin-bottom:0.5em;border-bottom:1px solid #ddd;padding-bottom:5px">${textContent}</h1>`;
              if (type === 'heading_2') return `<h2 style="font-size:1.3em;margin-top:1.2em;margin-bottom:0.4em">${textContent}</h2>`;
              if (type === 'heading_3') return `<h3 style="font-size:1.1em;margin-top:1em;margin-bottom:0.3em">${textContent}</h3>`;
              if (type === 'paragraph') return `<p style="margin: 0.5em 0;line-height:1.6">${textContent}</p>`;
              if (type === 'bulleted_list_item') return `<li style="margin: 0.3em 0 0.3em 1.5em;list-style-type:disc">${textContent}</li>`;
              if (type === 'numbered_list_item') return `<li style="margin: 0.3em 0 0.3em 1.5em;list-style-type:decimal">${textContent}</li>`;
              if (type === 'code') {
                const codeTxt = typeData?.rich_text?.map((r: any) => r.plain_text).join("") || "";
                return `<pre style="background:#f3f4f6;border:1px solid #e5e7eb;padding:12px;border-radius:6px;overflow-x:auto;font-family:monospace;font-size:0.85em;margin:10px 0"><code>${codeTxt}</code></pre>`;
              }
              if (type === 'divider') return `<hr style="border:none;border-top:1px solid #e5e7eb;margin:1.5em 0"/>`;
              return "";
            }).join("");
          }
        }
        
        compiledGuides.push({
          tcode,
          description: desc,
          contentHtml: blocksHtml
        });
      }

      const printWindow = window.open("", "_blank");
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>SAP BC 가이드북 병합 인쇄</title>
              <style>
                body {
                  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
                  color: #1f2937;
                  line-height: 1.6;
                  padding: 40px;
                  max-width: 800px;
                  margin: 0 auto;
                }
                .guide-header {
                  text-align: center;
                  margin-bottom: 50px;
                  border-bottom: 3px double #3b82f6;
                  padding-bottom: 20px;
                }
                .guide-item {
                  margin-bottom: 60px;
                  page-break-inside: avoid;
                }
                .tcode-title {
                  color: #1e3a8a;
                  font-size: 2.2em;
                  margin-bottom: 5px;
                  display: flex;
                  justify-content: space-between;
                  align-items: center;
                }
                .tcode-desc {
                  font-style: italic;
                  color: #4b5563;
                  font-size: 1.1em;
                  margin-bottom: 20px;
                  background: #f9fafb;
                  padding: 10px 15px;
                  border-left: 4px solid #3b82f6;
                }
                @media print {
                  body { padding: 0; }
                  .no-print { display: none; }
                }
              </style>
            </head>
            <body>
              <div class="no-print" style="margin-bottom: 20px; text-align: right;">
                <button onclick="window.print()" style="padding: 8px 16px; background: #3b82f6; color: white; border: none; border-radius: 4px; font-weight: bold; cursor: pointer;">PDF / 인쇄하기</button>
              </div>
              <div class="guide-header">
                <h1 style="margin:0; font-size:2.5em;">SAP Basis Component 운영 가이드북</h1>
                <p style="color:#6b7280; margin:10px 0 0 0;">생성일: ${new Date().toLocaleDateString()}</p>
              </div>
              ${compiledGuides.map(g => `
                <div class="guide-item">
                  <div class="tcode-title">${g.tcode}</div>
                  <div class="tcode-desc">${g.description}</div>
                  <div class="guide-content">${g.contentHtml}</div>
                </div>
                <hr style="border:none; border-top:2px dashed #d1d5db; margin:40px 0;" />
              `).join("")}
              <script>
                window.onload = function() {
                  setTimeout(function() { window.print(); }, 500);
                }
              </script>
            </body>
          </html>
        `);
        printWindow.document.close();
      }
    } catch (error) {
      console.error("Print compilation failed:", error);
      alert("인쇄 준비 중 오류가 발생했습니다.");
    } finally {
      setIsPreparingPrint(false);
    }
  };

  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedQuery(searchQuery);
    }, 500);
    return () => clearTimeout(handler);
  }, [searchQuery]);

  const fetchNotionData = useCallback(async (query: string, cursor?: string | null, isLoadMore = false) => {
    try {
      if (isLoadMore) setIsLoadingMore(true);
      const params = new URLSearchParams();
      if (query) params.append("q", query);
      if (cursor) params.append("cursor", cursor);
      
      const res = await fetch(`/api/notion?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        if (isLoadMore) {
          setNotionTCodes(prev => {
            const newItems = (data.items || []).filter((ni: NotionTCode) => !prev.some(pi => pi.id === ni.id));
            return [...prev, ...newItems];
          });
        } else {
          setNotionTCodes(data.items || []);
          // Expand categories only when user explicitly searched. Otherwise, keep them collapsed.
          const newExpanded: Record<string, boolean> = {};
          if (query) {
            (data.items || []).forEach((item: NotionTCode) => {
              newExpanded[item.category || "분류 없음"] = true;
            });
          }
          setExpandedCategories(newExpanded);
        }
        setNextCursor(data.nextCursor);
        setHasMore(data.hasMore);
      }
    } catch (e) {
      console.error("Failed to fetch Notion TCodes", e);
    } finally {
      setIsLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    fetchNotionData(debouncedQuery, null, false);
  }, [debouncedQuery, fetchNotionData]);

  const groupedTCodes = useMemo(() => {
    const groups: Record<string, NotionTCode[]> = {};
    notionTCodes.forEach(item => {
      const cat = item.category || "분류 없음";
      if (!groups[cat]) groups[cat] = [];
      groups[cat].push(item);
    });
    return groups;
  }, [notionTCodes]);

  const categoryStats = useMemo(() => {
    const stats: Record<string, number> = {};
    notionTCodes.forEach(item => {
      const cat = item.category || "분류 없음";
      stats[cat] = (stats[cat] || 0) + 1;
    });
    return Object.entries(stats).map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);
  }, [notionTCodes]);

  const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#6b7280'];

  const SidebarContent = (
    <>
      <div className="p-4 flex items-center justify-between md:block shrink-0">
        <button
          onClick={onNewSession}
          id="new-session-btn"
          className="flex-1 md:w-full flex items-center justify-center gap-2 px-4 py-3 bg-gradient-to-r from-blue-500/10 to-indigo-500/10 hover:from-blue-500/20 hover:to-indigo-500/20 text-blue-400 rounded-full transition-all duration-200 border border-blue-500/20 shadow-[0_4px_12px_rgba(59,130,246,0.05)] active:scale-[0.98] hover:border-blue-500/40 cursor-pointer"
        >
          <Plus size={18} />
          <span className="font-medium">새로운 대화</span>
        </button>
        <button className="md:hidden ml-4 p-2 text-gray-400 hover:text-white transition-colors cursor-pointer active:scale-95" onClick={onClose}>
          <X size={24} />
        </button>
      </div>
      
      <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col">
        <div className="px-2 space-y-1 pb-4">
          <div className="px-3 py-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">
            최근 대화
          </div>
          {sessions.map((session) => (
            <motion.div
              key={session.id}
              initial={{ opacity: 0, x: -10 }}
              animate={{ opacity: 1, x: 0 }}
              className={`group flex items-center justify-between p-3 rounded-lg cursor-pointer transition-all duration-200 active:scale-[0.99] ${
                currentSessionId === session.id
                  ? "bg-[#1e1e24] text-white border-l-2 border-blue-500 pl-2.5"
                  : "text-gray-400 hover:bg-white/5 hover:text-white"
              }`}
              onClick={() => onSelectSession(session.id)}
            >
              <div className="flex items-center gap-3 overflow-hidden">
                <MessageSquare size={16} className="shrink-0" />
                <span className="truncate text-sm font-medium">{session.title}</span>
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSession(session.id);
                }}
                className="opacity-100 md:opacity-0 md:group-hover:opacity-100 p-1 hover:text-red-400 transition-all shrink-0"
              >
                <Trash2 size={14} />
              </button>
            </motion.div>
          ))}
          {sessions.length === 0 && (
            <div className="p-4 text-center text-gray-500 text-sm mt-2">
              이전 대화가 없습니다.
            </div>
          )}
        </div>

        <div className="px-2 space-y-1 pb-4 mt-2 border-t border-white/5 pt-4">
          <div className="px-3 py-2 flex items-center justify-between text-xs font-semibold text-blue-400/80 uppercase tracking-wider">
            <div className="flex items-center gap-2">
              <Bookmark size={14} />
              사내 T-Code 사전
            </div>
            <button
              id="selection-mode-toggle"
              onClick={toggleSelectionMode}
              className={`px-3 py-1 rounded-full text-[10px] border transition-all duration-200 cursor-pointer active:scale-95 ${
                isSelectionMode 
                  ? "bg-blue-500/15 text-blue-300 border-blue-500/40 shadow-[0_0_8px_rgba(59,130,246,0.15)]" 
                  : "bg-white/5 text-gray-400 border-white/10 hover:text-white hover:bg-white/10 hover:border-white/20"
              }`}
            >
              {isSelectionMode ? "선택 취소" : "가이드 병합"}
            </button>
          </div>
          
          <div className="px-1 mb-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500" />
              <input
                type="text"
                id="dictionary-search-input"
                placeholder="검색..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-black/40 border border-white/10 rounded-lg pl-9 pr-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-blue-500/50 transition-colors"
              />
            </div>
          </div>

          {/* Dashboard Chart */}
          {categoryStats.length > 0 && (
            <div className="px-1 mb-4">
              <div className="bg-black/20 border border-white/5 rounded-lg p-2 relative h-32 flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={categoryStats}
                      cx="50%"
                      cy="50%"
                      innerRadius={30}
                      outerRadius={45}
                      paddingAngle={2}
                      dataKey="value"
                      stroke="none"
                    >
                      {categoryStats.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                      ))}
                    </Pie>
                    <Tooltip 
                      contentStyle={{ backgroundColor: '#1e1e24', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', fontSize: '12px' }}
                      itemStyle={{ color: '#e5e7eb' }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>
            </div>
          )}

          {/* Grouped Accordion UI */}
          <div className="space-y-2 mt-2">
            {Object.entries(groupedTCodes).map(([category, items]) => {
              const isExpanded = expandedCategories[category];
              return (
                <div key={category} className="flex flex-col">
                  <button
                    onClick={() => setExpandedCategories(prev => ({ ...prev, [category]: !isExpanded }))}
                    className="flex items-center gap-2 px-2 py-1.5 text-xs font-semibold text-gray-300 hover:text-white transition-colors text-left"
                  >
                    {isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                    {category} <span className="text-gray-500 font-normal">({items.length})</span>
                  </button>
                  <AnimatePresence>
                    {isExpanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        className="overflow-hidden"
                      >
                        <div className="pl-2 space-y-1 mt-1 border-l border-white/5 ml-3">
                           {items.map((item) => (
                            <div
                              key={item.id}
                              onClick={() => {
                                if (isSelectionMode) {
                                  handleSelectPage(item.id);
                                }
                              }}
                              className={`group flex flex-col p-2.5 rounded-lg transition-all duration-200 text-gray-400 bg-black/20 border cursor-pointer active:scale-[0.99] ${
                                isSelectionMode && selectedPages[item.id]
                                  ? "border-blue-500/50 bg-blue-500/5 shadow-[0_0_12px_rgba(59,130,246,0.15)]"
                                  : "border-white/5 hover:border-blue-500/30 hover:bg-white/[0.02]"
                              }`}
                            >
                              <div className="flex items-center gap-2 justify-between">
                                <div className="flex items-center gap-2 overflow-hidden">
                                  {isSelectionMode && (
                                    <input
                                      type="checkbox"
                                      checked={selectedPages[item.id] || false}
                                      onChange={() => {}} // Handled by outer card div onClick
                                      className="rounded border-white/10 bg-black/40 text-blue-500 focus:ring-0 focus:ring-offset-0 pointer-events-none shrink-0 transition-transform active:scale-90"
                                    />
                                  )}
                                  <span className="font-bold text-blue-400 text-sm truncate group-hover:text-blue-300 transition-colors">{item.tcode}</span>
                                </div>
                                <span className="text-[9px] bg-white/5 text-gray-500 px-1 py-0.5 rounded border border-white/5 shrink-0 group-hover:bg-white/10 transition-colors">
                                  {item.category || "기타"}
                                </span>
                              </div>
                              <span className="text-xs text-gray-500 line-clamp-2 mt-1 leading-relaxed group-hover:text-gray-400 transition-colors">
                                {item.description}
                              </span>
                              
                              {!isSelectionMode && (
                                <div className="flex items-center gap-2 mt-2 pt-2 border-t border-white/5 opacity-0 group-hover:opacity-100 transition-all duration-200">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onReferenceTCode(item.tcode, item.description);
                                    }}
                                    className="flex-1 flex items-center justify-center gap-1 py-1 rounded-full bg-blue-500/10 hover:bg-blue-500/20 text-[10px] font-medium text-blue-400 transition-all duration-200 cursor-pointer active:scale-95 border border-blue-500/10"
                                    title="대화창에 T-Code 정보 주입"
                                  >
                                    <MessageSquare size={10} className="shrink-0" />
                                    참조 주입
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onViewNotionPage(item.id, item.tcode);
                                    }}
                                    className="flex-1 flex items-center justify-center gap-1 py-1 rounded-full bg-purple-500/10 hover:bg-purple-500/20 text-[10px] font-medium text-purple-400 transition-all duration-200 cursor-pointer active:scale-95 border border-purple-500/10"
                                    title="앱 내에서 가이드 바로 보기"
                                  >
                                    가이드 보기
                                  </button>
                                  {item.url && (
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      onClick={(e) => e.stopPropagation()}
                                      className="flex items-center justify-center p-1 rounded-full hover:bg-white/5 text-gray-500 hover:text-white transition-all duration-200 cursor-pointer active:scale-90"
                                      title="노션 링크 열기"
                                    >
                                      <ExternalLink size={12} />
                                    </a>
                                  )}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>

          {notionTCodes.length === 0 && !isLoadingMore && (
            <div className="mx-3 my-4 p-6 text-center border border-dashed border-white/5 rounded-xl bg-white/[0.01] flex flex-col items-center justify-center gap-2">
              <Bookmark size={20} className="text-gray-600 animate-pulse" />
              <p className="text-xs text-gray-400 font-medium">검색된 T-Code 가이드가 없습니다.</p>
              <p className="text-[10px] text-gray-500">다른 키워드를 입력해 보세요.</p>
            </div>
          )}

          {/* Load More Button */}
          {hasMore && (
            <div className="flex justify-center p-2 mt-2">
              <button
                onClick={() => fetchNotionData(debouncedQuery, nextCursor, true)}
                disabled={isLoadingMore}
                className="text-xs text-gray-400 hover:text-white flex items-center gap-1 bg-white/5 hover:bg-white/10 px-3 py-1.5 rounded-full transition-all duration-200 border border-white/10 cursor-pointer active:scale-95"
              >
                {isLoadingMore ? <Loader2 size={12} className="animate-spin" /> : <ChevronDown size={12} />}
                {isLoadingMore ? "로딩 중..." : "더보기"}
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Bottom Merge/Print Panel */}
      {isSelectionMode && selectedCount > 0 && (
        <div className="p-4 border-t border-white/10 bg-black/70 backdrop-blur-lg shrink-0 space-y-2.5 shadow-[0_-8px_24px_rgba(0,0,0,0.5)] z-20 transition-all duration-300">
          <div className="flex justify-between items-center text-xs text-gray-400">
            <span>선택된 가이드</span>
            <span className="font-bold text-blue-400">{selectedCount}개</span>
          </div>
          <div className="flex gap-2">
            <button
              id="print-selected-btn"
              onClick={handlePrintSelected}
              disabled={isPreparingPrint || isMerging}
              className="flex-1 py-2.5 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 active:scale-[0.97]"
            >
              {isPreparingPrint ? <Loader2 size={12} className="animate-spin" /> : null}
              PDF/인쇄
            </button>
            <button
              id="merge-selected-btn"
              onClick={handleMergeSelected}
              disabled={isMerging || isPreparingPrint}
              className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer disabled:opacity-50 active:scale-[0.97] shadow-lg shadow-blue-600/15"
            >
              {isMerging ? <Loader2 size={12} className="animate-spin" /> : null}
              노션 병합
            </button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <div className="w-64 h-full bg-[#050505] border-r border-white/5 flex-col hidden md:flex">
        {SidebarContent}
      </div>

      {/* Mobile Sidebar */}
      <AnimatePresence>
        {isOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onClose}
              className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden"
            />
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", bounce: 0, duration: 0.3 }}
              className="fixed inset-y-0 left-0 w-72 bg-[#0a0a0c] border-r border-white/10 z-50 flex flex-col md:hidden shadow-2xl"
            >
              {SidebarContent}
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}
