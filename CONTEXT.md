# CONTEXT.md — Memoria del proyecto

> **Propósito:** que cualquier desarrollador o IA que retome este proyecto entienda
> qué es, qué está hecho, cómo está construido, qué decisiones se tomaron y qué falta,
> sin tener que reconstruir el historial desde el código.
>
> **Última actualización:** 2026-12-10 · **Estado:** Fases 1–6 + hardening de seguridad,
> optimización de rendimiento y mejoras post-MVP completadas y verificadas.
> **Pendiente principal:** inicializar Git, migraciones formales, datos reales y deploy en Vercel (ver §11).

---

## 0. TL;DR

- Web app (Next.js 15 + TypeScript) de **gestión de empleados, asistencia y
  liquidación interna de sueldos** para una PyME comercial argentina: ~11 empleados,
  3 sucursales, turnos 7 días/semana con francos rotativos.
- Liquidación **interna**: sin ARCA/AFIP, sin cargas sociales. Los PDF son
  *comprobantes internos de pago*, nunca recibos fiscales.
- Persistencia: **PostgreSQL (Supabase)** vía Prisma. Auth: **Supabase Auth**
  (validación JWT local con `getClaims()`). Storage: **Supabase Storage** privado
  (`attendance-attachments`). Deploy objetivo: **Vercel** (runtime Node.js).
- **Alcance completado:** las 6 fases originales + hardening RLS en las 12 tablas,
  optimización de navegación (`getClaims()`, `React.cache()`, `loading.tsx`,
  `--turbopack`, eliminación de waterfalls), **anulación y auditoría de pagos**
  (`PayrollPayment`), **rol Encargado de sucursal** (`branch_manager` + `/users`),
  **adjuntos de certificados en Storage**, **reportes históricos comparativos** y
  **carga rápida de feriados nacionales futuros**.
- **Conexión actual:** conectado al proyecto **`EmpleadosManager`** en Supabase
  (**`sa-east-1` — São Paulo**, ~46 ms por consulta con Session pooler `:5432` +
  Prisma `relationJoins` + caché en servidor `lib/server-cache.ts`), con RLS en las
  12 tablas y bucket privado `attendance-attachments`.
- **Verificación actual:** `prisma generate` ✅ · `test` **62/62** (11 archivos) ✅ ·
  `typecheck` ✅ · `lint` ✅ · Supabase Advisors (0 `ERROR` / 0 `WARN` de seguridad,
  0 FKs sin índice) ✅.

---

## 1. Contexto de negocio y alcance

### 1.1 Objetivo

Que **cargar las novedades del día tome segundos** y **liquidar el mes completo tome
menos de 15 minutos**, sin la complejidad de un ERP. Las pantallas críticas son la
grilla semanal de asistencia (carga rápida + excepciones + adjuntos) y la
pre-liquidación/pagos mensuales.

### 1.2 Usuarios

| Rol | Estado | Descripción |
|---|---|---|
| **Administrador** (dueño) | ✅ Implementado | Acceso total: dashboard, empleados, sucursales, feriados, parámetros, asistencia, vacaciones, adelantos, liquidación, reportes, PDF/Excel y gestión de usuarios (`/users`). |
| **Encargado de sucursal** (`branch_manager`) | ✅ Implementado | Acceso acotado a **Asistencia y turnos** y **Vacaciones** únicamente de su sucursal asignada. Sin acceso a sueldos, legajos, adelantos, liquidaciones ni reportes (cualquier ruta admin redirige a `/attendance`). |

No hay usuarios-empleados: el personal liquidado **no** inicia sesión en la app.

### 1.3 Alcance explícito / no-alcance

- ✅ Liquidación interna transparente: haberes, feriados, presentismo, plus
  vacacional, SAC, bonos, adelantos, descuentos manuales, pagos parciales y
  anulaciones auditadas.
- ✅ Adjuntos privados (certificados PDF/JPG/PNG/WEBP hasta 5 MB) en partes diarios
  de asistencia vía Supabase Storage.
- ✅ Reportes históricos comparativos mes a mes (evolución de costo, variación %,
  ausentismo y desglose por sucursal).
- ✅ Carga rápida de los 17 feriados nacionales argentinos (incluye cálculo exacto de
  Pascua/Carnaval/Semana Santa) para cualquier año futuro.
- ❌ Sin integración ARCA/AFIP, sin aportes jubilatorios/obra social/sindicato, sin
  libro de sueldos oficial, sin emisión fiscal.
- ❌ Sin fórmula de horas extra: si aparecen, se cargan como `other_addition`.
- Idioma/formatos: interfaz 100% es-AR, moneda ARS `$ 1.234.567,89`, fechas
  `DD/MM/YYYY` y `tabular-nums` en tablas y KPIs monetarios.

---

## 2. Stack y entorno

### 2.1 Dependencias principales (`package.json`)

| Capa | Tecnología | Versión (semver declarado) |
|---|---|---|
| Framework | Next.js (App Router, Turbopack en dev) + React | `next ^15.5`, `react ^19.1` |
| Lenguaje | TypeScript | `^5.9` (`target: ES2022`, ver §13) |
| Estilos/UI | Tailwind CSS v4 (`@tailwindcss/postcss`) + componentes shadcn/ui (`components/ui/`) + lucide-react | `tailwindcss ^4.1` |
| DB / ORM | PostgreSQL vía Prisma (`@prisma/client`) | `^6.19` |
| Auth / Storage | Supabase Auth + Storage privado vía `@supabase/ssr`, `@supabase/supabase-js` | `^0.7 / ^2.57` |
| PDF | `@react-pdf/renderer` (server, Node runtime) | `^4.9` |
| Excel | `exceljs` (server) | `^4.4` |
| Tests | Vitest | `^3.2` |
| Scripts | `tsx` (seed/verificación), `dotenv` | — |

No hay `tailwind.config` (Tailwind v4 por CSS: `@theme` en `app/globals.css`).
`next.config.ts` configura `serverExternalPackages: ["@prisma/client"]` y
`experimental.serverActions.bodySizeLimit: "6mb"` para permitir subida de certificados.

### 2.2 Scripts (`npm run`)

`dev` (`next dev --turbopack`) · `build` (`prisma generate && next build`) · `start` ·
`lint` (`eslint .`) · `typecheck` (`tsc --noEmit`) · `test` (`vitest run`) ·
`db:generate` · `db:migrate` · `db:push` · `db:seed` (`tsx prisma/seed.ts`) ·
`db:studio`. El `postinstall` también corre `prisma generate` (necesario en Vercel).

### 2.3 Variables de entorno (`.env.example` → `.env`)

> **Importante:** usar `.env` (no solo `.env.local`) porque Prisma CLI (`db:push`,
> `db:migrate`) y `prisma/seed.ts` (`dotenv/config`) leen `.env`. Next.js lee ambos.

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Auth y Storage en browser/server (`lib/env.ts`, `lib/supabase/*`). Soporta Publishable key (`sb_publishable_...`) y legacy `anon`. Sin ellas, `/login` muestra setup y `middleware.ts` bloquea lo privado. |
| `DATABASE_URL` | Postgres **pooled** de Supabase (Transaction pooler, puerto `6543`, `?pgbouncer=true`; en Vercel sumar `&connection_limit=1`). |
| `DIRECT_URL` | Conexión Session pooler o directa (puerto `5432`) para `db:push` y migraciones Prisma. |
| `SUPABASE_SERVICE_ROLE_KEY` | Opcional / **hoy no se usa** (la DB usa Prisma server-side y Storage usa la sesión autenticada del usuario). Nunca exponerla al cliente. |

Alternativa Postgres local con Docker: `docker compose up -d` levanta Postgres en
`localhost:5433` (db `sueldos`, user/pass `postgres`). Tené en cuenta que el login
sigue requiriendo Supabase Auth (`NEXT_PUBLIC_SUPABASE_URL/ANON_KEY`).

### 2.4 Puesta en marcha rápida

```bash
npm install
cp .env.example .env         # completar con tu proyecto Supabase
npm run db:push
npm run db:seed              # opcional: datos demo
# crear usuario admin en Supabase → Authentication → Users (Auto Confirm User)
npm run dev                  # http://localhost:3000 (Turbopack)
```

---

## 3. Arquitectura

Monolito Next.js por capas, sin API REST general salvo 3 route handlers binarios
(PDF, exportación CSV/XLSX y descarga privada de adjuntos). Todas las mutaciones van
vía **Server Actions** que autentican/autorizan, parsean `FormData`, llaman a un
**servicio** y redirigen (PRG con `?saved=` / `?error=` fuera de `try/catch`, o
`useActionState` para errores inline).

```
app/
  layout.tsx                  html lang="es-AR", globals.css
  page.tsx                    redirect a /dashboard
  (auth)/login/               login Supabase (page server + form cliente)
  (private)/
    layout.tsx                chequeo de cuenta activa, skip-link, sidebar filtrada por rol + nav móvil
    loading.tsx               skeleton compartido (transición inmediata al navegar)
    dashboard/                accesos rápidos operativos + resumen de última liquidación (1 query)
    settings/                 Parámetros globales (singleton, solo admin)
    branches/                 CRUD sucursales (solo admin)
    holidays/                 calendario anual + carga rápida nacionales futuros (solo admin)
    employees/                listado (default activos), /new, /[id] con historial y CopyButton (solo admin)
    attendance/               grilla semanal Lun–Dom (admin o encargado acotado) · /record (con adjuntos)
    vacations/                registros + sugerencia LCT (admin o encargado acotado)
    advances/                 adelantos/bonos/otros por período (solo admin)
    payroll/                  índice de períodos · /[id] pre-liquidación, cierre, pagos y anulaciones (solo admin)
    reports/                  costo por sucursal, caja, pendientes (CopyButton), evolución histórica comparativa (solo admin)
    users/                    ABM de perfiles admin / branch_manager (solo admin)
  api/
    attendance/[id]/attachment/route.ts        GET descarga privada de adjunto (admin o encargado de la sucursal)
    payroll/[id]/items/[itemId]/pdf/route.ts   GET PDF (solo admin, solo liquidaciones cerradas)
    reports/export/route.ts                    GET ?month=&year=&format=csv|xlsx (solo admin)

actions/*.actions.ts          "use server": auth guard, parseo FormData, servicios, PRG
lib/
  prisma.ts                   singleton PrismaClient (server-only)
  supabase/                   client.ts · server.ts (getClaims + React.cache) · middleware.ts (getClaims)
  auth-guard.ts               getAccessContext (cache), requireAdmin, requireAdminPage, requireAttendanceAccess, assertBranchScope
  money.ts / dates.ts         formato ARS y fechas es-AR
  validation.ts               parsers de formularios AR (monto, DNI, teléfono, WhatsApp)
  labels.ts                   textos es-AR de enums
  env.ts · utils.ts (cn) · action-utils.ts (ActionState, formString)
  services/
    settings.service.ts       getSettings / updateSettings validado
    branches.service.ts       CRUD sucursales
    holidays.service.ts       CRUD feriados + listHolidaysBetween + importNationalHolidaysForYear
    employees.service.ts      legajos + SalaryHistory transaccional + baja/reactivar
    attendance.service.ts     upsert diario (con adjuntos) + grilla (coberturas entrantes/salientes) + carga rápida batch
    storage.service.ts        upload/download/remove en bucket privado attendance-attachments
    vacations.service.ts      CRUD vacaciones + solapes + computeVacationSuggestions
    advances.service.ts       conceptos variables + computePeriodAdvanceTotals
    payroll.service.ts        generatePayroll (createMany), ajustes, cierre, registerPayment, reversePayment, resetItemPayments
    reports.service.ts        getLatestPayrollWithItems, extractPendingPayments, summarizeBranchCosts, summarizeCash, listMonthlyComparison
    receipt-data.service.ts   datos del comprobante PDF (ajuste negativo en Descuentos)
    export.service.ts         buildPayrollCsv (separador ; + anti CSV injection) / buildPayrollXlsx (moneda en 2 hojas)
    users.service.ts          CRUD perfiles AppUser (admin / branch_manager)
domain/                       lógica PURA (sin DB/UI), testeada con Vitest
  payroll.ts                  ⭐ motor de liquidación (ver §6)
  vacation.ts                 días sugeridos LCT + recorte a período + antigüedad
  week.ts                     semana Lun–Dom, rangos, isEmployedOn
  ar-holidays.ts              generador puro de 17 feriados nacionales AR (algoritmo de Pascua)
components/
  ui/                         shadcn: button, input, label, card, select, textarea, badge, table, copy-button
  forms/                      formularios cliente (incl. user-form, ReversePaymentForm, adjuntos en attendance-form)
  layout/                     app-sidebar (filtrada por rol) + MobileNav (con LogoutButton)
  pdf/payroll-receipt.tsx     documento @react-pdf/renderer
  page-messages.tsx           banners ?saved= / ?error= con aria-live
prisma/
  schema.prisma               modelo completo (§4)
  seed.ts                     datos demo idempotentes (§9)
middleware.ts                 validación de sesión Supabase (getClaims) + protección de rutas
```

**Capas y reglas de dependencia:** `domain/` no importa nada de DB/UI. `lib/services/*`
importan Prisma, Storage y `domain/`. `actions/*` importan servicios y `lib/auth-guard`.
Las páginas (`page.tsx`) leen en paralelo (`Promise.all`) evitando waterfalls y
consultas duplicadas; todas llevan `export const dynamic = "force-dynamic"`.

---

## 4. Modelo de datos (`prisma/schema.prisma`)

PostgreSQL (12 tablas en `public`, todas con **RLS habilitado**). Montos `Decimal(14,2)`
ARS. Fechas calendario `@db.Date` (medianoche UTC). IDs `uuid` salvo `GlobalSettings`
(singleton `id = 1`).

| Modelo | Campos clave | Restricciones / notas |
|---|---|---|
| `GlobalSettings` | businessName/LegalName, receiptFooter, attendanceBonusType/Value, maxUnjustifiedAbsences (0), maxLateArrivals (3), holidayDivisorMonthly (25), sacMonths `Int[]` ([7,12]) | Singleton id=1. `getSettings()` crea defaults si falta. |
| `Branch` | name, address, openingHours, active | `name @unique` (unicidad case-insensitive en servicio). |
| `AppUser` | `supabaseUserId? @unique`, `email @unique`, fullName, role (`admin` \| `branch_manager`), `branchId?`, active | Índice en `branchId`. Pre-creable por email desde `/users`; se auto-vincula a `supabaseUserId` en el primer login. |
| `Holiday` | date, name, multiplier (2.0), isLocal | `@@unique([date, name])`. Al liquidar se usa el mayor multiplicador del día. |
| `Employee` | fullName, dni `@unique`, phone, birthDate, address, hireDate, terminationDate?, branchId FK, role, payType, baseRate, paymentAlias, preferredPaymentMethod, defaultShift?, defaultHours?, active | `defaultShift/defaultHours` alimentan la carga rápida de asistencia. |
| `SalaryHistory` | employeeId, previousRate, newRate, effectiveDate, notes | Se crea automáticamente al cambiar `baseRate` (transacción). |
| `ScheduleAttendance` | employeeId, branchId (sucursal efectiva), date, shiftLabel, status, hoursWorked?, lateMinutes, isHoliday, holidayFraction (1 \| 0.5), notes, `attachmentPath?`, `attachmentName?` | `@@unique([employeeId, date])`. `attachmentPath` referencia el bucket privado `attendance-attachments`. |
| `VacationRecord` | employeeId, startDate, endDate, daysCount | Solapes y cruce con días trabajados validados en servicio. |
| `AdvanceBonus` | employeeId, periodMonth, periodYear, type, amount, date, paymentMethod, description | El período se deriva siempre de `date`. |
| `Payroll` | periodMonth, periodYear, status (`draft` \| `closed`), closedAt? | `@@unique([periodMonth, periodYear])`. |
| `PayrollItem` | payrollId, employeeId, branchId/branchName snapshot, payTypeSnapshot, baseRateSnapshot, conteos, conceptos, descuentos, manualAdjustmentAmount/Notes, netTotal, paymentStatus, paidCash, paidTransfer | `@@unique([payrollId, employeeId])`. Índices en `employeeId` y `branchId`. Snapshot completo. |
| `PayrollPayment` | payrollItemId, `cashAmount`, `transferAmount` (positivo = pago, negativo = anulación), notes, createdAt | `@@index([payrollItemId, createdAt])`. Auditoría transaccional de cada pago y anulación sobre ítems cerrados. |

---

## 5. Módulos y rutas (funcionalidad actual)

| Ruta | Acceso | Qué hace |
|---|---|---|
| `/login` | Público | Login email/contraseña contra Supabase Auth. Sin registro público. |
| `/dashboard` | Admin | Accesos rápidos operativos + KPIs y costo por sucursal de la última liquidación (1 query). |
| `/settings` | Admin | Parámetros globales (comercio, leyenda PDF, presentismo, divisor feriado, meses SAC). |
| `/branches` | Admin | CRUD de sucursales, activar/desactivar, borrar si no tiene uso. |
| `/holidays` | Admin | Calendario por año (incluye años futuros) + botón **"Cargar nacionales {año}"** (idempotente). |
| `/employees`, `/new`, `/[id]` | Admin | Legajos con filtro default `active` sincronizado, WhatsApp, `CopyButton` para alias, aumentos + historial salarial, baja/reactivación. |
| `/attendance` | Admin / Encargado | Grilla Lun–Dom por sucursal (muestra coberturas entrantes y salientes + clip de adjunto) y carga rápida batch (1 tanda). Encargado ve solo su sucursal fija. |
| `/attendance/record` | Admin / Encargado | Parte diario individual (incluye edición de bajas históricas), subida/descarga/borrado de certificado adjunto (PDF/imagen ≤ 5 MB). |
| `/vacations` | Admin / Encargado | Alta/edición/baja + sugerencia LCT anual. Encargado opera acotado a empleados de su sucursal. |
| `/advances` | Admin | Adelantos, bonos y conceptos variables del período con carga rápida móvil. |
| `/payroll` y `/payroll/[id]` | Admin | Pre-liquidación editable (ajuste manual + override SAC), cierre inmutable, registro de pagos, **anulación parcial / total auditada** e historial de movimientos, descarga de PDF. |
| `/reports` | Admin | Costo por sucursal, caja, pendientes con `CopyButton`, exportación CSV/XLSX y **evolución histórica comparativa** entre meses (barras, variación %, ausentismo, sucursales). |
| `/users` | Admin | ABM de perfiles `AppUser` (`Administrador` / `Encargado de sucursal` + sucursal), activar/desactivar, estado de vinculación. |
| `GET /api/attendance/[id]/attachment` | Admin / Encargado (su sucursal) | Descarga inline del certificado desde el bucket privado `attendance-attachments`. |
| `GET /api/payroll/[id]/items/[itemId]/pdf` | Admin | Comprobante PDF de 1 página (solo cerradas; 401/403/409). |
| `GET /api/reports/export?month=&year=&format=csv\|xlsx` | Admin | Descarga CSV (es-AR `;`, anti CSV injection) o Excel (.xlsx con 2 hojas formateadas). |

---

## 6. Motor de liquidación (`domain/payroll.ts`) — reglas exactas

Puro y testeado (19 tests). Entradas monetarias como strings decimales; todo en
centavos `BigInt` con redondeo **half-up a 2 decimales** por concepto.

### Fórmulas implementadas

1. **Base mensual:** mes completo → `base_rate`. Prorrateo (ingreso/egreso en el
   período): `base_rate × días_empleado_en_el_período / 30`. *Febrero completo cobra
   entero*.
2. **Por hora:** `horas_comunes × valor_hora` + por cada feriado trabajado
   `horas_feriado × valor_hora × multiplicador_de_esa_fecha`.
3. **Feriado mensual:** extra `(base_rate / divisor) × fracción` (1 o 0.5). El
   multiplicador no aplica a mensuales.
4. **Presentismo:** porcentaje sobre base (mensual: prorrateada; por hora: horas
   comunes) o monto fijo. Se anula si `faltas_injustificadas > max` o
   `llegadas_tarde > max`.
5. **Plus vacacional** (solo mensual): `((base/25) − (base/30)) × días` =
   `base × días / 150` (fijos de la fórmula).
6. **SAC** (en meses de `sacMonths`, default `[7, 12]`): `50%` de la mejor
   remuneración mensual del semestre (tope 180 días); proporcional `mejor × días / 360`.
   - `semesterRange(month, year)`: meses `1..7` (junio/julio) → **primer semestre**
     (ene–jun); meses `8..12` (diciembre) → **segundo semestre** (jul–dic).
   - Mejor remuneración: máximo mensual de haberes + ajuste manual (excluye descuentos
     y SAC) tomado de liquidaciones cerradas del semestre; si no hay, usa
     `sacBestRemunerationOverride` o avisa en UI.
7. **Descuento por falta injustificada** (solo mensual): `(base/30) × cantidad`.
8. **Variables:** suman `performance_bonus + other_addition`; restan `advance +
   other_deduction`.
9. **Ajuste manual:** con signo por ítem; en PDF, los positivos van en Haberes y los
   negativos en Descuentos (con valor absoluto).
10. **Neto** = haberes + ajuste − descuentos.

### Servicio `payroll.service.ts`

- `generatePayroll`: arma los ítems en memoria y los inserta con un único
  `tx.payrollItem.createMany` (conserva ajustes manuales y overrides SAC al recalcular).
- `closePayroll`: congela importes (exige ítems > 0).
- `registerPayment` / `markFullyPaid`: suman pagos en transacción creando una fila
  positiva en `PayrollPayment`; rechazan montos ≤ 0 o sobrepagos.
- `reversePayment` / `resetItemPayments`: restan pagos por canal en transacción
  creando una fila negativa auditada en `PayrollPayment` (exigen motivo y validan que
  ningún canal quede negativo), recalculando `paymentStatus`.

---

## 7. Decisiones de diseño clave

1. **PostgreSQL desde el inicio** (Supabase en producción, Docker opcional en local).
2. **Prisma para DB + Supabase solo para Auth y Storage privado:** las 12 tablas en
   `public` tienen RLS habilitado sin políticas para `anon`/`authenticated` (deny-all
   vía PostgREST), mientras Prisma opera server-side. Los adjuntos usan el bucket
   privado `attendance-attachments` a través del cliente SSR autenticado del usuario
   (sin requerir `SUPABASE_SERVICE_ROLE_KEY`).
3. **Auth rápida sin roundtrips extra:** `middleware.ts` y `getCurrentUser()` validan
   el JWT con `supabase.auth.getClaims()` (JWKS local en caché) + `React.cache()`, y
   `getAccessContext()` resuelve rol/sucursal una sola vez por request.
4. **Cero waterfalls y carga rápida batch:** todas las páginas paralelizan queries o
   calculan totales/pendientes en memoria; `markNormalAttendanceForWeek` ejecuta una
   sola tanda (`createMany + skipDuplicates`) y `generatePayroll` usa `createMany`.
5. **Skeleton de navegación:** `app/(private)/loading.tsx` hace que los cambios de
   sección sean inmediatos mientras llegan los Server Components.
6. **Dinero exacto y fechas UTC:** `Decimal(14,2)` en DB, motor en centavos `BigInt`,
   fechas `@db.Date` UTC para evitar corrimientos de zona horaria.
7. **Vacaciones = fuente de verdad:** bloquean asistencia y alimentan el plus vacacional.
8. **Coberturas visibles en ambas sucursales:** `getWeeklyGrid` trae turnos trabajados
   en la sucursal actual y turnos que empleados propios cubrieron en otra sucursal.
9. **Pagos y anulaciones con ledger (`PayrollPayment`):** trazabilidad completa sin
   reabrir liquidaciones cerradas.
10. **Pre-creación de usuarios por email:** `AppUser.supabaseUserId` es opcional y se
    auto-vincula al primer login del email en Supabase Auth, evitando dependencias con
    `service_role`.
11. **Exportación y PDF seguros:** PDF con `@react-pdf/renderer` (ajuste negativo en
    Descuentos), CSV con `;` + protección contra *CSV injection*, XLSX con formato
    moneda en ambas hojas.

---

## 8. Autenticación y seguridad

- Login con Supabase Auth (`signInWithPassword`), sin registro público.
- `middleware.ts` valida sesión con `supabase.auth.getClaims()` y redirige sin sesión
  a `/login`.
- **RBAC por capas:**
  - `app/(private)/layout.tsx`: bloquea cuentas con `AppUser.active = false` y filtra
    la navegación según rol (`admin` vs `branch_manager`).
  - Páginas exclusivas de admin: llaman a `requireAdminPage()` (redirige `branch_manager`
    a `/attendance`).
  - Escrituras y APIs admin (`/api/payroll/.../pdf`, `/api/reports/export`): exigen
    `requireAdmin()` (401/403).
  - Asistencia, vacaciones y `/api/attendance/[id]/attachment`: exigen
    `requireAttendanceAccess()` + `assertBranchScope()` para `branch_manager`.
- **Supabase hardening aplicado:**
  - ✅ RLS habilitado en las 12 tablas de `public` (0 `ERROR` en Security Advisor).
  - ✅ Bucket `attendance-attachments` privado (`public = false`, límite 5 MB, MIME
    restringidos) con políticas `TO authenticated` en `storage.objects`.
  - ✅ Índices en todas las FKs (`app_users.branch_id`, `payroll_items.branch_id`).
  - ⏳ Opcional recomendado: habilitar **Leaked Password Protection** en Supabase Auth
    (único `WARN` en Security Advisor) y crear la fila `AppUser` (`admin`) para el dueño.

---

## 9. Seed y datos de demostración (`prisma/seed.ts`)

Idempotente (upserts). Crea: `GlobalSettings` default, 3 sucursales ficticias
(Centro, Norte, Sur), 11 empleados ficticios, 4 registros de `SalaryHistory` y 17
feriados nacionales 2026. Reemplazar por datos reales antes de operar en producción.

---

## 10. Verificación realizada

| Etapa | Tests unitarios | Resumen verificado |
|---|---|---|
| Fases 1–6 | 49 (5 archivos) | Motor de liquidación, vacaciones, semanas, montos, validación AR + integración contra Postgres real por fase. |
| Hardening + Velocidad | 56 (8 archivos) | RLS en 11 tablas, FK indexes, `getClaims()` + `React.cache()`, `loading.tsx`, eliminación de waterfalls, fixes de `redirect()`, doble `?`, SAC julio, PDF negativo, filtro `/employees`, CSV/XLSX. |
| Post-MVP (1, 3 y 4) | **60 (10 archivos)** | `PayrollPayment` (RLS + anulación parcial/total), rol `branch_manager` + `/users`, adjuntos en Supabase Storage (`attendance-attachments`), reportes comparativos mensuales (`buildMonthlyComparison`), generador de feriados AR (`ar-holidays.ts`). `prisma generate` ✅ · `test` 60/60 ✅ · `typecheck` ✅ · `lint` ✅ · `next build` ✅ · Supabase Advisors ✅. |

**Archivos de test hoy (10 archivos, 60 tests):**
`domain/payroll.test.ts` (19) · `domain/vacation.test.ts` (9) · `domain/week.test.ts` (7) ·
`domain/ar-holidays.test.ts` (3) · `lib/validation.test.ts` (10) · `lib/money.test.ts` (4) ·
`lib/services/receipt-data.service.test.ts` (3) · `lib/services/payroll.service.test.ts` (2) ·
`lib/services/export.service.test.ts` (2) · `lib/services/reports.service.test.ts` (1).

---

## 11. Pendientes para producción (orden sugerido)

1. **Migraciones formales:** crear la migración inicial (`prisma migrate dev --name init`) antes de evolucionar el schema en producción.
2. **Usuarios reales:** registrar el perfil del administrador en `/users` (rol `admin`) junto con los encargados de sucursal necesarios y reemplazar los datos demo del seed por los reales.
3. **Deploy en Vercel:** importar el repo `bluecold/EmpleadosManager`, cargar las variables de `.env` (en Vercel usar `?pgbouncer=true&connection_limit=1` en `DATABASE_URL` si hay concurrencia serverless, o `:5432` Session pooler con pocos usuarios) y elegir región de Functions cercana a `sa-east-1` (`gru1` São Paulo).

---

## 12. Mejoras opcionales futuras (fuera del alcance actual)

1. **Descarga masiva de PDFs en ZIP** por período para envío en lote por WhatsApp.
2. **Reapertura controlada de liquidación cerrada** (hoy las correcciones de pago se resuelven con `reversePayment`, pero reabrir haberes/descuentos cerrados requeriría estado intermedio/auditoría).
3. **Horas extra con fórmula** (hoy `other_addition` manual).
4. **Catálogo de turnos** (tabla `Shift` por sucursal en vez de texto libre + `defaultShift`).
5. **Importación masiva de empleados (CSV)** y **log general de auditoría** fuera de pagos.
6. **Costo por sucursal según asistencia efectiva** (hoy se asigna a la sucursal principal snapshot del ítem).
7. **Pulidos técnicos menores:** parseo 100% `BigInt` en `lib/money.ts:sumMoneyStrings` y modal propio en reemplazo de `window.confirm` en `ConfirmForm`.
8. **Notificaciones** (mail/WhatsApp) y recordatorios de cierre de mes.

---

## 13. Troubleshooting / gotchas conocidos

| Síntoma | Causa y arreglo |
|---|---|
| `prisma db push` o `db:seed` no encuentran `DATABASE_URL` | Prisma CLI y `dotenv/config` leen **`.env`**, no `.env.local`. Usá `.env` en local. |
| `EPERM: operation not permitted, rename ... query_engine-windows.dll.node` al correr `prisma generate` | En Windows, un `npm run dev` abierto mantiene bloqueado el DLL de Prisma. Frená `npm run dev` (Ctrl+C), corré `npm run db:generate` y volvé a levantarlo. |
| `P1001: Can't reach database server` con contraseña incorrecta en Supabase | Supavisor demora ~6–7 s al rechazar credenciales inválidas, por lo que el timeout por defecto de Prisma (5 s) lo enmascara como `P1001`. Probar con `connect_timeout=30` revela el `Authentication failed` real; usar contraseña alfanumérica o URL-encoded. |
| Navegación lenta en local | Asegurate de correr `npm run dev` (usa `--turbopack`). Si el proyecto Supabase está en `us-west-2`, la latencia física desde AR es ~250 ms/RTT (en `sa-east-1` baja a ~40 ms). |
| `BigInt literals are not available...` al typecheckear | `tsconfig.target` debe ser `ES2022`. Si persiste, borrar `tsconfig.tsbuildinfo`. |
| PDF: `React is not defined` | `components/pdf/payroll-receipt.tsx` **debe** mantener `import React from "react"`. |
| Excel: error por `/` en nombre de hoja | Los nombres de hoja no admiten `/`. Se usa `Resumen {mes}-{año}`. |
| Seed falla por feriado duplicado el 02/04 | Mantener `@@unique([date, name])` en `Holiday` (Malvinas + Jueves Santo). |
| `redirect()` devuelve error `"NEXT_REDIRECT"` en un form | En Server Actions nunca llamar a `redirect()` dentro de un `try/catch` que capture errores sin relanzarlos: moverlo siempre fuera del `try`. |
| Subida de certificado falla por tamaño | Verificar límite de 5 MB en `storage.service.ts` y `bodySizeLimit: "6mb"` en `next.config.ts`. |

---

## 14. Mapa rápido: “quiero modificar X”

| Quiero… | Archivos |
|---|---|
| Cambiar una fórmula de liquidación | `domain/payroll.ts` (+ `domain/payroll.test.ts`). |
| Cambiar el calendario base de feriados nacionales | `domain/ar-holidays.ts` (+ `domain/ar-holidays.test.ts`). |
| Cambiar cómo se juntan datos para liquidar o el SAC | `lib/services/payroll.service.ts` (+ `payroll.service.test.ts`). |
| Cambiar pagos / anulaciones auditadas | `lib/services/payroll.service.ts` · `actions/payroll.actions.ts` · `components/forms/payroll-forms.tsx` · `app/(private)/payroll/[id]/page.tsx`. |
| Cambiar permisos de roles (`admin` / `branch_manager`) | `lib/auth-guard.ts` · `components/layout/app-sidebar.tsx` · `app/(private)/layout.tsx` · `app/(private)/users/page.tsx`. |
| Cambiar adjuntos / límites de Storage | `lib/services/storage.service.ts` · `app/api/attendance/[id]/attachment/route.ts` · `actions/attendance.actions.ts` · `next.config.ts`. |
| Cambiar comprobante PDF | `components/pdf/payroll-receipt.tsx` · `lib/services/receipt-data.service.ts` (+ `receipt-data.service.test.ts`). |
| Cambiar reportes comparativos o CSV/XLSX | `lib/services/reports.service.ts` · `lib/services/export.service.ts` · `app/(private)/reports/page.tsx`. |

**Checklist de verificación tras cualquier cambio:**
`npm test` → `npm run typecheck` → `npm run lint` → `npm run build` (o `npx next build`).

---

## 15. Glosario

- **Pre-liquidación / borrador (`draft`)**: cálculo editable del período; conserva
  ajustes manuales y overrides de SAC al recalcular.
- **Cerrada (`closed`)**: importes congelados; solo se registran pagos o anulaciones
  auditadas (`PayrollPayment`).
- **Snapshot**: copia de tasas/conteos/sucursal guardada en `PayrollItem`.
- **Override de SAC**: mejor remuneración del semestre cargada a mano cuando no hay
  liquidaciones cerradas previas en el sistema.
- **Asistencia normal**: registro `worked` con turno/horas habituales del legajo,
  generado en lote sin pisar registros existentes.
- **Encargado de sucursal (`branch_manager`)**: perfil limitado a asistencia y
  vacaciones de su local asignado, sin visibilidad de sueldos ni reportes.
