"use client";

import { useState, useEffect } from "react";
import ChatInterface from "@/components/ChatInterface";
import Sidebar, { ChatSession } from "@/components/Sidebar";
import NotionPageDrawer from "@/components/NotionPageDrawer";

import { Menu } from "lucide-react";

export default function Home() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [injectedInput, setInjectedInput] = useState<{ text: string; timestamp: number } | null>(null);
  const [drawerPageId, setDrawerPageId] = useState<string | null>(null);
  const [drawerTitle, setDrawerTitle] = useState<string>("");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const handleReferenceTCode = (tcode: string, description: string) => {
    setInjectedInput({
      text: `[T-Code: ${tcode} / 설명: ${description}] 관련해서... `,
      timestamp: Date.now()
    });
  };

  const handleViewNotionPage = (pageId: string, title: string) => {
    setDrawerPageId(pageId);
    setDrawerTitle(title);
    setIsDrawerOpen(true);
  };

  useEffect(() => {
    const loadSessions = async () => {
      // 1. First, load from localStorage for instant responsiveness
      const stored = localStorage.getItem("sap_bc_sessions");
      let localSessions: ChatSession[] = [];
      if (stored) {
        try {
          localSessions = JSON.parse(stored);
          setSessions(localSessions);
          if (localSessions.length > 0) {
            setCurrentSessionId(prev => prev || localSessions[0].id);
          }
        } catch (e) {
          console.error("Failed to parse sessions", e);
        }
      }

      // 2. Fetch and merge from Supabase in the background
      try {
        const { dbGetSessions, dbSaveSession } = await import("@/lib/supabase");
        const dbSessions = await dbGetSessions();
        if (dbSessions) {
          const mergedMap = new Map<string, ChatSession>();
          // DB sessions take precedence
          dbSessions.forEach(s => mergedMap.set(s.id, s));
          // If local sessions are newer or missing from DB, add/sync them
          localSessions.forEach(s => {
            const dbS = mergedMap.get(s.id);
            if (!dbS || s.updatedAt > dbS.updatedAt) {
              mergedMap.set(s.id, s);
              dbSaveSession(s.id, s.title, s.updatedAt);
            }
          });

          const sortedSessions = Array.from(mergedMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
          setSessions(sortedSessions);
          localStorage.setItem("sap_bc_sessions", JSON.stringify(sortedSessions));
          if (sortedSessions.length > 0) {
            setCurrentSessionId(prev => {
              if (prev && sortedSessions.some(s => s.id === prev)) return prev;
              return sortedSessions[0].id;
            });
          }
        }
      } catch (err) {
        console.warn("Could not sync sessions with Supabase:", err);
      }
    };
    loadSessions();
  }, []);

  const saveSessions = (newSessions: ChatSession[]) => {
    setSessions(newSessions);
    localStorage.setItem("sap_bc_sessions", JSON.stringify(newSessions));
  };

  const handleNewSession = async () => {
    const id = Date.now().toString();
    const newSession: ChatSession = {
      id,
      title: "새로운 대화",
      updatedAt: Date.now(),
    };
    const updated = [newSession, ...sessions];
    saveSessions(updated);
    setCurrentSessionId(id);
    setIsSidebarOpen(false);

    try {
      const { dbSaveSession } = await import("@/lib/supabase");
      await dbSaveSession(newSession.id, newSession.title, newSession.updatedAt);
    } catch (err) {
      console.warn("Failed to save new session to DB:", err);
    }
  };

  const handleDeleteSession = async (id: string) => {
    const newSessions = sessions.filter(s => s.id !== id);
    saveSessions(newSessions);
    localStorage.removeItem(`sap_bc_chat_${id}`);
    if (currentSessionId === id) {
      setCurrentSessionId(newSessions.length > 0 ? newSessions[0].id : null);
    }

    try {
      const { dbDeleteSession } = await import("@/lib/supabase");
      await dbDeleteSession(id);
    } catch (err) {
      console.warn("Failed to delete session from DB:", err);
    }
  };

  const handleUpdateSessionTitle = async (id: string, title: string) => {
    const newSessions = sessions.map(s => s.id === id ? { ...s, title, updatedAt: Date.now() } : s);
    const sorted = newSessions.sort((a, b) => b.updatedAt - a.updatedAt);
    saveSessions(sorted);

    try {
      const updatedSession = sorted.find(s => s.id === id);
      if (updatedSession) {
        const { dbSaveSession } = await import("@/lib/supabase");
        await dbSaveSession(id, title, updatedSession.updatedAt);
      }
    } catch (err) {
      console.warn("Failed to update session title in DB:", err);
    }
  };

  return (
    <main className="flex h-full w-full bg-[#050505] overflow-hidden flex-col md:flex-row">
      <h1 className="sr-only">SAP BC Helper - 스마트 SAP Basis 운영 가이드 & 트러블슈팅</h1>
      {/* Mobile Header */}
      <div className="md:hidden flex items-center justify-between p-4 bg-[#0a0a0c] border-b border-white/5 z-20 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 shrink-0 rounded-full overflow-hidden border border-blue-500/30 flex items-center justify-center bg-black">
            <img src="/bot_avatar.png" alt="Bot" className="w-full h-full max-w-full max-h-full object-cover" />
          </div>
          <span className="font-bold text-white">SAP BC Helper</span>
        </div>
        <button onClick={() => setIsSidebarOpen(true)} className="p-2 bg-white/5 rounded-lg text-white shrink-0">
          <Menu size={20} />
        </button>
      </div>

      <Sidebar 
        sessions={sessions} 
        currentSessionId={currentSessionId} 
        onSelectSession={(id) => { setCurrentSessionId(id); setIsSidebarOpen(false); }} 
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onReferenceTCode={handleReferenceTCode}
        onViewNotionPage={handleViewNotionPage}
      />
      
      <div className="flex-1 flex flex-col md:p-6 lg:p-8 relative min-h-0">
        <div className="absolute top-[-20%] left-[-10%] w-[50%] h-[50%] rounded-full bg-blue-600/5 blur-[120px] pointer-events-none" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] rounded-full bg-purple-600/5 blur-[120px] pointer-events-none" />
        
        <div className="flex-1 w-full min-h-0 bg-[#0a0a0c] md:rounded-[2rem] overflow-hidden md:border border-white/5 md:shadow-2xl md:shadow-black z-10 flex flex-col">
          {currentSessionId ? (
            <ChatInterface 
              key={currentSessionId} 
              sessionId={currentSessionId} 
              onUpdateTitle={(title) => handleUpdateSessionTitle(currentSessionId, title)} 
              injectedInput={injectedInput}
            />
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center opacity-50">
              <p>좌측에서 대화를 선택하거나 새로운 대화를 시작하세요.</p>
            </div>
          )}
        </div>
      </div>

      {/* In-app Notion Page Drawer */}
      <NotionPageDrawer
        pageId={drawerPageId}
        title={drawerTitle}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
      />
    </main>
  );
}
