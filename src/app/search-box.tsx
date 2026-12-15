"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { trackAnalytics } from "@/lib/analytics";

const DEBOUNCE_MS = 300;

type SearchBoxProps = {
  query: string;
};

type SearchSuggestion = {
  id: string;
  label: string;
  detail: string;
  href: string | null;
  type: "producto" | "marca" | "categoría";
};

export function SearchBox({ query }: SearchBoxProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [value, setValue] = useState(query);
  const [isPending, startTransition] = useTransition();
  const [suggestions, setSuggestions] = useState<SearchSuggestion[]>([]);
  const [isSuggestionsOpen, setIsSuggestionsOpen] = useState(false);
  const [activeSuggestionIndex, setActiveSuggestionIndex] = useState(-1);
  const [suggestionsError, setSuggestionsError] = useState("");
  const [isSuggestionsLoading, setIsSuggestionsLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputValueRef = useRef(value);
  const suggestionsRef = useRef<SearchSuggestion[]>([]);
  const suggestionsLoadingRef = useRef(false);
  const listboxId = `${useId()}-catalog-search-suggestions`;

  const urlQuery = searchParams.get("q") ?? "";

  // Sincroniza el input cuando la URL cambia desde fuera (ej. limpiar filtros),
  // pero nunca mientras el usuario está escribiendo: el replace debounced llega
  // atrasado respecto al tipeo y pisaría los últimos caracteres.
  useEffect(() => {
    if (document.activeElement !== inputRef.current) {
      setValue(urlQuery);
    }
  }, [urlQuery]);

  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  useEffect(() => {
    const normalized = value.trim();
    if (normalized.length < 2) {
      suggestionsRef.current = [];
      suggestionsLoadingRef.current = false;
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      suggestionsLoadingRef.current = true;
      suggestionsRef.current = [];
      setSuggestions([]);
      setActiveSuggestionIndex(-1);
      setSuggestionsError("");
      setIsSuggestionsLoading(true);
      try {
        const response = await fetch(`/api/suggestions?q=${encodeURIComponent(normalized)}`, { signal: controller.signal });
        if (!response.ok) throw new Error("No se pudieron cargar las sugerencias.");
        const payload = (await response.json()) as { suggestions?: SearchSuggestion[] };
        const nextSuggestions = Array.isArray(payload.suggestions) ? payload.suggestions : [];
        suggestionsRef.current = nextSuggestions;
        setSuggestions(nextSuggestions);
        setIsSuggestionsOpen(document.activeElement === inputRef.current);
      } catch (reason: unknown) {
        if (!controller.signal.aborted) {
          setSuggestions([]);
          setSuggestionsError(reason instanceof Error ? reason.message : "No se pudieron cargar las sugerencias.");
        }
      } finally {
        suggestionsLoadingRef.current = false;
        if (!controller.signal.aborted) setIsSuggestionsLoading(false);
      }
    }, 180);

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [value]);

  function buildUrl(nextQuery: string) {
    const params = new URLSearchParams(searchParams.toString());
    if (nextQuery) params.set("q", nextQuery);
    else params.delete("q");
    params.delete("page");
    const qs = params.toString();
    return qs ? `/?${qs}` : "/";
  }

  function navigate(nextQuery: string, mode: "replace" | "push") {
    const url = buildUrl(nextQuery);
    startTransition(() => {
      if (mode === "push") router.push(url, { scroll: false });
      else router.replace(url, { scroll: false });
    });
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const next = event.target.value;
    inputValueRef.current = next;
    setValue(next);
    setIsSuggestionsOpen(true);
    setActiveSuggestionIndex(-1);
    setSuggestionsError("");
    suggestionsRef.current = [];
    suggestionsLoadingRef.current = next.trim().length >= 2;
    if (next.trim().length < 2) {
      setSuggestions([]);
      setIsSuggestionsLoading(false);
    }
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      // Keep a valid suggestion selection authoritative. While the lookup is
      // loading (or has results), do not let the debounced query replace race
      // with the keyboard/click navigation to the selected product.
      if (
        next.trim() !== urlQuery &&
        inputValueRef.current.trim() === next.trim() &&
        !suggestionsLoadingRef.current &&
        suggestionsRef.current.length === 0
      ) {
        navigate(next.trim(), "replace");
      }
    }, DEBOUNCE_MS);
  }

  function handleClear() {
    setValue("");
    inputValueRef.current = "";
    suggestionsRef.current = [];
    suggestionsLoadingRef.current = false;
    setSuggestions([]);
    setSuggestionsError("");
    setIsSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (inputRef.current) inputRef.current.focus();
    navigate("", "replace");
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (debounceRef.current) clearTimeout(debounceRef.current);
    const submittedValue = new FormData(event.currentTarget).get("q");
    const submittedQuery = typeof submittedValue === "string" ? submittedValue.trim() : value.trim();
    trackAnalytics("busqueda-enviada", { origen: "portada", tiene_consulta: submittedQuery.length > 0 });
    setIsSuggestionsOpen(false);
    navigate(submittedQuery, "push");
  }

  function selectSuggestion(suggestion: SearchSuggestion) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setIsSuggestionsOpen(false);
    setActiveSuggestionIndex(-1);
    trackAnalytics("sugerencia-elegida", { tipo: suggestion.type });
    if (suggestion.href) {
      startTransition(() => router.push(suggestion.href!, { scroll: true }));
      return;
    }
    setValue(suggestion.label);
    navigate(suggestion.label, "push");
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      setIsSuggestionsOpen(false);
      setActiveSuggestionIndex(-1);
      return;
    }

    if (suggestions.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsSuggestionsOpen(true);
      setActiveSuggestionIndex((current) => current >= suggestions.length - 1 ? 0 : current + 1);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setIsSuggestionsOpen(true);
      setActiveSuggestionIndex((current) => current <= 0 ? suggestions.length - 1 : current - 1);
      return;
    }

    if (event.key === "Enter" && isSuggestionsOpen && activeSuggestionIndex >= 0) {
      event.preventDefault();
      selectSuggestion(suggestions[activeSuggestionIndex]);
    }
  }

  return (
    <form
      action={buildUrl("")}
      className="grid gap-2.5 rounded-2xl border border-black/12 bg-white p-2.5 shadow-[0_20px_44px_-20px_rgba(9,9,11,0.16)] transition-colors duration-300 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/40 dark:border-white/12 dark:bg-[#0c0c10] dark:shadow-[0_24px_48px_-20px_rgba(0,0,0,0.75)] sm:grid-cols-[1fr_auto]"
      method="get"
      onSubmit={handleSubmit}
      role="search"
    >
      <div className="relative flex min-w-0 items-center">
        <div className="pointer-events-none absolute left-4 text-zinc-400 dark:text-white/40">
          <svg aria-hidden="true" className="size-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
        </div>
        <input
          className="min-h-[52px] w-full rounded-xl border border-black/8 bg-[#f6f6f3] pl-11 pr-14 text-sm font-medium text-[#09090b] outline-none placeholder:text-zinc-500 focus:border-accent dark:border-white/8 dark:bg-[#14141a] dark:text-white dark:placeholder:text-white/35 sm:text-base transition-colors"
          name="q"
          placeholder="Busca bongs, Mighty+, RAW, moledores..."
          ref={inputRef}
          value={value}
          onChange={handleChange}
          autoComplete="off"
          aria-label="Buscar productos"
          aria-activedescendant={isSuggestionsOpen && activeSuggestionIndex >= 0 ? `${listboxId}-option-${activeSuggestionIndex}` : undefined}
          aria-autocomplete="list"
          aria-busy={isSuggestionsLoading}
          aria-controls={listboxId}
          aria-expanded={isSuggestionsOpen && suggestions.length > 0}
          role="combobox"
          onFocus={() => setIsSuggestionsOpen(suggestions.length > 0 || Boolean(suggestionsError))}
          onBlur={() => {
            setIsSuggestionsOpen(false);
            setActiveSuggestionIndex(-1);
          }}
          onKeyDown={handleKeyDown}
        />
        {value ? (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-11 grid size-8 place-items-center rounded-lg text-zinc-400 transition-colors hover:bg-black/5 hover:text-[#09090b] dark:text-white/40 dark:hover:bg-white/10 dark:hover:text-white"
            title="Limpiar búsqueda"
            aria-label="Limpiar búsqueda"
          >
            <svg aria-hidden="true" className="size-4" fill="none" viewBox="0 0 16 16">
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeLinecap="round" strokeWidth="1.7" />
            </svg>
          </button>
        ) : null}
        {isPending ? (
          <span
            aria-label="Buscando"
            className="absolute right-3.5 size-4 animate-spin rounded-full border-2 border-accent/30 border-t-accent"
            role="status"
          />
        ) : null}
        {isSuggestionsOpen && suggestions.length > 0 ? (
          <div
            className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-40 overflow-hidden rounded-2xl border border-black/12 bg-white shadow-[0_24px_48px_-16px_rgba(9,9,11,0.2)] dark:border-white/12 dark:bg-[#101016] dark:shadow-[0_24px_48px_-16px_rgba(0,0,0,0.85)]"
            id={listboxId}
            role="listbox"
          >
            {suggestions.map((suggestion, index) => (
              <button
                className={`flex w-full items-start justify-between gap-4 border-b border-black/6 px-4 py-3 text-left transition-colors last:border-0 dark:border-white/6 ${
                  index === activeSuggestionIndex
                    ? "bg-accent/15 text-[#09090b] dark:bg-accent/15 dark:text-white"
                    : "hover:bg-[#f6f6f3] dark:hover:bg-white/5"
                }`}
                id={`${listboxId}-option-${index}`}
                key={suggestion.id}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveSuggestionIndex(index)}
                onClick={() => selectSuggestion(suggestion)}
                aria-selected={index === activeSuggestionIndex}
                role="option"
                type="button"
              >
                <span className="min-w-0">
                  <span className="block truncate text-sm font-bold text-[#09090b] dark:text-white">{suggestion.label}</span>
                  <span className="mt-0.5 block truncate font-mono text-[11px] text-zinc-500 dark:text-white/45">{suggestion.detail || "Ver producto"}</span>
                </span>
                <span className="shrink-0 rounded-md border border-black/10 bg-[#f6f6f3] px-2 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-700 dark:border-white/10 dark:bg-[#14141a] dark:text-accent-text">
                  {suggestion.type}
                </span>
              </button>
            ))}
          </div>
        ) : null}
        {isSuggestionsOpen && suggestionsError ? (
          <p aria-live="polite" className="absolute left-0 right-0 top-[calc(100%+0.5rem)] z-40 rounded-xl border border-amber-500/40 bg-white px-4 py-3 text-xs font-semibold text-amber-800 shadow-xl dark:bg-[#101016] dark:text-amber-200">
            {suggestionsError} Puedes buscar igualmente con Enter.
          </p>
        ) : null}
      </div>
      <button
        className="min-h-[52px] rounded-xl bg-accent px-6 text-sm font-bold text-accent-foreground transition-colors duration-200 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        type="submit"
      >
        Buscar ofertas
      </button>
    </form>
  );
}
