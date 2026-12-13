import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Tailwind resets browser styles, so every markdown element gets its own classes
function makeComponents(isDark: boolean): Components {
  const codeBg = isDark ? "bg-black/40" : "bg-gray-200";
  const border = isDark ? "border-white/15" : "border-gray-300";
  return {
    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
    h1: ({ children }) => <h3 className="text-base font-semibold mt-3 mb-1 first:mt-0">{children}</h3>,
    h2: ({ children }) => <h3 className="text-base font-semibold mt-3 mb-1 first:mt-0">{children}</h3>,
    h3: ({ children }) => <h4 className="font-semibold mt-3 mb-1 first:mt-0">{children}</h4>,
    ul: ({ children }) => <ul className="list-disc pl-5 mb-2 last:mb-0 space-y-1">{children}</ul>,
    ol: ({ children }) => <ol className="list-decimal pl-5 mb-2 last:mb-0 space-y-1">{children}</ol>,
    strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
    a: ({ href, children }) => (
      <a href={href} target="_blank" rel="noopener noreferrer" className="text-purple-400 underline underline-offset-2">
        {children}
      </a>
    ),
    blockquote: ({ children }) => <blockquote className={`border-l-2 ${border} pl-3 my-2 opacity-90`}>{children}</blockquote>,
    // inline `code`; inside a code block the <pre> below removes this background
    code: ({ children }) => <code className={`${codeBg} rounded px-1 py-0.5 font-mono text-[0.85em]`}>{children}</code>,
    pre: ({ children }) => (
      <pre className={`${codeBg} rounded-lg p-3 my-2 overflow-x-auto text-xs font-mono [&_code]:bg-transparent [&_code]:p-0`}>
        {children}
      </pre>
    ),
    // wide tables scroll inside the bubble instead of stretching it
    table: ({ children }) => (
      <div className="overflow-x-auto my-2">
        <table className="text-xs border-collapse">{children}</table>
      </div>
    ),
    th: ({ children }) => <th className={`border ${border} px-2 py-1 text-left font-semibold`}>{children}</th>,
    td: ({ children }) => <td className={`border ${border} px-2 py-1`}>{children}</td>,
    hr: () => <hr className={`my-3 ${border}`} />,
  };
}

// built once, not on every streamed piece
const darkComponents = makeComponents(true);
const lightComponents = makeComponents(false);

export function ChatMarkdown({ text, isDark }: { text: string; isDark: boolean }) {
  return (
    <Markdown remarkPlugins={[remarkGfm]} components={isDark ? darkComponents : lightComponents}>
      {text}
    </Markdown>
  );
}
