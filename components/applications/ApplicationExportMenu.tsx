// components/application/ApplicationExportMenu.tsx
"use client";

import { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  ArrowPathIcon,
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  TableCellsIcon,
  XMarkIcon,
  BuildingOffice2Icon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import type { Building } from "@/services/application";

// ============================================================
// Types needed for Export
// ============================================================
export interface Application {
  _id: string;
  id?: string;
  applicationId?: string;
  firstName: string;
  lastName: string;
  middleName?: string;
  email: string;
  phoneNumber: string;
  buildingId: string | { _id: string; buildingName: string };
  buildingName?: string;
  building?: string | { buildingName?: string };
  tower: string;
  floor: string;
  unitNumber: string;
  planId: string | { _id: string; name: string; price: number };
  status: "pending" | "approved" | "rejected" | "suspended" | "disconnected";
  idType: string;
  idNumber: string;
  macAddress?: string;
  adminNotes?: string;
  notes?: string;
  idImage?: string;
  idImageUrl?: string;
  submittedAt: string;
  createdAt: string;
  updatedAt: string;
  billingStarted?: boolean;
  registeredUserId?: string;
  hasAccount?: boolean;
  serviceStatus?: string;
  installationFee?: number;
  installationFeePaid?: boolean;
}

// ============================================================
// Default filters (safety net so `filters` is never undefined)
// ============================================================
export interface ExportFilters {
  status: string;
  search: string;
  buildingId: string;
  page: number;
  limit: number;
  nameSort: string;
}

const DEFAULT_FILTERS: ExportFilters = {
  status: "all",
  search: "",
  buildingId: "",
  page: 1,
  limit: 10,
  nameSort: "",
};

// ============================================================
// Format helpers
// ============================================================
function statusColorHex(status: string): string {
  switch ((status || "").toLowerCase()) {
    case "approved":
      return "16A34A";
    case "pending":
      return "CA8A04";
    case "rejected":
      return "DC2626";
    case "suspended":
      return "6B7280";
    case "disconnected":
      return "4B5563";
    default:
      return "1E293B";
  }
}

function statusColorRGB(status: string): [number, number, number] {
  switch ((status || "").toLowerCase()) {
    case "approved":
      return [22, 163, 74];
    case "pending":
      return [202, 138, 4];
    case "rejected":
      return [220, 38, 38];
    case "suspended":
      return [107, 114, 128];
    case "disconnected":
      return [75, 85, 99];
    default:
      return [30, 41, 59];
  }
}

function formatShortDateForExport(dateString: string): string {
  if (!dateString) return "—";
  try {
    return new Date(dateString).toLocaleDateString("en-PH", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function toSheetName(name: string): string {
  return name.replace(/[\\\/\?\*\[\]:]/g, "").substring(0, 31);
}

function isDisconnectedStatus(status: string): boolean {
  return (status || "").toLowerCase() === "disconnected";
}

// ============================================================
// Per-building summary builder
// ============================================================
interface BuildingSummaryRow {
  building: string;
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  suspended: number;
  disconnected: number;
}

function buildPerBuildingSummary(
  apps: Application[],
  buildingNameResolver: (app: Application) => string,
): { rows: BuildingSummaryRow[]; grandTotal: BuildingSummaryRow } {
  const map = new Map<string, BuildingSummaryRow>();

  const ensure = (name: string): BuildingSummaryRow => {
    if (!map.has(name)) {
      map.set(name, {
        building: name,
        total: 0,
        pending: 0,
        approved: 0,
        rejected: 0,
        suspended: 0,
        disconnected: 0,
      });
    }
    return map.get(name)!;
  };

  apps.forEach((app) => {
    const rawName = buildingNameResolver(app);
    const name =
      rawName && rawName.trim() !== "" && rawName !== "N/A"
        ? rawName
        : "Unknown Building";
    const row = ensure(name);

    if (isDisconnectedStatus(app.status)) {
      row.disconnected += 1;
      return;
    }

    row.total += 1;
    switch ((app.status || "").toLowerCase()) {
      case "pending":
        row.pending += 1;
        break;
      case "approved":
        row.approved += 1;
        break;
      case "rejected":
        row.rejected += 1;
        break;
      case "suspended":
        row.suspended += 1;
        break;
      default:
        break;
    }
  });

  const rows = Array.from(map.values()).sort((a, b) => {
    if (a.building === "Unknown Building") return 1;
    if (b.building === "Unknown Building") return -1;
    return a.building.localeCompare(b.building);
  });

  const grandTotal = rows.reduce<BuildingSummaryRow>(
    (acc, r) => {
      acc.total += r.total;
      acc.pending += r.pending;
      acc.approved += r.approved;
      acc.rejected += r.rejected;
      acc.suspended += r.suspended;
      acc.disconnected += r.disconnected;
      return acc;
    },
    {
      building: "GRAND TOTAL",
      total: 0,
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
      disconnected: 0,
    },
  );

  return { rows, grandTotal };
}

// ============================================================
// Props
// ============================================================
interface ApplicationExportMenuProps {
  filters?: Partial<ExportFilters>;
  buildings?: Building[];
  getBuildingName: (app: Application) => string;
  getPlanName: (app: Application) => string;
  getPlanPrice: (app: Application) => number;
  fetchApplicationsForExport: (
    buildingIdOverride?: string,
    includeDisconnected?: boolean,
  ) => Promise<Application[]>;
  fetchCountForBuilding: (
    buildingId: string,
    includeDisconnected?: boolean,
  ) => Promise<number>;
  getAppId: (app: Application) => string;
}

export default function ApplicationExportMenu({
  filters: filtersProp,
  buildings: buildingsProp,
  getBuildingName,
  getPlanName,
  getPlanPrice,
  fetchApplicationsForExport,
  fetchCountForBuilding,
  getAppId,
}: ApplicationExportMenuProps) {
  // ---- Defensive normalization: never allow `undefined` downstream ----
  const filters: ExportFilters = useMemo(
    () => ({ ...DEFAULT_FILTERS, ...(filtersProp ?? {}) }),
    [filtersProp],
  );
  const buildings = useMemo<Building[]>(
    () => buildingsProp ?? [],
    [buildingsProp],
  );

  const [exportBuildingId, setExportBuildingId] = useState<string>("");
  const [exportMode, setExportMode] = useState<"excel" | "pdf" | null>(null);
  const [exportPreviewCount, setExportPreviewCount] = useState<number>(0);
  const [exportPreviewLoading, setExportPreviewLoading] = useState(false);
  const [includeDisconnectedInExport, setIncludeDisconnectedInExport] =
    useState<boolean>(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [exportBuildingCounts, setExportBuildingCounts] = useState<
    Record<string, number>
  >({});
  const [exportCountsLoading, setExportCountsLoading] = useState(false);

  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(event.target as Node)
      ) {
        setShowExportMenu(false);
        setExportMode(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Safe: filters is guaranteed to be an object now
  useEffect(() => {
    setExportBuildingId(filters.buildingId || "");
  }, [filters.buildingId]);

  // Load counts for each building
  useEffect(() => {
    if (!exportMode || buildings.length === 0) return;
    let cancelled = false;

    const loadCounts = async () => {
      setExportCountsLoading(true);
      try {
        const allPromise = fetchCountForBuilding(
          "",
          includeDisconnectedInExport,
        );
        const perBuildingPromises = buildings.map(async (b) => {
          const count = await fetchCountForBuilding(
            b._id,
            includeDisconnectedInExport,
          );
          return [b._id, count] as const;
        });

        const [allCount, perBuildingResults] = await Promise.all([
          allPromise,
          Promise.all(perBuildingPromises),
        ]);

        if (cancelled) return;

        const next: Record<string, number> = { "": allCount };
        perBuildingResults.forEach(([id, count]) => {
          next[id] = count;
        });
        setExportBuildingCounts(next);
      } catch (err) {
        console.error("Error loading building counts:", err);
      } finally {
        if (!cancelled) setExportCountsLoading(false);
      }
    };

    loadCounts();
    return () => {
      cancelled = true;
    };
  }, [
    exportMode,
    buildings,
    fetchCountForBuilding,
    includeDisconnectedInExport,
  ]);

  // Load preview count based on selected building and toggle
  useEffect(() => {
    if (!exportMode) return;
    let cancelled = false;

    const preview = async () => {
      setExportPreviewLoading(true);
      try {
        const data = await fetchApplicationsForExport(
          exportBuildingId,
          includeDisconnectedInExport,
        );
        if (!cancelled) setExportPreviewCount(data.length);
      } catch (err) {
        console.error("Preview error:", err);
        if (!cancelled) setExportPreviewCount(0);
      } finally {
        if (!cancelled) setExportPreviewLoading(false);
      }
    };

    preview();
    return () => {
      cancelled = true;
    };
  }, [
    exportBuildingId,
    exportMode,
    fetchApplicationsForExport,
    includeDisconnectedInExport,
  ]);

  const exportBuildingName = exportBuildingId
    ? buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
      exportBuildingId
    : "All Buildings";

  const runExportExcel = useCallback(async () => {
    try {
      setIsExporting(true);
      toast.loading("Fetching records for export...", { id: "export-excel" });

      const allApps = await fetchApplicationsForExport(
        exportBuildingId,
        includeDisconnectedInExport,
      );

      if (allApps.length === 0) {
        toast.error("No applications to export", { id: "export-excel" });
        setIsExporting(false);
        return;
      }

      const XLSX = await import("xlsx-js-style");
      const now = new Date();
      const dateStr = now.toLocaleDateString("en-PH", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });

      const activeStatusLabel =
        filters.status && filters.status !== "all"
          ? filters.status.charAt(0).toUpperCase() + filters.status.slice(1)
          : "All Statuses";
      const activeSearch = filters.search ? filters.search.trim() : "";
      const sortLabel =
        filters.nameSort === "asc"
          ? "A → Z"
          : filters.nameSort === "desc"
            ? "Z → A"
            : "Default";

      const byStatus: Record<string, Application[]> = {};
      allApps.forEach((app) => {
        const key = (app.status || "unknown").toLowerCase();
        if (!byStatus[key]) byStatus[key] = [];
        byStatus[key].push(app);
      });

      const disconnectedCount = allApps.filter((a) =>
        isDisconnectedStatus(a.status),
      ).length;
      const activeApps = allApps.filter((a) => !isDisconnectedStatus(a.status));
      const perBuilding = buildPerBuildingSummary(allApps, getBuildingName);

      const wb = XLSX.utils.book_new();
      const summaryRows: any[][] = [];

      summaryRows.push(["MISTERFYBER NETWORK CORPORATION"]);
      summaryRows.push(["APPLICATIONS REPORT"]);
      summaryRows.push([]);
      summaryRows.push([`Generated on: ${dateStr}`]);
      summaryRows.push([]);

      summaryRows.push(["ACTIVE FILTERS", ""]);
      summaryRows.push(["Building", exportBuildingName]);
      summaryRows.push(["Status", activeStatusLabel]);
      if (activeSearch) summaryRows.push(["Search", activeSearch]);
      summaryRows.push(["Name Sort", sortLabel]);
      summaryRows.push([
        "Include Disconnected",
        includeDisconnectedInExport ? "Yes" : "No",
      ]);
      summaryRows.push([]);

      summaryRows.push(["PER-BUILDING SUMMARY", "", "", "", "", "", ""]);
      summaryRows.push([
        "Building",
        "Total (Active + Pending)",
        "Pending",
        "Approved",
        "Rejected",
        "Suspended",
        "Disconnected (separate)",
      ]);
      perBuilding.rows.forEach((r) => {
        summaryRows.push([
          r.building,
          r.total,
          r.pending,
          r.approved,
          r.rejected,
          r.suspended,
          r.disconnected,
        ]);
      });
      summaryRows.push([
        "GRAND TOTAL",
        perBuilding.grandTotal.total,
        perBuilding.grandTotal.pending,
        perBuilding.grandTotal.approved,
        perBuilding.grandTotal.rejected,
        perBuilding.grandTotal.suspended,
        perBuilding.grandTotal.disconnected,
      ]);
      summaryRows.push([]);

      summaryRows.push(["OVERALL SUMMARY OVERVIEW", ""]);
      summaryRows.push(["Metric", "Value"]);
      summaryRows.push(["Total (Active + Pending)", activeApps.length]);
      summaryRows.push([
        "Pending",
        activeApps.filter((a) => a.status === "pending").length,
      ]);
      summaryRows.push([
        "Approved",
        activeApps.filter((a) => a.status === "approved").length,
      ]);
      summaryRows.push([
        "Rejected",
        activeApps.filter((a) => a.status === "rejected").length,
      ]);
      summaryRows.push([
        "Suspended",
        activeApps.filter((a) => a.status === "suspended").length,
      ]);
      summaryRows.push(["Disconnected (separate)", disconnectedCount]);
      summaryRows.push([]);

      summaryRows.push(["STATUS BREAKDOWN", "", ""]);
      summaryRows.push(["Status", "Count", "Percentage"]);
      const statusKeys = Object.keys(byStatus).sort();
      statusKeys.forEach((key) => {
        const count = byStatus[key].length;
        const pct = ((count / allApps.length) * 100).toFixed(1) + "%";
        summaryRows.push([
          key.charAt(0).toUpperCase() + key.slice(1),
          count,
          pct,
        ]);
      });
      summaryRows.push(["GRAND TOTAL", allApps.length, "100%"]);
      summaryRows.push([]);
      summaryRows.push([
        "This report was generated automatically by Misterfyber Application Management System.",
      ]);
      summaryRows.push([
        `© ${now.getFullYear()} Misterfyber Network Corporation. All rights reserved.`,
      ]);

      const summaryWS = XLSX.utils.aoa_to_sheet(summaryRows);
      summaryWS["!cols"] = [
        { wch: 30 },
        { wch: 22 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 12 },
        { wch: 22 },
      ];

      summaryWS["!merges"] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: 6 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: 6 } },
      ];

      const sRange = XLSX.utils.decode_range(summaryWS["!ref"] || "A1:G1");
      for (let R = sRange.s.r; R <= sRange.e.r; ++R) {
        for (let C = sRange.s.c; C <= sRange.e.c; ++C) {
          const cellRef = XLSX.utils.encode_cell({ c: C, r: R });
          if (!summaryWS[cellRef]) continue;
          summaryWS[cellRef].s = {
            font: { name: "Calibri", sz: 11 },
            alignment: { vertical: "center" },
          };

          if (R === 0) {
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
          } else if (R === 1) {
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
          } else if (
            summaryWS[cellRef].v &&
            typeof summaryWS[cellRef].v === "string" &&
            (summaryWS[cellRef].v === "ACTIVE FILTERS" ||
              summaryWS[cellRef].v === "PER-BUILDING SUMMARY" ||
              summaryWS[cellRef].v === "OVERALL SUMMARY OVERVIEW" ||
              summaryWS[cellRef].v === "STATUS BREAKDOWN")
          ) {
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
          } else if (
            summaryWS[cellRef].v &&
            typeof summaryWS[cellRef].v === "string" &&
            (summaryWS[cellRef].v === "Building" ||
              summaryWS[cellRef].v === "Total (Active + Pending)" ||
              summaryWS[cellRef].v === "Pending" ||
              summaryWS[cellRef].v === "Approved" ||
              summaryWS[cellRef].v === "Rejected" ||
              summaryWS[cellRef].v === "Suspended" ||
              summaryWS[cellRef].v === "Disconnected (separate)" ||
              summaryWS[cellRef].v === "Metric" ||
              summaryWS[cellRef].v === "Value" ||
              summaryWS[cellRef].v === "Status" ||
              summaryWS[cellRef].v === "Count" ||
              summaryWS[cellRef].v === "Percentage")
          ) {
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
          } else if (
            summaryWS[cellRef].v &&
            typeof summaryWS[cellRef].v === "string" &&
            summaryWS[cellRef].v === "GRAND TOTAL"
          ) {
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
          } else if (R > 4) {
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
      }

      XLSX.utils.book_append_sheet(wb, summaryWS, "Summary");

      const headers = [
        "#",
        "Application ID",
        "Customer Name",
        "Email",
        "Phone",
        "Building",
        "Tower",
        "Floor",
        "Unit",
        "Plan",
        "Plan Price",
        "Status",
        "ID Type",
        "ID Number",
        "MAC Address",
        "Installation Fee",
        "Installation Paid",
        "Billing Started",
        "Has Account",
        "Service Status",
        "Submitted",
        "Created",
      ];

      statusKeys.forEach((statusKey) => {
        const rows = byStatus[statusKey];
        const sheetData: any[][] = [];

        sheetData.push([
          `${statusKey.charAt(0).toUpperCase() + statusKey.slice(1)} Applications`,
        ]);
        sheetData.push([
          `MISTERFYBER NETWORK CORPORATION — Applications Report (${statusKey.toUpperCase()})`,
        ]);
        sheetData.push([]);
        sheetData.push([`Generated on: ${dateStr}`]);
        sheetData.push([
          `Building: ${exportBuildingName}`,
          "",
          `Total: ${rows.length}`,
        ]);
        if (activeSearch) sheetData.push([`Search: ${activeSearch}`]);
        sheetData.push([]);
        sheetData.push(headers);

        rows.forEach((app, i) => {
          sheetData.push([
            i + 1,
            app.applicationId || getAppId(app),
            `${app.firstName || ""} ${app.lastName || ""}`.trim() || "N/A",
            app.email || "",
            app.phoneNumber || "",
            getBuildingName(app),
            app.tower || "",
            app.floor || "",
            app.unitNumber || "",
            getPlanName(app),
            `₱${(getPlanPrice(app) || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            (app.status || "").toUpperCase(),
            app.idType || "",
            app.idNumber || "",
            app.macAddress || "",
            `₱${(app.installationFee || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
            app.installationFeePaid ? "Yes" : "No",
            app.billingStarted ? "Yes" : "No",
            app.hasAccount ? "Yes" : "No",
            app.serviceStatus || "",
            formatShortDateForExport(app.submittedAt || app.createdAt),
            formatShortDateForExport(app.createdAt),
          ]);
        });

        sheetData.push([]);
        sheetData.push([
          `TOTAL (${statusKey.toUpperCase()})`,
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          "",
          rows.length,
        ]);

        const ws = XLSX.utils.aoa_to_sheet(sheetData);
        ws["!cols"] = [
          { wch: 5 },
          { wch: 20 },
          { wch: 28 },
          { wch: 30 },
          { wch: 18 },
          { wch: 22 },
          { wch: 10 },
          { wch: 8 },
          { wch: 10 },
          { wch: 22 },
          { wch: 14 },
          { wch: 14 },
          { wch: 12 },
          { wch: 20 },
          { wch: 18 },
          { wch: 15 },
          { wch: 15 },
          { wch: 14 },
          { wch: 14 },
          { wch: 14 },
          { wch: 16 },
          { wch: 16 },
        ];
        ws["!merges"] = [
          { s: { r: 0, c: 0 }, e: { r: 0, c: 21 } },
          { s: { r: 1, c: 0 }, e: { r: 1, c: 21 } },
          { s: { r: 3, c: 0 }, e: { r: 3, c: 21 } },
        ];

        const rng = XLSX.utils.decode_range(ws["!ref"] || "A1:V1");
        for (let R = rng.s.r; R <= rng.e.r; ++R) {
          for (let C = rng.s.c; C <= rng.e.c; ++C) {
            const cellRef = XLSX.utils.encode_cell({ c: C, r: R });
            if (!ws[cellRef]) continue;
            ws[cellRef].s = {
              font: { name: "Calibri", sz: 11 },
              alignment: { vertical: "center" },
            };

            if (R === 0) {
              ws[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 16,
                  bold: true,
                  color: { rgb: "FFFFFF" },
                },
                fill: { fgColor: { rgb: "1E3A8A" } },
                alignment: { horizontal: "center", vertical: "center" },
              };
            } else if (R === 1) {
              ws[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 12,
                  bold: true,
                  color: { rgb: "1E40AF" },
                },
                alignment: { horizontal: "center", vertical: "center" },
              };
            } else if (R === 7) {
              ws[cellRef].s = {
                font: {
                  name: "Calibri",
                  sz: 10,
                  bold: true,
                  color: { rgb: "FFFFFF" },
                },
                fill: { fgColor: { rgb: "2563EB" } },
                border: {
                  top: { style: "thin", color: { rgb: "1E40AF" } },
                  bottom: { style: "thin", color: { rgb: "1E40AF" } },
                  left: { style: "thin", color: { rgb: "1E40AF" } },
                  right: { style: "thin", color: { rgb: "1E40AF" } },
                },
                alignment: { horizontal: "center", vertical: "center" },
              };
            } else if (
              ws[cellRef].v &&
              typeof ws[cellRef].v === "string" &&
              ws[cellRef].v.startsWith("TOTAL (")
            ) {
              ws[cellRef].s = {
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
            } else if (R > 7) {
              ws[cellRef].s = {
                font: { name: "Calibri", sz: 10 },
                border: {
                  top: { style: "thin", color: { rgb: "E2E8F0" } },
                  bottom: { style: "thin", color: { rgb: "E2E8F0" } },
                  left: { style: "thin", color: { rgb: "E2E8F0" } },
                  right: { style: "thin", color: { rgb: "E2E8F0" } },
                },
                alignment: {
                  vertical: "center",
                  horizontal:
                    typeof ws[cellRef].v === "number" ? "right" : "left",
                },
              };
              if (C === 11 && ws[cellRef].v) {
                const color = statusColorHex(String(ws[cellRef].v));
                ws[cellRef].s.font = {
                  name: "Calibri",
                  sz: 10,
                  bold: true,
                  color: { rgb: color },
                };
              }
            }
          }
        }

        let sheetName = toSheetName(
          statusKey.charAt(0).toUpperCase() + statusKey.slice(1),
        );
        let counter = 1;
        while (wb.SheetNames.includes(sheetName)) {
          sheetName = toSheetName(`${statusKey} (${counter++})`).substring(
            0,
            31,
          );
        }
        XLSX.utils.book_append_sheet(wb, ws, sheetName);
      });

      const safeBuildingTag = exportBuildingId
        ? (
            buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
            "building"
          )
            .replace(/[^a-z0-9]+/gi, "-")
            .toLowerCase()
        : "all-buildings";
      const fileName = `applications-report-${safeBuildingTag}-${now.toISOString().slice(0, 10)}.xlsx`;

      XLSX.writeFile(wb, fileName);
      toast.success(`📊 Excel report downloaded (${allApps.length} records)`, {
        id: "export-excel",
      });
      setShowExportMenu(false);
      setExportMode(null);
    } catch (err) {
      console.error("❌ Error exporting Excel:", err);
      toast.error("Failed to export Excel report", { id: "export-excel" });
    } finally {
      setIsExporting(false);
    }
  }, [
    filters,
    buildings,
    exportBuildingId,
    getAppId,
    getBuildingName,
    getPlanName,
    getPlanPrice,
    fetchApplicationsForExport,
    includeDisconnectedInExport,
  ]);

  const runExportPDF = useCallback(async () => {
    try {
      setIsExporting(true);
      toast.loading("Fetching records for export...", { id: "export-pdf" });

      const allApps = await fetchApplicationsForExport(
        exportBuildingId,
        includeDisconnectedInExport,
      );

      if (allApps.length === 0) {
        toast.error("No applications to export", { id: "export-pdf" });
        setIsExporting(false);
        return;
      }

      const { default: jsPDF } = await import("jspdf");
      const { default: autoTable } = await import("jspdf-autotable");

      const doc = new jsPDF({
        orientation: "landscape",
        unit: "mm",
        format: "a4",
      });

      const now = new Date();
      const timestamp = now.toLocaleString("en-PH", {
        year: "numeric",
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
      const pageW = doc.internal.pageSize.getWidth();
      const pageH = doc.internal.pageSize.getHeight();

      const activeStatusLabel =
        filters.status && filters.status !== "all"
          ? filters.status.charAt(0).toUpperCase() + filters.status.slice(1)
          : "All Statuses";
      const sortLabel =
        filters.nameSort === "asc"
          ? "A → Z"
          : filters.nameSort === "desc"
            ? "Z → A"
            : "Default";

      doc.setFillColor(30, 58, 138);
      doc.rect(0, 0, pageW, 32, "F");
      doc.setFillColor(37, 99, 235);
      doc.rect(0, 22, pageW, 10, "F");
      doc.setFillColor(96, 165, 250);
      doc.rect(0, 32, pageW, 1.5, "F");

      doc.setFont("helvetica", "bold");
      doc.setTextColor(255, 255, 255);
      doc.setFontSize(20);
      doc.text("Applications Report", pageW / 2, 13, { align: "center" });

      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.setTextColor(219, 234, 254);
      doc.text("Misterfyber Network Corporation", pageW / 2, 19, {
        align: "center",
      });

      doc.setFontSize(8);
      doc.setTextColor(191, 219, 254);
      doc.text(`Generated on: ${timestamp}`, pageW / 2, 25, {
        align: "center",
      });

      const chips = [
        exportBuildingName,
        activeStatusLabel,
        filters.search ? `Search: "${filters.search}"` : null,
        `Sort: ${sortLabel}`,
        includeDisconnectedInExport ? "Incl. Disconnected" : null,
      ].filter(Boolean) as string[];

      let chipX = 14;
      const chipY = 36;
      doc.setFontSize(8);
      chips.forEach((chip) => {
        doc.setFont("helvetica", "bold");
        const padding = 3;
        const textW = doc.getTextWidth(chip);
        const chipW = textW + padding * 2;
        doc.setFillColor(239, 246, 255);
        doc.setDrawColor(191, 219, 254);
        doc.roundedRect(chipX, chipY, chipW, 6.5, 3, 3, "FD");
        doc.setTextColor(30, 64, 175);
        doc.text(chip, chipX + padding, chipY + 4.4);
        chipX += chipW + 4;
      });

      const disconnectedCount = allApps.filter((a) =>
        isDisconnectedStatus(a.status),
      ).length;
      const activeApps = allApps.filter((a) => !isDisconnectedStatus(a.status));
      const totalCount = activeApps.length;

      const counts = {
        Pending: activeApps.filter((a) => a.status === "pending").length,
        Approved: activeApps.filter((a) => a.status === "approved").length,
        Rejected: activeApps.filter((a) => a.status === "rejected").length,
        Suspended: activeApps.filter((a) => a.status === "suspended").length,
        Disconnected: disconnectedCount,
      };

      const cardY = 48;
      const cardH = 18;
      const cardGap = 4;
      const cards: Array<{
        label: string;
        value: number;
        color: [number, number, number];
      }> = [
        {
          label: "Total (Active + Pending)",
          value: totalCount,
          color: [30, 64, 175],
        },
        { label: "Pending", value: counts.Pending, color: [202, 138, 4] },
        { label: "Approved", value: counts.Approved, color: [22, 163, 74] },
        { label: "Rejected", value: counts.Rejected, color: [220, 38, 38] },
        {
          label: "Disconnected (separate)",
          value: counts.Disconnected,
          color: [75, 85, 99],
        },
      ];

      const usableW = pageW - 28;
      const cardW = (usableW - cardGap * (cards.length - 1)) / cards.length;
      cards.forEach((card, i) => {
        const x = 14 + i * (cardW + cardGap);
        doc.setFillColor(255, 255, 255);
        doc.setDrawColor(219, 234, 254);
        doc.roundedRect(x, cardY, cardW, cardH, 2, 2, "FD");
        doc.setFillColor(card.color[0], card.color[1], card.color[2]);
        doc.rect(x + 2, cardY + 0.5, cardW - 4, 0.8, "F");
        doc.setFont("helvetica", "bold");
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        doc.text(card.label.toUpperCase(), x + cardW / 2, cardY + 6, {
          align: "center",
        });
        doc.setFont("helvetica", "bold");
        doc.setFontSize(14);
        doc.setTextColor(card.color[0], card.color[1], card.color[2]);
        doc.text(String(card.value), x + cardW / 2, cardY + 14, {
          align: "center",
        });
      });

      const perBuilding = buildPerBuildingSummary(allApps, getBuildingName);
      let sectionY = cardY + cardH + 6;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(30, 64, 175);
      doc.text("Per-Building Summary", 14, sectionY);

      const perBuildingHead = [
        [
          "Building",
          "Total",
          "Pending",
          "Approved",
          "Rejected",
          "Suspended",
          "Disconnected",
        ],
      ];
      const perBuildingBody = perBuilding.rows.map((r) => [
        r.building,
        String(r.total),
        String(r.pending),
        String(r.approved),
        String(r.rejected),
        String(r.suspended),
        String(r.disconnected),
      ]);

      perBuildingBody.push([
        "GRAND TOTAL",
        String(perBuilding.grandTotal.total),
        String(perBuilding.grandTotal.pending),
        String(perBuilding.grandTotal.approved),
        String(perBuilding.grandTotal.rejected),
        String(perBuilding.grandTotal.suspended),
        String(perBuilding.grandTotal.disconnected),
      ]);

      autoTable(doc, {
        head: perBuildingHead,
        body: perBuildingBody,
        startY: sectionY + 3,
        theme: "grid",
        styles: {
          fontSize: 8,
          cellPadding: 2,
          lineColor: [219, 234, 254],
          lineWidth: 0.2,
          textColor: [30, 41, 59],
        },
        headStyles: {
          fillColor: [30, 64, 175],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 8,
          halign: "center",
          lineColor: [30, 64, 175],
        },
        bodyStyles: { fontSize: 8 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 70, halign: "left", fontStyle: "bold" },
          1: { cellWidth: 20, halign: "center" },
          2: { cellWidth: 20, halign: "center" },
          3: { cellWidth: 20, halign: "center" },
          4: { cellWidth: 20, halign: "center" },
          5: { cellWidth: 20, halign: "center" },
          6: { cellWidth: 24, halign: "center" },
        },
        didParseCell: (data) => {
          if (
            data.section === "body" &&
            data.row.raw &&
            (data.row.raw as any[])[0] === "GRAND TOTAL"
          ) {
            data.cell.styles.fontStyle = "bold";
            data.cell.styles.fillColor = [220, 252, 231];
            data.cell.styles.textColor = [22, 101, 52];
          }
        },
      });

      const mainTableStartY =
        (doc as any).lastAutoTable?.finalY !== undefined
          ? (doc as any).lastAutoTable.finalY + 8
          : sectionY + 60;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(11);
      doc.setTextColor(30, 64, 175);
      doc.text("All Applications", 14, mainTableStartY);

      const tableHead = [
        [
          "#",
          "ID",
          "Name",
          "Email",
          "Phone",
          "Building",
          "Unit",
          "Plan",
          "Status",
          "Submitted",
        ],
      ];
      const tableBody = allApps.map((app, i) => [
        String(i + 1),
        (app.applicationId || getAppId(app)).substring(0, 14),
        `${app.firstName || ""} ${app.lastName || ""}`.trim() || "N/A",
        app.email || "N/A",
        app.phoneNumber || "N/A",
        getBuildingName(app),
        `${app.tower || ""}${app.tower && app.unitNumber ? "-" : ""}${app.unitNumber || ""}` ||
          "N/A",
        getPlanName(app),
        (app.status || "").charAt(0).toUpperCase() +
          (app.status || "").slice(1),
        formatShortDateForExport(app.submittedAt || app.createdAt),
      ]);

      autoTable(doc, {
        head: tableHead,
        body: tableBody,
        startY: mainTableStartY + 3,
        theme: "grid",
        styles: {
          fontSize: 7.5,
          cellPadding: 2,
          overflow: "linebreak",
          lineColor: [219, 234, 254],
          lineWidth: 0.2,
          textColor: [30, 41, 59],
        },
        headStyles: {
          fillColor: [30, 64, 175],
          textColor: [255, 255, 255],
          fontStyle: "bold",
          fontSize: 7.5,
          halign: "center",
          lineColor: [30, 64, 175],
        },
        bodyStyles: { fontSize: 7 },
        alternateRowStyles: { fillColor: [248, 250, 252] },
        columnStyles: {
          0: { cellWidth: 8, halign: "center" },
          1: { cellWidth: 24 },
          2: { cellWidth: 42 },
          3: { cellWidth: 45 },
          4: { cellWidth: 24 },
          5: { cellWidth: 32 },
          6: { cellWidth: 18 },
          7: { cellWidth: 26 },
          8: { cellWidth: 20, halign: "center", fontStyle: "bold" },
          9: { cellWidth: 26, halign: "center" },
        },
        didParseCell: (data) => {
          if (data.section === "body" && data.column.index === 8) {
            const status = String(data.cell.raw || "").toLowerCase();
            data.cell.styles.textColor = statusColorRGB(status);
          }
        },
        didDrawPage: (data) => {
          const pageCount = doc.getNumberOfPages();
          const pageNum = doc.getCurrentPageInfo().pageNumber;
          doc.setFontSize(7.5);
          doc.setTextColor(148, 163, 184);
          doc.text(
            `Page ${pageNum} of ${pageCount}`,
            data.settings.margin.left,
            pageH - 6,
          );
          doc.text(
            "Applications Report - Confidential",
            pageW - data.settings.margin.right,
            pageH - 6,
            {
              align: "right",
            },
          );
        },
      });

      const safeBuildingTag = exportBuildingId
        ? (
            buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
            "building"
          )
            .replace(/[^a-z0-9]+/gi, "-")
            .toLowerCase()
        : "all-buildings";
      const dateStr = new Date().toISOString().split("T")[0];

      doc.save(`applications-report-${safeBuildingTag}-${dateStr}.pdf`);
      toast.success(`📄 PDF report downloaded (${allApps.length} records)`, {
        id: "export-pdf",
      });
      setShowExportMenu(false);
      setExportMode(null);
    } catch (err) {
      console.error("❌ Error exporting PDF:", err);
      toast.error("Failed to export PDF report", { id: "export-pdf" });
    } finally {
      setIsExporting(false);
    }
  }, [
    filters,
    buildings,
    exportBuildingId,
    getAppId,
    getBuildingName,
    getPlanName,
    fetchApplicationsForExport,
    includeDisconnectedInExport,
  ]);

  return (
    <div className="relative" ref={exportMenuRef}>
      <button
        onClick={() => {
          setShowExportMenu((prev) => !prev);
          setExportMode(null);
        }}
        disabled={isExporting}
        className="inline-flex items-center gap-2 px-3 py-2 text-sm font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition disabled:opacity-50"
      >
        {isExporting ? (
          <ArrowPathIcon className="h-4 w-4 animate-spin" />
        ) : (
          <ArrowDownTrayIcon className="h-4 w-4" />
        )}
        <span className="hidden sm:inline">
          {isExporting ? "..." : "Quick"}
        </span>
      </button>

      {showExportMenu && (
        <div className="absolute right-0 mt-2 w-96 bg-white rounded-xl shadow-xl border border-gray-200 z-50 overflow-hidden">
          {!exportMode ? (
            <div className="py-1">
              <div className="px-4 py-2.5 border-b border-gray-100">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
                  Export Applications
                </p>
              </div>
              <button
                onClick={() => setExportMode("pdf")}
                disabled={isExporting}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition"
              >
                <DocumentArrowDownIcon className="h-5 w-5 text-red-500" />
                <div className="text-left">
                  <div className="font-medium">Quick PDF</div>
                  <div className="text-xs text-gray-500">
                    Landscape A4, all filtered records
                  </div>
                </div>
              </button>
              <button
                onClick={() => setExportMode("excel")}
                disabled={isExporting}
                className="w-full flex items-center gap-3 px-4 py-2.5 text-sm text-gray-700 hover:bg-gray-50 transition border-t border-gray-100"
              >
                <TableCellsIcon className="h-5 w-5 text-green-600" />
                <div className="text-left">
                  <div className="font-medium">Quick Excel</div>
                  <div className="text-xs text-gray-500">
                    Multi-sheet with summary
                  </div>
                </div>
              </button>
            </div>
          ) : (
            <div>
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <BuildingOffice2Icon className="w-4 h-4 text-blue-600" />
                  <p className="text-sm font-semibold text-gray-800">
                    {exportMode === "pdf" ? "Export PDF" : "Export Excel"}
                  </p>
                </div>
                <button
                  onClick={() => setExportMode(null)}
                  className="text-gray-400 hover:text-gray-600 transition"
                  aria-label="Back"
                >
                  <XMarkIcon className="w-4 h-4" />
                </button>
              </div>

              <div className="p-4 space-y-3">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">
                    Building
                  </label>
                  <select
                    value={exportBuildingId}
                    onChange={(e) => setExportBuildingId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm bg-white"
                  >
                    <option value="">
                      All Buildings
                      {exportCountsLoading
                        ? ""
                        : exportBuildingCounts[""] !== undefined
                          ? ` (${exportBuildingCounts[""]})`
                          : ""}
                    </option>
                    {buildings.map((building) => {
                      const count = exportBuildingCounts[building._id];
                      return (
                        <option key={building._id} value={building._id}>
                          {building.buildingName}
                          {exportCountsLoading
                            ? ""
                            : count !== undefined
                              ? ` (${count})`
                              : ""}
                        </option>
                      );
                    })}
                  </select>
                  <p className="text-[11px] text-gray-500 mt-1">
                    Table filters (status / search / sort) still apply.
                  </p>
                </div>

                <label className="flex items-start gap-2 px-3 py-2 bg-amber-50 border border-amber-200 rounded-lg cursor-pointer hover:bg-amber-100 transition">
                  <input
                    type="checkbox"
                    checked={includeDisconnectedInExport}
                    onChange={(e) =>
                      setIncludeDisconnectedInExport(e.target.checked)
                    }
                    className="w-4 h-4 mt-0.5 text-amber-600 rounded focus:ring-amber-500"
                  />
                  <div className="text-xs">
                    <div className="font-semibold text-amber-900">
                      Include disconnected records
                    </div>
                    <div className="text-amber-700">
                      Disconnected customers are kept in a separate bucket.
                      Leave unchecked to export only active & pending.
                    </div>
                  </div>
                </label>

                <div className="bg-gray-50 border border-gray-200 rounded-lg p-2.5">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[10px] font-semibold text-gray-500 uppercase tracking-wide">
                      Records per building
                    </span>
                    {exportCountsLoading && (
                      <ArrowPathIcon className="w-3 h-3 text-blue-600 animate-spin" />
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                    <button
                      onClick={() => setExportBuildingId("")}
                      className={`text-left px-2 py-1.5 rounded-md text-xs transition flex items-center justify-between ${
                        exportBuildingId === ""
                          ? "bg-blue-600 text-white font-semibold"
                          : "bg-white border border-gray-200 text-gray-700 hover:bg-blue-50"
                      }`}
                    >
                      <span className="truncate">All Buildings</span>
                      <span className="ml-1 font-mono">
                        {exportCountsLoading
                          ? "…"
                          : (exportBuildingCounts[""] ?? 0)}
                      </span>
                    </button>
                    {buildings.map((building) => {
                      const count = exportBuildingCounts[building._id];
                      const active = exportBuildingId === building._id;
                      return (
                        <button
                          key={building._id}
                          onClick={() => setExportBuildingId(building._id)}
                          className={`text-left px-2 py-1.5 rounded-md text-xs transition flex items-center justify-between ${
                            active
                              ? "bg-blue-600 text-white font-semibold"
                              : "bg-white border border-gray-200 text-gray-700 hover:bg-blue-50"
                          }`}
                          title={building.buildingName}
                        >
                          <span className="truncate">
                            {building.buildingName}
                          </span>
                          <span className="ml-1 font-mono">
                            {exportCountsLoading ? "…" : (count ?? 0)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center justify-between">
                  <div className="text-xs text-blue-800">
                    <div className="font-semibold">
                      {exportPreviewLoading
                        ? "Counting records…"
                        : `${exportPreviewCount} record${exportPreviewCount === 1 ? "" : "s"} will be exported`}
                    </div>
                    <div className="text-blue-700 mt-0.5">
                      {exportBuildingName}
                      {includeDisconnectedInExport
                        ? " · including disconnected"
                        : " · active/pending only"}
                    </div>
                  </div>
                  {exportPreviewLoading ? (
                    <ArrowPathIcon className="w-4 h-4 text-blue-600 animate-spin" />
                  ) : (
                    <CheckCircleIcon className="w-5 h-5 text-blue-600" />
                  )}
                </div>
              </div>

              <div className="px-4 py-3 border-t border-gray-100 flex justify-end gap-2 bg-gray-50">
                <button
                  onClick={() => setExportMode(null)}
                  className="px-3 py-2 text-sm text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 transition"
                >
                  Cancel
                </button>
                <button
                  onClick={exportMode === "pdf" ? runExportPDF : runExportExcel}
                  disabled={
                    isExporting ||
                    exportPreviewLoading ||
                    exportPreviewCount === 0
                  }
                  className={`px-4 py-2 text-sm font-medium text-white rounded-lg transition disabled:opacity-50 flex items-center gap-2 ${
                    exportMode === "pdf"
                      ? "bg-red-600 hover:bg-red-700"
                      : "bg-green-600 hover:bg-green-700"
                  }`}
                >
                  {isExporting ? (
                    <>
                      <ArrowPathIcon className="w-4 h-4 animate-spin" />
                      Exporting...
                    </>
                  ) : (
                    <>
                      {exportMode === "pdf" ? (
                        <DocumentArrowDownIcon className="w-4 h-4" />
                      ) : (
                        <TableCellsIcon className="w-4 h-4" />
                      )}
                      Export {exportMode === "pdf" ? "PDF" : "Excel"}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
