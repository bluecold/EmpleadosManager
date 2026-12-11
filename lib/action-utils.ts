/** Estado compartido de los formularios con useActionState. */
export type ActionState =
  | { ok: true }
  | { ok: false; error: string }
  | null;

export function errorState(error: unknown): ActionState {
  return {
    ok: false,
    error: error instanceof Error ? error.message : "Ocurrió un error inesperado.",
  };
}

export function formString(formData: FormData, key: string): string {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
}
