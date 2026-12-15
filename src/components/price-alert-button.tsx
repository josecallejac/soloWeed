"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { useStoredCollection } from "@/hooks/use-stored-collection";
import { trackAnalytics } from "@/lib/analytics";
import { MAX_PRICE_ALERTS, MAX_PRICE_ALERT_TARGET, PRICE_ALERTS_COLLECTION, type PriceAlert } from "@/lib/price-alerts";
import { syncPushAlertsIfSubscribed } from "@/lib/push-client";

type PriceAlertButtonProps = {
  item: Omit<PriceAlert, "createdAt">;
  compact?: boolean;
};

export function PriceAlertButton({ item, compact = false }: PriceAlertButtonProps) {
  const { items: alerts, storageError, update } = useStoredCollection(PRICE_ALERTS_COLLECTION);
  const [isEditing, setIsEditing] = useState(false);
  const [target, setTarget] = useState("");
  const [message, setMessage] = useState("");
  const editorId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const alert = alerts.find((entry) => entry.productId === item.productId) ?? null;

  useEffect(() => {
    if (!isEditing) return;
    function handleOutsideClick(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsEditing(false);
      }
    }
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isEditing]);

  useEffect(() => {
    if (!message || isEditing) return;
    const timer = window.setTimeout(() => setMessage(""), 4000);
    return () => window.clearTimeout(timer);
  }, [message, isEditing]);

  function openEditor() {
    setTarget(alert ? String(alert.targetPrice) : item.currentPrice > 0 ? String(Math.round(item.currentPrice * 0.9)) : "");
    setMessage("");
    setIsEditing(true);
  }

  function closeEditor() {
    setIsEditing(false);
    triggerRef.current?.focus();
  }

  function removeAlert() {
    const result = update((current) => current.filter((entry) => entry.productId !== item.productId));
    if (!result.ok) return;
    closeEditor();
    setMessage("Alerta eliminada.");
    void syncPushAlertsIfSubscribed(result.items);
    trackAnalytics("alerta-eliminada", { categoria: item.category, producto_id: item.productId });
  }

  function saveAlert(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const cleaned = target.replace(/[.\s$]/g, "");
    const targetPrice = /^\d+$/.test(cleaned) ? Number(cleaned) : Number.NaN;
    if (!Number.isInteger(targetPrice) || targetPrice <= 0 || targetPrice > MAX_PRICE_ALERT_TARGET) {
      setMessage("Ingresa un precio objetivo válido en CLP (sin puntos ni decimales).");
      return;
    }
    if (!alert && alerts.length >= MAX_PRICE_ALERTS) {
      setMessage(`Puedes guardar hasta ${MAX_PRICE_ALERTS} alertas.`);
      return;
    }

    const nextAlert: PriceAlert = {
      ...item,
      targetPrice,
      createdAt: alert?.createdAt ?? new Date().toISOString(),
    };
    const result = update((current) => [nextAlert, ...current.filter((entry) => entry.productId !== item.productId)]);
    if (!result.ok) return;

    closeEditor();
    setMessage("Alerta guardada en este navegador.");
    void syncPushAlertsIfSubscribed(result.items);
    trackAnalytics(alert ? "alerta-editada" : "alerta-creada", {
      categoria: item.category,
      producto_id: item.productId,
    });
  }

  const feedback = storageError || message;

  return (
    <div className="relative" ref={containerRef}>
      <button
        aria-controls={editorId}
        aria-expanded={isEditing}
        aria-label={alert ? `Editar alerta de precio para ${item.title}` : `Crear alerta de precio para ${item.title}`}
        className={compact
          ? `inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${alert ? "border-accent bg-accent text-accent-foreground" : "border-black/12 bg-white text-zinc-800 hover:border-accent dark:border-white/15 dark:bg-[#14141a] dark:text-white/80 dark:hover:border-accent"}`
          : "rounded-xl border border-black/12 px-3 py-2 text-xs font-semibold text-zinc-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent dark:border-white/15 dark:text-white/80"}
        onClick={openEditor}
        ref={triggerRef}
        type="button"
      >
        <svg aria-hidden="true" className="size-4" fill={alert ? "currentColor" : "none"} viewBox="0 0 24 24">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9ZM10 21h4" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" />
        </svg>
        {alert ? "Alerta activa" : "Avisarme"}
      </button>
      {isEditing ? (
        <form
          aria-label={`Configurar alerta para ${item.title}`}
          className="absolute left-0 top-[calc(100%+0.5rem)] z-40 w-64 max-w-[calc(100vw-2rem)] rounded-2xl border border-black/12 bg-white p-4 shadow-2xl sm:left-auto sm:right-0 dark:border-white/12 dark:bg-[#101016]"
          id={editorId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.preventDefault();
              closeEditor();
            }
          }}
          onSubmit={saveAlert}
          role="dialog"
        >
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-white/75">Avisarme bajo</p>
          <label className="mt-3 block">
            <span className="sr-only">Precio objetivo en pesos chilenos</span>
            <input
              autoFocus
              className="w-full rounded-xl border border-black/15 bg-[#f6f6f3] px-3 py-2 font-mono text-sm font-bold outline-none focus:border-accent dark:border-white/15 dark:bg-white/5 dark:text-white"
              inputMode="numeric"
              min="1"
              onChange={(event) => setTarget(event.target.value)}
              placeholder="Ej. 19990"
              step="1"
              type="number"
              value={target}
            />
          </label>
          <p className="mt-2 text-[11px] leading-4 text-zinc-500 dark:text-white/50">
            Se guarda localmente y se sincroniza si tienes push activo en{" "}
            <Link className="underline hover:text-zinc-900 dark:hover:text-accent-text" href="/alertas">
              /alertas
            </Link>
            .
          </p>
          <div className="mt-3 flex justify-end gap-2">
            {alert ? <button className="mr-auto rounded-lg px-2.5 py-1.5 text-[11px] font-bold text-red-600 hover:underline dark:text-red-300" onClick={removeAlert} type="button">Eliminar</button> : null}
            <button className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 dark:text-white/60 dark:hover:text-white" onClick={closeEditor} type="button">Cancelar</button>
            <button className="rounded-lg bg-accent px-3 py-1.5 text-[11px] font-bold text-accent-foreground hover:bg-accent-hover" type="submit">Guardar</button>
          </div>
          {feedback ? <p aria-live="polite" className="mt-2 text-[11px] font-semibold text-red-600 dark:text-red-300">{feedback}</p> : null}
        </form>
      ) : feedback ? <p aria-live="polite" className="absolute left-0 top-[calc(100%+0.5rem)] z-30 whitespace-nowrap rounded-lg bg-[#09090b] px-3 py-2 text-[11px] font-semibold text-white shadow-lg sm:left-auto sm:right-0 dark:bg-white dark:text-[#09090b]">{feedback}</p> : null}
    </div>
  );
}
