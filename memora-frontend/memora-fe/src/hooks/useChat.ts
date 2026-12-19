import axios from "axios";
import { useEffect, useRef, useState } from "react";
import { BACKEND_URL } from "../config";
import type { ChatMessage, ConversationSummary } from "../types/chat";

export interface ChatCard {
  contentId: string;
  title: string;
}

interface ConversationDetail {
  _id: string;
  contentId: string | null;
  messages?: ChatMessage[];
}

type StreamEvent =
  | { type: "delta"; text: string }
  | { type: "done"; conversation: ConversationSummary; reply: ChatMessage }
  | { type: "error"; message: string };

// errors whose message is safe to show as-is
class ChatError extends Error {}

const ACTIVE_KEY = "memora:chat:active";
const authHeader = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem("token")}` } });

// sessionStorage can be blocked (private mode), so never let it crash the chat
function readActiveId(): string | null {
  try {
    return sessionStorage.getItem(ACTIVE_KEY);
  } catch {
    return null;
  }
}
function writeActiveId(id: string | null) {
  try {
    if (id) sessionStorage.setItem(ACTIVE_KEY, id);
    else sessionStorage.removeItem(ACTIVE_KEY);
  } catch {
    // storage blocked: the chat still works, it just won't reopen after a refresh
  }
}

function errorMessage(err: unknown, fallback: string) {
  return axios.isAxiosError(err) && typeof err.response?.data?.message === "string" ? err.response.data.message : fallback;
}

function fetchConversation(id: string) {
  return axios
    .get<{ conversation?: ConversationDetail }>(`${BACKEND_URL}/api/v1/chat/${id}`, authHeader())
    .then((response) => response.data.conversation ?? null);
}

export function useChat(initialCard: ChatCard | null) {
  // a card chat starts fresh; otherwise reopen the chat from before the refresh
  const [restoreId] = useState(() => (initialCard ? null : readActiveId()));
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [activeId, setActiveId] = useState<string | null>(restoreId);
  const [activeContentId, setActiveContentId] = useState<string | null>(null);
  const [card, setCard] = useState<ChatCard | null>(initialCard);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingConversation, setLoadingConversation] = useState(restoreId !== null);
  const [sending, setSending] = useState(false);
  // the AI's answer so far, while it streams in
  const [streamingText, setStreamingText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // blocks a second send before React has re-rendered with sending=true
  const sendingRef = useRef(false);

  // conversation list, once
  useEffect(() => {
    let cancelled = false;
    axios
      .get<{ conversations?: ConversationSummary[] }>(`${BACKEND_URL}/api/v1/chat`, authHeader())
      .then((response) => { if (!cancelled) setConversations(response.data.conversations ?? []); })
      .catch(() => { /* the list is optional, chatting still works */ });
    return () => {
      cancelled = true;
    };
  }, []);

  // after a refresh: load the open chat from MongoDB (nothing is regenerated)
  useEffect(() => {
    if (!restoreId) return;
    let cancelled = false;
    fetchConversation(restoreId)
      .then((conversation) => {
        if (cancelled) return;
        setMessages(conversation?.messages ?? []);
        setActiveContentId(conversation?.contentId ?? null);
      })
      .catch(() => {
        if (cancelled) return;
        // deleted or not found: start clean
        writeActiveId(null);
        setActiveId(null);
      })
      .finally(() => { if (!cancelled) setLoadingConversation(false); });
    return () => {
      cancelled = true;
    };
  }, [restoreId]);

  const openConversation = async (id: string) => {
    if (sendingRef.current || id === activeId) return;
    setActiveId(id);
    writeActiveId(id);
    setCard(null);
    setMessages([]);
    setError(null);
    setLoadingConversation(true);
    try {
      const conversation = await fetchConversation(id);
      setMessages(conversation?.messages ?? []);
      setActiveContentId(conversation?.contentId ?? null);
    } catch (err) {
      setError(errorMessage(err, "Couldn't open this chat."));
    } finally {
      setLoadingConversation(false);
    }
  };

  // clears the context: the next message starts a brand-new conversation
  const newChat = (nextCard: ChatCard | null = null) => {
    if (sendingRef.current) return;
    setActiveId(null);
    writeActiveId(null);
    setActiveContentId(null);
    setCard(nextCard);
    setMessages([]);
    setError(null);
  };

  // returns false when the message wasn't delivered, so the page can give the text back
  const send = async (text: string): Promise<boolean> => {
    const message = text.trim();
    if (!message || sendingRef.current) return false;
    sendingRef.current = true;
    setSending(true);
    setError(null);

    // show the question right away; the reply comes later
    const pending: ChatMessage = { role: "user", text: message, createdAt: new Date().toISOString() };
    setMessages((prev) => [...prev, pending]);

    try {
      const body = activeId
        ? { message, conversationId: activeId }
        : card
        ? { message, contentId: card.contentId }
        : { message };
      // fetch, not axios: axios can't read a streamed response in the browser
      const response = await fetch(`${BACKEND_URL}/api/v1/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${localStorage.getItem("token")}` },
        body: JSON.stringify(body),
      });

      // rejected before the answer started → normal JSON { message }
      if (!response.ok || !response.body) {
        const data: { message?: unknown } | null = await response.json().catch(() => null);
        throw new ChatError(typeof data?.message === "string" ? data.message : "Couldn't reach the AI. Try again.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished: Extract<StreamEvent, { type: "done" }> | null = null;
      setStreamingText("");

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        // events are separated by a blank line; keep an unfinished one for the next read
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const event of events) {
          if (!event.startsWith("data: ")) continue;
          const data: StreamEvent = JSON.parse(event.slice(6));
          if (data.type === "delta") setStreamingText((prev) => (prev ?? "") + data.text);
          else if (data.type === "error") throw new ChatError(data.message);
          else finished = data;
        }
      }

      if (!finished) throw new ChatError("The answer was cut off. Try again.");
      const { conversation, reply } = finished;
      setMessages((prev) => [...prev, reply]);
      setActiveId(conversation._id);
      writeActiveId(conversation._id);
      setActiveContentId(conversation.contentId);
      // move this chat to the top of the list
      setConversations((prev) => [
        { ...conversation, updatedAt: new Date().toISOString() },
        ...prev.filter((c) => c._id !== conversation._id),
      ]);
      return true;
    } catch (err) {
      // the server saved nothing, so take the question back out
      setMessages((prev) => prev.filter((m) => m !== pending));
      setError(err instanceof ChatError ? err.message : "Couldn't reach the AI. Try again.");
      return false;
    } finally {
      setStreamingText(null);
      sendingRef.current = false;
      setSending(false);
    }
  };

  const deleteConversation = async (id: string) => {
    try {
      await axios.delete(`${BACKEND_URL}/api/v1/chat/${id}`, authHeader());
      setConversations((prev) => prev.filter((c) => c._id !== id));
      if (id === activeId) newChat();
    } catch (err) {
      setError(errorMessage(err, "Couldn't delete this chat."));
    }
  };

  return {
    conversations, activeId, activeContentId, card, messages,
    loadingConversation, sending, streamingText, error,
    openConversation, newChat, send, deleteConversation,
  };
}
