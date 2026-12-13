import { useEffect, useRef, useState } from "react";
import { useChat, type ChatCard } from "../../hooks/useChat";
import { ChatMarkdown } from "./ChatMarkdown";

interface ChatPageProps {
  isDark: boolean;
  initialCard: ChatCard | null;
}

const GENERAL_PROMPTS = ["Help me organise what I save", "Explain a topic simply", "What should I learn next in web dev?"];
const CARD_PROMPTS = ["What is this about?", "Why could this be useful to me?", "Give me 3 questions to think about"];

// grow the input with its text, up to ~6 lines
function growInput(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
}

export function ChatPage({ isDark, initialCard }: ChatPageProps) {
  const chat = useChat(initialCard);
  const [input, setInput] = useState("");
  const [showList, setShowList] = useState(false); // phones: list or chat
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // keep the newest message in view
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chat.messages, chat.sending, chat.streamingText]);

  const submit = async (text: string) => {
    if (!text.trim() || chat.sending) return;
    setInput("");
    if (inputRef.current) inputRef.current.style.height = "auto";
    const delivered = await chat.send(text);
    // failed: give the text back so nothing is lost
    if (!delivered) setInput(text);
  };

  const panel = isDark ? "bg-[#1e1d1b] border-white/10" : "bg-white border-gray-200";
  const muted = isDark ? "text-gray-400" : "text-gray-500";
  const divider = isDark ? "border-white/10" : "border-gray-200";
  const prompts = chat.card || chat.activeContentId ? CARD_PROMPTS : GENERAL_PROMPTS;

  return (
    <div className="w-full h-full min-h-[480px] flex gap-4">
      {/* conversation list (always on desktop, toggled on phones) */}
      <aside className={`${showList ? "flex" : "hidden"} md:flex flex-col w-full md:w-60 shrink-0 rounded-2xl border overflow-hidden ${panel}`}>
        <div className={`p-3 border-b ${divider}`}>
          <button
            type="button"
            onClick={() => { chat.newChat(); setShowList(false); }}
            disabled={chat.sending}
            className="w-full py-2 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            + New chat
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-2 flex flex-col gap-0.5">
          {chat.conversations.length === 0 ? (
            <p className={`px-3 py-2 text-xs ${muted}`}>No chats yet</p>
          ) : (
            chat.conversations.map((c) => (
              <div
                key={c._id}
                className={`group flex items-center rounded-lg ${
                  c._id === chat.activeId
                    ? isDark ? "bg-purple-600/15 text-purple-200" : "bg-purple-50 text-purple-800"
                    : isDark ? "hover:bg-white/5 text-gray-300" : "hover:bg-gray-100 text-gray-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => { chat.openConversation(c._id); setShowList(false); }}
                  className="flex-1 min-w-0 text-left px-3 py-2 text-xs truncate cursor-pointer"
                  title={c.title}
                >
                  {c.contentId ? "📎 " : ""}{c.title}
                </button>
                <button
                  type="button"
                  onClick={() => { if (window.confirm("Delete this chat?")) chat.deleteConversation(c._id); }}
                  aria-label="Delete chat"
                  className="px-2 text-xs text-gray-400 hover:text-red-400 opacity-100 md:opacity-0 md:group-hover:opacity-100 cursor-pointer"
                >
                  ✕
                </button>
              </div>
            ))
          )}
        </div>
      </aside>

      {/* the chat */}
      <section className={`${showList ? "hidden" : "flex"} md:flex flex-1 min-w-0 flex-col rounded-2xl border overflow-hidden ${panel}`}>
        <div className={`flex items-center gap-2 px-4 py-3 border-b ${divider}`}>
          <button type="button" onClick={() => setShowList(true)} className={`md:hidden text-xs font-semibold cursor-pointer ${muted}`}>
            ☰ Chats
          </button>
          <div className={`flex-1 min-w-0 text-xs truncate ${muted}`}>
            {chat.card ? `📎 ${chat.card.title}` : chat.activeContentId ? "📎 About a saved card" : "Memora AI"}
          </div>
          <button
            type="button"
            onClick={() => chat.newChat()}
            disabled={chat.sending}
            className={`text-xs font-semibold px-2.5 py-1 rounded-lg border disabled:opacity-50 cursor-pointer ${
              isDark ? "border-white/10 text-gray-200 hover:bg-white/5" : "border-gray-200 text-gray-700 hover:bg-gray-50"
            }`}
          >
            + New chat
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-5 flex flex-col gap-3">
          {chat.loadingConversation ? (
            <p className={`m-auto text-xs ${muted}`}>Loading chat…</p>
          ) : chat.messages.length === 0 && !chat.sending ? (
            <div className="m-auto max-w-sm text-center flex flex-col items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-purple-600/15 text-purple-400 flex items-center justify-center text-lg">✨</div>
              <h2 className={`text-base font-bold ${isDark ? "text-gray-100" : "text-gray-900"}`}>
                {chat.card ? "Ask about this card" : "Chat with Memora AI"}
              </h2>
              <p className={`text-xs ${muted}`}>
                {chat.card
                  ? "I can see its title and description, not the full page or video."
                  : "Ask anything: explanations, ideas, or help with what you've saved."}
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                {prompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => submit(prompt)}
                    className={`px-3 py-1.5 rounded-full border text-[11px] cursor-pointer transition-colors ${
                      isDark ? "border-white/10 text-gray-300 hover:bg-white/5" : "border-gray-200 text-gray-600 hover:bg-gray-50"
                    }`}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            chat.messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
                <div
                  className={`max-w-[85%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl text-sm leading-relaxed break-words ${
                    m.role === "user"
                      ? "bg-purple-600 text-white rounded-br-md whitespace-pre-wrap"
                      : isDark ? "bg-white/5 text-gray-100 rounded-bl-md" : "bg-gray-100 text-gray-800 rounded-bl-md"
                  }`}
                >
                  {/* AI answers are markdown; your own messages stay plain text */}
                  {m.role === "model" ? <ChatMarkdown text={m.text} isDark={isDark} /> : m.text}
                </div>
              </div>
            ))
          )}

          {chat.sending && chat.streamingText ? (
            // the answer so far, growing as pieces arrive
            <div className="flex justify-start">
              <div className={`max-w-[85%] sm:max-w-[75%] px-4 py-2.5 rounded-2xl rounded-bl-md text-sm leading-relaxed break-words ${isDark ? "bg-white/5 text-gray-100" : "bg-gray-100 text-gray-800"}`}>
                <ChatMarkdown text={chat.streamingText} isDark={isDark} />
              </div>
            </div>
          ) : chat.sending && (
            <div className="flex justify-start" aria-label="AI is thinking">
              <div className={`px-4 py-3 rounded-2xl rounded-bl-md flex items-center gap-1 ${isDark ? "bg-white/5" : "bg-gray-100"}`}>
                {[0, 1, 2].map((dot) => (
                  <span key={dot} className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-bounce" style={{ animationDelay: `${dot * 150}ms` }} />
                ))}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); submit(input); }}
          className={`border-t p-3 ${divider}`}
        >
          {chat.error && <p className="mb-2 text-xs text-red-400">{chat.error}</p>}
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={4000}
              onChange={(e) => { setInput(e.target.value); growInput(e.target); }}
              onKeyDown={(e) => {
                // Enter sends, Shift+Enter adds a line (and don't send mid-IME composition)
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit(input);
                }
              }}
              placeholder="Message Memora AI…"
              className={`flex-1 resize-none px-3 py-2.5 rounded-xl border text-sm outline-none transition-colors focus:border-purple-500 ${
                isDark ? "bg-[#1a1a1a] border-white/10 text-white placeholder:text-gray-600" : "bg-white border-gray-200 text-gray-900 placeholder:text-gray-400"
              }`}
            />
            <button
              type="submit"
              disabled={chat.sending || !input.trim()}
              className="px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Send
            </button>
          </div>
          <p className={`mt-1.5 text-[10px] ${muted}`}>Enter to send · Shift+Enter for a new line</p>
        </form>
      </section>
    </div>
  );
}
