"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Delete, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { loginTerminal } from "../actions";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "del"];

const STORE_KEY = "vp_store_code";
const STORAGE_VERSION_KEY = "vp_storage_v";
const STORAGE_VERSION = "2";

/**
 * Limpieza de datos locales de versiones anteriores: borra toda clave "vp_*" guardada
 * por builds viejos (códigos de tienda de demos anteriores, etc.) excepto la preferencia de voz.
 */
function migrateLocalStorage() {
  try {
    if (localStorage.getItem(STORAGE_VERSION_KEY) === STORAGE_VERSION) return;
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("vp_") && key !== "vp_voice") localStorage.removeItem(key);
    }
    localStorage.setItem(STORAGE_VERSION_KEY, STORAGE_VERSION);
  } catch {}
}

export function PinForm({ urlStoreCode, fallbackStoreCode }: { urlStoreCode: string | null; fallbackStoreCode: string }) {
  const [state, action, pending] = useActionState(loginTerminal, undefined);
  const [pin, setPin] = useState("");
  const [storeCode, setStoreCode] = useState(urlStoreCode ?? fallbackStoreCode);
  const formRef = useRef<HTMLFormElement>(null);

  // Prioridad: ?tienda= en la URL → último código usado en este equipo → demo (solo desarrollo)
  useEffect(() => {
    migrateLocalStorage();
    if (urlStoreCode) return;
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (saved) setStoreCode(saved);
    } catch {}
  }, [urlStoreCode]);

  function rememberStore() {
    try {
      localStorage.setItem(STORE_KEY, storeCode.trim().toLowerCase());
    } catch {}
  }

  function press(k: string) {
    if (pending) return;
    if (k === "del") return setPin((p) => p.slice(0, -1));
    if (!k || pin.length >= 6) return;
    setPin((p) => p + k);
  }

  return (
    <form
      ref={formRef}
      action={action}
      className="space-y-6"
      onSubmit={() => {
        rememberStore();
        setTimeout(() => setPin(""), 50);
      }}
    >
      <div className="space-y-1.5">
        <label htmlFor="storeCode" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Código de tienda
        </label>
        <Input
          id="storeCode"
          name="storeCode"
          value={storeCode}
          onChange={(e) => setStoreCode(e.target.value)}
          required
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          className="h-12 text-center font-mono text-lg"
        />
      </div>

      <input type="hidden" name="pin" value={pin} />
      <div className="flex justify-center gap-3" aria-label="PIN">
        {Array.from({ length: Math.max(4, pin.length) }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "size-4 rounded-full border-2 border-white/30 transition",
              i < pin.length && "border-signal bg-signal",
            )}
          />
        ))}
      </div>

      <div className="grid grid-cols-3 gap-3">
        {KEYS.map((k, i) =>
          k === "" ? (
            <span key={i} />
          ) : (
            <button
              key={i}
              type="button"
              onClick={() => press(k)}
              className="flex h-16 items-center justify-center rounded-2xl bg-white/5 font-mono text-2xl font-semibold transition active:scale-95 active:bg-white/15"
              aria-label={k === "del" ? "Borrar" : k}
            >
              {k === "del" ? <Delete className="size-6" /> : k}
            </button>
          ),
        )}
      </div>

      {state?.error && <p className="text-center text-sm font-medium text-danger">{state.error}</p>}

      <button
        type="submit"
        disabled={pin.length < 4 || pending}
        className="flex h-14 w-full items-center justify-center gap-2 rounded-2xl bg-signal text-lg font-bold text-ink transition disabled:opacity-40"
      >
        {pending && <Loader2 className="size-5 animate-spin" />} Abrir caja
      </button>
    </form>
  );
}
