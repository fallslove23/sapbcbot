"use client";

import { useEffect, useState, useRef } from "react";
import { X, Loader2, Copy, Check, FileText } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";

interface NotionPageDrawerProps {
  pageId: string | null;
  title: string;
  isOpen: boolean;
  onClose: () => void;
}

function renderRichText(richText: any[]) {
  if (!richText || richText.length === 0) return null;
  return richText.map((textObj: any, index: number) => {
    let element: React.ReactNode = textObj.text?.content || "";
    const annotations = textObj.annotations;
    if (annotations) {
      if (annotations.bold) element = <strong key={index}>{element}</strong>;
      if (annotations.italic) element = <em key={index}>{element}</em>;
      if (annotations.strikethrough) element = <span key={index} className="line-through">{element}</span>;
      if (annotations.underline) element = <span key={index} className="underline">{element}</span>;
      if (annotations.code) element = <code key={index} className="bg-white/10 px-1 py-0.5 rounded text-[11px] text-blue-400 font-mono">{element}</code>;
    }
    return <span key={index}>{element}</span>;
  });
}

const CodeBlock = ({ block }: any) => {
  const [copied, setCopied] = useState(false);
  const codeText = block.code?.rich_text?.map((r: any) => r.plain_text).join("") || "";
  
  const handleCopy = () => {
    navigator.clipboard.writeText(codeText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="relative group my-3">
      <div className="absolute right-2 top-2 opacity-0 group-hover:opacity-100 transition-opacity">
        <button
          onClick={handleCopy}
          className="px-2.5 py-1 bg-white/10 hover:bg-white/20 rounded-full text-gray-300 text-xs flex items-center gap-1 transition-all duration-150 cursor-pointer active:scale-95 border border-white/5"
        >
          {copied ? <Check size={10} className="text-green-400" /> : <Copy size={10} />}
          {copied ? "복사됨" : "복사"}
        </button>
      </div>
      <pre className="bg-black/40 border border-white/10 p-3 rounded-lg overflow-x-auto text-xs font-mono text-gray-300">
        <code>{codeText}</code>
      </pre>
    </div>
  );
};

export default function NotionPageDrawer({ pageId, title, isOpen, onClose }: NotionPageDrawerProps) {
  const [blocks, setBlocks] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const drawerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen || !pageId) return;

    const fetchBlocks = async () => {
      setIsLoading(true);
      try {
        const res = await fetch(`/api/notion/page?pageId=${pageId}`);
        if (res.ok) {
          const data = await res.json();
          setBlocks(data.blocks || []);
        } else {
          console.error("Failed to fetch blocks");
        }
      } catch (error) {
        console.error("Error fetching Notion page blocks:", error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchBlocks();
  }, [isOpen, pageId]);

  // Handle click outside to close
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (drawerRef.current && !drawerRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    if (isOpen) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isOpen, onClose]);

  const renderBlock = (block: any) => {
    switch (block.type) {
      case "heading_1":
        return (
          <h1 key={block.id} className="text-xl font-bold mt-5 mb-2 text-white flex items-center gap-2 border-b border-white/10 pb-2">
            {renderRichText(block.heading_1?.rich_text)}
          </h1>
        );
      case "heading_2":
        return (
          <h2 key={block.id} className="text-lg font-semibold mt-4 mb-2 text-white flex items-center gap-2">
            {renderRichText(block.heading_2?.rich_text)}
          </h2>
        );
      case "heading_3":
        return (
          <h3 key={block.id} className="text-base font-medium mt-3 mb-1 text-gray-200">
            {renderRichText(block.heading_3?.rich_text)}
          </h3>
        );
      case "paragraph":
        const textContent = block.paragraph?.rich_text;
        // Handle empty line
        if (!textContent || textContent.length === 0) return <div key={block.id} className="h-2" />;
        return (
          <p key={block.id} className="my-2 text-gray-300 text-sm leading-relaxed whitespace-pre-wrap">
            {renderRichText(textContent)}
          </p>
        );
      case "bulleted_list_item":
        return (
          <ul key={block.id} className="list-disc pl-5 my-1 text-gray-300 text-sm">
            <li>{renderRichText(block.bulleted_list_item?.rich_text)}</li>
          </ul>
        );
      case "numbered_list_item":
        return (
          <ol key={block.id} className="list-decimal pl-5 my-1 text-gray-300 text-sm">
            <li>{renderRichText(block.numbered_list_item?.rich_text)}</li>
          </ol>
        );
      case "code":
        return <CodeBlock key={block.id} block={block} />;
      case "to_do":
        return (
          <div key={block.id} className="flex items-center gap-2 my-1 text-sm text-gray-300">
            <input
              type="checkbox"
              checked={block.to_do?.checked || false}
              readOnly
              className="rounded border-white/10 bg-black/40 text-blue-500 focus:ring-0 focus:ring-offset-0 pointer-events-none"
            />
            <span className={block.to_do?.checked ? "line-through text-gray-500" : ""}>
              {renderRichText(block.to_do?.rich_text)}
            </span>
          </div>
        );
      default:
        // Render fallback text representation if available
        const typeData = block[block.type];
        if (typeData && typeData.rich_text) {
          return (
            <p key={block.id} className="my-1 text-xs text-gray-400 italic">
              {renderRichText(typeData.rich_text)}
            </p>
          );
        }
        return null;
    }
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          {/* Backdrop Blur Overlay */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 bg-black/50 backdrop-blur-xs z-40 md:z-50"
          />

          {/* Drawer Body */}
          <motion.div
            ref={drawerRef}
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 240 }}
            className="fixed right-0 top-0 bottom-0 w-[460px] max-w-full bg-[#0a0a0c]/95 backdrop-blur-md border-l border-white/10 z-50 md:z-[60] flex flex-col shadow-2xl"
          >
            {/* Header */}
            <div className="p-4 md:p-6 border-b border-white/5 flex items-center justify-between bg-black/40 shrink-0 shadow-sm">
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="w-8 h-8 rounded-lg bg-blue-500/10 flex items-center justify-center text-blue-400 border border-blue-500/20 shrink-0 shadow-inner">
                  <FileText size={18} />
                </div>
                <div className="overflow-hidden">
                  <span className="text-[9px] text-blue-400 font-bold uppercase tracking-wider">사내 BC 가이드</span>
                  <h2 className="text-base font-bold text-white truncate" title={title}>{title}</h2>
                </div>
              </div>
              <button
                onClick={onClose}
                className="p-1.5 hover:bg-white/5 rounded-full text-gray-400 hover:text-white transition-all duration-200 cursor-pointer active:scale-90"
              >
                <X size={20} />
              </button>
            </div>

            {/* Content Body */}
            <div className="flex-1 overflow-y-auto p-6 custom-scrollbar">
              {isLoading ? (
                <div className="h-full w-full flex flex-col items-center justify-center text-gray-500 gap-3">
                  <Loader2 className="animate-spin text-blue-500" size={28} />
                  <span className="text-sm">가이드 내용을 불러오는 중...</span>
                </div>
              ) : blocks.length > 0 ? (
                <div className="space-y-1.5">
                  {blocks.map(block => renderBlock(block))}
                </div>
              ) : (
                <div className="h-full w-full flex flex-col items-center justify-center text-gray-500 text-center py-12">
                  <p className="text-sm">본 문서의 상세 가이드가 비어 있거나 불러올 수 없습니다.</p>
                  <p className="text-xs text-gray-600 mt-1">노션 페이지에서 상세 단계를 확인해 주세요.</p>
                </div>
              )}
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
