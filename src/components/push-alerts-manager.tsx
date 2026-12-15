"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { trackAnalytics } from "@/lib/analytics";
import type { PriceAlert } from "@/lib/price-alerts";
import {
  PushClientError,
  disablePush,
  enablePush,
  getPushStatus,
  isStandaloneDisplay,
  supportsPush,
  syncPushAlerts,
} from "@/lib/push-client";

type PushManagerState = "loading" | "inactive" | "active" | "unsupported" | "disabled" | "error";

export function PushAlertsManager({ alerts }: { alerts: readonly PriceAlert[] }) {
  const [state, setState] = useState<PushManagerState>("loading");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const alertKey = useMemo(() => alerts.map((alert) => `${alert.productId}:${alert.targetPrice}`).join(","), [alerts]);
  const lastSyncAt = useRef(0);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      if (!supportsPush()) {
        setState("unsupported");
        return;
      }
      try {
        const status = await getPushStatus();
        if (cancelled) return;
        if (!status.available) {
          setState("disabled");
          setMessage("Las notificaciones reales todavía no están habilitadas en el servidor.");
        } else {
          setState(status.subscribed ? "active" : "inactive");
          setMessage("");
        }
      } catch (error) {
        if (!cancelled) {
          setState("error");
          setMessage(error instanceof Error ? error.message : "No se pudo consultar el push.");
        }
      }
    }
    void load();
    const refresh = () => { void load(); };
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, []);

  useEffect(() => {
    if (state !== "active" || !supportsPush()) return;
    const performSync = (force: boolean) => {
      const now = Date.now();
      if (!force && now - lastSyncAt.current < 30_000) return;
      lastSyncAt.current = now;
      void syncPushAlerts(alerts)
        .then((result) => {
          setMessage(result.ignoredProductIds?.length ? "Algunas alertas apuntan a productos que ya no están disponibles." : "Alertas sincronizadas.");
        })
        .catch((error: unknown) => {
          if (error instanceof PushClientError && error.code === "gone") {
            setState("inactive");
            setMessage("La suscripción de este dispositivo ya no existe. Activa nuevamente las notificaciones.");
            return;
          }
          setMessage(error instanceof Error ? `Sincronización pendiente: ${error.message}` : "Sincronización pendiente.");
        });
    };
    const refreshOnResume = () => performSync(false);
    const timer = window.setTimeout(() => performSync(true), 250);
    window.addEventListener("focus", refreshOnResume);
    window.addEventListener("online", refreshOnResume);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refreshOnResume);
      window.removeEventListener("online", refreshOnResume);
    };
  }, [alertKey, alerts, state]);

  async function activate() {
    if (alerts.length === 0) {
      setMessage("Guarda al menos una alerta local antes de activar las notificaciones.");
      return;
    }
    setBusy(true);
    setMessage("Solicitando permiso y preparando este dispositivo…");
    try {
      const result = await enablePush(alerts);
      setState("active");
      setMessage(result.ignoredProductIds?.length ? "Push activo; algunas alertas antiguas fueron omitidas." : "Push activo en este dispositivo.");
      trackAnalytics("push-alertas-activado", { alertas: result.alertCount });
    } catch (error) {
      const pushError = error instanceof PushClientError ? error : null;
      if (pushError?.code === "unsupported") setState("unsupported");
      if (pushError?.code === "denied") setState("inactive");
      setMessage(error instanceof Error ? error.message : "No se pudo activar el push.");
    } finally {
      setBusy(false);
    }
  }

  async function deactivate() {
    setBusy(true);
    setMessage("Desactivando notificaciones en este dispositivo…");
    try {
      await disablePush();
      setState("inactive");
      setMessage("Push desactivado. Tus alertas locales siguen guardadas.");
      trackAnalytics("push-alertas-desactivado", { alertas: alerts.length });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "No se pudo desactivar el push.");
    } finally {
      setBusy(false);
    }
  }

  const title = state === "active" ? "Notificaciones reales activas" : "Recibe el aviso aunque no estés mirando SoloWeed";
  const description = state === "active"
    ? "Este dispositivo revisará tus alertas después de cada actualización diaria del catálogo."
    : "Tus alertas locales seguirán funcionando. Activa el permiso solo si quieres recibir un push cuando el precio cruce tu objetivo.";

  return (
    <section aria-label="Notificaciones de alertas" className="mb-6 rounded-3xl border border-accent/35 bg-accent/10 p-5 dark:bg-accent/[0.08]">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-accent-text">Push por dispositivo</p>
          <h2 className="mt-2 text-xl font-black tracking-tight">{title}</h2>
          <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-white/60">{description}</p>
          {state === "unsupported" ? <p className="mt-2 text-xs font-bold text-amber-700 dark:text-amber-300">{isStandaloneDisplay() ? "Este navegador no ofrece Push API." : "En iPhone/iPad, agrega SoloWeed a la pantalla de inicio y vuelve a abrirlo desde allí."}</p> : null}
          {message ? <p aria-live="polite" className="mt-2 text-xs font-bold text-slate-600 dark:text-white/65">{message}</p> : null}
        </div>
        <div className="shrink-0">
          {state === "loading" ? <span aria-live="polite" className="text-xs font-black uppercase tracking-wider text-slate-500">Comprobando…</span> : null}
          {state === "active" ? <button className="rounded-xl border border-slate-300 bg-white/80 px-4 py-2.5 text-xs font-black uppercase tracking-wider text-slate-700 transition hover:border-red-400 hover:text-red-600 dark:border-white/15 dark:bg-white/5 dark:text-white/75 dark:hover:text-red-300" disabled={busy} onClick={() => void deactivate()} type="button">{busy ? "Procesando…" : "Desactivar push"}</button> : null}
          {state === "inactive" || state === "error" ? <button className="rounded-xl bg-accent px-4 py-2.5 text-xs font-black uppercase tracking-wider text-[#070709] transition hover:bg-[#d4ff4b] disabled:opacity-50" disabled={busy || alerts.length === 0} onClick={() => void activate()} type="button">{busy ? "Procesando…" : "Activar notificaciones"}</button> : null}
          {state === "disabled" ? <span className="text-xs font-black uppercase tracking-wider text-slate-500">Próximamente</span> : null}
          {state === "unsupported" ? <span className="text-xs font-black uppercase tracking-wider text-slate-500">No disponible</span> : null}
        </div>
      </div>
    </section>
  );
}
