# Gestión de Sueldos — Liquidación Interna (PyME, Argentina)

> 📘 **Contexto del proyecto** (arquitectura, decisiones, reglas del motor de
> liquidación, estado y pendientes): ver **[CONTEXT.md](./CONTEXT.md)**.

Aplicación web liviana para gestionar empleados, turnos, asistencia y liquidación
**interna** de sueldos (~11 empleados, 3 sucursales). Sin integración ARCA/AFIP ni
cargas sociales: genera comprobantes internos de pago.

- **Stack:** Next.js (App Router) + TypeScript · Tailwind CSS + shadcn/ui ·
  Prisma + PostgreSQL (Supabase) · Supabase Auth · Vitest
- **Deploy:** Vercel (runtime Node.js) + Supabase (Postgres + Auth)
- **Formato:** es-AR · moneda ARS `$ 1.234.567,89` · fechas `DD/MM/YYYY`

## Puesta en marcha

### 1. Variables de entorno

```bash
cp .env.example .env
```

> Usá `.env` (no solo `.env.local`) porque Prisma CLI (`db:push`, `db:migrate`) y `db:seed` leen `.env` automáticamente; Next.js lee ambos.

Completá con los datos de tu proyecto Supabase (Project Settings):

- `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Project Settings → API Keys; soporta Publishable key `sb_publishable_...` o legacy `anon`)
- `DATABASE_URL`: conexión **pooled** (Transaction pooler, puerto 6543, `?pgbouncer=true`)
- `DIRECT_URL`: conexión **Session pooler** o directa (puerto 5432) para migraciones y `db:push`

> Sin estas variables la app levanta igual, pero `/login` muestra el aviso de
> configuración y las rutas privadas quedan bloqueadas.

### 2. Base de datos + seed

```bash
npm install
npm run db:push    # crea/actualiza tablas según prisma/schema.prisma
npm run db:seed    # 3 sucursales, 11 empleados, feriados AR 2026, parámetros
```

> **Seguridad Supabase:** activá RLS en las tablas del schema `public` (sin políticas para `anon`/`authenticated`) porque toda la app lee y escribe únicamente desde el servidor con Prisma.

### 3. Usuario administrador (sin registro público)

En Supabase → **Authentication → Users → Add user**: creá el mail/contraseña del
administrador (con **Auto Confirm User** tildado). Esa cuenta ingresa a la app.

### 4. Desarrollo

```bash
npm run dev        # http://localhost:3000 (Turbopack) → redirige a /login
npm run test       # tests unitarios (Vitest)
npm run typecheck
npm run lint
```

### Base PostgreSQL local (con Docker)

```bash
docker compose up -d   # Postgres en localhost:5433
```

Descomentá las líneas locales en `.env`. Tené en cuenta que la autenticación sigue usando **Supabase Auth** (`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`), por lo que necesitás un proyecto Supabase (o Supabase CLI local) para iniciar sesión.

## Estructura

```
app/
  (auth)/login/            login Supabase Auth
  (private)/               rutas protegidas + loading.tsx compartido
    dashboard/             resumen operativo, accesos rápidos y última liquidación
    employees/             legajos, aumentos (SalaryHistory) y bajas
    branches/ holidays/    sucursales y feriados anuales (con carga rápida nacional)
    settings/              parámetros globales
    attendance/            grilla semanal Lun–Dom + parte diario (/record) con adjuntos
    vacations/             registros + sugerencia LCT
    advances/              adelantos, bonos y conceptos variables
    payroll/               pre-liquidación, cierre inmutable, pagos y anulaciones
    reports/               costo por sucursal, caja, pendientes y evolución histórica
    users/                 gestión de perfiles (Administrador / Encargado de sucursal)
  api/
    attendance/[id]/attachment/  descarga protegida de certificados (Supabase Storage)
    payroll/.../pdf/             comprobante PDF individual (solo cerradas)
    reports/export/              descarga CSV / Excel (.xlsx)
actions/                   Server Actions por módulo (auth + parseo + PRG)
components/
  ui/                      shadcn/ui (button, input, label, card, select, textarea, badge, table, copy-button)
  forms/                   formularios cliente + confirmación
  layout/                  sidebar desktop (filtrada por rol) + nav móvil con cierre de sesión
  pdf/                     plantilla @react-pdf/renderer
domain/                    lógica pura testeable (payroll.ts, vacation.ts, week.ts, ar-holidays.ts)
lib/
  services/                servicios de negocio, Prisma y Supabase Storage
  supabase/                clientes browser/server (getClaims + React.cache) + middleware
  auth-guard.ts            getAccessContext, requireAdmin, requireAdminPage, requireAttendanceAccess
  money.ts / dates.ts      formato ARS y fechas es-AR
  validation.ts            parsers de formularios AR
prisma/
  schema.prisma            modelo completo (ver entidades abajo)
  seed.ts                  datos realistas e idempotente
middleware.ts              protección de rutas privadas
```

## Modelo de datos

`GlobalSettings` (singleton: presentismo, divisores, meses SAC) ·
`Branch` · `AppUser` (roles `admin`/`branch_manager`, `supabaseUserId` auto-vinculado al primer login) ·
`Holiday` · `Employee` (+ `SalaryHistory` automático al cambiar `base_rate`) ·
`ScheduleAttendance` (con `holiday_fraction` y `attachment_path`/`attachment_name` en Storage privado) ·
`VacationRecord` · `AdvanceBonus` (adelanto/bono/otros) · `Payroll` + `PayrollItem`
(snapshot completo: conteos, tasas y override de SAC; tras el cierre solo se
actualizan `paymentStatus`, `paidCash`, `paidTransfer`) + `PayrollPayment`
(ledger auditado de pagos positivos y anulaciones negativas).

Montos como `Decimal(14,2)` ARS; fechas calendario como `@db.Date`.

## Fases y evolución

1. ✅ Base del proyecto, esquema, seed y auth de Administrador.
2. ✅ Configuración y legajos (CRUD de parámetros, sucursales, feriados y empleados;
   los aumentos de sueldo se registran automáticamente en `SalaryHistory`).
3. ✅ Turnos, asistencia y vacaciones (grilla semanal Lun–Dom por sucursal con carga
   rápida de asistencia normal; vacaciones como fuente de verdad para la grilla).
4. ✅ Adelantos y conceptos variables (carga rápida por período; el período se deriva
   de la fecha del movimiento).
5. ✅ Motor de liquidación puro (`domain/payroll.ts`, tests Vitest) + pre-liquidación
   editable, cierre inmutable y control de pagos parciales/totales.
6. ✅ Comprobantes PDF individuales (liquidaciones cerradas), reportes de costo por
   sucursal y caja, y exportación CSV/Excel del resumen mensual.
7. ✅ Hardening, rendimiento y funcionalidades post-MVP: RLS en las 12 tablas de Supabase,
   validación JWT local (`getClaims()` + `React.cache()`), `loading.tsx`, eliminación de
   waterfalls, anulación/auditoría de pagos (`PayrollPayment`), rol Encargado de sucursal
   con `/users`, adjuntos en Supabase Storage (`attendance-attachments`), reportes
   históricos comparativos entre meses y carga rápida de feriados nacionales futuros.

## Deploy en Vercel

- Importar el repo; framework Next.js (detectado automáticamente).
- Variables de entorno: las mismas de `.env` (en Vercel agregar `&connection_limit=1` en `DATABASE_URL`).
- Build command por defecto (`npm run build` ya incluye `prisma generate`).
- Ejecutar migraciones/seed y habilitar RLS en Supabase antes del primer deploy.
