import { startTransition, type FormEvent } from "react";

/**
 * Props de `<form>` para usar con `useActionState` sin perder lo cargado.
 *
 * React 19 reinicia los campos al terminar una acción de formulario, aunque
 * devuelva un error de validación. Al despacharla desde `onSubmit` no lo hace.
 * `action` se conserva para que el envío funcione antes de la hidratación.
 */
export function keepFormValues(formAction: (formData: FormData) => void) {
  return {
    action: formAction,
    onSubmit: (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget);
      startTransition(() => formAction(formData));
    },
  };
}
