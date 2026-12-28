import {
  BackupDownloadButton,
  ResetDataForm,
  RestoreBackupForm,
} from "@/components/forms/backup-forms";
import { SettingsForm } from "@/components/forms/settings-form";
import { PageMessages } from "@/components/page-messages";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { requireAdminPage } from "@/lib/auth-guard";
import { formatAmountInput } from "@/lib/money";
import { getSettings } from "@/lib/services/settings.service";

export const dynamic = "force-dynamic";
// Restaurar un respaldo grande puede tardar más que el límite habitual.
export const maxDuration = 60;

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; error?: string }>;
}) {
  await requireAdminPage();
  const { saved, error } = await searchParams;
  const settings = await getSettings();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Parámetros generales</h1>
        <p className="text-sm text-muted-foreground">
          Reglas de liquidación que aplican a todo el personal.
        </p>
      </div>

      <PageMessages saved={saved} error={error} />

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Configuración</CardTitle>
          <CardDescription>
            Estos valores se aplican automáticamente al generar cada liquidación mensual.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <SettingsForm
            initial={{
              businessName: settings.businessName,
              businessLegalName: settings.businessLegalName ?? "",
              receiptFooter: settings.receiptFooter,
              attendanceBonusType: settings.attendanceBonusType,
              attendanceBonusValue: formatAmountInput(settings.attendanceBonusValue),
              maxUnjustifiedAbsences: settings.maxUnjustifiedAbsences,
              maxLateArrivals: settings.maxLateArrivals,
              holidayDivisorMonthly: formatAmountInput(settings.holidayDivisorMonthly),
              sacMonths: settings.sacMonths,
            }}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Respaldo de datos</CardTitle>
          <CardDescription>
            Descarga una copia completa de los datos en un archivo. Contiene sueldos y datos
            personales: guardalo en un lugar seguro. Los certificados adjuntos no se incluyen.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <BackupDownloadButton />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Restaurar un respaldo</CardTitle>
          <CardDescription>
            Reemplaza todos los datos actuales por los del archivo. Antes se descarga una copia de
            lo que hay ahora. Los usuarios actuales conservan su acceso; los que solo estén en el
            respaldo vuelven desactivados.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <RestoreBackupForm />
        </CardContent>
      </Card>

      <Card className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base">Borrar datos</CardTitle>
          <CardDescription>
            Para sacar los datos de prueba. Antes se descarga un respaldo. Siempre se conservan los
            parámetros, los feriados y los usuarios.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ResetDataForm />
        </CardContent>
      </Card>
    </div>
  );
}
