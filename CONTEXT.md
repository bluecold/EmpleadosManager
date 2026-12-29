# CONTEXT.md — Memoria del proyecto EmpleadosManager

> **Propósito:** que cualquier desarrollador o IA que retome este proyecto entienda
> qué es, qué está hecho, cómo está construido, qué decisiones se tomaron y qué falta,
> sin tener que reconstruir el historial desde el código.
>
> **Última actualización:** 2026-12-12 · **Estado:** Fases 1–6 + hardening de seguridad,
> optimización de rendimiento, mejoras post-MVP, rediseño visual (*Tesorería & Legajo
> Contemporáneo*) y módulo integral de horarios, planificación mensual multi-sucursal,
> trueque de francos, banco compensatorio y prorrateo por sucursal completados y verificados.
> **Repositorio GitHub:** `https://github.com/bluecold/EmpleadosManager` (`main`).

---

## 0. TL;DR

- **EmpleadosManager** es una web app (Next.js 16 + TypeScript) de **gestión de
  legajos, planificación mensual de turnos, asistencia y liquidación interna de
  sueldos** para PyMEs comerciales argentinas (oficina central + sucursales de
  shopping con turnos solapados + sucursal con horario extendido y domingos ½ día).
- Liquidación **interna**: sin ARCA/AFIP, sin cargas sociales. Los PDF son
  *comprobantes internos de pago*, nunca recibos fiscales.
- Persistencia: **PostgreSQL (Supabase `sa-east-1` — São Paulo)** vía Prisma
  (`relationJoins` + caché en servidor `lib/server-cache.ts`). Auth: **Supabase Auth**
  (validación JWT local con `getClaims()`). Storage: **Supabase Storage** privado
  (`attendance-attachments`). Deploy objetivo: **Vercel** (runtime Node.js).
- **Alcance completado:**
  - Las 6 fases base + hardening RLS en las **20 tablas** de `public`.
  - Rediseño UI completo (*Deep Jade `#0D6E5B` + Obsidian Slate `#0F172A`*, `Plus Jakarta Sans` + `JetBrains Mono`, modales accesibles, toasts flotantes, avatares y tarjetas KPI).
  - **Franjas horarias por sucursal** (`BranchShiftTemplate`), **régimen horario con vigencia histórica** (`EmployeeWorkSchedule`), **planificador mensual multi-sucursal** (`/planning` + `PlannedShift`), **trueque de francos entre compañeros**, **banco de horas/francos compensatorios** (`CompensatoryAdjustment` + estado `compensatory_off`) e **imputación proporcional de costo por sucursal** (`PayrollItemBranchShare`).
  - **Bono de desempeño de vendedores** (`/performance` + `domain/performance.ts` + `PerformanceConfig`, `BranchMonthlySales`, `SellerPerformanceReview`): combina Ventas de Sucursal + Ventas Individuales normalizadas por hora + Operativo/Puntualidad como `%` del sueldo devengado del mes y sincroniza de forma idempotente con `AdvanceBonus` (`performance_bonus`).
  - **Anulación y auditoría de pagos** (`PayrollPayment`), **rol Encargado de sucursal** (`branch_manager` + `/users`), **adjuntos de certificados en Storage**, **reportes históricos comparativos** y **carga rápida de feriados nacionales futuros**.
- **Verificación actual:** `test` **116/116** (22 archivos) ✅ · `typecheck` ✅ · `lint` ✅ · Supabase Advisors (0 `ERROR` de seguridad, RLS en 20/20 tablas) ✅.

---

## 1. Contexto de negocio y alcance

### 1.1 Objetivo

Que **armar el plan del mes tome minutos, cargar las novedades del día tome segundos y
liquidar el mes completo tome menos de 15 minutos**, sin la complejidad de un ERP.

### 1.2 Usuarios

| Rol | Estado | Descripción |
|---|---|---|
| **Administrador** (dueño) | ✅ Implementado | Acceso total: dashboard, planificación mensual multi-sucursal (`/planning`), empleados, sucursales y turnos, feriados, parámetros, asistencia, vacaciones, adelantos, liquidación, reportes, PDF/Excel y gestión de usuarios (`/users`). |
| **Encargado de sucursal** (`branch_manager`) | ✅ Implementado | Acceso acotado a **Asistencia y turnos** (incluyendo vendedores planificados desde otro local para cubrir en su sucursal) y **Vacaciones** únicamente de su local. Sin acceso a sueldos, legajos, planificación global, adelantos, liquidaciones ni reportes. |

No hay usuarios-empleados: el personal liquidado **no** inicia sesión en la app.

### 1.3 Reglas operativas de horarios y remuneración

- **Modalidad por hora (`hourly`, default):** todos los nuevos legajos nacen por hora
  (`horas pagables × valor hora`). Se conserva soporte para `monthly` por compatibilidad.
- **Administrativos (Oficina Central):** trabajan Lun–Vie (`4`, `6` u `8` hs/día),
  Sáb y Dom franco automático. Si un mes cambian de carga horaria (ej. de 4 a 6 hs),
  se registra un nuevo `EmployeeWorkSchedule` con fecha `Vigente desde` sin alterar
  meses anteriores; el sueldo cambia en relación a las horas trabajadas, y los aumentos
  de valor hora quedan en `SalaryHistory`.
- **Vendedores (Locales Shopping 10–22 hs y Local Calle 8–22 hs + Dom ½ día):**
  - Esquema 6×1 (7 hs o 4 hs) o días/horarios específicos (`fixed_weekly`).
  - Turnos configurables por sucursal con soporte para **solapamiento horario** (ej.
    Mañana `10:00–17:00` y Tarde `15:00–22:00`) y **domingo de medio día** (`09:00–13:00`).
  - Al inicio del mes, el Administrador define turno Mañana/Tarde y qué vendedor cubre
    los domingos del mes (con franco entre semana). Domingos se pagan a valor normal `1×`.
  - **Coberturas multi-sucursal:** un vendedor puede trabajar días en otra sucursal al
    mismo valor hora; su recibo es único, pero su costo laboral se reparte proporcionalmente
    por horas en cada sucursal en Reportes y Dashboard.
  - **Horas adicionales / francos compensatorios:** sin fórmula de recargo extra; al
    cargar el día se elige entre **pagar a valor hora normal (`1×`)** o **guardar horas en
    el saldo a compensar (`bankedHours`)**, y cuando se toma el **Franco compensatorio**
    (`compensatory_off`), esas horas se descuentan del saldo y se pagan como horas normales
    sin perder presentismo. También se puede liquidar el saldo en pesos desde el legajo.
- **Planificación flexible:** `/planning/week` edita la semana de un empleado día por día.
  `PlannedShift.manual` marca las excepciones cargadas a mano: autocompletar, asignación rápida y
  repetir semana las respetan (salvo que se pida reemplazarlas) y copiar el mes no las toma como
  regla. Mover un franco no afecta el banco compensatorio ni la asistencia ya cargada.
- **Presentismo:** quien cobra por hora y tiene 0 horas pagas en el mes no lo cobra, aunque
  sea un monto fijo. Cuentan feriados trabajados, compensatorios y vacaciones.
- **Aumentos:** rigen para el **mes completo** en la próxima liquidación, aunque se acuerden
  a mitad de mes. La fecha de `SalaryHistory` es informativa; se liquida con `Employee.baseRate`.
- **SAC:** la mejor remuneración compara los meses cerrados del semestre **y el mes que se
  liquida**, si pertenece al semestre. El valor manual siempre manda. Si faltan meses cerrados, avisa.
- **Meses cerrados:** no admiten altas, cambios ni bajas de adelantos, asistencia o vacaciones
  (`lib/services/period-lock.service.ts`).
- **Cierre:** recalcula en la misma transacción; si algo cambió desde el último cálculo,
  actualiza el borrador y no cierra hasta que se revise.
- **Accesos:** una cuenta sin perfil en `app_users` no entra. Solo la primera cuenta, cuando
  no hay administradores, queda registrada como `admin`.
- **Costo laboral sobre ventas (`/reports`):** haberes + ajuste manual − faltas, repartido por horas entre
  sucursales. No resta adelantos ni otros descuentos, y el SAC va aparte. La venta por hora usa horas
  trabajadas reales (sin vacaciones ni francos). Las ventas se cargan por mes en `/performance`.
- **Pasivos y previsión (`/reports?tab=liabilities`):** saldo de horas al valor actual, vacaciones pendientes
  del año y próximo SAC, con las mismas fórmulas que la liquidación.
- **Reportes pendientes:** Asistencia (faltas, tardanzas, plan vs. real, coberturas) y Desempeño histórico,
  este último cuando haya 3 o más meses cargados.
- **Respaldo (`/settings`, `lib/services/backup.service.ts`):** copia de las 20 tablas en `.json.gz`,
  sin certificados adjuntos (quedan en Storage). Borrar y restaurar descargan antes una copia y corren
  en una transacción. Nunca borran usuarios ni cambian sus permisos; los que solo están en el respaldo
  vuelven desactivados. Todo modelo nuevo de Prisma debe sumarse a las listas del servicio (hay un test).
- Idioma/formatos: interfaz 100% es-AR, moneda ARS `$ 1.234.567,89`, fechas
  `DD/MM/YYYY` y tipografía monoespaciada `JetBrains Mono` (`tabular-nums`) en importes.

---

## 2. Stack y entorno

### 2.1 Dependencias principales (`package.json`)

| Capa | Tecnología | Versión (semver declarado) |
|---|---|---|
| Framework | Next.js (App Router, Turbopack) + React | `next ^16.5`, `react ^19.1` |
| Lenguaje | TypeScript | `^5.9` (`target: ES2022`) |
| Estilos/UI | Tailwind CSS v4 (`@tailwindcss/postcss`) + componentes propios/shadcn (`components/ui/`) + `lucide-react` + `next/font/google` (`Plus Jakarta Sans`, `JetBrains Mono`) | `tailwindcss ^4.1` |
| DB / ORM | PostgreSQL vía Prisma (`@prisma/client`, `relationJoins`) | `^6.19` |
| Auth / Storage | Supabase Auth + Storage privado vía `@supabase/ssr`, `@supabase/supabase-js` | `^0.7 / ^2.57` |
| PDF | `@react-pdf/renderer` (server, Node runtime) | `^4.9` |
| Excel | `exceljs` (server) | `^4.4` |
| Tests | Vitest | `^3.2` |

No hay `tailwind.config` (Tailwind v4 por CSS: `@theme inline` en `app/globals.css`).
`next.config.ts` configura `serverExternalPackages: ["@prisma/client"]` y
`experimental.serverActions.bodySizeLimit: "6mb"`.

### 2.2 Scripts (`npm run`)

`dev` (`next dev --turbopack`) · `build` (`prisma generate && next build`) · `start` ·
`lint` (`eslint .`) · `typecheck` (`tsc --noEmit`) · `test` (`vitest run`) ·
`db:generate` · `db:migrate` · `db:push` · `db:seed` (`tsx prisma/seed.ts`) ·
`db:studio`. El `postinstall` corre `prisma generate`.

### 2.3 Variables de entorno (`.env.example` → `.env`)

> Usar `.env` (no solo `.env.local`) porque Prisma CLI y `prisma/seed.ts` leen `.env`.

| Variable | Uso |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Auth y Storage (`sb_publishable_...` o legacy `anon`). |
| `DATABASE_URL` | Postgres Supabase (en local Session pooler `:5432` o Transaction pooler `:6543?pgbouncer=true`; en Vercel agregar `&connection_limit=1`). |
| `DIRECT_URL` | Conexión Session pooler `:5432` para migraciones y `db:push`. |

---

## 3. Arquitectura

Monolito Next.js por capas: `domain/` (lógica pura) ← `lib/services/` (Prisma + caché
tipado + Storage) ← `actions/` (Server Actions con auth/RBAC y PRG) ← `app/(private)/`
(Server Components con queries en paralelo) + 4 Route Handlers binarios (`/api/*`).

```
app/
  layout.tsx                  Plus Jakarta Sans + JetBrains Mono, lang="es-AR"
  globals.css                 Tokens Deep Jade + Obsidian Slate (@theme inline)
  (auth)/login/               Pantalla dividida EmpleadosManager + login Supabase
  (private)/
    layout.tsx                chequeo cuenta activa, sidebar oscura por rol + MobileNav drawer
    loading.tsx               skeleton compartido de navegación
    dashboard/                accesos rápidos, KPIs y costo proporcional por sucursal
    planning/                 ⭐ planificador mensual multi-sucursal (solo admin)
    attendance/               grilla semanal Plan vs. Real, confirmar según plan, trueque de francos
      record/                 parte diario (entrada/salida, banco compensatorio, adjunto)
    vacations/                registros + cupo sugerido LCT
    advances/                 adelantos, bonos y conceptos variables del período
    payroll/                  índice · /[id] pre-liquidación, cierre, pagos, anulaciones, reparto por local
    reports/                  costo proporcional por sucursal, caja, pendientes, comparativa histórica
    employees/                listado · /new · /[id] legajo, régimen horario histórico, banco compensatorio, aumentos
    branches/                 sucursales/oficina + franjas horarias (plantillas 1 clic)
    holidays/                 calendario anual + importador nacional AR
    settings/                 parámetros globales (singleton), respaldo, restauración y borrado de datos
    users/                    ABM perfiles admin / branch_manager
  api/
    attendance/[id]/attachment/route.ts
    payroll/[id]/items/[itemId]/pdf/route.ts
    reports/export/route.ts
    backup/route.ts           respaldo completo .json.gz (solo admin)

domain/                       lógica PURA (sin DB/UI), 100% testeada con Vitest
  payroll.ts                  motor de liquidación en centavos BigInt
  schedules.ts                ⭐ horarios HH:mm, vigencia histórica, 6×1, dom ½ día, banco compensatorio, prorrateo por local
  vacation.ts                 días sugeridos LCT + recorte a período + antigüedad
  week.ts                     semana Lun–Dom, rangos, isEmployedOn
  ar-holidays.ts              generador de 17 feriados nacionales AR (algoritmo de Pascua)
```

---

## 4. Modelo de datos (`prisma/schema.prisma`)

PostgreSQL (**20 tablas en `public`**, todas con **RLS habilitado** y `REVOKE ALL` para
`anon`/`authenticated` en PostgREST). Montos `Decimal(14,2)`, fechas `@db.Date` UTC.

| Modelo | Rol |
|---|---|
| `GlobalSettings` | Singleton `id=1`: comercio, leyenda PDF, presentismo, divisor feriados, meses SAC. |
| `Branch` | Sucursales y Oficina Central (`name @unique`, `openingHours`, `active`). |
| `BranchShiftTemplate` | Franjas horarias por sucursal (`startTime`, `endTime`, `hours`, `daysOfWeek Int[]`). |
| `AppUser` | Usuarios `admin` / `branch_manager` (auto-vinculación por email al primer login). |
| `Holiday` | Calendario de feriados (`@@unique([date, name])`, mayor multiplicador por día). |
| `Employee` | Legajos (`payType` default `hourly`, `baseRate`, `defaultShift/Hours`, baja lógica). |
| `SalaryHistory` | Historial de aumentos de valor hora / sueldo (transaccional). |
| `EmployeeWorkSchedule` | Historial de régimen horario por `effectiveFrom` (`fixed_weekly` con JSON Lun–Dom o `rotating_6x1`). |
| `PlannedShift` | Planificación diaria mensual (`@@unique([employeeId, date])`, impide doble asignación entre locales). |
| `ScheduleAttendance` | Parte diario (`worked`, `day_off`, `compensatory_off`, `absent_*`, `vacation`), `startTime/endTime`, `bankedHours`, `compensatedHours`, `swappedWithId`, adjuntos privados. |
| `CompensatoryAdjustment` | Ajustes manuales o liquidación en pesos del saldo de horas/francos a compensar. |
| `VacationRecord` | Períodos de vacaciones (fuente de verdad que bloquea asistencia y acredita horas/plus). |
| `AdvanceBonus` | Adelantos, bonos por desempeño y otras sumas/descuentos por período. |
| `Payroll` / `PayrollItem` | Liquidación mensual (`draft` → `closed`), snapshots de tasas/conteos y estado de pago. |
| `PayrollItemBranchShare` | Snapshot del reparto proporcional de haberes, descuentos y neto por sucursal al centavo. |
| `PayrollPayment` | Ledger auditado de pagos positivos y anulaciones negativas sobre ítems cerrados. |

---

## 5. Verificación realizada

| Etapa | Tests unitarios | Estado |
|---|---|---|
| Fases 1–6 + Hardening + Post-MVP | 62 (11 archivos) | ✅ |
| Rediseño UI + Horarios, Planificador, Banco y Prorrateo | 70 (12 archivos) | ✅ |
| Desempeño + correcciones de permisos, SAC y meses cerrados | **116 (22 archivos)** | ✅ `npm test` · `npm run typecheck` · `npm run lint` |

**Archivos de test (22 archivos, 116 tests):**
`domain/payroll.test.ts` (23) · `domain/performance.test.ts` (5) · `domain/periods.test.ts` (5) · `domain/week-plan.test.ts` (6) · `lib/auth-guard.test.ts` (2) · `domain/swap.test.ts` (4) · `lib/dates.test.ts` (2) · `lib/content-disposition.test.ts` (2) · `domain/schedules.test.ts` (7) · `domain/vacation.test.ts` (9) ·
`domain/week.test.ts` (7) · `domain/ar-holidays.test.ts` (3) · `lib/validation.test.ts` (11) ·
`lib/money.test.ts` (4) · `lib/server-cache.test.ts` (2) · `lib/services/receipt-data.service.test.ts` (3) ·
`lib/services/payroll.service.test.ts` (4) · `lib/services/export.service.test.ts` (2) · `lib/services/backup.service.test.ts` (5) · `lib/services/labor-cost.service.test.ts` (3) · `lib/services/liabilities.service.test.ts` (5) ·
`lib/services/reports.service.test.ts` (2).

---

## 6. Pendientes para producción

1. **Datos reales:** cargar Oficina Central + las 3 sucursales con sus plantillas de turnos, legajos reales con su régimen horario inicial y perfiles en `/users`.
2. **Seguridad Auth (opcional):** activar *Leaked Password Protection* en Supabase Auth.
3. **Deploy en Vercel:** importar `bluecold/EmpleadosManager`, configurar variables de `.env` y región `gru1` (São Paulo).

---

## 7. Mapa rápido: “quiero modificar X”

| Quiero… | Archivos |
|---|---|
| Cambiar reglas de horarios, 6×1, banco o prorrateo por local | `domain/schedules.ts` (+ `domain/schedules.test.ts`) · `lib/services/planning.service.ts`. |
| Cambiar el Planificador mensual | `app/(private)/planning/page.tsx` · `components/forms/planning-forms.tsx` · `actions/planning.actions.ts`. |
| Cambiar la grilla de Asistencia o trueque de francos | `app/(private)/attendance/page.tsx` · `components/forms/swap-rest-days-modal.tsx` · `lib/services/attendance.service.ts`. |
| Cambiar fórmulas de liquidación o SAC | `domain/payroll.ts` · `lib/services/payroll.service.ts`. |
| Cambiar costo sobre ventas o pasivos y previsión | `lib/services/labor-cost.service.ts` · `lib/services/liabilities.service.ts` · `components/reports/*`. |
| Cambiar reportes proporcionales o CSV/XLSX | `lib/services/reports.service.ts` · `lib/services/export.service.ts` · `app/(private)/reports/page.tsx`. |
| Cambiar respaldo, restauración o borrado de datos | `lib/services/backup.service.ts` · `actions/backup.actions.ts` · `components/forms/backup-forms.tsx`. |
| Cambiar paleta, tipografías o componentes UI | `app/globals.css` · `app/layout.tsx` · `components/ui/*` · `components/layout/app-sidebar.tsx`. |
