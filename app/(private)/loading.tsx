import { Card, CardContent, CardHeader } from "@/components/ui/card";

/**
 * Skeleton compartido para rutas privadas: habilita transiciones inmediatas
 * al navegar desde la sidebar mientras los Server Components cargan datos.
 */
export default function PrivateLoading() {
  return (
    <div
      className="mx-auto max-w-6xl space-y-6 motion-safe:animate-pulse"
      role="status"
      aria-label="Cargando sección…"
    >
      <div className="space-y-2">
        <div className="h-7 w-48 rounded-md bg-muted" />
        <div className="h-4 w-80 max-w-full rounded-md bg-muted" />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Card key={i}>
            <CardContent className="space-y-2 pt-5">
              <div className="h-3 w-24 rounded bg-muted" />
              <div className="h-6 w-32 rounded bg-muted" />
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader className="space-y-2">
          <div className="h-5 w-44 rounded bg-muted" />
          <div className="h-3.5 w-64 max-w-full rounded bg-muted" />
        </CardHeader>
        <CardContent className="space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-9 w-full rounded bg-muted/70" />
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
