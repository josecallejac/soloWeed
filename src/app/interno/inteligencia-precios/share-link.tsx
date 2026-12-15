"use client";

import { useState } from "react";

export function ShareLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        aria-label="Enlace público del informe competitivo"
        className="min-w-0 flex-1 rounded-xl border border-black/12 bg-[#f6f6f3] px-4 py-3 font-mono text-xs font-semibold text-zinc-800 outline-none focus:border-accent dark:border-white/12 dark:bg-[#14141a] dark:text-white/85"
        readOnly
        value={url}
        onFocus={(event) => event.currentTarget.select()}
      />
      <button
        className="rounded-xl bg-accent px-5 py-3 text-xs font-bold text-accent-foreground transition-colors hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={copy}
        type="button"
      >
        {copied ? "Copiado" : "Copiar"}
      </button>
    </div>
  );
}
