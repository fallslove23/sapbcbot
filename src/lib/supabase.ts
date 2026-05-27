import { createClient } from "@supabase/supabase-js";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "";
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

// Initialize Supabase only if environment variables are provided
export const supabase = supabaseUrl && supabaseAnonKey 
  ? createClient(supabaseUrl, supabaseAnonKey) 
  : null;

// Helper to check if database is online/reachable
export async function isDatabaseOnline(): Promise<boolean> {
  if (!supabase) return false;
  try {
    // Quick probe query to check connectivity
    const { error } = await supabase.from("chats").select("id").limit(1);
    if (error && error.message?.includes("fetch failed")) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

// 1. Get all chat sessions
export async function dbGetSessions() {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("chats")
      .select("*")
      .order("updated_at", { ascending: false });
      
    if (error) throw error;
    return data.map((d: any) => ({
      id: d.id,
      title: d.title || "새로운 대화",
      updatedAt: new Date(d.updated_at).getTime()
    }));
  } catch (error) {
    console.warn("Supabase dbGetSessions failed, falling back to local storage:", error);
    return null;
  }
}

// 2. Save or update a session
export async function dbSaveSession(id: string, title: string, updatedAt: number) {
  if (!supabase) return false;
  try {
    const { error } = await supabase
      .from("chats")
      .upsert({
        id,
        title,
        updated_at: new Date(updatedAt).toISOString()
      });
      
    if (error) throw error;
    return true;
  } catch (error) {
    console.warn("Supabase dbSaveSession failed:", error);
    return false;
  }
}

// 3. Delete a session (will cascade delete messages in a well-defined DB schema)
export async function dbDeleteSession(id: string) {
  if (!supabase) return false;
  try {
    // Delete messages first to ensure integrity if cascade is not set
    await supabase.from("messages").delete().eq("chat_id", id);
    const { error } = await supabase.from("chats").delete().eq("id", id);
    if (error) throw error;
    return true;
  } catch (error) {
    console.warn("Supabase dbDeleteSession failed:", error);
    return false;
  }
}

// 4. Save a chat message
export async function dbSaveMessage(chatId: string, role: "user" | "assistant", content: string, id?: string) {
  if (!supabase) return false;
  try {
    const payload: any = { chat_id: chatId, role, content };
    if (id) payload.id = id; // use existing ID if provided
    
    const { error } = await supabase
      .from("messages")
      .insert([payload]);
      
    if (error) throw error;
    return true;
  } catch (error) {
    console.warn("Supabase dbSaveMessage failed:", error);
    return false;
  }
}

// 5. Get all messages for a chat session
export async function dbGetMessages(chatId: string) {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("chat_id", chatId)
      .order("created_at", { ascending: true });
      
    if (error) throw error;
    return data.map((d: any) => ({
      id: d.id || d.created_at || Date.now().toString(),
      role: d.role as "user" | "assistant",
      content: d.content
    }));
  } catch (error) {
    console.warn("Supabase dbGetMessages failed, falling back to local storage:", error);
    return null;
  }
}

