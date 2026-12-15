"use client";

import React, { useState, useMemo, useEffect } from "react";
import * as XLSX from "xlsx-js-style";
import {
  FiDownload,
  FiFileText,
  FiCalendar,
  FiFilter,
  FiBarChart2,
  FiPieChart,
  FiTrendingUp,
  FiUsers,
  FiDollarSign,
  FiHome,
  FiInfo,
  FiTool,
  FiRepeat,
  FiClock,
  FiSettings,
  FiX,
  FiRefreshCw,
  FiLoader,
  FiAlertTriangle,
  FiGrid,
} from "react-icons/fi";
import type { Payment as ServicePayment } from "@/services/payment";
import { getUnpaidBillsReport } from "@/services/billing";
import { getAllApplications } from "@/services/application";

type Payment = ServicePayment;

interface CustomerInfo {
  name: string;
  email: string;
  phone: string;
  applicationId: string;
  buildingId?: string;
  buildingName?: string;
  unitNumber?: string;
  tower?: string;
  floor?: string;
  address?: string | any;
}

interface PaymentGroup {
  customerId: string;
  customerInfo: CustomerInfo;
  payments: Payment[];
  totalAmount: number;
  totalPaidAmount: number;
  totalPendingAmount: number;
  paymentCount: number;
  lastPaymentDate: string;
  firstPaymentDate: string;
  hasPendingPayments: boolean;
  isDisconnected?: boolean;
  serviceStatus?: string;
  applicationStatus?: string;
  _fetchedApplication?: any;
}

interface Building {
  _id: string;
  name: string;
  address: string;
  buildingName?: string;
}

interface PaymentReportProps {
  paymentGroups: PaymentGroup[];
  buildings: Building[];
  buildingFilter: string;
  dateRangeStart: string;
  dateRangeEnd: string;
  statusFilter: string;
  paymentTypeFilter: string;
}

export type PerBuildingFeeType = "regular" | "pro_rated" | "installation";

interface ExportOptions {
  title: string;
  companyName: string;
  showGeneratedDate: boolean;
  showFilters: boolean;
  showSummaryCards: boolean;
  showTotalCustomers: boolean;
  showTotalTransactions: boolean;
  showTotalPaid: boolean;
  showTotalPending: boolean;
  showTotalOverall: boolean;
  showBillingPeriodBreakdown: boolean;
  showBuildingBreakdown: boolean;
  showPaymentTypeBreakdown: boolean;
  showCustomerSummary: boolean;
  showUnitNumber: boolean;
  showRegularFeeSection: boolean;
  showInstallationFeeSection: boolean;
  showProRatedFeeSection: boolean;
  showOtherFeesSection: boolean;
  showFooter: boolean;
  footerText: string;
  showPerBuildingSummary: boolean;
  perBuildingExportIds: string[];
  perBuildingFeeTypes: PerBuildingFeeType[];
  perBuildingMonths: string[];
  exportStartDate: string;
  exportEndDate: string;
  showUnpaid: boolean;
}

const defaultExportOptions: ExportOptions = {
  title: "Payment Report",
  companyName: "Misterfyber Network Corporation",
  showGeneratedDate: true,
  showFilters: true,
  showSummaryCards: true,
  showTotalCustomers: true,
  showTotalTransactions: true,
  showTotalPaid: true,
  showTotalPending: true,
  showTotalOverall: true,
  showBillingPeriodBreakdown: true,
  showBuildingBreakdown: true,
  showPaymentTypeBreakdown: true,
  showCustomerSummary: true,
  showUnitNumber: true,
  showRegularFeeSection: true,
  showInstallationFeeSection: true,
  showProRatedFeeSection: true,
  showOtherFeesSection: true,
  showFooter: true,
  footerText:
    "This report was generated automatically by Misterfyber Payment Management System.",
  showPerBuildingSummary: false,
  perBuildingExportIds: [],
  perBuildingFeeTypes: ["regular", "pro_rated", "installation"],
  perBuildingMonths: [],
  exportStartDate: "",
  exportEndDate: "",
  showUnpaid: false,
};

function formatCurrency(amount: number): string {
  return `₱${(amount || 0).toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
function formatCurrencyExcel(amount: number): string {
  return `₱${(amount || 0).toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}
function formatShortDate(dateStr: string): string {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  return date.toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}
function formatMonthYear(date: Date): string {
  return date.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
}

function isGroupDisconnected(group: PaymentGroup): boolean {
  if (!group) return false;
  if (group.isDisconnected === true) return true;
  if ((group.serviceStatus || "").toLowerCase() === "disconnected") return true;
  if ((group.applicationStatus || "").toLowerCase() === "disconnected")
    return true;

  for (const p of group.payments || []) {
    const app = (p as any).application;
    if (app) {
      if ((app.status || "").toLowerCase() === "disconnected") return true;
      if ((app.serviceStatus || "").toLowerCase() === "disconnected")
        return true;
    }
    const appId = (p as any).applicationId;
    if (appId && typeof appId === "object") {
      if ((appId.status || "").toLowerCase() === "disconnected") return true;
      if ((appId.serviceStatus || "").toLowerCase() === "disconnected")
        return true;
    }
  }
  return false;
}

function resolvePaymentType(payment: Payment): string {
  const billing = payment.billingId as any;
  if (billing?.isInstallationBill === true) return "installation";
  if (billing?.installationFee && billing.installationFee > 0)
    return "installation";
  if (billing?.isProRated === true) return "pro_rated";
  if (payment.paymentType === "pro_rated") return "pro_rated";
  if (payment.paymentType === "installation") return "installation";
  if (payment.paymentType === "subscription") return "subscription";
  return "subscription";
}

function getPaymentTypeLabel(type: string): string {
  switch (type) {
    case "subscription":
      return "Regular Fee (Subscription)";
    case "installation":
      return "Installation Fee";
    case "pro_rated":
      return "Pro-rated Fee";
    case "others":
      return "Other Fees";
    default:
      return type.charAt(0).toUpperCase() + type.slice(1);
  }
}

function getBillingDate(payment: Payment): Date {
  const billingPeriod = (payment.billingId as any)?.billingPeriod;
  if (billingPeriod?.start) return new Date(billingPeriod.start);
  return new Date(payment.createdAt);
}
function getBillingMonthKey(payment: Payment): string {
  const billingDate = getBillingDate(payment);
  const year = billingDate.getFullYear();
  const month = (billingDate.getMonth() + 1).toString().padStart(2, "0");
  return `${year}-${month}`;
}
function formatMonthLabel(monthKey: string): string {
  if (monthKey === "unknown" || monthKey === "Unknown") return "Unknown Period";
  const [year, month] = monthKey.split("-");
  if (!year || !month) return monthKey;
  const date = new Date(parseInt(year), parseInt(month) - 1, 1);
  return date.toLocaleDateString("en-PH", { month: "long", year: "numeric" });
}
function toSheetName(name: string): string {
  return name.replace(/[\\\/\?\*\[\]:]/g, "").substring(0, 31);
}

function getUnitNumber(group: any, fallback = "—"): string {
  if (!group) return fallback;

  const extractFullLocation = (obj: any): string | null => {
    if (!obj) return null;

    const tower = obj.tower ? String(obj.tower).trim() : "";
    const floor = obj.floor ? String(obj.floor).trim() : "";
    const unit = obj.unitNumber
      ? String(obj.unitNumber).trim()
      : obj.unit
        ? String(obj.unit).trim()
        : "";
    const room = obj.roomNumber
      ? String(obj.roomNumber).trim()
      : obj.room
        ? String(obj.room).trim()
        : "";
    const unitNo = obj.unitNo ? String(obj.unitNo).trim() : "";
    const floorNo = obj.floorNo ? String(obj.floorNo).trim() : "";

    const parts = [];
    if (tower) parts.push(tower);
    if (floor || floorNo) parts.push(`Flr ${floor || floorNo}`);
    if (unit || unitNo || room) parts.push(`Unit ${unit || unitNo || room}`);

    if (parts.length > 0) return parts.join(" - ");

    const addressFields = [
      "address",
      "fullAddress",
      "location",
      "installationAddress",
      "completeAddress",
    ];
    for (const field of addressFields) {
      if (obj[field]) {
        if (typeof obj[field] === "string") {
          const match = obj[field].match(
            /(Unit|Floor|Rm|Room|Blk|Lot|Bldg|Tower|Phase)\s*[A-Za-z0-9-]+/i,
          );
          if (match) return match[0];
          return obj[field];
        } else if (typeof obj[field] === "object") {
          const nested = extractFullLocation(obj[field]);
          if (nested) return nested;
        }
      }
    }
    return null;
  };

  if (group._fetchedApplication) {
    const found = extractFullLocation(group._fetchedApplication);
    if (found) return found;
  }

  let found = extractFullLocation(group.customerInfo);
  if (found) return found;

  found = extractFullLocation(group);
  if (found) return found;

  if (group.payments && Array.isArray(group.payments)) {
    for (const p of group.payments) {
      found = extractFullLocation(p);
      if (found) return found;
      if (p.billingId) {
        found = extractFullLocation(p.billingId);
        if (found) return found;
      }
      if (p.application) {
        found = extractFullLocation(p.application);
        if (found) return found;
      }
      if (p.applicationId && typeof p.applicationId === "object") {
        found = extractFullLocation(p.applicationId);
        if (found) return found;
      }
      if (p.userId && typeof p.userId === "object") {
        found = extractFullLocation(p.userId);
        if (found) return found;
      }
    }
  }

  return fallback;
}

function getBuildingName(group: any, fallback = ""): string {
  if (!group) return fallback;
  if (group._fetchedApplication?.buildingName)
    return group._fetchedApplication.buildingName;
  if (group.customerInfo?.buildingName) return group.customerInfo.buildingName;
  if (group.buildingName) return group.buildingName;
  if (group.payments && group.payments.length > 0) {
    for (const p of group.payments) {
      if (p.buildingName) return p.buildingName;
      if (p.application?.buildingName) return p.application.buildingName;
      if (
        p.applicationId &&
        typeof p.applicationId === "object" &&
        (p.applicationId as any).buildingName
      ) {
        return (p.applicationId as any).buildingName;
      }
      if (
        p.userId &&
        typeof p.userId === "object" &&
        (p.userId as any).buildingName
      ) {
        return (p.userId as any).buildingName;
      }
    }
  }
  return fallback;
}

function getPaymentStatus(payment: any): "paid" | "pending" | "other" {
  const status = (payment.status || "").toLowerCase();
  if (status === "completed" || status === "paid") return "paid";
  if (
    status === "pending" ||
    status === "processing" ||
    status === "pending_confirmation"
  )
    return "pending";
  if (payment.paymentDetails?.isFree === true) return "paid";
  return "other";
}

function groupMatchesBuilding(
  group: PaymentGroup,
  buildingFilter: string,
  selectedBuildingName: string,
): boolean {
  if (!buildingFilter) return true;
  if (group.customerInfo.buildingId === buildingFilter) return true;
  if (
    selectedBuildingName &&
    getBuildingName(group, "") &&
    getBuildingName(group, "").trim().toLowerCase() ===
      selectedBuildingName.trim().toLowerCase()
  ) {
    return true;
  }
  return group.payments.some((p: any) => {
    if (p.buildingId === buildingFilter) return true;
    if (p.buildingName === selectedBuildingName) return true;
    if (p.userId && typeof p.userId === "object") {
      if (p.userId.buildingId === buildingFilter) return true;
      if (p.userId.buildingName === selectedBuildingName) return true;
    }
    if (p.applicationId && typeof p.applicationId === "object") {
      if (p.applicationId.buildingId === buildingFilter) return true;
      if (p.applicationId.buildingName === selectedBuildingName) return true;
    }
    return false;
  });
}

// ==================== PER-BUILDING SUMMARY HELPERS ====================
interface PerBuildingMonthRow {
  monthKey: string;
  monthLabel: string;
  regularBilled: number;
  regularPaid: number;
  regularCollected: number;
  prorateBilled: number;
  proratePaid: number;
  prorateCollected: number;
  installationBilled: number;
  installationPaid: number;
  installationCollected: number;
  totalBilled: number;
  totalPaid: number;
  totalCollection: number;
  customerCount: number;
  pendingAmount: number;
}

interface PerBuildingSummary {
  buildingName: string;
  totalSubscribers: number;
  activeBilled: number;
  totalCollected: number;
  months: PerBuildingMonthRow[];
  grand: PerBuildingMonthRow;
  latestMonthLabel: string;
  feeTypes: PerBuildingFeeType[];
  rawGroups: PaymentGroup[];
}

function buildPerBuildingSummary(
  groups: PaymentGroup[],
  feeTypes: PerBuildingFeeType[] = [],
  filterMonths: string[] = [],
): PerBuildingSummary[] {
  const byBuilding = new Map<string, PaymentGroup[]>();
  for (const g of groups) {
    const bName = getBuildingName(g, "Unassigned");
    if (!byBuilding.has(bName)) byBuilding.set(bName, []);
    byBuilding.get(bName)!.push(g);
  }

  const result: PerBuildingSummary[] = [];
  for (const [buildingName, bGroups] of byBuilding.entries()) {
    const subs = new Set<string>();
    bGroups.forEach((g) => {
      if (g.isDisconnected) return;
      const cid =
        g.customerInfo.applicationId !== "—"
          ? g.customerInfo.applicationId
          : g.customerInfo.email;
      subs.add(cid);
    });

    const monthMap = new Map<string, PerBuildingMonthRow>();
    const activeByMonth = new Map<string, Set<string>>();
    const filterMonthsSet = new Set(filterMonths);

    for (const g of bGroups) {
      const cid =
        g.customerInfo.applicationId !== "—"
          ? g.customerInfo.applicationId
          : g.customerInfo.email;

      for (const p of g.payments) {
        const monthKey = getBillingMonthKey(p);
        if (filterMonthsSet.size > 0 && !filterMonthsSet.has(monthKey))
          continue;

        const type = resolvePaymentType(p);
        const isRegular =
          type === "subscription" && feeTypes.includes("regular");
        const isProrate =
          type === "pro_rated" && feeTypes.includes("pro_rated");
        const isInstallation =
          type === "installation" && feeTypes.includes("installation");
        if (!isRegular && !isProrate && !isInstallation) continue;

        if (!monthMap.has(monthKey)) {
          monthMap.set(monthKey, {
            monthKey,
            monthLabel: formatMonthLabel(monthKey),
            regularBilled: 0,
            regularPaid: 0,
            regularCollected: 0,
            prorateBilled: 0,
            proratePaid: 0,
            prorateCollected: 0,
            installationBilled: 0,
            installationPaid: 0,
            installationCollected: 0,
            totalBilled: 0,
            totalPaid: 0,
            totalCollection: 0,
            customerCount: 0,
            pendingAmount: 0,
          });
        }
        const m = monthMap.get(monthKey)!;

        if (!activeByMonth.has(monthKey))
          activeByMonth.set(monthKey, new Set());
        activeByMonth.get(monthKey)!.add(cid);

        const isPaid = getPaymentStatus(p) === "paid";
        const isPending = getPaymentStatus(p) === "pending";
        const amt = p.amount || 0;

        if (isRegular) {
          m.regularBilled += 1;
          if (isPaid) {
            m.regularPaid += 1;
            m.regularCollected += amt;
          }
        } else if (isProrate) {
          m.prorateBilled += 1;
          if (isPaid) {
            m.proratePaid += 1;
            m.prorateCollected += amt;
          }
        } else if (isInstallation) {
          m.installationBilled += 1;
          if (isPaid) {
            m.installationPaid += 1;
            m.installationCollected += amt;
          }
        }
        m.totalBilled += 1;
        if (isPaid) {
          m.totalPaid += 1;
          m.totalCollection += amt;
        }
        if (isPending) {
          m.pendingAmount += amt;
        }
      }
    }

    for (const m of monthMap.values())
      m.customerCount = activeByMonth.get(m.monthKey)?.size || 0;
    const months = Array.from(monthMap.values()).sort((a, b) =>
      a.monthKey.localeCompare(b.monthKey),
    );
    const filteredMonths =
      filterMonthsSet.size > 0
        ? months.filter((m) => filterMonthsSet.has(m.monthKey))
        : months;

    const latestMonthKey =
      filteredMonths.length > 0
        ? filteredMonths[filteredMonths.length - 1].monthKey
        : "";
    const latestMonthLabel = latestMonthKey
      ? formatMonthLabel(latestMonthKey)
      : "";
    const activeBilled = latestMonthKey
      ? activeByMonth.get(latestMonthKey)?.size || 0
      : 0;

    const grand: PerBuildingMonthRow = {
      monthKey: "TOTAL",
      monthLabel: "TOTAL / OVERALL",
      regularBilled: 0,
      regularPaid: 0,
      regularCollected: 0,
      prorateBilled: 0,
      proratePaid: 0,
      prorateCollected: 0,
      installationBilled: 0,
      installationPaid: 0,
      installationCollected: 0,
      totalBilled: 0,
      totalPaid: 0,
      totalCollection: 0,
      customerCount: 0,
      pendingAmount: 0,
    };

    for (const m of filteredMonths) {
      grand.regularBilled += m.regularBilled;
      grand.regularPaid += m.regularPaid;
      grand.regularCollected += m.regularCollected;
      grand.prorateBilled += m.prorateBilled;
      grand.proratePaid += m.proratePaid;
      grand.prorateCollected += m.prorateCollected;
      grand.installationBilled += m.installationBilled;
      grand.installationPaid += m.installationPaid;
      grand.installationCollected += m.installationCollected;
      grand.totalBilled += m.totalBilled;
      grand.totalPaid += m.totalPaid;
      grand.totalCollection += m.totalCollection;
      grand.customerCount += m.customerCount;
      grand.pendingAmount += m.pendingAmount;
    }

    let feeFilteredCollected = 0;
    if (feeTypes.includes("regular"))
      feeFilteredCollected += grand.regularCollected;
    if (feeTypes.includes("pro_rated"))
      feeFilteredCollected += grand.prorateCollected;
    if (feeTypes.includes("installation"))
      feeFilteredCollected += grand.installationCollected;

    result.push({
      buildingName,
      totalSubscribers: subs.size,
      activeBilled,
      totalCollected: feeFilteredCollected,
      months: filteredMonths,
      grand,
      latestMonthLabel,
      feeTypes,
      rawGroups: bGroups,
    });
  }
  return result.sort((a, b) => a.buildingName.localeCompare(b.buildingName));
}

// ==================== SHEET BUILDERS ====================

function buildCombinedSummarySheet(
  wb: XLSX.WorkBook,
  summaries: PerBuildingSummary[],
  feeTypes: PerBuildingFeeType[],
  allMonths: string[],
  dateStr: string,
  nowYear: number,
  companyName: string,
  reportTitle: string,
  stats: any,
  dateRangeLabel: string,
) {
  const summaryData: any[][] = [];

  summaryData.push([companyName.toUpperCase()]);
  const titleWithDate = `${dateRangeLabel.toUpperCase()} REGULAR PAYMENT SUMMARY`;
  summaryData.push([titleWithDate]);
  summaryData.push([]);
  summaryData.push([`Generated on: ${dateStr}`]);
  summaryData.push([`Date Range: ${dateRangeLabel}`]);

  if (stats.disconnectedCount > 0) {
    summaryData.push([
      `⚠ ${stats.disconnectedCount} disconnected customer(s) excluded.`,
    ]);
  }
  summaryData.push([]);

  const summaryOverviewTitleRow = summaryData.length;
  summaryData.push(["SUMMARY OVERVIEW", ""]);
  const summaryOverviewHeaderRow = summaryData.length;
  summaryData.push(["Metric", "Value"]);
  summaryData.push(["Total Customers", stats.totalCustomers]);
  summaryData.push(["Total Transactions", stats.totalTransactions]);
  summaryData.push(["Total Paid", formatCurrencyExcel(stats.totalPaid)]);
  if (stats.totalPending > 0)
    summaryData.push(["Total Unpaid", formatCurrencyExcel(stats.totalPending)]);
  summaryData.push(["Grand Total", formatCurrencyExcel(stats.totalOverall)]);

  summaryData.push([]);

  const buildingTitleRow = summaryData.length;
  summaryData.push(["BUILDING MONTHLY COLLECTION"]);

  const headerRow: any[] = ["Site Location", "Subscribers Count"];
  allMonths.forEach((mKey) => {
    headerRow.push(`${formatMonthLabel(mKey)}`);
  });
  headerRow.push("Total Paid", "Total Unpaid", "Grand Total");
  const headerRowIndex = summaryData.length;
  summaryData.push(headerRow);

  let totalOverallPaid = 0;
  let totalOverallPending = 0;
  let totalOverallGrand = 0;
  let totalSubscribersAll = 0;

  summaries.forEach((s) => {
    const row: any[] = [s.buildingName, s.totalSubscribers];
    let rowTotalPaid = 0;

    allMonths.forEach((mKey) => {
      const paidData = s.months.find((m) => m.monthKey === mKey);
      const paidAmt = paidData ? paidData.totalCollection : 0;

      row.push(formatCurrencyExcel(paidAmt));
      rowTotalPaid += paidAmt;
    });

    row.push(formatCurrencyExcel(rowTotalPaid));
    row.push(formatCurrencyExcel(s.grand.pendingAmount));
    row.push(formatCurrencyExcel(rowTotalPaid + s.grand.pendingAmount));
    summaryData.push(row);

    totalOverallPaid += rowTotalPaid;
    totalOverallPending += s.grand.pendingAmount;
    totalOverallGrand += rowTotalPaid + s.grand.pendingAmount;
    totalSubscribersAll += s.totalSubscribers;
  });

  const grandTotalRow: any[] = ["GRAND TOTAL", totalSubscribersAll];
  allMonths.forEach(() => {
    grandTotalRow.push("");
  });
  grandTotalRow.push(formatCurrencyExcel(totalOverallPaid));
  grandTotalRow.push(formatCurrencyExcel(totalOverallPending));
  grandTotalRow.push(formatCurrencyExcel(totalOverallGrand));
  summaryData.push(grandTotalRow);

  summaryData.push([]);
  summaryData.push([]);
  summaryData.push([
    "This report was generated automatically by Misterfyber Payment Management System.",
  ]);
  summaryData.push([`© ${nowYear} ${companyName}. All rights reserved.`]);

  const ws = XLSX.utils.aoa_to_sheet(summaryData);
  const lastColIndex = headerRow.length - 1;

  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColIndex } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColIndex } },
    {
      s: { r: summaryOverviewTitleRow, c: 0 },
      e: { r: summaryOverviewTitleRow, c: lastColIndex },
    },
    {
      s: { r: buildingTitleRow, c: 0 },
      e: { r: buildingTitleRow, c: lastColIndex },
    },
    {
      s: { r: summaryData.length - 2, c: 0 },
      e: { r: summaryData.length - 2, c: lastColIndex },
    },
    {
      s: { r: summaryData.length - 1, c: 0 },
      e: { r: summaryData.length - 1, c: lastColIndex },
    },
  ];

  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");
  const grandTotalRowIndex = summaryData.length - 4;

  for (let R = range.s.r; R <= range.e.r; ++R) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[cell]) continue;

      ws[cell].s = {
        font: { name: "Calibri", sz: 11 },
        alignment: { vertical: "center" },
      };

      if (R === 0) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 16,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "1F3864" } },
          alignment: { horizontal: "center", vertical: "center" },
        };
      } else if (R === 1) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 14,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "2563EB" } },
          alignment: { horizontal: "center", vertical: "center" },
        };
      } else if (R === summaryOverviewTitleRow || R === buildingTitleRow) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 12,
            bold: true,
            color: { rgb: "1E40AF" },
          },
          fill: { fgColor: { rgb: "DBEAFE" } },
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (
        R >= summaryOverviewHeaderRow &&
        R <= summaryOverviewHeaderRow + 5
      ) {
        const isEven = (R - summaryOverviewHeaderRow) % 2 === 0;
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: R === summaryOverviewHeaderRow || C === 1,
          },
          fill:
            R === summaryOverviewHeaderRow
              ? { fgColor: { rgb: "F1F5F9" } }
              : isEven
                ? { fgColor: { rgb: "F8FAFC" } }
                : undefined,
          alignment: { horizontal: C === 0 ? "left" : "right" },
          border: { bottom: { style: "thin", color: { rgb: "E2E8F0" } } },
        };
      } else if (R === headerRowIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 10,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "1F3864" } },
          alignment: {
            horizontal: "center",
            vertical: "center",
            wrapText: true,
          },
          border: {
            top: { style: "thin", color: { rgb: "1F3864" } },
            bottom: { style: "thin", color: { rgb: "1F3864" } },
            left: { style: "thin", color: { rgb: "D1D5DB" } },
            right: { style: "thin", color: { rgb: "D1D5DB" } },
          },
        };
      } else if (R === grandTotalRowIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: true,
            color: { rgb: "166534" },
          },
          fill: { fgColor: { rgb: "DCFCE7" } },
          alignment: { horizontal: C === 0 ? "left" : "right" },
          border: {
            top: { style: "thin", color: { rgb: "16A34A" } },
            bottom: { style: "double", color: { rgb: "16A34A" } },
            left: { style: "thin", color: { rgb: "16A34A" } },
            right: { style: "thin", color: { rgb: "16A34A" } },
          },
        };
      } else if (R > headerRowIndex && R < grandTotalRowIndex) {
        const isCur =
          typeof ws[cell].v === "string" && ws[cell].v.includes("₱");
        ws[cell].s = {
          font: { name: "Calibri", sz: 11 },
          alignment: {
            horizontal: C === 0 ? "left" : isCur ? "right" : "center",
          },
          border: {
            top: { style: "thin", color: { rgb: "E2E8F0" } },
            bottom: { style: "thin", color: { rgb: "E2E8F0" } },
            left: { style: "thin", color: { rgb: "E2E8F0" } },
            right: { style: "thin", color: { rgb: "E2E8F0" } },
          },
        };
      } else if (R > grandTotalRowIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 10,
            italic: true,
            color: { rgb: "64748B" },
          },
          alignment: { horizontal: "left" },
        };
      }
    }
  }

  const colWidths = [{ wch: 30 }, { wch: 14 }];
  allMonths.forEach(() => {
    colWidths.push({ wch: 18 });
  });
  colWidths.push({ wch: 18 }, { wch: 18 }, { wch: 18 });
  ws["!cols"] = colWidths;

  XLSX.utils.book_append_sheet(wb, ws, "Summary");
}

function appendIndividualBuildingSheet(
  wb: XLSX.WorkBook,
  s: PerBuildingSummary,
  feeTypes: PerBuildingFeeType[],
  dateRangeLabel: string,
) {
  const includeRegular = feeTypes.includes("regular");
  const includeProrate = feeTypes.includes("pro_rated");
  const includeInstallation = feeTypes.includes("installation");

  const data: any[][] = [];

  data.push([
    `${s.buildingName.toUpperCase()} - SUBSCRIBER & COLLECTION SUMMARY`,
  ]);
  data.push([]);

  data.push([`Date Range: ${dateRangeLabel}`]);
  data.push([]);

  const kpiRow = [
    "TOTAL SUBSCRIBER",
    "TOTAL COLLECTED",
    `${s.latestMonthLabel.toUpperCase()} ACTIVE BILLED`,
    "TOTAL UNPAID",
  ];
  data.push(kpiRow);

  const kpiValueRow = [
    s.totalSubscribers,
    formatCurrencyExcel(s.totalCollected),
    s.activeBilled,
    formatCurrencyExcel(s.grand.pendingAmount),
  ];
  data.push(kpiValueRow);
  data.push([]);
  data.push([]);

  const monthlyTitleRow = data.length;
  data.push(["MONTHLY COLLECTION & SUBSCRIBER BREAKDOWN"]);
  data.push([]);

  const mHeaders: string[] = ["Month"];
  if (includeRegular) {
    mHeaders.push("Regular Billed", "Regular Paid", "Regular Collected (PHP)");
  }
  if (includeProrate) {
    mHeaders.push("Prorate Billed", "Prorate Paid", "Prorate Collected (PHP)");
  }
  if (includeInstallation) {
    mHeaders.push(
      "Installation Billed",
      "Installation Paid",
      "Installation Collected (PHP)",
    );
  }
  mHeaders.push(
    "Total Billed",
    "Total Paid",
    "Total Collection (PHP)",
    "Unpaid (PHP)",
  );

  const monthlyHeaderIndex = data.length;
  data.push(mHeaders);

  s.months.forEach((m) => {
    const row: any[] = [m.monthLabel];
    if (includeRegular) {
      row.push(
        m.regularBilled,
        m.regularPaid,
        formatCurrencyExcel(m.regularCollected),
      );
    }
    if (includeProrate) {
      row.push(
        m.prorateBilled,
        m.proratePaid,
        formatCurrencyExcel(m.prorateCollected),
      );
    }
    if (includeInstallation) {
      row.push(
        m.installationBilled,
        m.installationPaid,
        formatCurrencyExcel(m.installationCollected),
      );
    }
    row.push(
      m.totalBilled,
      m.totalPaid,
      formatCurrencyExcel(m.totalCollection),
      formatCurrencyExcel(m.pendingAmount),
    );
    data.push(row);
  });

  const grandRow: any[] = ["TOTAL / OVERALL"];
  if (includeRegular) {
    grandRow.push(
      s.grand.regularBilled,
      s.grand.regularPaid,
      formatCurrencyExcel(s.grand.regularCollected),
    );
  }
  if (includeProrate) {
    grandRow.push(
      s.grand.prorateBilled,
      s.grand.proratePaid,
      formatCurrencyExcel(s.grand.prorateCollected),
    );
  }
  if (includeInstallation) {
    grandRow.push(
      s.grand.installationBilled,
      s.grand.installationPaid,
      formatCurrencyExcel(s.grand.installationCollected),
    );
  }
  grandRow.push(
    s.grand.totalBilled,
    s.grand.totalPaid,
    formatCurrencyExcel(s.grand.totalCollection),
    formatCurrencyExcel(s.grand.pendingAmount),
  );

  const monthlyGrandRowIndex = data.length;
  data.push(grandRow);

  data.push([]);
  data.push([]);

  const customerSectionTitleRow = data.length;
  data.push([`${s.buildingName.toUpperCase()} - CUSTOMER BREAKDOWN`]);
  data.push([]);

  const cHeaders: string[] = [
    "Month",
    "Customer Name",
    "Application ID",
    "Unit/Floor",
  ];
  if (includeRegular) cHeaders.push("Regular");
  if (includeProrate) cHeaders.push("Prorate");
  if (includeInstallation) cHeaders.push("Installation");
  cHeaders.push("Total Paid", "Unpaid", "Status");
  const customerHeaderIndex = data.length;
  data.push(cHeaders);

  let totalOverallCustomerPaid = 0;
  let totalOverallCustomerUnpaid = 0;

  s.months.forEach((m) => {
    s.rawGroups.forEach((g) => {
      const custPayments = g.payments.filter((p) => {
        if (getBillingMonthKey(p) !== m.monthKey) return false;
        const type = resolvePaymentType(p);
        const isReg = type === "subscription" && includeRegular;
        const isPro = type === "pro_rated" && includeProrate;
        const isInst = type === "installation" && includeInstallation;
        return isReg || isPro || isInst;
      });

      if (custPayments.length === 0) return;
      const paidPayments = custPayments.filter(
        (p) => getPaymentStatus(p) === "paid",
      );
      const unpaidPayments = custPayments.filter(
        (p) => getPaymentStatus(p) === "pending",
      );

      let regAmt = 0,
        proAmt = 0,
        instAmt = 0,
        totalAmt = 0,
        unpaidAmt = 0;
      paidPayments.forEach((p) => {
        const type = resolvePaymentType(p);
        const amt = p.amount || 0;
        if (type === "subscription") regAmt += amt;
        else if (type === "pro_rated") proAmt += amt;
        else if (type === "installation") instAmt += amt;
        totalAmt += amt;
      });
      unpaidPayments.forEach((p) => {
        unpaidAmt += p.amount || 0;
      });

      totalOverallCustomerPaid += totalAmt;
      totalOverallCustomerUnpaid += unpaidAmt;

      const unitNo = getUnitNumber(g, "—");
      const row: any[] = [
        m.monthLabel,
        g.customerInfo.name,
        g.customerInfo.applicationId,
        unitNo,
      ];
      if (includeRegular)
        row.push(regAmt > 0 ? formatCurrencyExcel(regAmt) : "-");
      if (includeProrate)
        row.push(proAmt > 0 ? formatCurrencyExcel(proAmt) : "-");
      if (includeInstallation)
        row.push(instAmt > 0 ? formatCurrencyExcel(instAmt) : "-");
      row.push(
        formatCurrencyExcel(totalAmt),
        unpaidAmt > 0 ? formatCurrencyExcel(unpaidAmt) : "-",
        unpaidAmt > 0 ? "Unpaid" : "Paid",
      );
      data.push(row);
    });
  });

  const cTotalRow = ["GRAND TOTAL", "", "", ""];
  if (includeRegular) cTotalRow.push("");
  if (includeProrate) cTotalRow.push("");
  if (includeInstallation) cTotalRow.push("");
  cTotalRow.push(
    formatCurrencyExcel(totalOverallCustomerPaid),
    formatCurrencyExcel(totalOverallCustomerUnpaid),
    "",
  );
  const customerGrandRowIndex = data.length;
  data.push(cTotalRow);

  const ws = XLSX.utils.aoa_to_sheet(data);
  ws["!cols"] = cHeaders.map((_, i) => ({
    wch: i === 1 ? 28 : i === 2 ? 18 : i === 3 ? 16 : 15,
  }));

  const range = XLSX.utils.decode_range(ws["!ref"] || "A1");

  for (let R = range.s.r; R <= range.e.r; ++R) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const cell = XLSX.utils.encode_cell({ r: R, c: C });
      if (!ws[cell]) continue;

      ws[cell].s = {
        font: { name: "Calibri", sz: 11 },
        alignment: { vertical: "center" },
      };

      if (R === 0) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 14,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "1F3864" } },
          alignment: { horizontal: "center", vertical: "center" },
        };
      } else if (R === monthlyTitleRow) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 12,
            bold: true,
            color: { rgb: "1E40AF" },
          },
          fill: { fgColor: { rgb: "DBEAFE" } },
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (R === monthlyHeaderIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "2563EB" } },
          alignment: {
            horizontal: "center",
            vertical: "center",
            wrapText: true,
          },
          border: {
            top: { style: "thin", color: { rgb: "1E40AF" } },
            bottom: { style: "thin", color: { rgb: "1E40AF" } },
          },
        };
      } else if (R === monthlyGrandRowIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: true,
            color: { rgb: "166534" },
          },
          fill: { fgColor: { rgb: "DCFCE7" } },
          border: {
            top: { style: "thin", color: { rgb: "16A34A" } },
            bottom: { style: "double", color: { rgb: "16A34A" } },
          },
        };
      } else if (R === customerSectionTitleRow) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 12,
            bold: true,
            color: { rgb: "1E40AF" },
          },
          fill: { fgColor: { rgb: "DBEAFE" } },
          alignment: { horizontal: "left", vertical: "center" },
        };
      } else if (R === customerHeaderIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: true,
            color: { rgb: "FFFFFF" },
          },
          fill: { fgColor: { rgb: "2563EB" } },
          alignment: {
            horizontal: "center",
            vertical: "center",
            wrapText: true,
          },
          border: {
            top: { style: "thin", color: { rgb: "1E40AF" } },
            bottom: { style: "thin", color: { rgb: "1E40AF" } },
          },
        };
      } else if (R === customerGrandRowIndex) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: 11,
            bold: true,
            color: { rgb: "166534" },
          },
          fill: { fgColor: { rgb: "DCFCE7" } },
          border: {
            top: { style: "thin", color: { rgb: "16A34A" } },
            bottom: { style: "double", color: { rgb: "16A34A" } },
          },
        };
      } else if (
        (R > monthlyHeaderIndex && R < monthlyGrandRowIndex) ||
        (R > customerHeaderIndex && R < customerGrandRowIndex)
      ) {
        const isCur =
          typeof ws[cell].v === "string" && ws[cell].v.includes("₱");
        ws[cell].s = {
          font: { name: "Calibri", sz: 11 },
          alignment: {
            horizontal: isCur ? "right" : C === 0 ? "left" : "center",
          },
          border: { bottom: { style: "thin", color: { rgb: "E2E8F0" } } },
        };
      } else if (R >= 4 && R <= 5) {
        ws[cell].s = {
          font: {
            name: "Calibri",
            sz: R === 4 ? 11 : 14,
            bold: true,
            color: { rgb: R === 4 ? "1E40AF" : "0F172A" },
          },
          fill: { fgColor: { rgb: R === 4 ? "DBEAFE" : "F8FAFC" } },
          alignment: { horizontal: "center", vertical: "center" },
          border: {
            top: { style: "thin", color: { rgb: "93C5FD" } },
            bottom: { style: "thin", color: { rgb: "93C5FD" } },
            left: { style: "thin", color: { rgb: "93C5FD" } },
            right: { style: "thin", color: { rgb: "93C5FD" } },
          },
        };
      }
    }
  }

  ws["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: cHeaders.length - 1 } },
    { s: { r: 2, c: 0 }, e: { r: 2, c: cHeaders.length - 1 } },
    {
      s: { r: customerSectionTitleRow, c: 0 },
      e: { r: customerSectionTitleRow, c: cHeaders.length - 1 },
    },
    {
      s: { r: monthlyTitleRow, c: 0 },
      e: { r: monthlyTitleRow, c: cHeaders.length - 1 },
    },
  ];

  let sheetName = toSheetName(s.buildingName);
  let counter = 1;
  while (wb.SheetNames.includes(sheetName)) {
    sheetName = toSheetName(`${s.buildingName} (${counter++})`);
  }
  XLSX.utils.book_append_sheet(wb, ws, sheetName);
}

export default function PaymentReport({
  paymentGroups: initialPaymentGroups,
  buildings,
  buildingFilter,
  dateRangeStart,
  dateRangeEnd,
  statusFilter,
  paymentTypeFilter,
}: PaymentReportProps) {
  const [monthFilter, setMonthFilter] = useState<string>("");
  const [showRegularFee, setShowRegularFee] = useState<boolean>(true);
  const [showProrateFee, setShowProrateFee] = useState<boolean>(true);
  const [showInstallationFee, setShowInstallationFee] = useState<boolean>(true);
  const [showFilters, setShowFilters] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showDisconnected, setShowDisconnected] = useState<boolean>(true);
  const [showUnpaid, setShowUnpaid] = useState<boolean>(false);

  const [specificDateStart, setSpecificDateStart] = useState<string>("");
  const [specificDateEnd, setSpecificDateEnd] = useState<string>("");

  const [rawBills, setRawBills] = useState<any[]>([]);
  const [loadingBills, setLoadingBills] = useState(false);

  const [customerDetails, setCustomerDetails] = useState<Record<string, any>>(
    {},
  );

  const [showExportModal, setShowExportModal] = useState(false);
  const [exportOptions, setExportOptions] =
    useState<ExportOptions>(defaultExportOptions);
  const [exportFormat, setExportFormat] = useState<"pdf" | "excel">("pdf");

  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && showExportModal) setShowExportModal(false);
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [showExportModal]);

  useEffect(() => {
    const fetchBills = async () => {
      try {
        setLoadingBills(true);
        const data = await getUnpaidBillsReport({ includePaid: false });
        let allBills: any[] = [];
        if (Array.isArray(data?.bills)) allBills = data.bills;
        else if (Array.isArray(data?.data?.bills)) allBills = data.data.bills;
        else if (Array.isArray(data?.data)) allBills = data.data;
        setRawBills(allBills);
      } catch (err) {
        console.error("Error fetching bills:", err);
      } finally {
        setLoadingBills(false);
      }
    };
    fetchBills();
  }, []);

  useEffect(() => {
    const fetchMissingDetails = async () => {
      const detailsMap: Record<string, any> = {};
      const appsToFetch = new Set<string>();

      initialPaymentGroups.forEach((group) => {
        const appId = group.customerInfo?.applicationId;
        if (appId && appId !== "—") {
          appsToFetch.add(appId);
        }
      });

      rawBills.forEach((bill) => {
        const appId =
          bill.applicationId?.applicationId || bill.applicationId?._id;
        if (appId && appId !== "—") {
          appsToFetch.add(appId);
        }
      });

      if (appsToFetch.size === 0) return;

      try {
        const response = await getAllApplications({
          limit: 1000,
          forceRefresh: true,
        });
        const allApps = response.data || [];

        allApps.forEach((app: any) => {
          const id = app.applicationId || app._id;
          if (id && appsToFetch.has(id)) {
            detailsMap[id] = app;
          }
        });

        setCustomerDetails(detailsMap);
      } catch (err) {
        console.error("Error fetching application details batch:", err);
      }
    };

    fetchMissingDetails();
  }, [initialPaymentGroups, rawBills]);

  const activePaymentTypes = useMemo(() => {
    const types: string[] = [];
    if (showRegularFee) types.push("subscription");
    if (showProrateFee) types.push("pro_rated");
    if (showInstallationFee) types.push("installation");
    return types;
  }, [showRegularFee, showProrateFee, showInstallationFee]);

  const selectedBuilding = useMemo(() => {
    if (!buildingFilter) return null;
    return buildings.find((b) => b._id === buildingFilter) || null;
  }, [buildingFilter, buildings]);

  const selectedBuildingName = useMemo(() => {
    if (!selectedBuilding) return "";
    return selectedBuilding.name || selectedBuilding.buildingName || "";
  }, [selectedBuilding]);

  const paymentGroups = useMemo(() => {
    const groupMap = new Map<string, PaymentGroup>();

    // 1. Process paid payments from initialPaymentGroups
    initialPaymentGroups.forEach((group) => {
      const appId = group.customerInfo.applicationId;
      const disconnected = isGroupDisconnected(group);
      const fetchedApp = customerDetails[appId];

      const allPayments = [...group.payments];
      if (allPayments.length === 0) return;

      const buildingName = getBuildingName(group);
      if (!buildingName) return;

      const totalAmount = allPayments.reduce(
        (sum, p) => sum + (p.amount || 0),
        0,
      );
      const totalPaidAmount = allPayments
        .filter((p) => getPaymentStatus(p) === "paid")
        .reduce((sum, p) => sum + (p.amount || 0), 0);
      const totalPendingAmount = allPayments
        .filter((p) => getPaymentStatus(p) === "pending")
        .reduce((sum, p) => sum + (p.amount || 0), 0);
      const sortedByDate = [...allPayments].sort(
        (a, b) =>
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
      );

      const customerKey = group.customerId || appId || group.customerInfo.email;

      groupMap.set(customerKey, {
        ...group,
        _fetchedApplication: fetchedApp,
        payments: allPayments,
        totalAmount,
        totalPaidAmount,
        totalPendingAmount,
        paymentCount: allPayments.length,
        lastPaymentDate: sortedByDate[0]?.createdAt || group.lastPaymentDate,
        firstPaymentDate:
          sortedByDate[sortedByDate.length - 1]?.createdAt ||
          group.firstPaymentDate,
        hasPendingPayments: totalPendingAmount > 0,
        isDisconnected: disconnected,
      } as PaymentGroup);
    });

    // 2. Process Unpaid bills from rawBills
    if (showUnpaid && rawBills.length > 0) {
      rawBills.forEach((bill) => {
        // Skip paid bills if they somehow made it in
        if (bill.status === "paid" || bill.status === "cancelled") return;

        const appId =
          typeof bill.applicationId === "object"
            ? bill.applicationId?._id || bill.applicationId?.applicationId
            : bill.applicationId;
        const userId =
          typeof bill.userId === "object" ? bill.userId?._id : bill.userId;
        const customerName =
          bill.userId?.name || bill.applicationId?.fullName || "Unknown";
        const customerEmail =
          bill.userId?.email || bill.applicationId?.email || "";
        const customerPhone =
          bill.userId?.phone || bill.applicationId?.phone || "";

        const customerKey = appId || userId || customerEmail;

        if (!customerKey) return;

        // Check if group exists, else create a new one
        let existingGroup = groupMap.get(customerKey);

        // Build a mock payment from the bill
        const mockPayment: any = {
          _id: bill._id,
          userId: bill.userId,
          applicationId: bill.applicationId,
          buildingId: bill.applicationId?.buildingId || bill.userId?.buildingId,
          buildingName:
            bill.applicationId?.buildingName || bill.userId?.buildingName,
          amount: bill.total,
          paymentMethod: "unpaid",
          paymentType: bill.isProRated
            ? "pro_rated"
            : bill.installationFee > 0
              ? "installation"
              : "subscription",
          status: bill.status === "overdue" ? "overdue" : "pending",
          referenceNumber: bill.invoiceNumber,
          billingId: bill,
          customerName,
          customerEmail,
          customerPhone,
          createdAt: bill.createdAt,
          updatedAt: bill.updatedAt,
          dueDate: bill.dueDate,
        };

        if (existingGroup) {
          // Append the unpaid bill
          const alreadyExists = existingGroup.payments.some(
            (p) => p._id === mockPayment._id,
          );
          if (!alreadyExists) {
            existingGroup.payments.push(mockPayment);
            existingGroup.totalAmount += mockPayment.amount;
            existingGroup.totalPendingAmount += mockPayment.amount;
            existingGroup.paymentCount += 1;
            existingGroup.hasPendingPayments = true;
          }
        } else {
          // Create new group for this unpaid bill
          const fetchedApp = customerDetails[appId || customerEmail];
          const buildingName =
            bill.applicationId?.buildingName ||
            bill.userId?.buildingName ||
            fetchedApp?.buildingName ||
            "Unassigned";

          groupMap.set(customerKey, {
            customerId: customerKey,
            customerInfo: {
              name: customerName,
              email: customerEmail,
              phone: customerPhone,
              applicationId: appId || "—",
              buildingId:
                bill.applicationId?.buildingId || bill.userId?.buildingId,
              buildingName: buildingName,
            },
            _fetchedApplication: fetchedApp,
            payments: [mockPayment],
            totalAmount: mockPayment.amount,
            totalPaidAmount: 0,
            totalPendingAmount: mockPayment.amount,
            paymentCount: 1,
            lastPaymentDate: bill.createdAt,
            firstPaymentDate: bill.createdAt,
            hasPendingPayments: true,
            isDisconnected: false,
          });
        }
      });
    }

    return Array.from(groupMap.values())
      .filter((group) =>
        buildingFilter
          ? groupMatchesBuilding(group, buildingFilter, selectedBuildingName)
          : true,
      )
      .filter((group) => {
        if (!showDisconnected && group.isDisconnected) return false;
        return true;
      });
  }, [
    initialPaymentGroups,
    rawBills,
    showUnpaid,
    buildingFilter,
    selectedBuildingName,
    showDisconnected,
    customerDetails,
  ]);

  const availableMonths = useMemo(() => {
    const monthsSet = new Set<string>();
    paymentGroups.forEach((group) => {
      group.payments.forEach((payment) => {
        const key = getBillingMonthKey(payment);
        if (key && key !== "unknown") monthsSet.add(key);
      });
    });
    return Array.from(monthsSet).sort((a, b) => b.localeCompare(a));
  }, [paymentGroups]);

  const filteredPaymentGroups = useMemo(() => {
    return paymentGroups
      .map((group) => {
        const filteredPayments = group.payments.filter((payment) => {
          const payStatus = getPaymentStatus(payment);

          if (
            payStatus !== "paid" &&
            !(showUnpaid && (payStatus === "pending" || payStatus === "other"))
          ) {
            // If it's not paid, and we're not showing unpaid, drop it.
            // If it's not paid and we ARE showing unpaid, we only keep it if it's pending/other (overdue).
            if (payStatus === "pending" || payStatus === "other") {
              if (!showUnpaid) return false;
            } else {
              return false;
            }
          }

          if (statusFilter && statusFilter !== "all") {
            const s = (payment.status || "").toLowerCase();
            if (
              statusFilter === "completed" &&
              s !== "completed" &&
              s !== "paid"
            )
              return false;
            if (
              statusFilter === "pending" &&
              s !== "pending" &&
              s !== "overdue"
            )
              return false;
          }
          const resolvedType = resolvePaymentType(payment);
          if (paymentTypeFilter && paymentTypeFilter !== "all") {
            if (resolvedType !== paymentTypeFilter) return false;
          }
          if (activePaymentTypes.length === 0) return false;
          if (!activePaymentTypes.includes(resolvedType)) return false;
          if (monthFilter) {
            const paymentMonthKey = getBillingMonthKey(payment);
            if (paymentMonthKey !== monthFilter) return false;
          }
          const paymentDate = getBillingDate(payment);
          if (specificDateStart) {
            const start = new Date(specificDateStart);
            start.setHours(0, 0, 0, 0);
            if (paymentDate < start) return false;
          }
          if (specificDateEnd) {
            const end = new Date(specificDateEnd);
            end.setHours(23, 59, 59, 999);
            if (paymentDate > end) return false;
          }
          if (dateRangeStart) {
            const start = new Date(dateRangeStart);
            start.setHours(0, 0, 0, 0);
            if (paymentDate < start) return false;
          }
          if (dateRangeEnd) {
            const end = new Date(dateRangeEnd);
            end.setHours(23, 59, 59, 999);
            if (paymentDate > end) return false;
          }
          return true;
        });

        if (filteredPayments.length === 0) return null;
        const totalAmount = filteredPayments.reduce(
          (sum, p) => sum + (p.amount || 0),
          0,
        );
        const totalPaidAmount = filteredPayments
          .filter((p) => getPaymentStatus(p) === "paid")
          .reduce((sum, p) => sum + (p.amount || 0), 0);
        const totalPendingAmount = filteredPayments
          .filter(
            (p) =>
              getPaymentStatus(p) === "pending" ||
              getPaymentStatus(p) === "other",
          )
          .reduce((sum, p) => sum + (p.amount || 0), 0);
        return {
          ...group,
          payments: filteredPayments,
          totalAmount,
          totalPaidAmount,
          totalPendingAmount,
          paymentCount: filteredPayments.length,
          hasPendingPayments: totalPendingAmount > 0,
        };
      })
      .filter((g): g is PaymentGroup => g !== null);
  }, [
    paymentGroups,
    statusFilter,
    paymentTypeFilter,
    monthFilter,
    activePaymentTypes,
    dateRangeStart,
    dateRangeEnd,
    specificDateStart,
    specificDateEnd,
    showUnpaid,
  ]);

  const finalExportGroups = useMemo(() => {
    if (!exportOptions.exportStartDate && !exportOptions.exportEndDate) {
      return filteredPaymentGroups;
    }

    return filteredPaymentGroups
      .map((group) => {
        const filteredPayments = group.payments.filter((payment) => {
          const pDate = getBillingDate(payment);
          if (exportOptions.exportStartDate) {
            const start = new Date(exportOptions.exportStartDate);
            start.setHours(0, 0, 0, 0);
            if (pDate < start) return false;
          }
          if (exportOptions.exportEndDate) {
            const end = new Date(exportOptions.exportEndDate);
            end.setHours(23, 59, 59, 999);
            if (pDate > end) return false;
          }
          return true;
        });

        if (filteredPayments.length === 0) return null;
        const totalAmt = filteredPayments.reduce(
          (sum, p) => sum + (p.amount || 0),
          0,
        );
        const totalPaidAmt = filteredPayments
          .filter((p) => getPaymentStatus(p) === "paid")
          .reduce((sum, p) => sum + (p.amount || 0), 0);
        const totalPendingAmt = filteredPayments
          .filter(
            (p) =>
              getPaymentStatus(p) === "pending" ||
              getPaymentStatus(p) === "other",
          )
          .reduce((sum, p) => sum + (p.amount || 0), 0);
        return {
          ...group,
          payments: filteredPayments,
          totalAmount: totalAmt,
          totalPaidAmount: totalPaidAmt,
          totalPendingAmount: totalPendingAmt,
          paymentCount: filteredPayments.length,
        };
      })
      .filter((g): g is PaymentGroup => g !== null);
  }, [
    filteredPaymentGroups,
    exportOptions.exportStartDate,
    exportOptions.exportEndDate,
  ]);

  const reportStats = useMemo(() => {
    let totalPaid = 0,
      totalOverall = 0,
      totalTransactions = 0,
      totalCustomers = filteredPaymentGroups.length;
    let totalPending = 0;
    let disconnectedCount = 0;
    const monthlyBreakdown: Record<string, { paid: number; count: number }> =
      {};
    const buildingBreakdown: Record<
      string,
      { paid: number; count: number; customers: number; pending: number }
    > = {};
    const paymentTypeBreakdown: Record<
      string,
      { amount: number; count: number; paid: number; pending: number }
    > = {};
    const monthlyBuildingBreakdown: Record<
      string,
      Record<string, { paid: number; count: number }>
    > = {};

    filteredPaymentGroups.forEach((group) => {
      const disconnected = group.isDisconnected === true;
      if (disconnected) disconnectedCount++;
      totalPaid += group.totalPaidAmount;
      totalPending += group.totalPendingAmount;
      totalOverall += group.totalAmount;
      totalTransactions += group.paymentCount;
      const buildingName = getBuildingName(group);

      if (!buildingBreakdown[buildingName])
        buildingBreakdown[buildingName] = {
          paid: 0,
          count: 0,
          customers: 0,
          pending: 0,
        };
      buildingBreakdown[buildingName].paid += group.totalPaidAmount;
      buildingBreakdown[buildingName].pending += group.totalPendingAmount;
      buildingBreakdown[buildingName].count += group.paymentCount;
      buildingBreakdown[buildingName].customers += 1;

      group.payments.forEach((payment) => {
        const type = resolvePaymentType(payment);
        const status = getPaymentStatus(payment);

        if (!paymentTypeBreakdown[type])
          paymentTypeBreakdown[type] = {
            amount: 0,
            count: 0,
            paid: 0,
            pending: 0,
          };
        paymentTypeBreakdown[type].amount += payment.amount || 0;
        paymentTypeBreakdown[type].count += 1;
        if (status === "paid")
          paymentTypeBreakdown[type].paid += payment.amount || 0;
        if (status === "pending" || status === "other")
          paymentTypeBreakdown[type].pending += payment.amount || 0;

        const billingPeriod = (payment.billingId as any)?.billingPeriod;
        let monthKey = "Unknown";
        if (billingPeriod?.start)
          monthKey = formatMonthYear(new Date(billingPeriod.start));
        else if (payment.createdAt)
          monthKey = formatMonthYear(new Date(payment.createdAt));

        if (!monthlyBreakdown[monthKey])
          monthlyBreakdown[monthKey] = { paid: 0, count: 0 };
        monthlyBreakdown[monthKey].count += 1;
        if (status === "paid")
          monthlyBreakdown[monthKey].paid += payment.amount || 0;

        if (!monthlyBuildingBreakdown[buildingName])
          monthlyBuildingBreakdown[buildingName] = {};
        if (!monthlyBuildingBreakdown[buildingName][monthKey])
          monthlyBuildingBreakdown[buildingName][monthKey] = {
            paid: 0,
            count: 0,
          };
        monthlyBuildingBreakdown[buildingName][monthKey].count += 1;
        if (status === "paid")
          monthlyBuildingBreakdown[buildingName][monthKey].paid +=
            payment.amount || 0;
      });
    });

    return {
      totalCustomers,
      totalTransactions,
      totalPaid,
      totalPending,
      totalOverall,
      monthlyBreakdown,
      buildingBreakdown,
      paymentTypeBreakdown,
      monthlyBuildingBreakdown,
      disconnectedCount,
      disconnectedPendingExcluded: 0,
    };
  }, [filteredPaymentGroups]);

  const regularFeeBreakdown = useMemo(
    () =>
      reportStats.paymentTypeBreakdown["subscription"] || {
        amount: 0,
        count: 0,
        paid: 0,
        pending: 0,
      },
    [reportStats.paymentTypeBreakdown],
  );
  const installationFeeBreakdown = useMemo(
    () =>
      reportStats.paymentTypeBreakdown["installation"] || {
        amount: 0,
        count: 0,
        paid: 0,
        pending: 0,
      },
    [reportStats.paymentTypeBreakdown],
  );
  const proRatedFeeBreakdown = useMemo(
    () =>
      reportStats.paymentTypeBreakdown["pro_rated"] || {
        amount: 0,
        count: 0,
        paid: 0,
        pending: 0,
      },
    [reportStats.paymentTypeBreakdown],
  );
  const otherFeeBreakdown = useMemo(() => {
    const knownTypes = ["subscription", "installation", "pro_rated"];
    const otherData = { amount: 0, count: 0, paid: 0, pending: 0 };
    Object.entries(reportStats.paymentTypeBreakdown).forEach(([type, data]) => {
      if (!knownTypes.includes(type)) {
        otherData.amount += data.amount;
        otherData.count += data.count;
        otherData.paid += data.paid;
        otherData.pending += data.pending;
      }
    });
    return otherData;
  }, [reportStats.paymentTypeBreakdown]);

  const sortedMonthlyBreakdown = useMemo(
    () =>
      Object.entries(reportStats.monthlyBreakdown).sort((a, b) =>
        a[0] === "Unknown"
          ? 1
          : b[0] === "Unknown"
            ? -1
            : new Date(b[0]).getTime() - new Date(a[0]).getTime(),
      ),
    [reportStats.monthlyBreakdown],
  );
  const sortedBuildingBreakdown = useMemo(
    () =>
      Object.entries(reportStats.buildingBreakdown).sort(
        (a, b) => b[1].paid - a[1].paid,
      ),
    [reportStats.buildingBreakdown],
  );
  const sortedPaymentTypeBreakdown = useMemo(
    () =>
      Object.entries(reportStats.paymentTypeBreakdown).sort(
        (a, b) => b[1].amount - a[1].amount,
      ),
    [reportStats.paymentTypeBreakdown],
  );

  const monthlyBuildingSummary = useMemo(() => {
    const result: {
      building: string;
      months: Record<string, { paid: number; count: number }>;
    }[] = [];
    Object.entries(reportStats.monthlyBuildingBreakdown).forEach(
      ([building, months]) => result.push({ building, months }),
    );
    return result.sort((a, b) => a.building.localeCompare(b.building));
  }, [reportStats.monthlyBuildingBreakdown]);

  const allSummaryMonths = useMemo(() => {
    const months = new Set<string>();
    monthlyBuildingSummary.forEach(({ months: m }) =>
      Object.keys(m).forEach((k) => months.add(k)),
    );
    return Array.from(months).sort(
      (a, b) => new Date(b).getTime() - new Date(a).getTime(),
    );
  }, [monthlyBuildingSummary]);

  const perBuildingMonthKeys = useMemo(() => {
    const keys = new Set<string>();
    filteredPaymentGroups.forEach((g) => {
      if (
        exportOptions.perBuildingExportIds.length === 0 ||
        exportOptions.perBuildingExportIds.includes(getBuildingName(g))
      ) {
        g.payments.forEach((p) => {
          const key = getBillingMonthKey(p);
          if (key) keys.add(key);
        });
      }
    });
    return Array.from(keys).sort((a, b) => a.localeCompare(b));
  }, [filteredPaymentGroups, exportOptions.perBuildingExportIds]);

  const perBuildingSummaries = useMemo(
    () =>
      buildPerBuildingSummary(
        paymentGroups,
        exportOptions.perBuildingFeeTypes,
        exportOptions.perBuildingMonths,
      ),
    [
      paymentGroups,
      exportOptions.perBuildingFeeTypes,
      exportOptions.perBuildingMonths,
    ],
  );

  const handleExport = (format: "pdf" | "excel") => {
    if (filteredPaymentGroups.length === 0) {
      alert("No data to export. Please adjust your filters.");
      return;
    }

    setLoading(true);
    const now = new Date();
    const dateStr = now.toLocaleDateString("en-PH", {
      year: "numeric",
      month: "long",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
    const buildingName = buildingFilter
      ? buildings.find((b) => b._id === buildingFilter)?.name || buildingFilter
      : "All Buildings";

    let dateRangeLabel = "ALL TIME";
    if (exportOptions.exportStartDate || exportOptions.exportEndDate) {
      const start = exportOptions.exportStartDate
        ? formatShortDate(exportOptions.exportStartDate)
        : "Start";
      const end = exportOptions.exportEndDate
        ? formatShortDate(exportOptions.exportEndDate)
        : "End";
      dateRangeLabel = `${start} TO ${end}`;
    } else if (specificDateStart || specificDateEnd) {
      const start = specificDateStart
        ? formatShortDate(specificDateStart)
        : "Start";
      const end = specificDateEnd ? formatShortDate(specificDateEnd) : "End";
      dateRangeLabel = `${start} TO ${end}`;
    } else if (dateRangeStart || dateRangeEnd) {
      const start = dateRangeStart ? formatShortDate(dateRangeStart) : "Start";
      const end = dateRangeEnd ? formatShortDate(dateRangeEnd) : "End";
      dateRangeLabel = `${start} TO ${end}`;
    } else if (monthFilter) {
      dateRangeLabel = formatMonthLabel(monthFilter).toUpperCase();
    }

    const dateRangeStr =
      exportOptions.exportStartDate && exportOptions.exportEndDate
        ? `${formatShortDate(exportOptions.exportStartDate)} to ${formatShortDate(exportOptions.exportEndDate)}`
        : specificDateStart && specificDateEnd
          ? `${formatShortDate(specificDateStart)} to ${formatShortDate(specificDateEnd)}`
          : dateRangeStart && dateRangeEnd
            ? `${formatShortDate(dateRangeStart)} to ${formatShortDate(dateRangeEnd)}`
            : "All Dates";

    const statusStr = statusFilter || "All";
    const typeStr = paymentTypeFilter || "All";
    const monthStr = monthFilter ? formatMonthLabel(monthFilter) : "All Months";

    if (format === "pdf") {
      let summaryRows = "";
      if (exportOptions.showCustomerSummary) {
        finalExportGroups.forEach((group, index) => {
          const hasFree = group.payments.some(
            (p) => p.paymentDetails?.isFree === true,
          );
          const buildingNameToDisplay = getBuildingName(group, "—");
          const unitNo = getUnitNumber(group, "—");
          const disconnectedBadge = group.isDisconnected
            ? `<span style="display:inline-block;background:#fee2e2;color:#b91c1c;border:1px solid #fca5a5;padding:1px 6px;border-radius:6px;font-size:9px;font-weight:700;margin-left:6px;">DISCONNECTED</span>`
            : "";

          summaryRows += `<tr>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${index + 1}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; font-size: 11px;">${group.customerInfo.name}${hasFree ? " (FREE)" : ""}${disconnectedBadge}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; font-family: monospace; font-size: 10px;">${group.customerInfo.applicationId}</td>
            ${exportOptions.showUnitNumber ? `<td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${unitNo}</td>` : ""}
            <td style="padding: 8px; border: 1px solid #dbeafe; font-size: 11px;">${group.customerInfo.email}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; font-size: 11px;">${buildingNameToDisplay}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${group.paymentCount}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; color: #16a34a; font-size: 11px;">${formatCurrency(group.totalPaidAmount)}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; color: #dc2626; font-size: 11px;">${group.totalPendingAmount > 0 ? formatCurrency(group.totalPendingAmount) : "-"}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; font-size: 11px;">${formatCurrency(group.totalAmount)}</td>
            <td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${formatShortDate(group.lastPaymentDate)}</td>
          </tr>`;
        });
      }

      let billingRows = "";
      if (exportOptions.showBillingPeriodBreakdown) {
        sortedMonthlyBreakdown.forEach(([month, data], index) => {
          billingRows += `<tr><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${index + 1}</td><td style="padding: 8px; border: 1px solid #dbeafe; font-weight: bold; font-size: 11px;">${month}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${data.count}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: #16a34a; font-weight: bold; font-size: 11px;">${formatCurrency(data.paid)}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; font-size: 11px;">${formatCurrency(data.paid)}</td></tr>`;
        });
      }

      let buildingRows = "";
      if (exportOptions.showBuildingBreakdown) {
        sortedBuildingBreakdown.forEach(([building, data], index) => {
          buildingRows += `<tr><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${index + 1}</td><td style="padding: 8px; border: 1px solid #dbeafe; font-weight: bold; font-size: 11px;">${building}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${data.customers}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${data.count}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: #16a34a; font-weight: bold; font-size: 11px;">${formatCurrency(data.paid)}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: #dc2626; font-weight: bold; font-size: 11px;">${data.pending > 0 ? formatCurrency(data.pending) : "-"}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; font-size: 11px;">${formatCurrency(data.paid + data.pending)}</td></tr>`;
        });
      }

      const buildTypeRow = (
        label: string,
        data: typeof regularFeeBreakdown,
        color: string,
      ) => {
        const percentage = (
          (data.amount / (reportStats.totalOverall || 1)) *
          100
        ).toFixed(1);
        return `<tr><td style="padding: 8px; border: 1px solid #dbeafe; font-weight: bold; font-size: 11px;">${label}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: center; font-size: 11px;">${data.count}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: #16a34a; font-size: 11px;">${formatCurrency(data.paid)}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: #dc2626; font-size: 11px;">${data.pending > 0 ? formatCurrency(data.pending) : "-"}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; font-weight: bold; font-size: 11px;">${formatCurrency(data.amount)}</td><td style="padding: 8px; border: 1px solid #dbeafe; text-align: right; color: ${color}; font-size: 11px;">${percentage}%</td></tr>`;
      };

      const typeRows: string[] = [];
      if (exportOptions.showPaymentTypeBreakdown) {
        if (exportOptions.showRegularFeeSection && showRegularFee)
          typeRows.push(
            buildTypeRow(
              "Regular Fee (Subscription)",
              regularFeeBreakdown,
              "#7c3aed",
            ),
          );
        if (exportOptions.showInstallationFeeSection && showInstallationFee)
          typeRows.push(
            buildTypeRow(
              "Installation Fee",
              installationFeeBreakdown,
              "#ea580c",
            ),
          );
        if (exportOptions.showProRatedFeeSection && showProrateFee)
          typeRows.push(
            buildTypeRow("Pro-rated Fee", proRatedFeeBreakdown, "#2563eb"),
          );
        if (exportOptions.showOtherFeesSection && otherFeeBreakdown.count > 0)
          typeRows.push(
            buildTypeRow("Other Fees", otherFeeBreakdown, "#6b7280"),
          );
      }

      const disconnectedNoticeHtml =
        reportStats.disconnectedCount > 0
          ? `<div style="background:#fef2f2;border:1px solid #fecaca;border-left:5px solid #dc2626;border-radius:6px;padding:12px 16px;margin:20px 0;"><p style="font-size:12px;color:#991b1b;font-weight:700;margin:0;">⚠ ${reportStats.disconnectedCount} disconnected customer(s) excluded.</p></div>`
          : "";

      const unpaidNoticeHtml =
        reportStats.totalPending > 0
          ? `<div style="background:#fffbeb;border:1px solid #fde68a;border-left:5px solid #f59e0b;border-radius:6px;padding:12px 16px;margin:20px 0;"><p style="font-size:12px;color:#92400e;font-weight:700;margin:0;">⚠ Total Unpaid: ${formatCurrency(reportStats.totalPending)}</p></div>`
          : "";

      const unitHeader = exportOptions.showUnitNumber
        ? `<th>Unit/Floor</th>`
        : "";

      const htmlContent = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${exportOptions.title} - ${exportOptions.companyName}</title><style>* { margin: 0; padding: 0; box-sizing: border-box; } body { font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif; padding: 0; color: #1e293b; line-height: 1.5; background: #ffffff; } .header-wrap { background: linear-gradient(135deg, #1e3a8a 0%, #2563eb 50%, #3b82f6 100%); color: white; padding: 40px 40px 30px 40px; text-align: center; position: relative; } .header-wrap::after { content: ''; position: absolute; bottom: 0; left: 0; right: 0; height: 6px; background: linear-gradient(90deg, #60a5fa, #93c5fd, #bfdbfe); } .header h1 { color: #ffffff; margin: 0; font-size: 34px; font-weight: 700; letter-spacing: -0.5px; text-shadow: 0 2px 4px rgba(0,0,0,0.15); } .header .company { color: #dbeafe; font-size: 17px; font-weight: 500; margin-top: 8px; } .header .generated { color: #bfdbfe; font-size: 13px; margin-top: 6px; } .filters { background: rgba(255,255,255,0.15); padding: 14px 20px; border-radius: 10px; margin-top: 20px; font-size: 12px; display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; border: 1px solid rgba(255,255,255,0.25); } .filters span { background: rgba(255,255,255,0.95); padding: 6px 14px; border-radius: 20px; border: 1px solid #bfdbfe; display: inline-flex; align-items: center; gap: 6px; font-weight: 600; color: #1e40af; } .content { padding: 30px 40px; } .summary-cards { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 30px; } .summary-card { background: white; border: 1px solid #dbeafe; border-radius: 12px; padding: 20px; text-align: center; box-shadow: 0 1px 3px rgba(37,99,235,0.08); border-top: 4px solid #3b82f6; } .summary-card .label { font-size: 11px; color: #475569; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 700; } .summary-card .value { font-size: 24px; font-weight: 700; margin-top: 8px; color: #0f172a; } .summary-card .value.green { color: #16a34a; } .summary-card .value.red { color: #dc2626; } .summary-card .value.blue { color: #1e40af; } .summary-card .value.purple { color: #7c3aed; } .section-title { font-size: 16px; font-weight: 700; color: #1e3a8a; margin: 32px 0 16px 0; padding: 12px 16px; background: linear-gradient(90deg, #eff6ff 0%, #f8fafc 100%); border-left: 5px solid #2563eb; border-radius: 6px; } table { width: 100%; border-collapse: collapse; font-size: 11px; margin-bottom: 24px; border-radius: 8px; overflow: hidden; box-shadow: 0 1px 3px rgba(37,99,235,0.08); } th { background: linear-gradient(135deg, #1e40af 0%, #2563eb 100%); padding: 12px 10px; border: 1px solid #1e40af; text-align: left; font-weight: 700; color: #ffffff; font-size: 10px; text-transform: uppercase; } td { padding: 10px 10px; border: 1px solid #dbeafe; color: #1e293b; } tr:nth-child(even) td { background: #f8fafc; } .grand-total-row { background: linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%); font-weight: 700; } .grand-total-row td { border-top: 2px solid #16a34a; font-size: 12px; color: #166534; background: transparent !important; } .footer { text-align: center; margin-top: 40px; font-size: 11px; color: #94a3b8; border-top: 2px solid #dbeafe; padding-top: 20px; } .page-break { page-break-before: always; } @media print { .no-print { display: none; } .content { padding: 20px; } .header-wrap { padding: 25px 20px; } table { box-shadow: none; } }</style></head><body><div class="header-wrap"><div class="header"><h1>${exportOptions.title}</h1><p class="company">${exportOptions.companyName}</p>${exportOptions.showGeneratedDate ? `<p class="generated">Generated on: ${dateStr}</p>` : ""}${exportOptions.showFilters ? `<div class="filters"><span>${buildingName}</span><span>${dateRangeStr}</span><span>${monthStr}</span><span>${statusStr}</span><span>${typeStr}</span></div>` : ""}</div></div><div class="content">${exportOptions.showSummaryCards ? `<div class="summary-cards">${exportOptions.showTotalCustomers ? `<div class="summary-card"><div class="label">Total Customers</div><div class="value blue">${reportStats.totalCustomers}</div></div>` : ""}${exportOptions.showTotalTransactions ? `<div class="summary-card"><div class="label">Total Transactions</div><div class="value purple">${reportStats.totalTransactions}</div></div>` : ""}${exportOptions.showTotalPaid ? `<div class="summary-card"><div class="label">Total Paid</div><div class="value green">${formatCurrency(reportStats.totalPaid)}</div></div>` : ""}${exportOptions.showTotalPending ? `<div class="summary-card"><div class="label">Total Unpaid</div><div class="value red">${formatCurrency(reportStats.totalPending)}</div></div>` : ""}${exportOptions.showTotalOverall ? `<div class="summary-card" style="grid-column: span 4; border-top-color: #1e40af;"><div class="label">Grand Total</div><div class="value blue" style="font-size: 28px;">${formatCurrency(reportStats.totalOverall)}</div></div>` : ""}</div>` : ""}${disconnectedNoticeHtml}${unpaidNoticeHtml}${exportOptions.showBillingPeriodBreakdown ? `<div class="section-title">Billing Period Breakdown</div><table><thead><tr><th style="text-align: center; width: 40px;">#</th><th>Billing Period (Month)</th><th style="text-align: center;">Transactions</th><th style="text-align: right;">Paid Amount</th><th style="text-align: right;">Total Amount</th></tr></thead><tbody>${billingRows || '<tr><td colspan="5" style="text-align: center; padding: 20px; color: #94a3b8;">No billing period data available</td></tr>'}<tr class="grand-total-row"><td colspan="2" style="text-align: right;">GRAND TOTAL</td><td style="text-align: center;">${reportStats.totalTransactions}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPaid)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalOverall)}</td></tr></tbody></table>` : ""}${exportOptions.showBuildingBreakdown ? `<div class="section-title">Building Breakdown</div><table><thead><tr><th style="text-align: center; width: 40px;">#</th><th>Site Location</th><th style="text-align: center;">Customers</th><th style="text-align: center;">Transactions</th><th style="text-align: right;">Paid Amount</th><th style="text-align: right;">Unpaid Amount</th><th style="text-align: right;">Total Amount</th></tr></thead><tbody>${buildingRows || '<tr><td colspan="7" style="text-align: center; padding: 20px; color: #94a3b8;">No building data available</td></tr>'}<tr class="grand-total-row"><td colspan="2" style="text-align: right;">GRAND TOTAL</td><td style="text-align: center;">${reportStats.totalCustomers}</td><td style="text-align: center;">${reportStats.totalTransactions}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPaid)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPending)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalOverall)}</td></tr></tbody></table>` : ""}${exportOptions.showPaymentTypeBreakdown && typeRows.length > 0 ? `<div class="section-title">Payment Type Breakdown</div><table><thead><tr><th>Payment Type</th><th style="text-align: center;">Count</th><th style="text-align: right;">Paid Amount</th><th style="text-align: right;">Unpaid Amount</th><th style="text-align: right;">Total Amount</th><th style="text-align: right;">Percentage</th></tr></thead><tbody>${typeRows.join("")}<tr class="grand-total-row"><td style="text-align: right; font-weight: 700;">GRAND TOTAL</td><td style="text-align: center;">${reportStats.totalTransactions}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPaid)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPending)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalOverall)}</td><td style="text-align: right;">100%</td></tr></tbody></table>` : ""}${exportOptions.showCustomerSummary ? `<div class="page-break"></div><div class="section-title">Customer Summary</div><table><thead><tr><th style="text-align: center; width: 40px;">#</th><th>Customer Name</th><th>Application ID</th>${unitHeader}<th>Email</th><th>Building</th><th style="text-align: center;">Payments</th><th style="text-align: right;">Total Paid</th><th style="text-align: right;">Unpaid</th><th style="text-align: right;">Total Amount</th><th style="text-align: center;">Last Payment</th></tr></thead><tbody>${summaryRows}<tr class="grand-total-row"><td colspan="5" style="text-align: right;">GRAND TOTAL</td><td style="text-align: center;">${reportStats.totalTransactions}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPaid)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalPending)}</td><td style="text-align: right;">${formatCurrency(reportStats.totalOverall)}</td><td style="text-align: center;">—</td></tr></tbody></table>` : ""}${exportOptions.showFooter ? `<div class="footer"><p>${exportOptions.footerText}</p><p style="margin-top: 8px;">All amounts are in Philippine Pesos (₱).</p><p style="margin-top: 4px;">© ${now.getFullYear()} ${exportOptions.companyName}. All rights reserved.</p></div>` : ""}</div><div class="no-print" style="text-align: center; margin-top: 30px; padding: 20px;"><button onclick="window.print()" style="padding: 14px 48px; background: #1e3a8a; color: white; border: none; border-radius: 10px; font-size: 16px; cursor: pointer; font-weight: 700; letter-spacing: 0.5px; box-shadow: 0 4px 6px rgba(30,58,138,0.3);">Print / Save as PDF</button></div><script>setTimeout(() => { window.print(); }, 800);</script></body></html>`;

      const printWindow = window.open("", "_blank", "width=1200,height=800");
      if (printWindow) {
        printWindow.document.write(htmlContent);
        printWindow.document.close();
        printWindow.focus();
      } else alert("Please allow popups to generate PDF report.");
    } else {
      const wb = XLSX.utils.book_new();
      const ids = exportOptions.perBuildingExportIds || [];

      const isSinglePerBuildingExport =
        exportOptions.showPerBuildingSummary && ids.length > 0;

      if (!isSinglePerBuildingExport) {
        const summaryData: any[][] = [];
        summaryData.push(["MISTERFYBER NETWORK CORPORATION"]);

        const titleWithDate = `${dateRangeLabel.toUpperCase()} REGULAR PAYMENT SUMMARY`;
        summaryData.push([titleWithDate]);

        summaryData.push([]);
        if (exportOptions.showGeneratedDate)
          summaryData.push([`Generated on: ${dateStr}`]);
        summaryData.push([`Date Range: ${dateRangeLabel}`]);
        summaryData.push([]);

        if (reportStats.disconnectedCount > 0) {
          summaryData.push([
            `⚠ ${reportStats.disconnectedCount} disconnected customer(s) excluded.`,
          ]);
          summaryData.push([]);
        }

        if (exportOptions.showSummaryCards) {
          summaryData.push(["SUMMARY OVERVIEW", ""]);
          summaryData.push(["Metric", "Value"]);
          if (exportOptions.showTotalCustomers)
            summaryData.push(["Total Customers", reportStats.totalCustomers]);
          if (exportOptions.showTotalTransactions)
            summaryData.push([
              "Total Transactions",
              reportStats.totalTransactions,
            ]);
          if (exportOptions.showTotalPaid)
            summaryData.push([
              "Total Paid",
              formatCurrencyExcel(reportStats.totalPaid),
            ]);
          if (exportOptions.showTotalPending)
            summaryData.push([
              "Total Unpaid",
              formatCurrencyExcel(reportStats.totalPending),
            ]);
          if (exportOptions.showTotalOverall)
            summaryData.push([
              "Grand Total",
              formatCurrencyExcel(reportStats.totalOverall),
            ]);
          summaryData.push([]);
        }

        if (exportOptions.showBuildingBreakdown) {
          summaryData.push(["BUILDING MONTHLY COLLECTION", ""]);
          const headerRow = ["Site Location", "Subscribers Count"];
          allSummaryMonths.forEach((m) => headerRow.push(`${m}`));
          headerRow.push("Total Paid", "Total Unpaid", "Grand Total");
          summaryData.push(headerRow);

          let totalSubs = 0;
          monthlyBuildingSummary.forEach(({ building, months }) => {
            const row: any[] = [building];
            const bSummary = perBuildingSummaries.find(
              (s) => s.buildingName === building,
            );
            const subs = bSummary?.totalSubscribers ?? 0;
            totalSubs += subs;
            row.push(subs);
            let rowTotalPaid = 0;
            allSummaryMonths.forEach((m) => {
              const data = months[m] || { paid: 0, count: 0 };
              row.push(formatCurrencyExcel(data.paid));
              rowTotalPaid += data.paid;
            });
            row.push(formatCurrencyExcel(rowTotalPaid));
            row.push(formatCurrencyExcel(bSummary?.grand.pendingAmount || 0));
            row.push(
              formatCurrencyExcel(
                rowTotalPaid + (bSummary?.grand.pendingAmount || 0),
              ),
            );
            summaryData.push(row);
          });

          const grandTotalRow: any[] = ["GRAND TOTAL", totalSubs];
          allSummaryMonths.forEach(() => grandTotalRow.push(""));
          grandTotalRow.push(formatCurrencyExcel(reportStats.totalPaid));
          grandTotalRow.push(formatCurrencyExcel(reportStats.totalPending));
          grandTotalRow.push(formatCurrencyExcel(reportStats.totalOverall));
          summaryData.push(grandTotalRow);
          summaryData.push([]);
        }

        if (exportOptions.showFooter) {
          summaryData.push([]);
          summaryData.push([exportOptions.footerText, "", "", "", "", "", ""]);
          summaryData.push([
            `© ${now.getFullYear()} ${exportOptions.companyName}. All rights reserved.`,
            "",
            "",
            "",
            "",
            "",
            "",
          ]);
        }

        const summaryWS = XLSX.utils.aoa_to_sheet(summaryData);
        summaryWS["!cols"] = [
          { wch: 30 },
          { wch: 14 },
          { wch: 20 },
          { wch: 20 },
          { wch: 20 },
        ];
        summaryWS["!merges"] = [
          { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
          { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
        ];

        const range = XLSX.utils.decode_range(summaryWS["!ref"] || "A1:G1");
        for (let R = range.s.r; R <= range.e.r; ++R) {
          for (let C = range.s.c; C <= range.e.c; ++C) {
            const cellAddress = { c: C, r: R };
            const cellRef = XLSX.utils.encode_cell(cellAddress);
            if (!summaryWS[cellRef]) continue;
            summaryWS[cellRef].s = {
              font: { name: "Calibri", sz: 11 },
              alignment: { vertical: "center" },
            };
            if (R === 0)
              summaryWS[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 16,
                  bold: true,
                  color: { rgb: "FFFFFF" },
                },
                fill: { fgColor: { rgb: "1E3A8A" } },
                alignment: { horizontal: "center", vertical: "center" },
              };
            else if (R === 1)
              summaryWS[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 14,
                  bold: true,
                  color: { rgb: "FFFFFF" },
                },
                fill: { fgColor: { rgb: "2563EB" } },
                alignment: { horizontal: "center", vertical: "center" },
              };
            else if (
              summaryWS[cellRef].v &&
              typeof summaryWS[cellRef].v === "string" &&
              (summaryWS[cellRef].v.includes("SUMMARY OVERVIEW") ||
                summaryWS[cellRef].v.includes("BUILDING MONTHLY"))
            )
              summaryWS[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 12,
                  bold: true,
                  color: { rgb: "1E40AF" },
                },
                fill: { fgColor: { rgb: "DBEAFE" } },
                alignment: { vertical: "center" },
              };
            else if (
              summaryWS[cellRef].v &&
              typeof summaryWS[cellRef].v === "string" &&
              (summaryWS[cellRef].v === "Metric" ||
                summaryWS[cellRef].v === "Value" ||
                summaryWS[cellRef].v === "Site Location" ||
                summaryWS[cellRef].v === "Subscribers Count" ||
                summaryWS[cellRef].v.includes("Paid") ||
                summaryWS[cellRef].v === "Grand Total")
            )
              summaryWS[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 11,
                  bold: true,
                  color: { rgb: "1E293B" },
                },
                fill: { fgColor: { rgb: "F1F5F9" } },
                border: {
                  top: { style: "thin", color: { rgb: "CBD5E1" } },
                  bottom: { style: "thin", color: { rgb: "CBD5E1" } },
                  left: { style: "thin", color: { rgb: "CBD5E1" } },
                  right: { style: "thin", color: { rgb: "CBD5E1" } },
                },
                alignment: { vertical: "center" },
              };
            else if (
              summaryWS[cellRef].v &&
              typeof summaryWS[cellRef].v === "string" &&
              summaryWS[cellRef].v === "GRAND TOTAL"
            )
              summaryWS[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 11,
                  bold: true,
                  color: { rgb: "166534" },
                },
                fill: { fgColor: { rgb: "DCFCE7" } },
                border: {
                  top: { style: "thin", color: { rgb: "16A34A" } },
                  bottom: { style: "thin", color: { rgb: "16A34A" } },
                  left: { style: "thin", color: { rgb: "16A34A" } },
                  right: { style: "thin", color: { rgb: "16A34A" } },
                },
              };
            else if (R > 2)
              summaryWS[cellRef].s = {
                font: { name: "Calibri", sz: 11 },
                border: {
                  top: { style: "thin", color: { rgb: "E2E8F0" } },
                  bottom: { style: "thin", color: { rgb: "E2E8F0" } },
                  left: { style: "thin", color: { rgb: "E2E8F0" } },
                  right: { style: "thin", color: { rgb: "E2E8F0" } },
                },
                alignment: {
                  vertical: "center",
                  horizontal:
                    typeof summaryWS[cellRef].v === "number" ? "right" : "left",
                },
              };
          }
        }
        XLSX.utils.book_append_sheet(wb, summaryWS, "Summary");
      }

      if (
        exportOptions.showPerBuildingSummary &&
        perBuildingSummaries.length > 0
      ) {
        const toExport =
          ids.length > 0
            ? perBuildingSummaries.filter((s) => ids.includes(s.buildingName))
            : perBuildingSummaries;

        const summaryMonthKeys = new Set<string>();
        toExport.forEach((s) =>
          s.months.forEach((m) => summaryMonthKeys.add(m.monthKey)),
        );
        const orderedMonths = Array.from(summaryMonthKeys).sort((a, b) =>
          a.localeCompare(b),
        );

        buildCombinedSummarySheet(
          wb,
          toExport,
          exportOptions.perBuildingFeeTypes,
          orderedMonths,
          dateStr,
          now.getFullYear(),
          exportOptions.companyName,
          exportOptions.title,
          reportStats,
          dateRangeLabel,
        );

        toExport.forEach((s) => {
          appendIndividualBuildingSheet(
            wb,
            s,
            exportOptions.perBuildingFeeTypes,
            dateRangeLabel,
          );
        });
      }

      const fileName = `${exportOptions.title.replace(/\s+/g, "_")}_${now.toISOString().slice(0, 10)}.xlsx`;
      XLSX.writeFile(wb, fileName);
    }

    setLoading(false);
    setShowExportModal(false);
  };

  if (loadingBills) {
    return (
      <div className="flex items-center justify-center py-20">
        <FiLoader className="w-8 h-8 text-purple-600 animate-spin" />
        <span className="ml-3 text-gray-600">Loading payment data...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <FiBarChart2 className="w-5 h-5 text-purple-600" />
            Payment Report
          </h2>
          <p className="text-sm text-gray-500 mt-1">
            Comprehensive payment analytics and breakdown
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <select
            onChange={(e) => {
              const selected = e.target.value;
              if (selected) {
                setExportFormat("excel");
                setExportOptions({
                  ...exportOptions,
                  showPerBuildingSummary: true,
                  perBuildingExportIds: [selected],
                  perBuildingFeeTypes: ["regular", "pro_rated", "installation"],
                  perBuildingMonths: [],
                });
                setShowExportModal(true);
                e.target.value = "";
              }
            }}
            className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition shadow-sm font-medium text-sm outline-none cursor-pointer"
            defaultValue=""
          >
            <option value="" disabled>
              🏢 Per-Building Report
            </option>
            {buildings.map((b) => (
              <option key={b._id} value={b.name || b.buildingName || ""}>
                {b.name || b.buildingName}
              </option>
            ))}
          </select>

          <button
            onClick={() => {
              setExportFormat("excel");
              setShowExportModal(true);
            }}
            className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition flex items-center gap-2 shadow-sm font-medium"
          >
            <FiDownload className="w-4 h-4" /> Export Excel
          </button>
          <button
            onClick={() => {
              setExportFormat("pdf");
              setShowExportModal(true);
            }}
            className="px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 transition flex items-center gap-2 shadow-sm font-medium"
          >
            <FiDownload className="w-4 h-4" /> Download PDF
          </button>
        </div>
      </div>

      {reportStats.disconnectedCount > 0 && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 flex items-start gap-3">
          <FiAlertTriangle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-red-800">
              {reportStats.disconnectedCount} disconnected customer
              {reportStats.disconnectedCount > 1 ? "s" : ""} excluded
            </p>
            <p className="text-sm text-red-700 mt-1">
              Disconnected clients are still shown in the report (paid amounts &
              history).
            </p>
          </div>
        </div>
      )}

      {showUnpaid && reportStats.totalPending > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
          <FiAlertTriangle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-semibold text-amber-800">
              Unpaid amount included: {formatCurrency(reportStats.totalPending)}
            </p>
            <p className="text-sm text-amber-700 mt-1">
              Showing pending payments alongside paid transactions.
            </p>
          </div>
        </div>
      )}

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <FiCalendar className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400" />
            <select
              value={monthFilter}
              onChange={(e) => setMonthFilter(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 text-sm"
            >
              <option value="">All Months</option>
              {availableMonths.map((monthKey) => (
                <option key={monthKey} value={monthKey}>
                  {formatMonthLabel(monthKey)}
                </option>
              ))}
            </select>
          </div>
          <button
            onClick={() => setShowFilters((v) => !v)}
            className={`px-4 py-2.5 rounded-lg border transition flex items-center gap-2 text-sm font-medium ${showFilters ? "bg-purple-50 border-purple-300 text-purple-700" : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"}`}
          >
            <FiFilter className="w-4 h-4" />
            {showFilters ? "Less Filters" : "More Filters"}
          </button>
        </div>

        {showFilters && (
          <div className="mt-4 pt-4 border-t border-gray-200 space-y-4">
            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-2">
                Specific Date Range
              </label>
              <div className="flex flex-col md:flex-row items-center gap-2">
                <div className="flex-1 w-full">
                  <label className="block text-xs text-gray-500 mb-1">
                    Start Date
                  </label>
                  <input
                    type="date"
                    value={specificDateStart}
                    onChange={(e) => setSpecificDateStart(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 text-sm"
                  />
                </div>
                <span className="text-gray-400 font-medium">to</span>
                <div className="flex-1 w-full">
                  <label className="block text-xs text-gray-500 mb-1">
                    End Date
                  </label>
                  <input
                    type="date"
                    value={specificDateEnd}
                    onChange={(e) => setSpecificDateEnd(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-purple-500 text-sm"
                  />
                </div>
              </div>
              {(specificDateStart || specificDateEnd) && (
                <button
                  onClick={() => {
                    setSpecificDateStart("");
                    setSpecificDateEnd("");
                  }}
                  className="mt-2 text-xs text-red-500 hover:text-red-700 flex items-center gap-1"
                >
                  <FiX className="w-3 h-3" /> Clear specific date range
                </button>
              )}
            </div>

            <div>
              <label className="block text-sm font-semibold text-gray-700 mb-3">
                Payment Types (check to include)
              </label>
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 px-3 py-2 bg-purple-50 border border-purple-200 rounded-lg cursor-pointer hover:bg-purple-100 transition">
                  <input
                    type="checkbox"
                    checked={showRegularFee}
                    onChange={(e) => setShowRegularFee(e.target.checked)}
                    className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                  />
                  <FiRepeat className="w-3.5 h-3.5 text-purple-600" />
                  <span className="text-sm font-medium text-purple-800">
                    Regular Fee
                  </span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-blue-50 border border-blue-200 rounded-lg cursor-pointer hover:bg-blue-100 transition">
                  <input
                    type="checkbox"
                    checked={showProrateFee}
                    onChange={(e) => setShowProrateFee(e.target.checked)}
                    className="w-4 h-4 text-blue-600 rounded focus:ring-blue-500"
                  />
                  <FiClock className="w-3.5 h-3.5 text-blue-600" />
                  <span className="text-sm font-medium text-blue-800">
                    Pro-rated Fee
                  </span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-orange-50 border border-orange-200 rounded-lg cursor-pointer hover:bg-orange-100 transition">
                  <input
                    type="checkbox"
                    checked={showInstallationFee}
                    onChange={(e) => setShowInstallationFee(e.target.checked)}
                    className="w-4 h-4 text-orange-600 rounded focus:ring-orange-500"
                  />
                  <FiTool className="w-3.5 h-3.5 text-orange-600" />
                  <span className="text-sm font-medium text-orange-800">
                    Installation Fee
                  </span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-red-50 border border-red-200 rounded-lg cursor-pointer hover:bg-red-100 transition">
                  <input
                    type="checkbox"
                    checked={showDisconnected}
                    onChange={(e) => setShowDisconnected(e.target.checked)}
                    className="w-4 h-4 text-red-600 rounded focus:ring-red-500"
                  />
                  <FiAlertTriangle className="w-3.5 h-3.5 text-red-600" />
                  <span className="text-sm font-medium text-red-800">
                    Show Disconnected
                  </span>
                </label>
                <label className="flex items-center gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg cursor-pointer hover:bg-amber-100 transition">
                  <input
                    type="checkbox"
                    checked={showUnpaid}
                    onChange={(e) => setShowUnpaid(e.target.checked)}
                    className="w-4 h-4 text-amber-600 rounded focus:ring-amber-500"
                  />
                  <FiDollarSign className="w-3.5 h-3.5 text-amber-600" />
                  <span className="text-sm font-medium text-amber-800">
                    Show Unpaid
                  </span>
                </label>
                {(monthFilter ||
                  !showRegularFee ||
                  !showProrateFee ||
                  !showInstallationFee ||
                  !showDisconnected ||
                  !showUnpaid ||
                  specificDateStart ||
                  specificDateEnd) && (
                  <button
                    onClick={() => {
                      setMonthFilter("");
                      setShowRegularFee(true);
                      setShowProrateFee(true);
                      setShowInstallationFee(true);
                      setShowDisconnected(true);
                      setShowUnpaid(false);
                      setSpecificDateStart("");
                      setSpecificDateEnd("");
                    }}
                    className="px-3 py-2 text-sm text-red-600 hover:text-red-800 hover:bg-red-50 rounded-lg transition flex items-center gap-1"
                  >
                    <FiX className="w-4 h-4" /> Reset Filters
                  </button>
                )}
              </div>
              {activePaymentTypes.length === 0 && (
                <p className="text-xs text-red-600 mt-2 flex items-center gap-1">
                  <FiInfo className="w-3 h-3" /> Please select at least one
                  payment type to see data.
                </p>
              )}
            </div>
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-gray-100 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-gray-500 font-medium">Active filters:</span>
          {buildingFilter && (
            <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full">
              {selectedBuildingName || buildingFilter}
            </span>
          )}
          {specificDateStart && specificDateEnd && (
            <span className="px-2 py-1 bg-emerald-100 text-emerald-700 rounded-full">
              {formatShortDate(specificDateStart)} -{" "}
              {formatShortDate(specificDateEnd)}
            </span>
          )}
          {!specificDateStart && dateRangeStart && dateRangeEnd && (
            <span className="px-2 py-1 bg-indigo-100 text-indigo-700 rounded-full">
              {formatShortDate(dateRangeStart)} -{" "}
              {formatShortDate(dateRangeEnd)}
            </span>
          )}
          {monthFilter && (
            <span className="px-2 py-1 bg-cyan-100 text-cyan-700 rounded-full">
              {formatMonthLabel(monthFilter)}
            </span>
          )}
          {statusFilter && statusFilter !== "all" && (
            <span className="px-2 py-1 bg-yellow-100 text-yellow-700 rounded-full">
              {statusFilter}
            </span>
          )}
          {paymentTypeFilter && paymentTypeFilter !== "all" && (
            <span className="px-2 py-1 bg-pink-100 text-pink-700 rounded-full">
              {paymentTypeFilter}
            </span>
          )}
          {showUnpaid && (
            <span className="px-2 py-1 bg-amber-100 text-amber-700 rounded-full">
              Unpaid Included
            </span>
          )}
          <span className="text-gray-400">
            ({filteredPaymentGroups.length} of {initialPaymentGroups.length}{" "}
            customers matched)
          </span>
        </div>
      </div>

      {filteredPaymentGroups.length === 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 flex items-start gap-3">
          <FiInfo className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-yellow-800">
              No data matches the current filters
            </p>
            <p className="text-sm text-yellow-700 mt-1">
              {activePaymentTypes.length === 0
                ? "Please select at least one payment type above."
                : "Try adjusting your filters."}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-blue-100 rounded-lg flex items-center justify-center">
              <FiUsers className="w-4 h-4 text-blue-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Customers</p>
              <p className="text-lg font-bold text-blue-600">
                {reportStats.totalCustomers}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-purple-100 rounded-lg flex items-center justify-center">
              <FiFileText className="w-4 h-4 text-purple-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Transactions</p>
              <p className="text-lg font-bold text-purple-600">
                {reportStats.totalTransactions}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-green-100 rounded-lg flex items-center justify-center">
              <FiDollarSign className="w-4 h-4 text-green-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Paid</p>
              <p className="text-lg font-bold text-green-600">
                {formatCurrency(reportStats.totalPaid)}
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white rounded-xl p-4 border border-gray-200 shadow-sm">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-red-100 rounded-lg flex items-center justify-center">
              <FiDollarSign className="w-4 h-4 text-red-600" />
            </div>
            <div>
              <p className="text-xs text-gray-500">Total Unpaid</p>
              <p className="text-lg font-bold text-red-600">
                {formatCurrency(reportStats.totalPending)}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <FiCalendar className="w-4 h-4 text-purple-600" /> Billing Period
            Breakdown
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  #
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Billing Period (Month)
                </th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                  Transactions
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Paid Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Total Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {sortedMonthlyBreakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-4 py-8 text-center text-gray-500"
                  >
                    No billing period data available
                  </td>
                </tr>
              ) : (
                sortedMonthlyBreakdown.map(([month, data], index) => (
                  <tr key={month} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {index + 1}
                    </td>
                    <td className="px-4 py-3 font-medium">{month}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded-full text-sm">
                        {data.count}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-green-600">
                      {formatCurrency(data.paid)}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      {formatCurrency(data.paid)}
                    </td>
                  </tr>
                ))
              )}
              {sortedMonthlyBreakdown.length > 0 && (
                <tr className="bg-gray-50 font-bold">
                  <td
                    colSpan={2}
                    className="px-4 py-3 text-right text-gray-700"
                  >
                    Grand Total
                  </td>
                  <td className="px-4 py-3 text-center">
                    {reportStats.totalTransactions}
                  </td>
                  <td className="px-4 py-3 text-right text-green-600">
                    {formatCurrency(reportStats.totalPaid)}
                  </td>
                  <td className="px-4 py-3 text-right text-blue-600">
                    {formatCurrency(reportStats.totalOverall)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <FiHome className="w-4 h-4 text-purple-600" /> Building Breakdown
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  #
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Site Location
                </th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                  Customers
                </th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                  Transactions
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Paid Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Unpaid Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Total Amount
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {sortedBuildingBreakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-gray-500"
                  >
                    No building data available
                  </td>
                </tr>
              ) : (
                sortedBuildingBreakdown.map(([building, data], index) => (
                  <tr key={building} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-500">
                      {index + 1}
                    </td>
                    <td className="px-4 py-3 font-medium">{building}</td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2 py-1 bg-blue-100 text-blue-700 rounded-full text-sm">
                        {data.customers}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded-full text-sm">
                        {data.count}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-green-600">
                      {formatCurrency(data.paid)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold text-red-600">
                      {data.pending > 0 ? formatCurrency(data.pending) : "-"}
                    </td>
                    <td className="px-4 py-3 text-right font-bold">
                      {formatCurrency(data.paid + data.pending)}
                    </td>
                  </tr>
                ))
              )}
              {sortedBuildingBreakdown.length > 0 && (
                <tr className="bg-gray-50 font-bold">
                  <td
                    colSpan={2}
                    className="px-4 py-3 text-right text-gray-700"
                  >
                    Grand Total
                  </td>
                  <td className="px-4 py-3 text-center">
                    {reportStats.totalCustomers}
                  </td>
                  <td className="px-4 py-3 text-center">
                    {reportStats.totalTransactions}
                  </td>
                  <td className="px-4 py-3 text-right text-green-600">
                    {formatCurrency(reportStats.totalPaid)}
                  </td>
                  <td className="px-4 py-3 text-right text-red-600">
                    {formatCurrency(reportStats.totalPending)}
                  </td>
                  <td className="px-4 py-3 text-right text-blue-600">
                    {formatCurrency(reportStats.totalOverall)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <FiBarChart2 className="w-4 h-4 text-blue-600" /> Monthly Collection
            by Building
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Site Location
                </th>
                {allSummaryMonths.map((m) => (
                  <th
                    key={m}
                    className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase"
                  >
                    {m}
                  </th>
                ))}
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Total Paid
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Grand Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {monthlyBuildingSummary.length === 0 ? (
                <tr>
                  <td
                    colSpan={allSummaryMonths.length + 3}
                    className="px-4 py-8 text-center text-gray-500"
                  >
                    No collection data available
                  </td>
                </tr>
              ) : (
                monthlyBuildingSummary.map(({ building, months }) => {
                  let rowTotalPaid = 0;
                  return (
                    <tr key={building} className="hover:bg-gray-50">
                      <td className="px-4 py-3 font-medium">{building}</td>
                      {allSummaryMonths.map((m) => {
                        const data = months[m] || {
                          paid: 0,
                          count: 0,
                        };
                        rowTotalPaid += data.paid;
                        return (
                          <td key={m} className="px-4 py-3 text-right">
                            <div className="text-xs text-gray-500">
                              Paid: {formatCurrency(data.paid)}
                            </div>
                          </td>
                        );
                      })}
                      <td className="px-4 py-3 text-right font-semibold text-green-600">
                        {formatCurrency(rowTotalPaid)}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        {formatCurrency(rowTotalPaid)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-200">
          <h3 className="font-semibold text-gray-800 flex items-center gap-2">
            <FiPieChart className="w-4 h-4 text-purple-600" /> Payment Type
            Breakdown
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  #
                </th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">
                  Payment Type
                </th>
                <th className="px-4 py-3 text-center text-xs font-medium text-gray-500 uppercase">
                  Count
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Paid Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Unpaid Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Total Amount
                </th>
                <th className="px-4 py-3 text-right text-xs font-medium text-gray-500 uppercase">
                  Percentage
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200 bg-white">
              {sortedPaymentTypeBreakdown.length === 0 ? (
                <tr>
                  <td
                    colSpan={7}
                    className="px-4 py-8 text-center text-gray-500"
                  >
                    No payment type data available
                  </td>
                </tr>
              ) : (
                sortedPaymentTypeBreakdown.map(([type, data], index) => {
                  const percentage =
                    (data.amount / (reportStats.totalOverall || 1)) * 100;
                  return (
                    <tr key={type} className="hover:bg-gray-50">
                      <td className="px-4 py-3 text-sm text-gray-500">
                        {index + 1}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`px-2 py-1 rounded-full text-sm ${type === "subscription" ? "bg-purple-100 text-purple-800" : type === "installation" ? "bg-orange-100 text-orange-800" : type === "pro_rated" ? "bg-blue-100 text-blue-800" : "bg-gray-100 text-gray-800"}`}
                        >
                          {getPaymentTypeLabel(type)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span className="px-2 py-1 bg-gray-100 text-gray-700 rounded-full text-sm">
                          {data.count}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-green-600">
                        {formatCurrency(data.paid)}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-red-600">
                        {data.pending > 0 ? formatCurrency(data.pending) : "-"}
                      </td>
                      <td className="px-4 py-3 text-right font-bold">
                        {formatCurrency(data.amount)}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <div className="w-20 bg-gray-200 rounded-full h-2">
                            <div
                              className="bg-purple-600 h-2 rounded-full"
                              style={{ width: `${Math.min(percentage, 100)}%` }}
                            ></div>
                          </div>
                          <span className="text-sm font-medium text-gray-600 w-12 text-right">
                            {percentage.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showExportModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-200 flex justify-between items-center sticky top-0 bg-white rounded-t-2xl z-10">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 bg-gradient-to-br from-purple-600 to-indigo-600 rounded-xl flex items-center justify-center shadow-lg">
                  <FiSettings className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    Customize Export
                  </h2>
                  <p className="text-xs text-gray-500">
                    Choose what to include in your{" "}
                    {exportFormat === "pdf" ? "PDF" : "Excel"} report
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowExportModal(false)}
                className="text-gray-400 hover:text-gray-600 transition p-2 rounded-full hover:bg-gray-100"
              >
                <FiX className="w-6 h-6" />
              </button>
            </div>
            <div className="p-6 space-y-6">
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-3">
                  Export Format
                </label>
                <div className="flex gap-3">
                  <button
                    onClick={() => setExportFormat("pdf")}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 transition flex items-center justify-center gap-2 font-medium ${exportFormat === "pdf" ? "border-purple-500 bg-purple-50 text-purple-700" : "border-gray-200 text-gray-600 hover:border-gray-300"}`}
                  >
                    <FiFileText className="w-5 h-5" /> PDF Report
                  </button>
                  <button
                    onClick={() => setExportFormat("excel")}
                    className={`flex-1 px-4 py-3 rounded-lg border-2 transition flex items-center justify-center gap-2 font-medium ${exportFormat === "excel" ? "border-green-500 bg-green-50 text-green-700" : "border-gray-200 text-gray-600 hover:border-gray-300"}`}
                  >
                    <FiDownload className="w-5 h-5" /> Excel (Multi-Tab)
                  </button>
                </div>
              </div>

              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiCalendar className="w-4 h-4 text-purple-600" /> Specific
                  Date Range (Optional)
                </h3>
                <div className="flex flex-col md:flex-row items-center gap-2">
                  <div className="flex-1 w-full">
                    <label className="block text-xs text-gray-500 mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      value={exportOptions.exportStartDate || ""}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          exportStartDate: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                  <span className="text-gray-400 font-medium mt-4 md:mt-0">
                    to
                  </span>
                  <div className="flex-1 w-full">
                    <label className="block text-xs text-gray-500 mb-1">
                      End Date
                    </label>
                    <input
                      type="date"
                      value={exportOptions.exportEndDate || ""}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          exportEndDate: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                </div>
                {(exportOptions.exportStartDate ||
                  exportOptions.exportEndDate) && (
                  <button
                    onClick={() =>
                      setExportOptions({
                        ...exportOptions,
                        exportStartDate: "",
                        exportEndDate: "",
                      })
                    }
                    className="mt-2 text-xs text-red-500 hover:text-red-700 flex items-center gap-1"
                  >
                    <FiX className="w-3 h-3" /> Clear export date range
                  </button>
                )}
              </div>

              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiFileText className="w-4 h-4 text-purple-600" /> Header
                  Information
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1.5">
                      Report Title
                    </label>
                    <input
                      type="text"
                      value={exportOptions.title}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          title: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-600 mb-1.5">
                      Company Name
                    </label>
                    <input
                      type="text"
                      value={exportOptions.companyName}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          companyName: e.target.value,
                        })
                      }
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap gap-4 mt-4">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOptions.showGeneratedDate}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          showGeneratedDate: e.target.checked,
                        })
                      }
                      className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                    />
                    <span className="text-sm text-gray-700">
                      Show generated date
                    </span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={exportOptions.showFilters}
                      onChange={(e) =>
                        setExportOptions({
                          ...exportOptions,
                          showFilters: e.target.checked,
                        })
                      }
                      className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                    />
                    <span className="text-sm text-gray-700">
                      Show active filters
                    </span>
                  </label>
                </div>
              </div>
              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiBarChart2 className="w-4 h-4 text-purple-600" /> Summary
                  Cards
                </h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[
                    { key: "showSummaryCards", label: "Enable summary cards" },
                    { key: "showTotalCustomers", label: "Total customers" },
                    {
                      key: "showTotalTransactions",
                      label: "Total transactions",
                    },
                    { key: "showTotalPaid", label: "Total paid" },
                    { key: "showTotalPending", label: "Total unpaid" },
                    { key: "showTotalOverall", label: "Grand total" },
                  ].map(({ key, label }) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-gray-50"
                    >
                      <input
                        type="checkbox"
                        checked={(exportOptions as any)[key]}
                        onChange={(e) =>
                          setExportOptions({
                            ...exportOptions,
                            [key]: e.target.checked,
                          })
                        }
                        disabled={
                          key !== "showSummaryCards" &&
                          !exportOptions.showSummaryCards
                        }
                        className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500 disabled:opacity-50"
                      />
                      <span className="text-sm text-gray-700">{label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiPieChart className="w-4 h-4 text-purple-600" /> Report
                  Sections
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {[
                    {
                      key: "showBillingPeriodBreakdown",
                      label: "Billing Period Breakdown",
                    },
                    {
                      key: "showBuildingBreakdown",
                      label: "Building Breakdown",
                    },
                    {
                      key: "showPaymentTypeBreakdown",
                      label: "Payment Type Breakdown",
                    },
                    {
                      key: "showCustomerSummary",
                      label: "Customer Summary Table",
                    },
                    { key: "showUnitNumber", label: "Include Unit Number" },
                  ].map(({ key, label }) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-gray-50"
                    >
                      <input
                        type="checkbox"
                        checked={(exportOptions as any)[key]}
                        onChange={(e) =>
                          setExportOptions({
                            ...exportOptions,
                            [key]: e.target.checked,
                          })
                        }
                        className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                      />
                      <span className="text-sm text-gray-700">{label}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiGrid className="w-4 h-4 text-purple-600" /> Per-Building
                  Summary (EL PUEBLO format)
                </h3>
                <label className="flex items-center gap-2 cursor-pointer p-2 rounded-lg hover:bg-gray-50">
                  <input
                    type="checkbox"
                    checked={exportOptions.showPerBuildingSummary}
                    onChange={(e) =>
                      setExportOptions({
                        ...exportOptions,
                        showPerBuildingSummary: e.target.checked,
                      })
                    }
                    className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                  />
                  <span className="text-sm text-gray-700">
                    Add per-building summary sheet (Excel only)
                  </span>
                </label>
                {exportOptions.showPerBuildingSummary && (
                  <>
                    <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      <p className="text-xs text-amber-800 mb-2 font-semibold">
                        Which fee type(s) to include in the summary?
                      </p>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {(
                          [
                            { value: "regular", label: "Regular Only" },
                            { value: "pro_rated", label: "Pro-rated Only" },
                            {
                              value: "installation",
                              label: "Installation Only",
                            },
                          ] as { value: PerBuildingFeeType; label: string }[]
                        ).map((opt) => (
                          <label
                            key={opt.value}
                            className={`flex items-center gap-2 px-2 py-1.5 rounded-lg border cursor-pointer text-xs ${exportOptions.perBuildingFeeTypes.includes(opt.value) ? "bg-purple-100 border-purple-400 text-purple-800 font-semibold" : "bg-white border-gray-300 text-gray-700 hover:bg-gray-50"}`}
                          >
                            <input
                              type="checkbox"
                              checked={exportOptions.perBuildingFeeTypes.includes(
                                opt.value,
                              )}
                              onChange={(e) => {
                                const curr = new Set(
                                  exportOptions.perBuildingFeeTypes,
                                );
                                if (e.target.checked) curr.add(opt.value);
                                else curr.delete(opt.value);
                                setExportOptions({
                                  ...exportOptions,
                                  perBuildingFeeTypes: Array.from(
                                    curr,
                                  ) as PerBuildingFeeType[],
                                });
                              }}
                              className="w-3.5 h-3.5 text-purple-600 focus:ring-purple-500 rounded"
                            />
                            <span>{opt.label}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                    <div className="mt-3 p-3 bg-cyan-50 border border-cyan-200 rounded-lg">
                      <p className="text-xs text-cyan-800 mb-2 font-semibold">
                        Filter by specific month(s) (Optional)
                      </p>
                      <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                        {perBuildingMonthKeys.map((mKey) => {
                          const checked = (
                            exportOptions.perBuildingMonths || []
                          ).includes(mKey);
                          return (
                            <label
                              key={mKey}
                              className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-cyan-100 transition"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const curr = new Set(
                                    exportOptions.perBuildingMonths || [],
                                  );
                                  if (e.target.checked) curr.add(mKey);
                                  else curr.delete(mKey);
                                  setExportOptions({
                                    ...exportOptions,
                                    perBuildingMonths: Array.from(curr),
                                  });
                                }}
                                className="w-4 h-4 text-cyan-600 rounded focus:ring-cyan-500"
                              />
                              <span className="text-sm text-gray-800">
                                {formatMonthLabel(mKey)}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                      {perBuildingMonthKeys.length === 0 && (
                        <p className="text-xs text-gray-500 italic">
                          No months available for the selected building(s).
                        </p>
                      )}
                    </div>
                    <div className="mt-3 p-3 bg-purple-50 border border-purple-200 rounded-lg">
                      <p className="text-xs text-purple-800 mb-2 font-medium">
                        Select which building(s) to include — leave all
                        unchecked to include every building.
                      </p>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {perBuildingSummaries.map((s) => {
                          const checked = (
                            exportOptions.perBuildingExportIds || []
                          ).includes(s.buildingName);
                          return (
                            <label
                              key={s.buildingName}
                              className="flex items-center gap-2 cursor-pointer p-1.5 rounded hover:bg-purple-100 transition"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={(e) => {
                                  const curr = new Set(
                                    exportOptions.perBuildingExportIds || [],
                                  );
                                  if (e.target.checked)
                                    curr.add(s.buildingName);
                                  else curr.delete(s.buildingName);
                                  setExportOptions({
                                    ...exportOptions,
                                    perBuildingExportIds: Array.from(curr),
                                  });
                                }}
                                className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                              />
                              <span className="text-sm text-gray-800">
                                {s.buildingName}{" "}
                                <span className="text-xs text-gray-500">
                                  ({s.totalSubscribers} subscribers)
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </>
                )}
              </div>
              <div className="border-t border-gray-200 pt-5">
                <h3 className="text-sm font-semibold text-gray-800 mb-3 flex items-center gap-2">
                  <FiFileText className="w-4 h-4 text-purple-600" /> Footer
                </h3>
                <label className="flex items-center gap-2 cursor-pointer mb-2">
                  <input
                    type="checkbox"
                    checked={exportOptions.showFooter}
                    onChange={(e) =>
                      setExportOptions({
                        ...exportOptions,
                        showFooter: e.target.checked,
                      })
                    }
                    className="w-4 h-4 text-purple-600 rounded focus:ring-purple-500"
                  />
                  <span className="text-sm text-gray-700">
                    Show footer text
                  </span>
                </label>
                {exportOptions.showFooter && (
                  <textarea
                    value={exportOptions.footerText}
                    onChange={(e) =>
                      setExportOptions({
                        ...exportOptions,
                        footerText: e.target.value,
                      })
                    }
                    rows={2}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:ring-2 focus:ring-purple-500 outline-none resize-none"
                  />
                )}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 flex justify-end gap-3 sticky bottom-0 bg-white rounded-b-2xl">
              <button
                onClick={() => setShowExportModal(false)}
                className="px-4 py-2.5 text-gray-700 bg-gray-100 rounded-lg hover:bg-gray-200 transition font-medium text-sm"
              >
                Cancel
              </button>
              <button
                onClick={() => handleExport(exportFormat)}
                disabled={loading}
                className={`px-6 py-2.5 text-white rounded-lg transition font-medium text-sm flex items-center gap-2 shadow-md ${exportFormat === "pdf" ? "bg-purple-600 hover:bg-purple-700" : "bg-green-600 hover:bg-green-700"} disabled:opacity-60`}
              >
                {loading ? (
                  <FiLoader className="w-4 h-4 animate-spin" />
                ) : (
                  <FiDownload className="w-4 h-4" />
                )}
                {loading
                  ? "Generating..."
                  : `Export ${exportFormat === "pdf" ? "PDF" : "Excel"}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
