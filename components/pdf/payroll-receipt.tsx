import React from "react";
import { Document, Page, StyleSheet, Text, View } from "@react-pdf/renderer";

export interface ReceiptLine {
  label: string;
  /** Monto ya formateado, ej. "$ 1.200.000,00" (los descuentos llevan el signo −). */
  amount: string;
}

export interface ReceiptData {
  businessName: string;
  footer: string;
  periodLabel: string;
  employeeName: string;
  dni: string;
  branchName: string;
  roleLabel: string;
  payTypeLabel: string;
  baseRateLabel: string;
  paymentAlias: string | null;
  preferredPaymentLabel: string;
  haberes: ReceiptLine[];
  descuentos: ReceiptLine[];
  netTotal: string;
  paidCash: string;
  paidTransfer: string;
  paymentStatusLabel: string;
}

const styles = StyleSheet.create({
  page: {
    fontFamily: "Helvetica",
    fontSize: 10,
    color: "#111827",
    paddingHorizontal: 42,
    paddingTop: 38,
    paddingBottom: 64,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  businessName: { fontSize: 17, fontFamily: "Helvetica-Bold" },
  businessSub: { fontSize: 9, color: "#6b7280", marginTop: 2 },
  title: { fontSize: 13, fontFamily: "Helvetica-Bold", textAlign: "right" },
  period: { fontSize: 10, color: "#374151", textAlign: "right", marginTop: 2 },
  rule: { borderBottomWidth: 1.5, borderBottomColor: "#111827", marginVertical: 14 },
  infoGrid: { flexDirection: "row", flexWrap: "wrap" },
  infoCell: { width: "50%", marginBottom: 7, paddingRight: 12 },
  infoLabel: { fontSize: 8, color: "#6b7280", textTransform: "uppercase" },
  infoValue: { fontSize: 10.5, fontFamily: "Helvetica-Bold", marginTop: 1 },
  sectionTitle: {
    fontSize: 9,
    fontFamily: "Helvetica-Bold",
    color: "#374151",
    textTransform: "uppercase",
    marginTop: 14,
    marginBottom: 4,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 3.5,
    borderBottomWidth: 0.5,
    borderBottomColor: "#e5e7eb",
  },
  rowLabel: { color: "#1f2937" },
  rowAmount: { fontFamily: "Helvetica-Bold" },
  rowAmountSub: { fontFamily: "Helvetica-Bold", color: "#b91c1c" },
  netBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#f3f4f6",
    borderWidth: 1,
    borderColor: "#111827",
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 16,
  },
  netLabel: { fontSize: 11, fontFamily: "Helvetica-Bold", textTransform: "uppercase" },
  netAmount: { fontSize: 16, fontFamily: "Helvetica-Bold" },
  paymentBox: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 10,
    fontSize: 9,
    color: "#374151",
  },
  footer: {
    position: "absolute",
    bottom: 34,
    left: 42,
    right: 42,
    textAlign: "center",
    fontSize: 8.5,
    fontFamily: "Helvetica-Bold",
    color: "#374151",
  },
});

function InfoCell({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.infoCell}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

export function PayrollReceiptDocument({ data }: { data: ReceiptData }) {
  const hasPayments = data.paymentStatusLabel !== "Pendiente";

  return (
    <Document
      title={`Comprobante de liquidación · ${data.periodLabel} · ${data.employeeName}`}
      author={data.businessName}
    >
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <View>
            <Text style={styles.businessName}>{data.businessName}</Text>
            <Text style={styles.businessSub}>Liquidación interna de sueldos</Text>
          </View>
          <View>
            <Text style={styles.title}>Comprobante de pago</Text>
            <Text style={styles.period}>Período: {data.periodLabel}</Text>
          </View>
        </View>

        <View style={styles.rule} />

        <View style={styles.infoGrid}>
          <InfoCell label="Empleado" value={data.employeeName} />
          <InfoCell label="DNI" value={data.dni} />
          <InfoCell label="Sucursal" value={data.branchName} />
          <InfoCell label="Rol / modalidad" value={`${data.roleLabel} · ${data.payTypeLabel}`} />
          <InfoCell label="Sueldo / valor hora" value={data.baseRateLabel} />
          <InfoCell label="Preferencia de cobro" value={data.preferredPaymentLabel} />
          {data.paymentAlias && (
            <InfoCell label="Alias / CBU" value={data.paymentAlias} />
          )}
        </View>

        {data.haberes.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Haberes</Text>
            {data.haberes.map((line) => (
              <View key={line.label} style={styles.row} wrap={false}>
                <Text style={styles.rowLabel}>{line.label}</Text>
                <Text style={styles.rowAmount}>{line.amount}</Text>
              </View>
            ))}
          </>
        )}

        {data.descuentos.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Descuentos</Text>
            {data.descuentos.map((line) => (
              <View key={line.label} style={styles.row} wrap={false}>
                <Text style={styles.rowLabel}>{line.label}</Text>
                <Text style={styles.rowAmountSub}>{line.amount}</Text>
              </View>
            ))}
          </>
        )}

        <View style={styles.netBox} wrap={false}>
          <Text style={styles.netLabel}>Total neto a cobrar</Text>
          <Text style={styles.netAmount}>{data.netTotal}</Text>
        </View>

        {hasPayments && (
          <View style={styles.paymentBox} wrap={false}>
            <Text>
              Pagado — Efectivo: {data.paidCash} · Transferencia: {data.paidTransfer}
            </Text>
            <Text>{data.paymentStatusLabel}</Text>
          </View>
        )}
        <Text style={styles.footer} fixed>
          {data.footer}
        </Text>
      </Page>
    </Document>
  );
}
