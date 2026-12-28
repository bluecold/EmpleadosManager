"use client";

import { startTransition, useActionState, useState, type FormEvent } from "react";
import { Download, Loader2 } from "lucide-react";

import { resetDataAction, restoreBackupAction } from "@/actions/backup.actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormError } from "./form-error";

/** Vercel rechaza envíos de más de 4,5 MB. */
const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

async function downloadBackup() {
  const response = await fetch("/api/backup", { cache: "no-store" });
  // Con la sesión vencida, la respuesta es la página de login y no el archivo.
  if (!response.ok || response.headers.get("Content-Type") !== "application/gzip") {
    const body = await response.json().catch(() => null);
    throw new Error(body?.error ?? "No se pudo generar el respaldo. Volvé a ingresar y probá de nuevo.");
  }
  const name = /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name ?? "respaldo-sueldos.json.gz";
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function messageOf(error: unknown) {
  return error instanceof Error ? error.message : "Ocurrió un error inesperado.";
}

export function BackupDownloadButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleClick() {
    setPending(true);
    setError(null);
    try {
      await downloadBackup();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <FormError message={error} />
      <Button type="button" onClick={handleClick} disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : <Download />}
        {pending ? "Generando…" : "Descargar respaldo"}
      </Button>
    </div>
  );
}

/** Descarga una copia de los datos actuales y, solo si se generó bien, envía la acción. */
function useBackupThenSubmit(action: typeof resetDataAction) {
  const [state, dispatch, submitting] = useActionState(action, null);
  const [backingUp, setBackingUp] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setLocalError(null);

    const file = formData.get("file");
    if (file instanceof File && file.size > MAX_UPLOAD_BYTES) {
      setLocalError("El archivo supera el límite de 4 MB.");
      return;
    }

    setBackingUp(true);
    try {
      await downloadBackup();
      startTransition(() => dispatch(formData));
    } catch (e) {
      setLocalError(`${messageOf(e)} No se modificó ningún dato.`);
    } finally {
      setBackingUp(false);
    }
  }

  return {
    onSubmit,
    pending: backingUp || submitting,
    error: localError ?? (!backingUp && state && !state.ok ? state.error : null),
  };
}

function ConfirmationField({ id, word }: { id: string; word: string }) {
  return (
    <div className="max-w-xs space-y-2">
      <Label htmlFor={id}>Para confirmar, escribí {word}</Label>
      <Input
        id={id}
        name="confirmation"
        required
        autoComplete="off"
        pattern={`\\s*(${word}|${word.toLowerCase()})\\s*`}
        title={`Escribí ${word}`}
      />
    </div>
  );
}

export function RestoreBackupForm() {
  const { onSubmit, pending, error } = useBackupThenSubmit(restoreBackupAction);

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError message={error} />
      <div className="max-w-md space-y-2">
        <Label htmlFor="backupFile">Archivo de respaldo (.json.gz)</Label>
        <Input id="backupFile" name="file" type="file" accept=".gz,application/gzip" required />
      </div>
      <ConfirmationField id="restoreConfirmation" word="RESTAURAR" />
      <Button type="submit" variant="destructive" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {pending ? "Restaurando…" : "Restaurar respaldo"}
      </Button>
    </form>
  );
}

const RESET_OPTIONS = [
  {
    value: "all",
    label: "Todo, para empezar de cero",
    detail: "Borra empleados, sucursales y todos los movimientos.",
  },
  {
    value: "movements",
    label: "Solo los movimientos",
    detail:
      "Borra planificación, asistencia, vacaciones, adelantos, liquidaciones y ventas. Conserva empleados y sucursales.",
  },
];

export function ResetDataForm() {
  const { onSubmit, pending, error } = useBackupThenSubmit(resetDataAction);

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <FormError message={error} />
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Qué borrar</legend>
        {RESET_OPTIONS.map((option) => (
          <label
            key={option.value}
            className="flex cursor-pointer items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm hover:bg-accent"
          >
            <input
              type="radio"
              name="scope"
              value={option.value}
              required
              className="mt-0.5 size-4 accent-primary"
            />
            <span>
              <span className="font-medium">{option.label}</span>
              <span className="block text-muted-foreground">{option.detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <ConfirmationField id="resetConfirmation" word="BORRAR" />
      <Button type="submit" variant="destructive" disabled={pending}>
        {pending ? <Loader2 className="animate-spin" /> : null}
        {pending ? "Borrando…" : "Borrar datos"}
      </Button>
    </form>
  );
}
