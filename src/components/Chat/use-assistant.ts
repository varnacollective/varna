"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/utils/supabase/client";
import { UPLOAD_BUCKET } from "@/lib/list-uploads/files";
import type { ChatActionRow, ChatEvent, ChatMessageRow, ChatSessionRow } from "@/lib/chat/types";

/** The chat panel's state and what it can do. Every chat is saved on the server. */

const REMEMBER = "varna-assistant-session";

function remembered(): string | null {
  try {
    return localStorage.getItem(REMEMBER);
  } catch {
    return null;
  }
}
function remember(id: string | null): void {
  try {
    if (id) localStorage.setItem(REMEMBER, id);
    else localStorage.removeItem(REMEMBER);
  } catch {
    // Private windows: the panel just starts with a new chat.
  }
}

async function errorFrom(response: Response): Promise<string> {
  const body = (await response.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `Something went wrong (${String(response.status)}).`;
}

async function readLines(response: Response, onEvent: (event: ChatEvent) => void): Promise<void> {
  if (!response.body) return;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffered = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffered += value;
    const lines = buffered.split("\n");
    buffered = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) onEvent(JSON.parse(line) as ChatEvent);
  }
  if (buffered.trim()) onEvent(JSON.parse(buffered) as ChatEvent);
}

interface SavedChat {
  session: ChatSessionRow;
  messages: ChatMessageRow[];
  actions: ChatActionRow[];
}

/** A saved chat, or why it can't be opened (a deleted chat is simply forgotten). */
async function fetchChat(id: string): Promise<SavedChat | { error: string | null }> {
  const response = await fetch(`/api/superadmin/chat/sessions/${id}`);
  if (response.status === 404) {
    remember(null);
    return { error: null };
  }
  if (!response.ok) return { error: await errorFrom(response) };
  return (await response.json()) as SavedChat;
}

export interface Assistant {
  sessionId: string | null;
  title: string;
  messages: ChatMessageRow[];
  actions: Map<string, ChatActionRow>;
  busy: boolean;
  /** What the assistant is doing right now ("Looking up hotels"). */
  working: string | null;
  error: string | null;
  sessions: ChatSessionRow[] | null;
  /** A chat is being fetched (first time it is opened). */
  loadingChat: boolean;
  send: (text: string, files: File[]) => Promise<void>;
  act: (actionId: string, what: "confirm" | "cancel" | "undo") => Promise<void>;
  listRead: (listId: string) => Promise<void>;
  newChat: () => void;
  open: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Fetch a chat ahead (on hover), so opening it is instant. */
  prefetch: (id: string) => void;
  loadSessions: () => Promise<void>;
  clearError: () => void;
}

export function useAssistant(): Assistant {
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [title, setTitle] = useState("New chat");
  const [messages, setMessages] = useState<ChatMessageRow[]>([]);
  const [actions, setActions] = useState<Map<string, ChatActionRow>>(new Map());
  const [busy, setBusy] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<ChatSessionRow[] | null>(null);
  const current = useRef<string | null>(null);
  const [loadingChat, setLoadingChat] = useState(false);
  // Chats already fetched (or being fetched): opening one again is instant.
  const cache = useRef(new Map<string, SavedChat>());
  const inFlight = useRef(new Map<string, Promise<SavedChat | { error: string | null }>>());
  const sessionsRef = useRef<ChatSessionRow[] | null>(null);
  // One turn at a time: a list finishing while the user types waits its turn.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const putAction = useCallback((action: ChatActionRow) => {
    setActions((old) => new Map(old).set(action.id, action));
  }, []);
  const addMessage = useCallback((message: ChatMessageRow) => {
    setMessages((old) => (old.some((m) => m.id === message.id) ? old : [...old, message]));
  }, []);

  const fetchOnce = useCallback((id: string) => {
    let pending = inFlight.current.get(id);
    if (!pending) {
      pending = fetchChat(id).then((chat) => {
        inFlight.current.delete(id);
        if (!("error" in chat)) cache.current.set(id, chat);
        return chat;
      });
      inFlight.current.set(id, pending);
    }
    return pending;
  }, []);

  const prefetch = useCallback(
    (id: string) => {
      if (!cache.current.has(id)) void fetchOnce(id);
    },
    [fetchOnce],
  );

  const show = useCallback((id: string, chat: SavedChat) => {
    cache.current.set(id, chat);
    current.current = id;
    remember(id);
    setError(null);
    setSessionId(id);
    setTitle(chat.session.title);
    setMessages(chat.messages);
    setActions(new Map(chat.actions.map((a) => [a.id, a])));
  }, []);

  /**
   * Switch at once: a chat seen before shows straight away (then refreshes
   * quietly); a new one shows its title and a placeholder while it loads.
   */
  const open = useCallback(
    async (id: string) => {
      const cached = cache.current.get(id);
      if (cached) {
        show(id, cached);
      } else {
        current.current = id;
        setSessionId(id);
        setTitle(sessionsRef.current?.find((s) => s.id === id)?.title ?? "Chat");
        setMessages([]);
        setActions(new Map());
        setLoadingChat(true);
      }
      cache.current.delete(id);
      const chat = await fetchOnce(id);
      if (current.current !== id) return;
      setLoadingChat(false);
      if ("error" in chat) {
        if (chat.error) setError(chat.error);
      } else show(id, chat);
    },
    [show, fetchOnce],
  );

  // Keep the open chat's cached copy up to date as messages arrive.
  useEffect(() => {
    const id = sessionId;
    const cached = id ? cache.current.get(id) : undefined;
    if (!id || !cached) return;
    cache.current.set(id, { session: { ...cached.session, title }, messages, actions: [...actions.values()] });
  }, [sessionId, title, messages, actions]);

  // Pick up the last chat after a reload.
  useEffect(() => {
    const id = remembered();
    if (!id) return;
    let stopped = false;
    void fetchChat(id).then((chat) => {
      if (!stopped && !("error" in chat)) show(id, chat);
    });
    return () => {
      stopped = true;
    };
  }, [show]);

  const newChat = useCallback(() => {
    current.current = null;
    remember(null);
    setSessionId(null);
    setTitle("New chat");
    setMessages([]);
    setActions(new Map());
    setError(null);
    setLoadingChat(false);
  }, []);

  const postNow = useCallback(
    async (body: Record<string, unknown>) => {
      const response = await fetch("/api/superadmin/chat/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, ...(current.current ? { sessionId: current.current } : {}) }),
      });
      if (!response.ok) throw new Error(await errorFrom(response));
      if (!response.headers.get("content-type")?.includes("ndjson")) return;
      await readLines(response, (event) => {
        switch (event.type) {
          case "session":
            if (!cache.current.has(event.session.id)) {
              cache.current.set(event.session.id, { session: event.session, messages: [], actions: [] });
            }
            current.current = event.session.id;
            remember(event.session.id);
            setSessionId(event.session.id);
            setTitle(event.session.title);
            break;
          case "message":
            // The turn isn't over until "done": keep showing that it's working.
            setWorking("Thinking");
            addMessage(event.message);
            break;
          case "action":
            putAction(event.action);
            break;
          case "tool":
            setWorking(event.label);
            break;
          case "error":
            setError(event.message);
            break;
          case "done":
            setWorking(null);
            break;
        }
      });
    },
    [addMessage, putAction],
  );

  /** Send a message (or a dashboard note) and stream the reply in, after any turn still running. */
  const post = useCallback(
    (body: Record<string, unknown>): Promise<void> => {
      const run = queue.current.catch(() => undefined).then(() => postNow(body));
      queue.current = run;
      return run;
    },
    [postNow],
  );

  const send = useCallback(
    async (text: string, files: File[]) => {
      setBusy(true);
      setError(null);
      setWorking(files.length > 0 ? "Attaching files" : "Thinking");
      try {
        let attachmentIds: string[] = [];
        if (files.length > 0) {
          const created = await fetch("/api/superadmin/chat/attachments", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(current.current ? { sessionId: current.current } : {}),
              files: files.map((f) => ({ name: f.name, size: f.size, type: f.type })),
            }),
          });
          if (!created.ok) throw new Error(await errorFrom(created));
          const data = (await created.json()) as { sessionId: string; files: { id: string; path: string; token: string }[] };
          current.current = data.sessionId;
          remember(data.sessionId);
          setSessionId(data.sessionId);
          // The shared browser client is typed `any`; give it its real type here.
          const storage = (createClient() as SupabaseClient).storage.from(UPLOAD_BUCKET);
          for (const [i, file] of files.entries()) {
            const target = data.files[i];
            if (!target) throw new Error("The files could not be attached. Try again.");
            const { error: uploadError } = await storage.uploadToSignedUrl(target.path, target.token, file, {
              contentType: file.type || "application/octet-stream",
            });
            if (uploadError) throw new Error(`${file.name} could not be uploaded: ${uploadError.message}`);
          }
          attachmentIds = data.files.map((f) => f.id);
          setWorking("Thinking");
        }
        await post({ ...(text.trim() ? { text: text.trim() } : {}), ...(attachmentIds.length > 0 ? { attachmentIds } : {}) });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Something went wrong.");
      } finally {
        setBusy(false);
        setWorking(null);
      }
    },
    [post],
  );

  const listRead = useCallback(
    async (listId: string) => {
      setBusy(true);
      setWorking("Reading the results");
      try {
        await post({ listRead: listId });
      } catch (caught) {
        setError(caught instanceof Error ? caught.message : "Something went wrong.");
      } finally {
        setBusy(false);
        setWorking(null);
      }
    },
    [post],
  );

  const act = useCallback(
    async (actionId: string, what: "confirm" | "cancel" | "undo") => {
      setError(null);
      const response = await fetch(`/api/superadmin/chat/actions/${actionId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ do: what }),
      });
      if (!response.ok) {
        setError(await errorFrom(response));
        return;
      }
      const data = (await response.json()) as { action: ChatActionRow; message: ChatMessageRow | null };
      putAction(data.action);
      if (data.message) addMessage(data.message);
    },
    [addMessage, putAction],
  );

  const loadSessions = useCallback(async () => {
    const response = await fetch("/api/superadmin/chat/sessions");
    if (!response.ok) {
      setError(await errorFrom(response));
      return;
    }
    const list = ((await response.json()) as { sessions: ChatSessionRow[] }).sessions;
    sessionsRef.current = list;
    setSessions(list);
  }, []);

  const remove = useCallback(
    async (id: string) => {
      const response = await fetch(`/api/superadmin/chat/sessions/${id}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        setError(await errorFrom(response));
        return;
      }
      cache.current.delete(id);
      setSessions((old) => old?.filter((s) => s.id !== id) ?? null);
      if (current.current === id) newChat();
    },
    [newChat],
  );

  return {
    sessionId,
    title,
    messages,
    actions,
    busy,
    working,
    error,
    sessions,
    loadingChat,
    prefetch,
    send,
    act,
    listRead,
    newChat,
    open,
    remove,
    loadSessions,
    clearError: () => setError(null),
  };
}
