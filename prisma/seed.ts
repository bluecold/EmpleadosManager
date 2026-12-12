import "dotenv/config";
import { Prisma, PrismaClient } from "@prisma/client";
import { buildMonFriWeeklyPattern } from "../domain/schedules";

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
      businessName: "EmpleadosManager Demo",
      attendanceBonusType: "percentage",
      attendanceBonusValue: "8.33",
      maxUnjustifiedAbsences: 0,
      maxLateArrivals: 3,
      holidayDivisorMonthly: "25",
      sacMonths: [7, 12],
    },
  });

  // 2) Ubicaciones: Oficina Central + 2 Locales Shopping (10 a 22) + 1 Local Calle (8 a 22, Dom ½ día)
  const branchData = [
    {
      name: "Oficina Central",
      address: "Av. Principal 1200, Piso 2",
      openingHours: "Lun–Vie 09:00 a 18:00",
    },
    {
      name: "Shopping Local 1",
      address: "Paseo del Centro · Local 14",
      openingHours: "Lun–Dom 10:00 a 22:00",
    },
    {
      name: "Shopping Local 2",
      address: "Paseo del Centro · Local 42",
      openingHours: "Lun–Dom 10:00 a 22:00",
    },
    {
      name: "Sucursal Calle",
      address: "Belgrano 456",
      openingHours: "Lun–Sáb 08:00 a 22:00 · Dom 09:00 a 13:00",
    },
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
  const oficina = branches.get("Oficina Central")!;
  const shop1 = branches.get("Shopping Local 1")!;
  const shop2 = branches.get("Shopping Local 2")!;
  const calle = branches.get("Sucursal Calle")!;

  // 2b) Plantillas de turnos por ubicación
  const shiftTemplates = [
    { branchId: oficina, name: "Admin 4 hs", startTime: "09:00", endTime: "13:00", hours: "4.00", daysOfWeek: [1, 2, 3, 4, 5] },
    { branchId: oficina, name: "Admin 6 hs", startTime: "09:00", endTime: "15:00", hours: "6.00", daysOfWeek: [1, 2, 3, 4, 5] },
    { branchId: oficina, name: "Admin 8 hs", startTime: "09:00", endTime: "17:00", hours: "8.00", daysOfWeek: [1, 2, 3, 4, 5] },
    { branchId: shop1, name: "Mañana 7 hs", startTime: "10:00", endTime: "17:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: shop1, name: "Tarde 7 hs", startTime: "15:00", endTime: "22:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: shop1, name: "Refuerzo 4 hs", startTime: "18:00", endTime: "22:00", hours: "4.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: shop2, name: "Mañana 7 hs", startTime: "10:00", endTime: "17:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: shop2, name: "Tarde 7 hs", startTime: "15:00", endTime: "22:00", hours: "7.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: shop2, name: "Refuerzo 4 hs", startTime: "18:00", endTime: "22:00", hours: "4.00", daysOfWeek: [0, 1, 2, 3, 4, 5, 6] },
    { branchId: calle, name: "Mañana 7 hs", startTime: "08:00", endTime: "15:00", hours: "7.00", daysOfWeek: [1, 2, 3, 4, 5, 6] },
    { branchId: calle, name: "Tarde 7 hs", startTime: "15:00", endTime: "22:00", hours: "7.00", daysOfWeek: [1, 2, 3, 4, 5, 6] },
    { branchId: calle, name: "Domingo ½ día", startTime: "09:00", endTime: "13:00", hours: "4.00", daysOfWeek: [0] },
  ];
  for (const t of shiftTemplates) {
    await prisma.branchShiftTemplate.upsert({
      where: { branchId_name: { branchId: t.branchId, name: t.name } },
      create: t,
      update: t,
    });
  }

  // 3) Empleados (modalidad por hora según operatoria real)
  const employees = [
    { fullName: "Diego Torres", dni: "28999888", phone: "1122334488", birthDate: "1988-11-30", address: "Calle D 444", hireDate: "2016-08-20", branchId: oficina, role: "administrativo" as const, payType: "hourly" as const, baseRate: "8800.00", paymentAlias: "diego.torres.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Admin 8 hs", defaultHours: "8.00" },
    { fullName: "Joaquín Herrera", dni: "31999000", phone: "1122334522", birthDate: "1995-03-21", address: "Calle H 888", hireDate: "2022-01-17", branchId: oficina, role: "administrativo" as const, payType: "hourly" as const, baseRate: "8200.00", paymentAlias: "joaquin.herrera.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Admin 6 hs", defaultHours: "6.00" },
    { fullName: "Florencia Núñez", dni: "36777888", phone: "1122334555", birthDate: "1993-05-27", address: "Calle K 1111", hireDate: "2018-04-09", branchId: oficina, role: "administrativo" as const, payType: "hourly" as const, baseRate: "8500.00", paymentAlias: "flor.nunez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Admin 4 hs", defaultHours: "4.00" },
    { fullName: "María González", dni: "30111222", phone: "1122334455", birthDate: "1990-04-12", address: "Calle A 111", hireDate: "2019-03-01", branchId: shop1, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7600.00", paymentAlias: "maria.gonzalez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Mañana", defaultHours: "7.00" },
    { fullName: "Lucas Fernández", dni: "31222333", phone: "1122334466", birthDate: "1994-09-03", address: "Calle B 222", hireDate: "2021-06-15", branchId: shop1, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7400.00", paymentAlias: "lucas.fernandez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "7.00" },
    { fullName: "Sofía Ramírez", dni: "33444555", phone: "1122334477", birthDate: "1998-01-25", address: "Calle C 333", hireDate: "2023-02-01", branchId: shop1, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7000.00", paymentAlias: "sofia.ramirez.mp", preferredPaymentMethod: "mixed" as const, defaultShift: "Refuerzo 4 hs", defaultHours: "4.00" },
    { fullName: "Valentina Pérez", dni: "35666777", phone: "1122334499", birthDate: "2001-06-18", address: "Calle E 555", hireDate: "2024-11-04", branchId: shop2, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7100.00", paymentAlias: "valen.perez.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "7.00" },
    { fullName: "Martín López", dni: "27333444", phone: "1122334500", birthDate: "1992-07-07", address: "Calle F 666", hireDate: "2020-05-11", branchId: shop2, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7300.00", paymentAlias: "martin.lopez.mp", preferredPaymentMethod: "cash" as const, defaultShift: "Mañana", defaultHours: "7.00" },
    { fullName: "Camila Duarte", dni: "37111222", phone: "1122334511", birthDate: "1999-12-02", address: "Calle G 777", hireDate: "2025-09-01", branchId: calle, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7200.00", paymentAlias: "cami.duarte.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Tarde", defaultHours: "7.00" },
    { fullName: "Aldana Silva", dni: "34555666", phone: "1122334533", birthDate: "1997-08-15", address: "Calle I 999", hireDate: "2023-10-02", branchId: calle, role: "vendedor" as const, payType: "hourly" as const, baseRate: "7150.00", paymentAlias: "aldana.silva.mp", preferredPaymentMethod: "mixed" as const, defaultShift: "Mañana", defaultHours: "7.00" },
    { fullName: "Tomás Aguirre", dni: "33222111", phone: "1122334544", birthDate: "2000-02-09", address: "Calle J 1010", hireDate: "2026-01-10", branchId: calle, role: "vendedor" as const, payType: "hourly" as const, baseRate: "6800.00", paymentAlias: "tomas.aguirre.mp", preferredPaymentMethod: "transfer" as const, defaultShift: "Part-time 4 hs", defaultHours: "4.00" },
  ];

  for (const e of employees) {
    const { birthDate, hireDate, ...rest } = e;
    const saved = await prisma.employee.upsert({
      where: { dni: e.dni },
      update: rest,
      create: { ...rest, birthDate: d(birthDate), hireDate: d(hireDate) },
    });

    // Régimen horario inicial por empleado
    const effectiveFrom = d("2026-01-01");
    if (e.role === "administrativo") {
      await prisma.employeeWorkSchedule.upsert({
        where: { employeeId_effectiveFrom: { employeeId: saved.id, effectiveFrom } },
        create: {
          employeeId: saved.id,
          effectiveFrom,
          kind: "fixed_weekly",
          dailyHours: e.defaultHours,
          shiftLabel: e.defaultShift,
          startTime: "09:00",
          restWeekday: 0,
          weeklyPattern: buildMonFriWeeklyPattern(
            e.defaultHours,
            "09:00",
            e.defaultShift,
          ) as unknown as Prisma.InputJsonValue,
          notes: "Régimen administrativo base",
        },
        update: {},
      });
    } else {
      await prisma.employeeWorkSchedule.upsert({
        where: { employeeId_effectiveFrom: { employeeId: saved.id, effectiveFrom } },
        create: {
          employeeId: saved.id,
          effectiveFrom,
          kind: "rotating_6x1",
          dailyHours: e.defaultHours,
          shiftLabel: e.defaultShift,
          startTime: e.defaultShift === "Tarde" ? "15:00" : "10:00",
          endTime: e.defaultShift === "Tarde" ? "22:00" : "17:00",
          restWeekday: 0,
          notes: "Régimen comercial 6×1",
        },
        update: {},
      });
    }
  }

  // 4) Feriados 2026
  for (const h of HOLIDAYS_2026) {
    const date = d(h.date);
    const found = await prisma.holiday.findFirst({ where: { date, name: h.name } });
    if (!found) await prisma.holiday.create({ data: { date, name: h.name } });
  }

  console.log("Seed OK:", {
    branches: await prisma.branch.count(),
    shiftTemplates: await prisma.branchShiftTemplate.count(),
    employees: await prisma.employee.count(),
    workSchedules: await prisma.employeeWorkSchedule.count(),
    holidays: await prisma.holiday.count(),
  });
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => prisma.$disconnect());
