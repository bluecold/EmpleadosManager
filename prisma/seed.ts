import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

/** Feriados nacionales argentinos 2026 (trasladados según corresponda). */
const HOLIDAYS_2026: { date: string; name: string }[] = [
  { date: "2026-01-01", name: "Año Nuevo" },
  { date: "2026-02-16", name: "Carnaval" },
  { date: "2026-02-17", name: "Carnaval" },
  { date: "2026-03-24", name: "Día Nacional de la Memoria" },
  { date: "2026-04-02", name: "Día del Veterano y de los Caídos en Malvinas" },
  { date: "2026-04-02", name: "Jueves Santo" },
  { date: "2026-04-03", name: "Viernes Santo" },
  { date: "2026-05-01", name: "Día del Trabajador" },
  { date: "2026-05-25", name: "Día de la Revolución de Mayo" },
  { date: "2026-06-15", name: "Paso a la inmortalidad del Gral. Martín de Güemes" },
  { date: "2026-06-20", name: "Paso a la inmortalidad del Gral. Manuel Belgrano" },
  { date: "2026-07-09", name: "Día de la Independencia" },
  { date: "2026-08-17", name: "Paso a la inmortalidad del Gral. José de San Martín" },
  { date: "2026-10-12", name: "Día del Respeto a la Diversidad Cultural" },
  { date: "2026-11-23", name: "Día de la Soberanía Nacional" },
  { date: "2026-12-08", name: "Inmaculada Concepción" },
  { date: "2026-12-25", name: "Navidad" },
];

const d = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

async function main() {
  // 1) Parámetros globales (singleton id=1)
  await prisma.globalSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      businessName: "Mi Comercio",
      attendanceBonusType: "percentage",
      attendanceBonusValue: "8.33",
      maxUnjustifiedAbsences: 0,
      maxLateArrivals: 3,
      holidayDivisorMonthly: "25",
      sacMonths: [7, 12],
    },
  });

  // 2) Sucursales
  const branchData = [
    { name: "Sucursal Centro", address: "Av. Principal 1234, Centro", openingHours: "09:00 a 21:00" },
    { name: "Sucursal Norte", address: "Ruta 8 km 12, Norte", openingHours: "09:00 a 20:00" },
    { name: "Sucursal Sur", address: "Belgrano 456, Sur", openingHours: "09:00 a 21:00" },
  ];
  const branches = new Map<string, string>();
  for (const b of branchData) {
    const row = await prisma.branch.upsert({
      where: { name: b.name },
      update: { address: b.address, openingHours: b.openingHours, active: true },
      create: b,
    });
    branches.set(b.name, row.id);
  }
  const centro = branches.get("Sucursal Centro")!;
  const norte = branches.get("Sucursal Norte")!;
  const sur = branches.get("Sucursal Sur")!;

  // 3) Empleados (11: mezcla mensual/por hora y vendedor/administrativo)
  const employees = [
    { fullName: "María González", dni: "30111222", phone: "1122334455", birthDate: "1990-04-12", address: "Calle A 111", hireDate: "2019-03-01", branchId: centro, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1350000.00", paymentAlias: "maria.gonzalez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "8.00" },
    { fullName: "Lucas Fernández", dni: "31222333", phone: "1122334466", birthDate: "1994-09-03", address: "Calle B 222", hireDate: "2021-06-15", branchId: centro, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1250000.00", paymentAlias: "lucas.fernandez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "8.00" },
    { fullName: "Sofía Ramírez", dni: "33444555", phone: "1122334477", birthDate: "1998-01-25", address: "Calle C 333", hireDate: "2023-02-01", branchId: centro, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1150000.00", paymentAlias: "sofia.ramirez.mp", preferredPaymentMethod: "mixed" as const, defaultShift: "Cortado", defaultHours: "8.00" },
    { fullName: "Diego Torres", dni: "28999888", phone: "1122334488", birthDate: "1988-11-30", address: "Calle D 444", hireDate: "2016-08-20", branchId: centro, role: "administrativo" as const, payType: "monthly" as const, baseRate: "1450000.00", paymentAlias: "diego.torres.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "8.00" },
    { fullName: "Valentina Pérez", dni: "35666777", phone: "1122334499", birthDate: "2001-06-18", address: "Calle E 555", hireDate: "2024-11-04", branchId: norte, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1100000.00", paymentAlias: "valen.perez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "8.00" },
    { fullName: "Martín López", dni: "27333444", phone: "1122334500", birthDate: "1992-07-07", address: "Calle F 666", hireDate: "2020-05-11", branchId: norte, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1200000.00", paymentAlias: "martin.lopez.mp", preferredPaymentMethod: "cash" as const, defaultShift: "Mañana", defaultHours: "8.00" },
    { fullName: "Camila Duarte", dni: "37111222", phone: "1122334511", birthDate: "1999-12-02", address: "Calle G 777", hireDate: "2025-09-01", branchId: norte, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7200.00", paymentAlias: "cami.duarte.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "6.00" },
    { fullName: "Joaquín Herrera", dni: "31999000", phone: "1122334522", birthDate: "1995-03-21", address: "Calle H 888", hireDate: "2022-01-17", branchId: norte, role: "administrativo" as const, payType: "monthly" as const, baseRate: "1300000.00", paymentAlias: "joaquin.herrera.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "8.00" },
    { fullName: "Aldana Silva", dni: "34555666", phone: "1122334533", birthDate: "1997-08-15", address: "Calle I 999", hireDate: "2023-10-02", branchId: sur, role: "vendedor" as const, payType: "monthly" as const, baseRate: "1180000.00", paymentAlias: "aldana.silva.mp", preferredPaymentMethod: "mixed" as const, defaultShift: "Completo", defaultHours: "8.00" },
    { fullName: "Tomás Aguirre", dni: "33222111", phone: "1122334544", birthDate: "2000-02-09", address: "Calle J 1010", hireDate: "2026-11-03", branchId: sur, role: "vendedor" as const, payType: "hourly" as const, baseRate: "6800.00", paymentAlias: "tomas.aguirre.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "6.00" },
    { fullName: "Florencia Núñez", dni: "36777888", phone: "1122334555", birthDate: "1993-05-27", address: "Calle K 1111", hireDate: "2018-04-09", branchId: sur, role: "administrativo" as const, payType: "hourly" as const, baseRate: "8500.00", paymentAlias: "flor.nunez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "6.00" },
  ];

  for (const e of employees) {
    const { birthDate, hireDate, ...rest } = e;
    await prisma.employee.upsert({
      where: { dni: e.dni },
      update: rest,
      create: { ...rest, birthDate: d(birthDate), hireDate: d(hireDate) },
    });
  }

  // 4) Historial salarial de ejemplo (un aumento para 4 empleados)
  const withRaise = ["30111222", "31222333", "28999888", "36777888"];
  for (const dni of withRaise) {
    const emp = await prisma.employee.findUnique({ where: { dni } });
    if (!emp) continue;
    const existing = await prisma.salaryHistory.count({ where: { employeeId: emp.id } });
    if (existing === 0) {
      const rate = Number(emp.baseRate);
      await prisma.salaryHistory.create({
        data: {
          employeeId: emp.id,
          previousRate: (rate * 0.85).toFixed(2),
          newRate: emp.baseRate.toString(),
          effectiveDate: d("2026-01-01"),
          notes: "Aumento paritario (ejemplo de seed)",
        },
      });
    }
  }

  // 5) Feriados 2026 (02/04 tiene dos feriados: Malvinas + Jueves Santo)
  for (const h of HOLIDAYS_2026) {
    const date = d(h.date);
    const found = await prisma.holiday.findFirst({ where: { date, name: h.name } });
    if (!found) await prisma.holiday.create({ data: { date, name: h.name } });
  }

  const totals = {
    branches: await prisma.branch.count(),
    employees: await prisma.employee.count(),
    salaryHistory: await prisma.salaryHistory.count(),
    holidays: await prisma.holiday.count(),
  };
  console.log("Seed OK:", totals);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
