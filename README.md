# EmpleadosManager

Sistema web moderno de **gestión de personal, planificación mensual de turnos, asistencia y liquidación interna de sueldos** pensado para PyMEs comerciales multi-sucursal en Argentina.

> Sin complejidad de ERP ni integración fiscal ARCA/AFIP: diseñado para que armar la planificación del mes tome minutos, cargar el parte diario tome segundos y liquidar el mes completo tome menos de 15 minutos, emitiendo comprobantes internos en PDF listos para enviar por WhatsApp.

![Next.js 16](https://img.shields.io/badge/Next.js-16.5-0F172A?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5.9-0D6E5B?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-0F172A?style=flat-square&logo=tailwindcss)
![Prisma](https://img.shields.io/badge/Prisma-6.19-0D6E5B?style=flat-square&logo=prisma)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_Auth_%2B_Storage-0F172A?style=flat-square&logo=supabase)
![Vitest](https://img.shields.io/badge/Vitest-116_tests-0D6E5B?style=flat-square&logo=vitest)

---

## Funcionalidades principales

### Planificación mensual y horarios multi-sucursal
- **Franjas horarias por ubicación:** configurá turnos propios para cada local (ej. *Oficina Central* Lun–Vie de 4/6/8 hs, *Locales de Shopping* 10 a 22 hs con turnos solapados Mañana/Tarde, y *Local Calle* 8 a 22 hs con domingos de medio día), con plantillas rápidas de 1 clic.
- **Régimen horario con vigencia histórica:** si un empleado cambia su carga horaria entre meses (ej. pasa de 4 hs a 6 hs diarias), el historial conserva intacto el esquema anterior y aplica el nuevo desde su fecha de vigencia.
- **Planificador mensual (`/planning`):** asignador rápido 6×1 para definir turnos Mañana/Tarde y rotación de domingos del mes, copia del mes anterior respetando días de la semana, rotación de vendedores entre sucursales sin doble asignación y semáforo de cobertura.

### Asistencia, trueque de francos y banco compensatorio
- **Grilla semanal Plan vs. Real (`/attendance`):** muestra en cada celda el turno o franco planificado (incluso vendedores de otro local asignados a cubrir) y permite confirmar el día o la semana en 1 clic.
- **Editor semanal por empleado:** turno distinto para cada día, mover un franco a otra fecha y repetir la semana como rutina. Los cambios a mano quedan marcados y las herramientas masivas los respetan.
- **Cambio de franco entre compañeros:** modal rápido que intercambia días trabajados y francos entre dos empleados dejando nota auditable sin afectar el presentismo.
- **Banco de horas y francos compensatorios:** ante horas adicionales o trabajo en día franco, permite elegir entre pagarlas a valor normal (`1×`) o guardarlas en el saldo a favor del empleado para tomarlas luego como **Franco compensatorio** (o liquidarlas en pesos desde el legajo).
- **Certificados adjuntos privados:** subida y descarga protegida de certificados médicos (PDF/imagen hasta 5 MB) en Supabase Storage.

### Legajos, desempeño, liquidación interna y tesorería
- **Bono de desempeño para vendedores (`/performance`):** fórmula transparente expresada como `%` del sueldo por horas del mes que combina **Ventas de Sucursal** (ponderado por horas en cada local), **Ventas Individuales normalizadas por hora** (equitativo entre turnos de 4 hs y 7 hs) y **Ejecución Operativa + Puntualidad automática**, con envío en 1 clic a liquidación sin duplicados.
- **Legajos completos:** historial salarial (`SalaryHistory`), régimen horario histórico, saldo compensatorio, botón de WhatsApp directo y copiado de Alias/CBU en 1 clic.
- **Motor de liquidación exacto (`BigInt` en centavos):** horas comunes, francos compensatorios, horas de vacaciones según régimen vigente, feriados con multiplicador por fecha, presentismo configurable, SAC semestral, adelantos/bonos y ajustes manuales.
- **Imputación proporcional por sucursal:** cuando un vendedor cubre horas en más de un local, recibe un único recibo pero su costo laboral se reparte proporcionalmente al centavo entre cada sucursal en Dashboard, Reportes y Excel.
- **Cierre inmutable, pagos y anulaciones auditadas:** pagos parciales o totales en efectivo/transferencia con ledger de auditoría (`PayrollPayment`), comprobante PDF individual de 1 página y exportación a CSV (`;` es-AR) y Excel (`.xlsx`).
- **Respaldo de datos (`/settings`):** descarga de una copia completa, restauración y borrado de los datos de prueba, siempre con una copia previa.
- **Control de acceso por roles:** perfiles **Administrador** y **Encargado de sucursal** (acotado únicamente a asistencia y vacaciones de su local, sin acceso a sueldos ni reportes).

---

## Stack tecnológico

- **Frontend y Backend:** Next.js 16 (App Router, Server Components, Server Actions, Turbopack), React 19, TypeScript 5.9.
- **Diseño y UI:** Tailwind CSS v4, tipografías `Plus Jakarta Sans` y `JetBrains Mono` (`tabular-nums`), paleta *Deep Jade & Obsidian Slate*, modales accesibles y notificaciones toast.
- **Base de datos y Auth:** PostgreSQL en Supabase vía Prisma ORM (`relationJoins` + caché en servidor con invalidación por tags), Supabase Auth (`getClaims()` local) y Supabase Storage privado.
- **Documentos y Testing:** `@react-pdf/renderer`, `exceljs` y Vitest (`116` tests unitarios en `22` suites).

---

## Puesta en marcha local

### 1. Clonar e instalar dependencias

```bash
git clone https://github.com/bluecold/EmpleadosManager.git
cd EmpleadosManager
npm install
```

### 2. Configurar variables de entorno

```bash
cp .env.example .env
```

> Usá `.env` (no solo `.env.local`) porque Prisma CLI y `prisma/seed.ts` leen `.env` automáticamente.

Completá `.env` con las credenciales de tu proyecto Supabase (**Project Settings → API / Database**):

| Variable | Descripción |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | URL del proyecto Supabase (`https://<ref>.supabase.co`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Publishable key (`sb_publishable_...`) o legacy `anon` key. |
| `DATABASE_URL` | URI PostgreSQL de Supabase (Session pooler `:5432` o Transaction pooler `:6543?pgbouncer=true`). |
| `DIRECT_URL` | URI PostgreSQL directa / Session pooler (`:5432`) para migraciones y `db:push`. |

### 3. Esquema, seguridad RLS y datos de ejemplo

```bash
npm run db:push    # sincroniza tablas según prisma/schema.prisma
npm run db:seed    # opcional: Oficina Central + 3 locales, franjas, 11 empleados y feriados AR 2026
```

- **Seguridad en Supabase:** habilitá RLS en todas las tablas de `public` (sin políticas abiertas a `anon`/`authenticated`, ya que todas las lecturas/escrituras se realizan server-side vía Prisma) y creá el bucket privado `attendance-attachments` en Storage.
- **Primer usuario administrador:** en Supabase → **Authentication → Users → Add user**, creá el correo/contraseña del administrador con **Auto Confirm User** activo e ingresá a la app antes que nadie: la primera cuenta que entra queda registrada como Administrador. Después, toda cuenta necesita un perfil en `/users`; sin perfil no tiene acceso.
- **Registro público:** deshabilitalo en Supabase → **Authentication → Sign In / Providers**.

### 4. Ejecutar en desarrollo y verificar

```bash
npm run dev        # http://localhost:3000 (Turbopack)
npm test           # 116 tests unitarios (Vitest)
npm run typecheck  # tsc --noEmit
npm run lint       # eslint .
```

> **Alternativa Postgres local con Docker:** `docker compose up -d` levanta PostgreSQL en `localhost:5433` (el login sigue requiriendo Supabase Auth).

---

## Estructura del proyecto

```text
app/
  (auth)/login/              Inicio de sesión (Supabase Auth)
  (private)/
    dashboard/               KPIs de tesorería y costo proporcional por sucursal
    planning/                Planificador mensual multi-sucursal (solo admin)
    attendance/              Grilla semanal Plan vs. Real, trueque de francos y /record
    vacations/               Vacaciones y referencia LCT por antigüedad
    advances/                Adelantos, bonos y conceptos variables del mes
    performance/             Bono de desempeño de vendedores (ventas sucursal + individuales + operativo)
    payroll/                 Pre-liquidación, cierre inmutable, pagos/anulaciones y recibo PDF
    reports/                 Costo laboral sobre ventas, caja, pendientes, comparativa histórica, pasivos y previsión de SAC
    employees/               Legajos, régimen horario histórico, banco compensatorio y aumentos
    branches/                Sucursales, oficina central y plantillas de turnos
    holidays/                Calendario anual e importador de feriados nacionales AR
    settings/                Parámetros globales, respaldo, restauración y borrado de datos
    users/                   Gestión de perfiles (Administrador / Encargado de sucursal)
  api/                       Descarga protegida de PDF, CSV/XLSX y adjuntos privados
actions/                     Server Actions tipadas con RBAC y PRG
components/                  UI base, formularios, modales, navegación y plantilla PDF
domain/                      Motor puro testeable (payroll, schedules, performance, vacation, week, ar-holidays)
lib/                         Servicios de negocio, Prisma, caché, Supabase y formatos es-AR
prisma/                      Esquema relacional completo y seed idempotente
```

---

## Deploy en Vercel

1. Importar el repositorio en **Vercel** (detecta Next.js automáticamente).
2. Configurar las variables de entorno de `.env` (en entornos serverless de alta concurrencia usar `&connection_limit=1` en `DATABASE_URL`) y elegir una región cercana a tu proyecto Supabase (ej. `gru1` São Paulo para `sa-east-1`).
3. El comando de build por defecto (`npm run build`) ejecuta `prisma generate && next build`.

---

## Documentación técnica

Para arquitectura detallada, decisiones de diseño, fórmulas del motor de liquidación y guía de mantenimiento, consultá **[CONTEXT.md](./CONTEXT.md)**.
