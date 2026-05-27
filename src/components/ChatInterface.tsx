"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Loader2, Bookmark, ExternalLink, Copy, Check, Terminal, Paperclip, X } from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const MarkdownCodeBlock = ({ inline, className, children, ...props }: any) => {
  const [copied, setCopied] = useState(false);
  const match = /language-(\w+)/.exec(className || "");
  const isInline = inline || !match;

  const handleCopy = () => {
    navigator.clipboard.writeText(String(children).replace(/\n$/, ""));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (isInline) {
    return (
      <code className="bg-white/10 rounded px-1.5 py-0.5 text-sm" {...props}>
        {children}
      </code>
    );
  }

  return (
    <div className="relative group/code my-4">
      <div className="absolute right-2 top-2 opacity-0 group-hover/code:opacity-100 transition-opacity z-10">
        <button
          onClick={handleCopy}
          className="p-1.5 bg-gray-800/90 hover:bg-gray-700 rounded-md text-gray-300 transition-all duration-150 hover:text-white shadow-md active:scale-90 border border-white/5 cursor-pointer"
          title="코드 복사"
        >
          {copied ? <Check size={14} className="text-green-400" /> : <Copy size={14} />}
        </button>
      </div>
      <code className={cn(className, "block overflow-x-auto p-4 rounded-lg")} {...props}>
        {children}
      </code>
    </div>
  );
};

type Message = { id: string; role: "user" | "assistant"; content: string };

interface ChatInterfaceProps {
  sessionId: string;
  onUpdateTitle: (title: string) => void;
  injectedInput?: { text: string; timestamp: number } | null;
}

export default function ChatInterface({ sessionId, onUpdateTitle, injectedInput }: ChatInterfaceProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAnalyzerMode, setIsAnalyzerMode] = useState(false);
  const [savingMessageId, setSavingMessageId] = useState<string | null>(null);
  const [savedNotionUrls, setSavedNotionUrls] = useState<Record<string, string>>({});
  const [attachedFile, setAttachedFile] = useState<{ name: string; content: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Handle text injection from T-Code reference shortcut
  useEffect(() => {
    if (injectedInput?.text) {
      setInput(prev => prev ? `${prev}\n${injectedInput.text}` : injectedInput.text);
    }
  }, [injectedInput]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      alert("파일 크기는 2MB 이하여야 합니다.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      setAttachedFile({ name: file.name, content: text });
      setIsAnalyzerMode(true); // Auto-turn on Dump/Log analysis mode
    };
    reader.readAsText(file);
  };

  const handleSaveToNotion = async (messageId: string, content: string) => {
    if (savedNotionUrls[messageId]) return;
    setSavingMessageId(messageId);
    try {
      const res = await fetch("/api/notion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.url) {
          setSavedNotionUrls(prev => ({ ...prev, [messageId]: data.url }));
        }
      }
    } catch (error) {
      console.error("Failed to save to Notion", error);
    } finally {
      setSavingMessageId(null);
    }
  };

  useEffect(() => {
    const loadMessages = async () => {
      // 1. First, load from localStorage for responsiveness
      const saved = localStorage.getItem(`sap_bc_chat_${sessionId}`);
      let localMsgs: Message[] = [];
      if (saved) {
        try {
          localMsgs = JSON.parse(saved);
          setMessages(localMsgs);
        } catch (e) {
          console.error("Failed to parse chat messages", e);
        }
      } else {
        setMessages([]);
      }

      // 2. Fetch from Supabase in the background
      try {
        const { dbGetMessages } = await import("@/lib/supabase");
        const dbMsgs = await dbGetMessages(sessionId);
        if (dbMsgs) {
          if (JSON.stringify(dbMsgs) !== JSON.stringify(localMsgs)) {
            setMessages(dbMsgs);
            localStorage.setItem(`sap_bc_chat_${sessionId}`, JSON.stringify(dbMsgs));
          }
        }
      } catch (err) {
        console.warn("Could not load messages from Supabase:", err);
      }
    };
    loadMessages();
  }, [sessionId]);

  const saveMessages = (newMsgs: Message[]) => {
    setMessages(newMsgs);
    localStorage.setItem(`sap_bc_chat_${sessionId}`, JSON.stringify(newMsgs));
  };

  const scrollContainerRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if ((!input.trim() && !attachedFile) || isLoading) return;

    let query = input.trim();
    let displayContent = query;

    if (attachedFile) {
      const fileContext = `\n\n[첨부 파일: ${attachedFile.name}]\n\`\`\`\n${attachedFile.content}\n\`\`\``;
      query = query ? `${query}${fileContext}` : `다음 로그 파일을 분석해줘:${fileContext}`;
      displayContent = input.trim() 
        ? `${input.trim()}\n\n📎 첨부 파일: ${attachedFile.name}` 
        : `📎 첨부 파일 분석 요청: ${attachedFile.name}`;
    }

    if (messages.length === 0) {
      const titleCandidate = input.trim() || `파일 분석: ${attachedFile?.name}`;
      onUpdateTitle(titleCandidate.length > 15 ? titleCandidate.substring(0, 15) + "..." : titleCandidate);
    }

    const userMessage: Message = { id: Date.now().toString(), role: "user", content: displayContent };
    const apiMessages = [...messages, { id: userMessage.id, role: "user" as const, content: query }];
    const newMessages = [...messages, userMessage];
    
    saveMessages(newMessages);
    setInput("");
    setAttachedFile(null); // Clear attachment
    setIsLoading(true);

    // Save user message to Supabase
    try {
      const { dbSaveMessage } = await import("@/lib/supabase");
      dbSaveMessage(sessionId, "user", query, userMessage.id);
    } catch (e) {
      console.warn("Failed to save user message to DB:", e);
    }

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: apiMessages, isAnalyzerMode }),
      });

      if (!response.ok) throw new Error("Network response was not ok");

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();
      let assistantContent = "";
      
      const assistantMessage: Message = { id: (Date.now() + 1).toString(), role: "assistant", content: "" };
      let currentMessages = [...newMessages, assistantMessage];
      saveMessages(currentMessages);

      while (reader) {
        const { done, value } = await reader.read();
        if (done) break;
        
        const chunk = decoder.decode(value, { stream: true });
        assistantContent += chunk;
        
        currentMessages = currentMessages.map(m => m.id === assistantMessage.id ? { ...m, content: assistantContent } : m);
        saveMessages(currentMessages);
      }

      // Save complete assistant message to Supabase
      try {
        const { dbSaveMessage } = await import("@/lib/supabase");
        await dbSaveMessage(sessionId, "assistant", assistantContent, assistantMessage.id);
      } catch (e) {
        console.warn("Failed to save assistant message to DB:", e);
      }
    } catch (error) {
      console.error("Chat error:", error);
      const errMsg: Message = { id: Date.now().toString(), role: "assistant", content: "죄송합니다, 오류가 발생했습니다." };
      saveMessages([...newMessages, errMsg]);
      
      try {
        const { dbSaveMessage } = await import("@/lib/supabase");
        await dbSaveMessage(sessionId, "assistant", errMsg.content, errMsg.id);
      } catch (e) {
        console.warn("Failed to save error message to DB:", e);
      }
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col h-full min-h-0 bg-black/20 relative">
      {/* Messages Area */}
      <div 
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto p-4 md:p-6 space-y-6 custom-scrollbar"
      >
        {messages.length === 0 && (
          <div className="h-full flex flex-col items-center justify-center text-center opacity-50 space-y-4">
            <div className="w-12 h-12 shrink-0 rounded-full overflow-hidden shadow-2xl shadow-blue-500/20 border border-blue-500/30 flex items-center justify-center bg-black">
              <img src="/bot_avatar.png" alt="Bot" className="w-full h-full max-w-full max-h-full object-cover" />
            </div>
            <p className="text-lg font-medium">새로운 대화를 시작하세요.</p>
            <p className="text-sm max-w-sm text-gray-400">
              SAP Basis 관련된 모든 질문이나 &quot;이거 기억해둬&quot; 명령을 사용할 수 있습니다.
            </p>
          </div>
        )}

        <AnimatePresence initial={false}>
          {messages.map((m) => (
            <motion.div
              key={m.id}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className={cn(
                "flex w-full",
                m.role === "user" ? "justify-end" : "justify-start"
              )}
            >
              <div
                className={cn(
                  "flex gap-3 max-w-[85%] md:max-w-[75%]",
                  m.role === "user" ? "flex-row-reverse" : "flex-row"
                )}
              >
                {/* Avatar */}
                <div
                  className={cn(
                    "w-7 h-7 rounded-full flex items-center justify-center shrink-0 shadow-sm overflow-hidden border",
                    m.role === "user"
                      ? "border-blue-500/30"
                      : "border-purple-500/30"
                  )}
                >
                  {m.role === "user" ? (
                    <img src="/user_avatar.png" alt="User" className="w-full h-full max-w-full max-h-full object-cover" />
                  ) : (
                    <img src="/bot_avatar.png" alt="Bot" className="w-full h-full max-w-full max-h-full object-cover" />
                  )}
                </div>

                {/* Message Bubble */}
                <div
                  className={cn(
                    "px-4 py-3 rounded-2xl text-sm md:text-base leading-relaxed shadow-sm w-full relative group",
                    m.role === "user"
                      ? "bg-blue-600 text-white rounded-tr-none w-auto"
                      : "glass-message text-gray-200 rounded-tl-none border-white/5"
                  )}
                >
                  {m.role === "assistant" ? (
                    <div className="flex flex-col gap-2">
                      <div className="prose prose-invert prose-sm md:prose-base max-w-none prose-p:leading-relaxed prose-pre:bg-[#1e1e24] prose-pre:border prose-pre:border-white/10 prose-headings:text-white prose-a:text-blue-400">
                        <ReactMarkdown 
                          remarkPlugins={[remarkGfm]}
                          components={{ code: MarkdownCodeBlock }}
                        >
                          {m.content}
                        </ReactMarkdown>
                      </div>
                      
                      {/* Save to Notion Button */}
                      {!isLoading && m.content.length > 20 && (
                        <div className="mt-2 flex justify-end">
                          {savedNotionUrls[m.id] ? (
                            <a
                              href={savedNotionUrls[m.id]}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 shadow-sm border bg-emerald-500/10 text-emerald-400 border-emerald-500/20 hover:bg-emerald-500/20 cursor-pointer active:scale-95"
                            >
                              <ExternalLink size={12} className="stroke-emerald-400" />
                              노션에서 보기
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSaveToNotion(m.id, m.content)}
                              disabled={savingMessageId === m.id}
                              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium transition-all duration-200 shadow-sm border bg-white/5 text-gray-400 hover:text-white hover:bg-white/10 border-white/10 hover:border-white/20 cursor-pointer active:scale-95"
                            >
                              {savingMessageId === m.id ? (
                                <>
                                  <Loader2 size={12} className="animate-spin" />
                                  저장 중...
                                </>
                              ) : (
                                <>
                                  <Bookmark size={12} />
                                  노션에 저장
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="whitespace-pre-wrap break-words">{m.content}</p>
                  )}
                </div>
              </div>
            </motion.div>
          ))}
        </AnimatePresence>
        
        {isLoading && messages[messages.length - 1]?.role !== "assistant" && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="flex justify-start w-full"
          >
            <div className="flex gap-3 max-w-[85%]">
              <div className="w-7 h-7 rounded-full flex items-center justify-center shrink-0 overflow-hidden border border-purple-500/30">
                <img src="/bot_avatar.png" alt="Bot" className="w-full h-full max-w-full max-h-full object-cover" />
              </div>
              <div className="px-4 py-3 rounded-2xl glass-message rounded-tl-none flex items-center gap-2 text-gray-400">
                <Loader2 size={16} className="animate-spin" />
                <span className="text-sm">답변을 생성하는 중...</span>
              </div>
            </div>
          </motion.div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input Area */}
      <div className="p-4 border-t border-white/10 bg-black/30 backdrop-blur-md shrink-0 z-20">
        <form
          onSubmit={handleSubmit}
          className="max-w-4xl mx-auto flex flex-col gap-2"
        >
          {/* File Attachment Badge */}
          {attachedFile && (
            <div className="flex items-center gap-2 bg-blue-500/10 border border-blue-500/20 rounded-full px-3.5 py-1.5 text-xs text-blue-400 self-start animate-fade-in shrink-0">
              <span className="truncate max-w-[200px]">📎 {attachedFile.name}</span>
              <button
                type="button"
                onClick={() => setAttachedFile(null)}
                className="hover:text-red-400 transition-all duration-150 p-0.5 cursor-pointer active:scale-75"
              >
                <X size={12} />
              </button>
            </div>
          )}

          {/* Analyzer Toggle */}
          <div className="flex justify-end">
            <button
              type="button"
              id="analyzer-mode-toggle"
              onClick={() => setIsAnalyzerMode(!isAnalyzerMode)}
              className={cn(
                "flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-medium transition-all duration-200 shadow-sm border cursor-pointer active:scale-95",
                isAnalyzerMode
                  ? "bg-gradient-to-r from-red-500/10 to-orange-500/10 text-red-400 border-red-500/30 hover:from-red-500/20 hover:to-orange-500/20 shadow-[0_0_12px_rgba(239,68,68,0.15)]"
                  : "bg-white/5 text-gray-400 border-white/10 hover:text-white hover:bg-white/10 hover:border-white/20"
              )}
            >
              <Terminal size={14} className={isAnalyzerMode ? "animate-pulse text-red-400" : ""} />
              {isAnalyzerMode ? "🔥 덤프/로그 분석 모드 켜짐" : "덤프/로그 분석 모드"}
            </button>
          </div>

          <div className="relative flex items-center shrink-0 w-full">
            <input
              type="file"
              id="file-upload-input"
              ref={fileInputRef}
              onChange={handleFileChange}
              accept=".txt,.log,.json,.csv,.rtf"
              className="hidden"
            />
            <button
              type="button"
              id="attach-file-btn"
              onClick={() => fileInputRef.current?.click()}
              disabled={isLoading}
              className="absolute left-2 w-[40px] h-[40px] rounded-xl text-gray-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-all duration-200 disabled:opacity-30 z-10 cursor-pointer active:scale-90"
              title="로그 파일 첨부 (.txt, .log)"
            >
              <Paperclip size={20} />
            </button>
            <input
              id="chat-message-input"
              className="w-full h-[56px] bg-[#1e1e24]/80 backdrop-blur-xs border border-white/10 rounded-2xl pl-14 pr-16 text-white placeholder-gray-400 focus:outline-none focus:ring-1 focus:ring-blue-500/50 focus:border-blue-500/50 transition-all duration-200 shadow-inner shrink-0"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={isAnalyzerMode ? "ST22 덤프 텍스트나 SM21 로그를 붙여넣으세요..." : "메시지를 입력하세요..."}
              disabled={isLoading}
            />
            <button
              type="submit"
              id="send-message-btn"
              disabled={isLoading || (!input.trim() && !attachedFile)}
              className="absolute right-2 top-2 bottom-2 w-[40px] rounded-xl bg-white text-black flex items-center justify-center hover:bg-white/90 transition-all duration-200 disabled:opacity-30 disabled:hover:bg-white active:scale-90 shadow-[0_0_15px_rgba(255,255,255,0.15)] hover:shadow-[0_0_20px_rgba(255,255,255,0.3)] shrink-0 z-10 cursor-pointer"
            >
              <ArrowUp size={20} strokeWidth={2.5} />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
