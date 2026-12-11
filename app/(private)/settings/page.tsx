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
    </div>
  );
}
