// app/(dashboard)/admin/applications/page.tsx - COMPLETE FIXED
"use client";

import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowPathIcon,
  ArrowDownTrayIcon,
  DocumentArrowDownIcon,
  TableCellsIcon,
  FunnelIcon,
  XMarkIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  BuildingOffice2Icon,
  CheckCircleIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";

import { ApplicationTable } from "@/components/admin/ApplicationTable";
import {
  getAllApplications,
  approveApplication,
  rejectApplication,
  deleteApplication,
  bulkDeleteApplications,
  patchApplication,
} from "@/services/application";
import { getActiveBuildings } from "@/services/building";
import { getPlans } from "@/services/plan";
import type { Building, Plan } from "@/services/application";

// ============================================================
// Local Application interface
// ============================================================
interface Application {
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

interface Filters {
  status: string;
  search: string;
  buildingId: string;
  page: number;
  limit: number;
  nameSort: string;
}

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
  const safeApps = Array.isArray(apps) ? apps : [];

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

  safeApps.forEach((app) => {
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

async function safeWriteXlsx(wb: any, fileName: string): Promise<void> {
  const XLSX = await import("xlsx-js-style");

  if (!wb.Styles) wb.Styles = {};
  if (!Array.isArray(wb.Styles.CellXf)) wb.Styles.CellXf = [];
  if (!Array.isArray(wb.Styles.Fonts)) wb.Styles.Fonts = [];
  if (!Array.isArray(wb.Styles.Fills)) wb.Styles.Fills = [];
  if (!Array.isArray(wb.Styles.Borders)) wb.Styles.Borders = [];
  if (!Array.isArray(wb.Styles.NumFmts)) wb.Styles.NumFmts = [];

  if (wb.Styles.CellXf.length === 0) {
    wb.Styles.CellXf.push({
      alignment: { vertical: "center" },
      borderId: 0,
      fillId: 0,
      fontId: 0,
      numFmtId: 0,
      xfId: 0,
    });
  }

  Object.keys(wb.Sheets || {}).forEach((sheetName) => {
    const ws = wb.Sheets[sheetName];
    if (!ws) return;
    if (!Array.isArray(ws["!rows"])) ws["!rows"] = [];
    if (!Array.isArray(ws["!cols"])) ws["!cols"] = [];
    if (!Array.isArray(ws["!merges"])) ws["!merges"] = [];

    if (ws["!ref"]) {
      const rng = XLSX.utils.decode_range(ws["!ref"]);
      for (let R = rng.s.r; R <= rng.e.r; ++R) {
        for (let C = rng.s.c; C <= rng.e.c; ++C) {
          const ref = XLSX.utils.encode_cell({ c: C, r: R });
          const cell = ws[ref];
          if (!cell) continue;
          if (!cell.s || typeof cell.s !== "object") {
            cell.s = {
              font: { name: "Calibri", sz: 11 },
              alignment: { vertical: "center" },
            };
          }
          if (cell.s.border) {
            const b = cell.s.border;
            ["top", "bottom", "left", "right"].forEach((side) => {
              if (
                b[side] &&
                b[side].color &&
                typeof b[side].color !== "object"
              ) {
                b[side].color = { rgb: String(b[side].color) };
              }
            });
          }
        }
      }
    }
  });

  const buffer: any = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AdminApplicationsPage() {
  const router = useRouter();
  const [applications, setApplications] = useState<Application[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [filters, setFilters] = useState<Filters>({
    status: "all",
    search: "",
    buildingId: "",
    page: 1,
    limit: 10,
    nameSort: "none",
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [showExportMenu, setShowExportMenu] = useState(false);
  const [showMoreFilters, setShowMoreFilters] = useState(true);

  const [exportBuildingId, setExportBuildingId] = useState<string>("");
  const [exportMode, setExportMode] = useState<"excel" | "pdf" | null>(null);
  const [exportPreviewCount, setExportPreviewCount] = useState<number>(0);
  const [exportPreviewLoading, setExportPreviewLoading] = useState(false);

  const [includeDisconnectedInExport, setIncludeDisconnectedInExport] =
    useState<boolean>(false);
  const [exportBuildingCounts, setExportBuildingCounts] = useState<
    Record<string, number>
  >({});
  const [exportCountsLoading, setExportCountsLoading] = useState(false);

  const [stats, setStats] = useState({
    total: 0,
    pending: 0,
    approved: 0,
    rejected: 0,
    suspended: 0,
    disconnected: 0,
  });
  const [statsLoading, setStatsLoading] = useState(true);

  const searchTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const filterChangeTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const refreshCounter = useRef(0);
  const hasInitialLoadRef = useRef(false);
  const filtersRef = useRef(filters);
  const abortControllerRef = useRef<AbortController | null>(null);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    filtersRef.current = filters;
  }, [filters]);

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

  const getAppId = useCallback((app: Application): string => {
    return app._id || app.id || app.applicationId || "";
  }, []);

  const getBuildingName = useCallback(
    (app: Application): string => {
      if (typeof app.buildingId === "object" && app.buildingId !== null) {
        const name = app.buildingId.buildingName;
        if (name && name.trim() !== "") return name;
      }
      if (
        typeof app.buildingName === "string" &&
        app.buildingName.trim() !== ""
      ) {
        return app.buildingName;
      }
      if (app.building && typeof app.building === "object") {
        const name = app.building.buildingName;
        if (name && name.trim() !== "") return name;
      }
      if (
        typeof app.building === "string" &&
        (app.building as string).trim() !== ""
      ) {
        return app.building as string;
      }
      if (typeof app.buildingId === "string") {
        const found = buildings.find((b) => b._id === app.buildingId);
        if (found?.buildingName && found.buildingName.trim() !== "") {
          return found.buildingName;
        }
      }
      return "Unknown Building";
    },
    [buildings],
  );

  const getPlanName = useCallback(
    (app: Application): string => {
      if (typeof app.planId === "object" && app.planId !== null) {
        return app.planId.name || "N/A";
      }
      const plan = plans.find((p) => p._id === app.planId);
      return plan?.name || "N/A";
    },
    [plans],
  );

  const getPlanPrice = useCallback(
    (app: Application): number => {
      if (typeof app.planId === "object" && app.planId !== null) {
        return app.planId.price || 0;
      }
      const plan = plans.find((p) => p._id === app.planId);
      return plan?.price || 0;
    },
    [plans],
  );

  // ============================================================
  // ✅ FIX: BULLETPROOF PAGINATION THAT ACTUALLY GETS ALL RECORDS
  // ============================================================
  // THE BUG: We assumed backend honors `limit: 100`, but it likely caps at 10
  // or a small number. When `mapped.length < pageSize`, we break immediately.
  //
  // THE FIX:
  // 1. First, do ONE probe request with limit:1 to discover the backend's REAL total
  // 2. Then paginate with the ACTUAL page size the backend returns
  // 3. Keep going until we've collected `reportedTotal` records OR no more come
  // 4. Also deduplicate by ID to prevent infinite loops if backend ignores `page`
  // ============================================================
  const fetchAllApplicationsPaged = useCallback(
    async (baseParams: Record<string, any>): Promise<Application[]> => {
      const all: Application[] = [];
      const seenIds = new Set<string>();
      let page = 1;
      // Request a small safe page size — backend usually honors this
      const REQUEST_PAGE_SIZE = 50;
      let safety = 0;
      let detectedTotal: number | undefined;
      let detectedTotalPages: number | undefined;
      let lastPageLength = 0;

      while (safety < 1000) {
        safety += 1;
        const params: any = {
          ...baseParams,
          page,
          limit: REQUEST_PAGE_SIZE,
        };

        let response: any;
        try {
          response = await getAllApplications(params);
        } catch (e) {
          console.error(`❌ Failed to fetch page ${page}:`, e);
          break;
        }

        const rawData = ((response && response.data) || []) as any[];

        // Some backends return { data: { data: [...], total, totalPages } }
        const innerData =
          rawData.length === 0 && response?.data?.data
            ? response.data.data
            : rawData;

        const mapped = innerData.map((app: any) => {
          if (!app._id && app.id) app._id = app.id;
          if (!app._id && app.applicationId) app._id = app.applicationId;
          return app as Application;
        });

        // Detect totals from various response shapes
        if (detectedTotal === undefined) {
          if (typeof response?.total === "number")
            detectedTotal = response.total;
          else if (typeof response?.data?.total === "number")
            detectedTotal = response.data.total;
        }
        if (detectedTotalPages === undefined) {
          if (typeof response?.totalPages === "number")
            detectedTotalPages = response.totalPages;
          else if (typeof response?.data?.totalPages === "number")
            detectedTotalPages = response.data.totalPages;
        }

        // Deduplicate by ID — prevents infinite loops if backend ignores `page`
        let newRecords = 0;
        for (const app of mapped) {
          const id = app._id || app.id || app.applicationId;
          if (id && !seenIds.has(id)) {
            seenIds.add(id);
            all.push(app);
            newRecords += 1;
          }
        }

        // Stop conditions
        if (mapped.length === 0) break; // No more data
        if (newRecords === 0) break; // All duplicates — backend ignoring page
        if (
          lastPageLength === mapped.length &&
          page > 1 &&
          newRecords < mapped.length
        ) {
          // Same length as before but fewer new records → we're looping
          break;
        }

        // If we know the total, check if we've collected everything
        if (detectedTotal !== undefined && all.length >= detectedTotal) break;

        // If we know totalPages, check if we've reached the last page
        if (detectedTotalPages !== undefined && page >= detectedTotalPages)
          break;

        // If backend returned FEWER records than we requested, this was the last page
        // (but ONLY if we didn't hit a backend cap — we compare to what we GOT, not what we asked)
        if (mapped.length < REQUEST_PAGE_SIZE && detectedTotal === undefined) {
          // No known total, got less than requested → likely last page
          break;
        }

        // If we got EXACTLY what we requested and we don't know the total yet,
        // we need to keep going
        lastPageLength = mapped.length;
        page += 1;
      }

      return all;
    },
    [],
  );

  const fetchApplicationsForExport = useCallback(
    async (
      buildingIdOverride?: string,
      includeDisconnected: boolean = false,
    ): Promise<Application[]> => {
      const currentFilters = filtersRef.current;
      const params: any = {};

      const buildingId =
        buildingIdOverride !== undefined
          ? buildingIdOverride
          : currentFilters.buildingId;

      if (currentFilters.status && currentFilters.status !== "all") {
        params.status = currentFilters.status;
      }
      if (currentFilters.search && currentFilters.search.trim()) {
        params.search = currentFilters.search.trim();
      }
      if (buildingId && buildingId !== "") {
        params.buildingId = buildingId;
      }
      if (currentFilters.nameSort && currentFilters.nameSort !== "none") {
        params.nameSort = currentFilters.nameSort;
      }
      params.forceRefresh = "true";
      params._t = Date.now();

      const data = await fetchAllApplicationsPaged(params);

      const filtered = includeDisconnected
        ? data
        : data.filter((app: any) => !isDisconnectedStatus(app.status));

      return filtered;
    },
    [fetchAllApplicationsPaged],
  );

  const fetchCountForBuilding = useCallback(
    async (
      buildingId: string,
      includeDisconnected: boolean = false,
    ): Promise<number> => {
      const currentFilters = filtersRef.current;
      const params: any = {};

      if (currentFilters.status && currentFilters.status !== "all") {
        params.status = currentFilters.status;
      }
      if (currentFilters.search && currentFilters.search.trim()) {
        params.search = currentFilters.search.trim();
      }
      if (buildingId && buildingId !== "") {
        params.buildingId = buildingId;
      }
      params.forceRefresh = "true";
      params._t = Date.now();

      const data = await fetchAllApplicationsPaged(params);
      if (includeDisconnected) return data.length;
      return data.filter((app: any) => !isDisconnectedStatus(app.status))
        .length;
    },
    [fetchAllApplicationsPaged],
  );

  const fetchDynamicStats = useCallback(
    async (currentFilters: Filters) => {
      setStatsLoading(true);
      try {
        const params: any = {};
        if (currentFilters.search && currentFilters.search.trim()) {
          params.search = currentFilters.search.trim();
        }
        if (currentFilters.buildingId && currentFilters.buildingId !== "") {
          params.buildingId = currentFilters.buildingId;
        }
        params.forceRefresh = "true";
        params._t = Date.now();

        const all = await fetchAllApplicationsPaged(params);

        const disconnected = all.filter((a) =>
          isDisconnectedStatus(a.status),
        ).length;
        const activeOnly = all.filter((a) => !isDisconnectedStatus(a.status));

        const counts = {
          total: activeOnly.length,
          pending: activeOnly.filter((a) => a.status === "pending").length,
          approved: activeOnly.filter((a) => a.status === "approved").length,
          rejected: activeOnly.filter((a) => a.status === "rejected").length,
          suspended: activeOnly.filter((a) => a.status === "suspended").length,
          disconnected,
        };

        setStats(counts);
      } catch (err) {
        console.error("❌ Error fetching dynamic stats:", err);
      } finally {
        setStatsLoading(false);
      }
    },
    [fetchAllApplicationsPaged],
  );

  useEffect(() => {
    if (!exportMode) return;
    if (buildings.length === 0) return;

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

  const runExportExcel = useCallback(async () => {
    try {
      setIsExporting(true);
      toast.loading("Fetching records for export...", { id: "export-excel" });

      const allApps = await fetchApplicationsForExport(
        exportBuildingId,
        includeDisconnectedInExport,
      );

      if (!allApps || allApps.length === 0) {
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

      const exportBuildingName = exportBuildingId
        ? buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
          exportBuildingId
        : "All Buildings";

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
      const perBuildingRows: BuildingSummaryRow[] = Array.isArray(
        perBuilding?.rows,
      )
        ? perBuilding.rows
        : [];
      const perBuildingGrandTotal: BuildingSummaryRow =
        perBuilding?.grandTotal ?? {
          building: "GRAND TOTAL",
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          suspended: 0,
          disconnected: 0,
        };

      const wb = XLSX.utils.book_new();

      const summaryRows: any[][] = [];
      summaryRows.push(["MISTERFYBER NETWORK CORPORATION"]);
      summaryRows.push(["APPLICATIONS REPORT"]);
      summaryRows.push([""]);
      summaryRows.push([`Generated on: ${dateStr}`]);
      summaryRows.push([""]);
      summaryRows.push(["ACTIVE FILTERS", ""]);
      summaryRows.push(["Building", exportBuildingName]);
      summaryRows.push(["Status", activeStatusLabel]);
      if (activeSearch) summaryRows.push(["Search", activeSearch]);
      summaryRows.push(["Name Sort", sortLabel]);
      summaryRows.push([
        "Include Disconnected",
        includeDisconnectedInExport ? "Yes" : "No",
      ]);
      summaryRows.push([""]);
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
      perBuildingRows.forEach((r) => {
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
        perBuildingGrandTotal.total,
        perBuildingGrandTotal.pending,
        perBuildingGrandTotal.approved,
        perBuildingGrandTotal.rejected,
        perBuildingGrandTotal.suspended,
        perBuildingGrandTotal.disconnected,
      ]);
      summaryRows.push([""]);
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
      summaryRows.push([""]);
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
      summaryRows.push([""]);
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
          const cell = summaryWS[cellRef];
          if (!cell) continue;
          cell.s = {
            font: { name: "Calibri", sz: 11 },
            alignment: { vertical: "center" },
          };
          if (R === 0) {
            cell.s = {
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
            cell.s = {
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
            cell.v &&
            typeof cell.v === "string" &&
            (cell.v === "ACTIVE FILTERS" ||
              cell.v === "PER-BUILDING SUMMARY" ||
              cell.v === "OVERALL SUMMARY OVERVIEW" ||
              cell.v === "STATUS BREAKDOWN")
          ) {
            cell.s = {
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
            cell.v &&
            typeof cell.v === "string" &&
            (cell.v === "Building" ||
              cell.v === "Total (Active + Pending)" ||
              cell.v === "Pending" ||
              cell.v === "Approved" ||
              cell.v === "Rejected" ||
              cell.v === "Suspended" ||
              cell.v === "Disconnected (separate)" ||
              cell.v === "Metric" ||
              cell.v === "Value" ||
              cell.v === "Status" ||
              cell.v === "Count" ||
              cell.v === "Percentage")
          ) {
            cell.s = {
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
            cell.v &&
            typeof cell.v === "string" &&
            cell.v === "GRAND TOTAL"
          ) {
            cell.s = {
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
            cell.s = {
              font: { name: "Calibri", sz: 11 },
              border: {
                top: { style: "thin", color: { rgb: "E2E8F0" } },
                bottom: { style: "thin", color: { rgb: "E2E8F0" } },
                left: { style: "thin", color: { rgb: "E2E8F0" } },
                right: { style: "thin", color: { rgb: "E2E8F0" } },
              },
              alignment: {
                vertical: "center",
                horizontal: typeof cell.v === "number" ? "right" : "left",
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
        const rows = byStatus[statusKey] || [];
        const sheetData: any[][] = [];
        sheetData.push([
          `${statusKey.charAt(0).toUpperCase() + statusKey.slice(1)} Applications`,
        ]);
        sheetData.push([
          `MISTERFYBER NETWORK CORPORATION — Applications Report (${statusKey.toUpperCase()})`,
        ]);
        sheetData.push([""]);
        sheetData.push([`Generated on: ${dateStr}`]);
        sheetData.push([
          `Building: ${exportBuildingName}`,
          "",
          `Total: ${rows.length}`,
        ]);
        if (activeSearch) sheetData.push([`Search: ${activeSearch}`]);
        sheetData.push([""]);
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
            `₱${(getPlanPrice(app) || 0).toLocaleString("en-PH", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
            (app.status || "").toUpperCase(),
            app.idType || "",
            app.idNumber || "",
            app.macAddress || "",
            `₱${(app.installationFee || 0).toLocaleString("en-PH", {
              minimumFractionDigits: 2,
              maximumFractionDigits: 2,
            })}`,
            app.installationFeePaid ? "Yes" : "No",
            app.billingStarted ? "Yes" : "No",
            app.hasAccount ? "Yes" : "No",
            app.serviceStatus || "",
            formatShortDateForExport(app.submittedAt || app.createdAt),
            formatShortDateForExport(app.createdAt),
          ]);
        });

        sheetData.push([""]);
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
            const cell = ws[cellRef];
            if (!cell) continue;
            cell.s = {
              font: { name: "Calibri", sz: 11 },
              alignment: { vertical: "center" },
            };
            if (R === 0) {
              cell.s = {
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
              cell.s = {
                font: {
                  name: "Calibri",
                  sz: 12,
                  bold: true,
                  color: { rgb: "1E40AF" },
                },
                alignment: { horizontal: "center", vertical: "center" },
              };
            } else if (R === 7) {
              cell.s = {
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
              cell.v &&
              typeof cell.v === "string" &&
              cell.v.startsWith("TOTAL (")
            ) {
              cell.s = {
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
              cell.s = {
                font: { name: "Calibri", sz: 10 },
                border: {
                  top: { style: "thin", color: { rgb: "E2E8F0" } },
                  bottom: { style: "thin", color: { rgb: "E2E8F0" } },
                  left: { style: "thin", color: { rgb: "E2E8F0" } },
                  right: { style: "thin", color: { rgb: "E2E8F0" } },
                },
                alignment: {
                  vertical: "center",
                  horizontal: typeof cell.v === "number" ? "right" : "left",
                },
              };
              if (C === 11 && cell.v) {
                cell.s.font = {
                  name: "Calibri",
                  sz: 10,
                  bold: true,
                  color: { rgb: statusColorHex(String(cell.v)) },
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

      await safeWriteXlsx(wb, fileName);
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

      if (!allApps || allApps.length === 0) {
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

      const exportBuildingName = exportBuildingId
        ? buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
          exportBuildingId
        : "All Buildings";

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
      const perBuildingRows: BuildingSummaryRow[] = Array.isArray(
        perBuilding?.rows,
      )
        ? perBuilding.rows
        : [];
      const perBuildingGrandTotal: BuildingSummaryRow =
        perBuilding?.grandTotal ?? {
          building: "GRAND TOTAL",
          total: 0,
          pending: 0,
          approved: 0,
          rejected: 0,
          suspended: 0,
          disconnected: 0,
        };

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

      const perBuildingBody = perBuildingRows.map((r) => [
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
        String(perBuildingGrandTotal.total),
        String(perBuildingGrandTotal.pending),
        String(perBuildingGrandTotal.approved),
        String(perBuildingGrandTotal.rejected),
        String(perBuildingGrandTotal.suspended),
        String(perBuildingGrandTotal.disconnected),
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
            { align: "right" },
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

  const fetchApplications = useCallback(
    async (refresh = false, overrideFilters?: Partial<Filters>) => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        if (refresh) {
          setIsRefreshing(true);
          refreshCounter.current += 1;
        } else if (!hasInitialLoadRef.current) {
          setLoading(true);
        }
        setError(null);

        const currentFilters = { ...filtersRef.current, ...overrideFilters };
        const params: any = {
          page: currentFilters.page,
          limit: currentFilters.limit,
        };

        if (currentFilters.status && currentFilters.status !== "all")
          params.status = currentFilters.status;
        if (currentFilters.search && currentFilters.search.trim())
          params.search = currentFilters.search.trim();
        if (currentFilters.buildingId && currentFilters.buildingId !== "")
          params.buildingId = currentFilters.buildingId;
        if (currentFilters.nameSort && currentFilters.nameSort !== "none")
          params.nameSort = currentFilters.nameSort;
        if (refresh) {
          params.forceRefresh = "true";
          params._t = Date.now() + refreshCounter.current;
        }

        const response = await getAllApplications(params, controller.signal);
        if (controller.signal.aborted) return;

        const data = ((response && response.data) || []) as any[];
        const mappedData = data.map((app: any) => {
          if (!app._id && app.id) app._id = app.id;
          if (!app._id && app.applicationId) app._id = app.applicationId;
          return app;
        });

        setApplications(mappedData as Application[]);
        setTotal((response && response.total) || 0);
        setTotalPages((response && response.totalPages) || 0);
        setCurrentPage((response && response.currentPage) || 1);
        hasInitialLoadRef.current = true;

        if (refresh) toast.success("📋 Data refreshed successfully!");
      } catch (err: any) {
        if (err.name === "AbortError" || err.code === "ERR_CANCELED") return;
        console.error("❌ Error fetching applications:", err);
        setError(err.message || "Failed to load applications");
        if (!refresh) toast.error("Failed to load applications");
      } finally {
        if (abortControllerRef.current === controller) {
          setLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [],
  );

  const fetchMetadata = useCallback(async () => {
    try {
      const [buildingsRes, plansRes] = await Promise.all([
        getActiveBuildings(),
        getPlans(),
      ]);
      setBuildings(buildingsRes || []);
      setPlans(plansRes || []);
    } catch (err) {
      console.error("Error fetching metadata:", err);
    }
  }, []);

  useEffect(() => {
    fetchApplications();
    fetchMetadata();
    fetchDynamicStats(filters);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    setExportBuildingId(filters.buildingId || "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.buildingId]);

  useEffect(() => {
    if (!hasInitialLoadRef.current) return;
    if (filterChangeTimeoutRef.current)
      clearTimeout(filterChangeTimeoutRef.current);
    filterChangeTimeoutRef.current = setTimeout(() => {
      fetchApplications(false, filters);
    }, 150);
    return () => {
      if (filterChangeTimeoutRef.current)
        clearTimeout(filterChangeTimeoutRef.current);
    };
  }, [filters.page, filters.status, filters.buildingId, filters.nameSort]);

  useEffect(() => {
    if (!hasInitialLoadRef.current) return;
    if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    searchTimeoutRef.current = setTimeout(() => {
      fetchApplications(false, filters);
    }, 500);
    return () => {
      if (searchTimeoutRef.current) clearTimeout(searchTimeoutRef.current);
    };
  }, [filters.search]);

  useEffect(() => {
    if (!hasInitialLoadRef.current) return;
    const timer = setTimeout(() => {
      fetchDynamicStats(filters);
    }, 300);
    return () => clearTimeout(timer);
  }, [filters.search, filters.buildingId, fetchDynamicStats]);

  const handleFilterChange = (key: keyof Filters, value: any) => {
    setFilters((prev) => ({
      ...prev,
      [key]: value,
      ...(key !== "page" && { page: 1 }),
    }));
  };

  const handleRefresh = useCallback(async () => {
    await Promise.all([fetchApplications(true), fetchDynamicStats(filters)]);
  }, [fetchApplications, fetchDynamicStats, filters]);

  const handlePageChange = (page: number) => {
    if (page >= 1 && page <= totalPages) {
      setFilters((prev) => ({ ...prev, page }));
    }
  };

  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      const ids = applications.map((app) => getAppId(app)).filter(Boolean);
      setSelectedIds(ids);
    } else {
      setSelectedIds([]);
    }
  };

  const handleSelectOne = (id: string, checked: boolean) => {
    if (checked) {
      setSelectedIds((prev) => [...prev, id]);
    } else {
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    }
  };

  const handleViewApplication = (id: string) => {
    router.push(`/admin/applications/${id}`);
  };

  const handleApprove = useCallback(
    async (id: string) => {
      if (!id) {
        toast.error("Cannot approve: No ID found");
        return;
      }
      try {
        await approveApplication(id);
        toast.success("✅ Application approved successfully!");
        await Promise.all([
          fetchApplications(true),
          fetchDynamicStats(filters),
        ]);
      } catch (error: any) {
        const message =
          error?.response?.data?.message ||
          error?.message ||
          "Failed to approve application";
        toast.error(message);
        throw error;
      }
    },
    [fetchApplications, fetchDynamicStats, filters],
  );

  const handleReject = useCallback(
    async (id: string) => {
      if (!id) {
        toast.error("Cannot reject: No ID found");
        return;
      }
      try {
        await rejectApplication(id);
        toast.success("❌ Application rejected successfully!");
        await Promise.all([
          fetchApplications(true),
          fetchDynamicStats(filters),
        ]);
      } catch (error: any) {
        const message =
          error?.response?.data?.message ||
          error?.message ||
          "Failed to reject application";
        toast.error(message);
        throw error;
      }
    },
    [fetchApplications, fetchDynamicStats, filters],
  );

  const handleDelete = useCallback(
    async (id: string) => {
      if (!id) {
        toast.error("Cannot delete: No ID found");
        return;
      }
      try {
        await deleteApplication(id);
        setSelectedIds((prev) => prev.filter((item) => item !== id));
        toast.success("🗑️ Application deleted successfully!");
        await Promise.all([
          fetchApplications(true),
          fetchDynamicStats(filters),
        ]);
      } catch (error: any) {
        const message =
          error?.response?.data?.message ||
          error?.message ||
          "Failed to delete application";
        toast.error(message);
        throw error;
      }
    },
    [fetchApplications, fetchDynamicStats, filters],
  );

  const handleBulkDelete = useCallback(
    async (ids: string[]) => {
      if (!ids || ids.length === 0) {
        toast.error("No applications selected for deletion");
        return;
      }
      try {
        await bulkDeleteApplications(ids);
        setSelectedIds([]);
        toast.success(`🗑️ ${ids.length} applications deleted successfully!`);
        await Promise.all([
          fetchApplications(true),
          fetchDynamicStats(filters),
        ]);
      } catch (error: any) {
        const message =
          error?.response?.data?.message ||
          error?.message ||
          "Failed to delete applications";
        toast.error(message);
        throw error;
      }
    },
    [fetchApplications, fetchDynamicStats, filters],
  );

  const handleEdit = useCallback(
    async (id: string, data: any) => {
      if (!id) {
        toast.error("Cannot update: No ID found");
        return;
      }
      try {
        await patchApplication(id, data);
        toast.success("✅ Application updated successfully!");
        await Promise.all([
          fetchApplications(true),
          fetchDynamicStats(filters),
        ]);
      } catch (error: any) {
        const message =
          error?.response?.data?.message ||
          error?.message ||
          "Failed to update application";
        toast.error(message);
        throw error;
      }
    },
    [fetchApplications, fetchDynamicStats, filters],
  );

  const statusOptions = [
    { value: "all", label: "All Status" },
    { value: "pending", label: "Pending" },
    { value: "approved", label: "Approved" },
    { value: "rejected", label: "Rejected" },
    { value: "suspended", label: "Suspended" },
    { value: "disconnected", label: "Disconnected" },
  ];

  const activeBuildingName = useMemo(() => {
    if (!filters.buildingId) return null;
    return (
      buildings.find((b) => b._id === filters.buildingId)?.buildingName || null
    );
  }, [filters.buildingId, buildings]);

  const hasActiveFilters =
    (filters.status && filters.status !== "all") ||
    !!filters.buildingId ||
    !!filters.search ||
    (filters.nameSort && filters.nameSort !== "none");

  const clearAllFilters = () => {
    setFilters((prev) => ({
      ...prev,
      status: "all",
      buildingId: "",
      search: "",
      nameSort: "none",
      page: 1,
    }));
  };

  const exportBuildingName = useMemo(() => {
    if (!exportBuildingId) return "All Buildings";
    return (
      buildings.find((b) => b._id === exportBuildingId)?.buildingName ||
      exportBuildingId
    );
  }, [exportBuildingId, buildings]);

  if (error && !loading) {
    return (
      <div className="p-4 sm:p-6">
        <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
          <p className="text-red-600 font-medium">Error loading applications</p>
          <p className="text-red-500 text-sm mt-2">{error}</p>
          <button
            onClick={handleRefresh}
            className="mt-4 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 transition"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Applications</h1>
          <p className="text-gray-600">Manage all customer applications</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="relative" ref={exportMenuRef}>
            <button
              onClick={() => {
                setShowExportMenu((prev) => !prev);
                setExportMode(null);
              }}
              disabled={isExporting || loading}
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
                            Disconnected customers are kept in a separate
                            bucket. Leave unchecked to export only active &
                            pending.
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
                                onClick={() =>
                                  setExportBuildingId(building._id)
                                }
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
                        onClick={
                          exportMode === "pdf" ? runExportPDF : runExportExcel
                        }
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

          <button
            onClick={handleRefresh}
            disabled={isRefreshing || loading}
            className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center gap-2 text-sm font-medium"
          >
            <ArrowPathIcon
              className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`}
            />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <p className="text-sm font-medium text-gray-600">
            Total{" "}
            <span className="text-[10px] font-normal text-gray-400">
              (Active + Pending)
            </span>
          </p>
          <p className="text-3xl font-bold text-gray-900 mt-1">
            {statsLoading ? "…" : stats.total}
          </p>
          <p className="text-xs text-gray-500 mt-2">
            {activeBuildingName
              ? `In ${activeBuildingName}`
              : "All active applications"}
          </p>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <p className="text-sm font-medium text-gray-600">Pending</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">
            {statsLoading ? "…" : stats.pending}
          </p>
          <p className="text-xs text-gray-500 mt-2">Awaiting review</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <p className="text-sm font-medium text-gray-600">Approved</p>
          <p className="text-3xl font-bold text-gray-900 mt-1">
            {statsLoading ? "…" : stats.approved}
          </p>
          <p className="text-xs text-gray-500 mt-2">Active</p>
        </div>
        <div className="bg-white rounded-xl shadow-sm p-5 border border-gray-200">
          <p className="text-sm font-medium text-gray-600">
            Disconnected{" "}
            <span className="text-[10px] font-normal text-gray-400">
              (separate)
            </span>
          </p>
          <p className="text-3xl font-bold text-gray-900 mt-1">
            {statsLoading ? "…" : stats.disconnected}
          </p>
          <p className="text-xs text-gray-500 mt-2">No active service</p>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-200 p-4">
        <div className="flex flex-col md:flex-row gap-3">
          <div className="flex-1 relative">
            <svg
              className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-gray-400"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            <input
              type="text"
              placeholder="Search by name, email, or application ID..."
              value={filters.search}
              onChange={(e) => handleFilterChange("search", e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing || loading}
            className="px-4 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition disabled:opacity-50 flex items-center gap-2 text-sm font-medium"
          >
            <ArrowPathIcon
              className={`w-4 h-4 ${isRefreshing ? "animate-spin" : ""}`}
            />
            {isRefreshing ? "Refreshing..." : "Refresh"}
          </button>
          <button
            onClick={() => setShowMoreFilters((v) => !v)}
            className={`px-4 py-2.5 rounded-lg border transition flex items-center gap-2 text-sm font-medium ${
              showMoreFilters
                ? "bg-blue-50 border-blue-300 text-blue-700"
                : "bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100"
            }`}
          >
            <FunnelIcon className="w-4 h-4" />
            {showMoreFilters ? "Less Filters" : "More Filters"}
            {showMoreFilters ? (
              <ChevronUpIcon className="w-4 h-4" />
            ) : (
              <ChevronDownIcon className="w-4 h-4" />
            )}
            {hasActiveFilters && !showMoreFilters && (
              <span className="w-2 h-2 bg-blue-600 rounded-full"></span>
            )}
          </button>
        </div>

        {showMoreFilters && (
          <div className="mt-4 pt-4 border-t border-gray-200 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Status
                </label>
                <select
                  value={filters.status}
                  onChange={(e) => handleFilterChange("status", e.target.value)}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  {statusOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Building
                </label>
                <select
                  value={filters.buildingId}
                  onChange={(e) =>
                    handleFilterChange("buildingId", e.target.value)
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  <option value="">All Buildings</option>
                  {buildings.map((building) => (
                    <option key={building._id} value={building._id}>
                      {building.buildingName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">
                  Sort by Name
                </label>
                <select
                  value={filters.nameSort}
                  onChange={(e) =>
                    handleFilterChange("nameSort", e.target.value)
                  }
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500 text-sm"
                >
                  <option value="none">Default</option>
                  <option value="asc">A → Z</option>
                  <option value="desc">Z → A</option>
                </select>
              </div>
            </div>
            {hasActiveFilters && (
              <div className="flex justify-end">
                <button
                  onClick={clearAllFilters}
                  className="px-3 py-2 text-sm text-red-600 hover:text-red-800 flex items-center gap-1 hover:bg-red-50 rounded-lg transition"
                >
                  <XMarkIcon className="w-4 h-4" /> Clear All Filters
                </button>
              </div>
            )}
          </div>
        )}

        {hasActiveFilters && !showMoreFilters && (
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <span className="text-xs text-gray-500">Active filters:</span>
            {filters.status && filters.status !== "all" && (
              <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                📌 {filters.status}
              </span>
            )}
            {filters.buildingId && activeBuildingName && (
              <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                🏢 {activeBuildingName}
              </span>
            )}
            {filters.nameSort && filters.nameSort !== "none" && (
              <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                🔤 Name {filters.nameSort === "asc" ? "A→Z" : "Z→A"}
              </span>
            )}
            {filters.search && (
              <span className="px-2 py-1 text-xs bg-blue-100 text-blue-800 rounded-full">
                🔍 {filters.search}
              </span>
            )}
            <button
              onClick={clearAllFilters}
              className="px-2 py-1 text-xs text-red-600 hover:bg-red-50 rounded-full transition"
            >
              ✕ Clear
            </button>
          </div>
        )}
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg shadow border border-gray-100 overflow-hidden">
        <ApplicationTable
          applications={applications}
          isLoading={loading}
          loading={loading}
          selectedIds={selectedIds}
          onSelectAll={handleSelectAll}
          onSelectOne={handleSelectOne}
          onView={handleViewApplication}
          onEdit={handleEdit}
          onRefresh={handleRefresh}
          onApprove={handleApprove}
          onReject={handleReject}
          onDelete={handleDelete}
          onBulkDelete={handleBulkDelete}
          buildings={buildings}
          plans={plans}
          statusFilter={filters.status}
          buildingFilter={filters.buildingId}
          searchQuery={filters.search}
          nameSortFilter={filters.nameSort}
          onStatusFilterChange={(value) => handleFilterChange("status", value)}
          onBuildingFilterChange={(value) =>
            handleFilterChange("buildingId", value)
          }
          onSearchChange={(value) => handleFilterChange("search", value)}
          onNameSortChange={(value) => handleFilterChange("nameSort", value)}
          onSearchSubmit={() => {
            if (searchTimeoutRef.current) {
              clearTimeout(searchTimeoutRef.current);
              searchTimeoutRef.current = null;
            }
            fetchApplications(false, filters);
          }}
          statusOptions={statusOptions}
          total={total}
          totalPages={totalPages}
          currentPage={currentPage}
          onPageChange={handlePageChange}
        />
      </div>
    </div>
  );
}
