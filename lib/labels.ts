import type {
  AdvanceType,
  AttendanceBonusType,
  AttendanceStatus,
  EmployeeRole,
  PayType,
  PreferredPaymentMethod,
  RecordPaymentMethod,
} from "@prisma/client";

export const ROLE_LABELS: Record<EmployeeRole, string> = {
  vendedor: "Vendedor",
  administrativo: "Administrativo",
};

export const PAY_TYPE_LABELS: Record<PayType, string> = {
  monthly: "Mensual",
  hourly: "Por hora",
};

export const PAYMENT_METHOD_LABELS: Record<PreferredPaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
  mixed: "Mixto",
};

export const BONUS_TYPE_LABELS: Record<AttendanceBonusType, string> = {
  percentage: "Porcentaje sobre el sueldo",
  fixed: "Monto fijo",
};

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  worked: "Trabajó",
  day_off: "Franco",
  compensatory_off: "Franco compensatorio",
  absent_unjustified: "Falta injustificada",
  absent_justified: "Falta justificada",
  vacation: "Vacaciones",
};

export const ATTENDANCE_STATUS_SHORT_LABELS: Record<AttendanceStatus, string> = {
  worked: "Trabajó",
  day_off: "Franco",
  compensatory_off: "Franco comp.",
  absent_unjustified: "Falta",
  absent_justified: "Falta justif.",
  vacation: "Vacaciones",
};

export const SCHEDULE_KIND_LABELS = {
  fixed_weekly: "Horario fijo semanal (Lun–Dom)",
  rotating_6x1: "Turnos rotativos 6×1",
} as const;

/** Índice 0..6 compatible con Date.getUTCDay() (0 = Domingo). */
export const UTC_WEEKDAY_LABELS = [
  "Domingo",
  "Lunes",
  "Martes",
  "Miércoles",
  "Jueves",
  "Viernes",
  "Sábado",
] as const;

export const UTC_WEEKDAY_SHORT = [
  "Dom",
  "Lun",
  "Mar",
  "Mié",
  "Jue",
  "Vie",
  "Sáb",
] as const;

export const ADVANCE_TYPE_LABELS: Record<AdvanceType, string> = {
  advance: "Adelanto / vale",
  performance_bonus: "Bono por desempeño",
  other_addition: "Otra suma",
  other_deduction: "Otro descuento",
};

export const ADVANCE_TYPE_HINTS: Record<AdvanceType, string> = {
  advance: "Se descuenta de la liquidación del mes",
  performance_bonus: "Premio, comisión u objetivo cumplido",
  other_addition: "Suma manual a la liquidación",
  other_deduction: "Descuento manual (ej. faltante de caja)",
};

/** Tipos que suman al neto (el resto resta). */
export const ADVANCE_ADDITION_TYPES: AdvanceType[] = [
  "performance_bonus",
  "other_addition",
];

export function isAdvanceAddition(type: AdvanceType): boolean {
  return ADVANCE_ADDITION_TYPES.includes(type);
}

export const RECORD_PAYMENT_METHOD_LABELS: Record<RecordPaymentMethod, string> = {
  cash: "Efectivo",
  transfer: "Transferencia",
};

export const PAYMENT_STATUS_LABELS = {
  pending: "Pendiente",
  partial: "Pagado parcial",
  paid: "Pagado",
} as const;

export const MONTH_LABELS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export const MONTH_SHORT_LABELS = [
  "Ene", "Feb", "Mar", "Abr", "May", "Jun",
  "Jul", "Ago", "Sep", "Oct", "Nov", "Dic",
];
