"use client";

import { useState } from "react";

const TOKEN = /("(?:[^"\\]|\\.)*")(\s*:)?|(-?\d+(?:\.\d+)?)|\b(true|false|null)\b/g;

type Segment = { text: string; className: string };

function tokenize(source: string): Segment[] {
  const segments: Segment[] = [];
  let lastIndex = 0;

  for (const match of source.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > lastIndex) {
      segments.push({ text: source.slice(lastIndex, index), className: "text-ink/70" });
    }

    if (match[1]) {
      const isKey = Boolean(match[2]);
      segments.push({
        text: match[1],
        className: isKey ? "text-sky-300" : "text-emerald-300",
      });
      if (match[2]) segments.push({ text: match[2], className: "text-ink/50" });
    } else if (match[3]) {
      segments.push({ text: match[3], className: "text-amber-300" });
    } else if (match[4]) {
      segments.push({ text: match[4], className: "text-fuchsia-300" });
    }

    lastIndex = index + match[0].length;
  }

  if (lastIndex < source.length) {
    segments.push({ text: source.slice(lastIndex), className: "text-ink/70" });
  }
  return segments;
}

export function CodeBlock({ code, filename }: { code: string; filename: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border border-line bg-[#0b0d13]">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <span className="font-mono text-xs text-muted">{filename}</span>
        <button
          type="button"
          onClick={copy}
          className="rounded-md border border-line px-2.5 py-1 text-xs font-medium text-ink/80 transition hover:border-accent/60 hover:text-accent focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <pre className="max-h-96 overflow-auto p-4 font-mono text-xs leading-relaxed">
        <code>
          {tokenize(code).map((segment, index) => (
            <span key={index} className={segment.className}>
              {segment.text}
            </span>
          ))}
        </code>
      </pre>
    </div>
  );
}
