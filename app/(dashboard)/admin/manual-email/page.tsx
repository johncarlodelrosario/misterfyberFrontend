// app/(dashboard)/admin/manual-email/page.tsx - COMPLETE FIXED VERSION

"use client";

import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import emailService, {
  Customer,
  EmailTemplate,
  EmailSentRecord,
  SenderType,
  UnpaidBill,
} from "@/services/emailService";
import { getActiveBuildings, Building } from "@/services/building";
import { getPlans, Plan } from "@/services/plan";
import RichTextEditor from "@/components/RichTextEditor";
import ScheduledEmailsTab from "@/components/ScheduledEmailsTab";
import toast from "react-hot-toast";

// ==================== SENDER OPTIONS ====================
const SENDER_OPTIONS: {
  value: SenderType;
  label: string;
  email: string;
  icon: string;
  color: string;
}[] = [
  {
    value: "collection",
    label: "Collection",
    email: "Location-specific",
    icon: "📍",
    color: "emerald",
  },
  {
    value: "admin",
    label: "Admin",
    email: "admin@misterfyber.com",
    icon: "👤",
    color: "blue",
  },
  {
    value: "workselpueblo",
    label: "Workselpueblo",
    email: "workselpueblo@fyberblizz.com",
    icon: "🏢",
    color: "indigo",
  },
  {
    value: "fbsilkresidence",
    label: "FB Silk Residence",
    email: "fbsilkresidence@gmail.com",
    icon: "🏠",
    color: "orange",
  },
];

const WILCONNECT_KEYWORDS = ["el pueblo", "vitalez", "newport"];

function getMonthOptions(): { value: string; label: string }[] {
  const options: { value: string; label: string }[] = [
    { value: "all", label: "All Months" },
  ];
  const now = new Date();
  const year = now.getFullYear();
  const monthNames = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];
  for (let y = year; y >= year - 1; y--) {
    for (let m = 11; m >= 0; m--) {
      if (y === year && m > now.getMonth()) continue;
      options.push({
        value: `${y}-${String(m + 1).padStart(2, "0")}`,
        label: `${monthNames[m]} ${y}`,
      });
    }
  }
  return options;
}

export default function ManualEmailPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<
    "single" | "bulk" | "templates" | "sent" | "scheduled"
  >("single");
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(
    null,
  );
  const [customerBills, setCustomerBills] = useState<any[]>([]);
  const [templates, setTemplates] = useState<EmailTemplate[]>([]);
  const [sentRecords, setSentRecords] = useState<EmailSentRecord[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [buildingFilter, setBuildingFilter] = useState<string>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [totalEmailsSent, setTotalEmailsSent] = useState<number>(0);

  // ==================== BUILDINGS & PLANS STATE ====================
  const [buildings, setBuildings] = useState<Building[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [buildingsLoading, setBuildingsLoading] = useState(false);
  const [plansLoading, setPlansLoading] = useState(false);

  // Email form state
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [richTextContent, setRichTextContent] = useState("");
  const [includeBilling, setIncludeBilling] = useState(false);
  const [selectedBillIds, setSelectedBillIds] = useState<string[]>([]);
  const [sendCopyToAdmin, setSendCopyToAdmin] = useState(false);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");

  // Bulk email state
  const [selectedCustomers, setSelectedCustomers] = useState<Customer[]>([]);
  const [bulkBillType, setBulkBillType] = useState<
    "unpaid" | "latest" | "installation" | "specific"
  >("unpaid");
  const [bulkMonthFilter, setBulkMonthFilter] = useState<string>("all");
  const [showUnpaidOnly, setShowUnpaidOnly] = useState(false);
  const [unpaidBillsByCustomer, setUnpaidBillsByCustomer] = useState<
    Record<string, UnpaidBill[]>
  >({});
  const [selectedBillsByCustomer, setSelectedBillsByCustomer] = useState<
    Record<string, string[]>
  >({});
  const [expandedBillCustomers, setExpandedBillCustomers] = useState<
    Record<string, boolean>
  >({});
  const [loadingUnpaidBills, setLoadingUnpaidBills] = useState(false);

  // ==================== SENDER TYPE STATE ====================
  const [senderType, setSenderType] = useState<SenderType>("collection");

  // Location state (for Single tab & override)
  const [customerLocation, setCustomerLocation] = useState<string>("");
  const [collectionEmail, setCollectionEmail] = useState<string>("");

  // Preview state
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewLocation, setPreviewLocation] = useState("");
  const [previewSenderInfo, setPreviewSenderInfo] = useState("");

  // Template dialog
  const [showTemplateDialog, setShowTemplateDialog] = useState(false);
  const [newTemplate, setNewTemplate] = useState({
    name: "",
    subject: "",
    message: "",
    category: "general",
    includeBillingDefault: false,
  });

  // Edit Template dialog
  const [showEditTemplateDialog, setShowEditTemplateDialog] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<EmailTemplate | null>(
    null,
  );
  const [editTemplateData, setEditTemplateData] = useState({
    name: "",
    subject: "",
    message: "",
    richTextContent: "",
    category: "general",
    includeBillingDefault: false,
  });

  // Refs
  const isMountedRef = useRef(true);
  const initialLoadDone = useRef(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [lastUpdated, setLastUpdated] = useState<string>("");

  const monthOptions = useMemo(() => getMonthOptions(), []);

  // ==================== HELPER FUNCTIONS ====================
  const isWilconnect = useCallback((buildingName?: string): boolean => {
    if (!buildingName) return false;
    const normalized = buildingName.toLowerCase().trim();
    return WILCONNECT_KEYWORDS.some((k) => normalized.includes(k));
  }, []);

  const getLocationFromBuildingName = useCallback(
    (buildingName?: string): string => {
      if (!buildingName) return "other";
      const name = buildingName.toLowerCase().trim();
      if (name.includes("breeze")) return "breeze";
      if (name.includes("sil") || name.includes("silk")) return "sil";
      return "other";
    },
    [],
  );

  const getCollectionEmailForLocation = useCallback(
    (location: string, buildingName?: string): string => {
      if (isWilconnect(buildingName)) {
        return "workselpueblo@fyberblizz.com";
      }
      if (location === "breeze") {
        return (
          process.env.NEXT_PUBLIC_COLLECTION_EMAIL_BREEZE ||
          "collection.breeze@misterfyber.com"
        );
      } else if (location === "sil") {
        return (
          process.env.NEXT_PUBLIC_COLLECTION_EMAIL_SIL ||
          "collection.silk@misterfyber.com"
        );
      }
      return (
        process.env.NEXT_PUBLIC_COLLECTION_EMAIL_DEFAULT ||
        "admin@misterfyber.com"
      );
    },
    [isWilconnect],
  );

  const getLocationDisplay = useCallback((location: string): string => {
    if (location === "breeze") return "🌊 Breeze";
    if (location === "sil") return "🏢 SIL";
    if (location === "wilconnect") return "🏢 Wilconnect";
    return "📍 Other";
  }, []);

  const getLocationBadgeColor = useCallback((location: string): string => {
    if (location === "breeze")
      return "bg-blue-50 text-blue-700 border-blue-200";
    if (location === "sil")
      return "bg-indigo-50 text-indigo-700 border-indigo-200";
    if (location === "wilconnect")
      return "bg-emerald-50 text-emerald-700 border-emerald-200";
    return "bg-slate-100 text-slate-700 border-slate-200";
  }, []);

  // ==================== UPDATE LOCATION (Single Tab) ====================
  useEffect(() => {
    if (selectedCustomer) {
      const location = getLocationFromBuildingName(
        selectedCustomer.buildingName,
      );
      const email = getCollectionEmailForLocation(
        location,
        selectedCustomer.buildingName,
      );
      setCustomerLocation(location);
      setCollectionEmail(email);
    } else {
      setCustomerLocation("");
      setCollectionEmail("");
    }
  }, [
    selectedCustomer,
    getLocationFromBuildingName,
    getCollectionEmailForLocation,
  ]);

  // ==================== CALCULATE TOTAL EMAILS SENT ====================
  useEffect(() => {
    const total = sentRecords.filter(
      (record) => record.status === "sent",
    ).length;
    setTotalEmailsSent(total);
  }, [sentRecords]);

  // ==================== LOAD BUILDINGS ====================
  const loadBuildings = useCallback(async (forceRefresh = false) => {
    if (!isMountedRef.current) return [];
    setBuildingsLoading(true);
    try {
      const data = await getActiveBuildings(forceRefresh);
      if (isMountedRef.current) {
        setBuildings(data || []);
      }
      return data || [];
    } catch (error) {
      console.error("Failed to load buildings:", error);
      if (isMountedRef.current) {
        setBuildings([]);
      }
      return [];
    } finally {
      if (isMountedRef.current) {
        setBuildingsLoading(false);
      }
    }
  }, []);

  // ==================== LOAD PLANS ====================
  const loadPlans = useCallback(async (forceRefresh = false) => {
    if (!isMountedRef.current) return [];
    setPlansLoading(true);
    try {
      const data = await getPlans(forceRefresh);
      if (isMountedRef.current) {
        setPlans(data || []);
      }
      return data || [];
    } catch (error) {
      console.error("Failed to load plans:", error);
      if (isMountedRef.current) {
        setPlans([]);
      }
      return [];
    } finally {
      if (isMountedRef.current) {
        setPlansLoading(false);
      }
    }
  }, []);

  // ==================== LOAD CUSTOMERS ====================
  const loadCustomers = useCallback(
    async (
      search?: string,
      location?: string,
      building?: string,
      plan?: string,
      billingMonth?: string,
      unpaidOnly?: boolean,
    ): Promise<Customer[]> => {
      if (!isMountedRef.current) return [];

      try {
        setError(null);

        const result = await emailService.getCustomers({
          search,
          forceRefresh: true,
          location,
          building,
          plan,
          billingMonth:
            billingMonth && billingMonth !== "all" ? billingMonth : undefined,
          unpaidOnly: unpaidOnly || undefined,
        });

        // ✅ FIX: Safely unwrap { data, total, truncated } or fallback array
        const customersArray = Array.isArray(result)
          ? result
          : result?.data || [];

        const processedData = customersArray.map((customer) => ({
          ...customer,
          buildingName: customer.buildingName || "",
        }));

        if (isMountedRef.current) {
          setCustomers(processedData);
          setLastUpdated(new Date().toLocaleTimeString());
        }

        return processedData;
      } catch (error: any) {
        console.error("Failed to load customers:", error);
        const errorMsg =
          error.response?.data?.message ||
          error.message ||
          "Failed to load customers";
        if (isMountedRef.current) {
          setError(errorMsg);
        }
        return [];
      }
    },
    [],
  );

  const loadTemplates = useCallback(async () => {
    if (!isMountedRef.current) return;
    try {
      const data = await emailService.getTemplates();
      if (isMountedRef.current) {
        setTemplates(data || []);
      }
    } catch (error) {
      console.error("Failed to load templates:", error);
      if (isMountedRef.current) {
        setTemplates([]);
      }
    }
  }, []);

  const loadSentRecords = useCallback(async () => {
    if (!isMountedRef.current) return;
    try {
      const data = await emailService.getSentRecords();
      if (isMountedRef.current) {
        setSentRecords(data || []);
      }
    } catch (error) {
      console.error("Failed to load sent records:", error);
      if (isMountedRef.current) {
        setSentRecords([]);
      }
    }
  }, []);

  const loadCustomerBills = useCallback(
    async (applicationId: string): Promise<any[]> => {
      try {
        const data = await emailService.getCustomerBills(applicationId);
        const bills = data?.bills || [];
        if (isMountedRef.current) {
          setCustomerBills(bills);
          setSelectedBillIds([]);
        }
        return bills;
      } catch (error) {
        console.error("Failed to load customer bills:", error);
        if (isMountedRef.current) {
          setCustomerBills([]);
          setSelectedBillIds([]);
        }
        return [];
      }
    },
    [],
  );

  // ==================== LOAD UNPAID BILLS FOR BULK ====================
  const loadUnpaidBillsForBulk = useCallback(
    async (appIds: string[], month: string) => {
      if (appIds.length === 0) {
        setUnpaidBillsByCustomer({});
        return;
      }
      setLoadingUnpaidBills(true);
      try {
        const data = await emailService.getUnpaidBillsForCustomers({
          applicationIds: appIds,
          billingMonth: month !== "all" ? month : undefined,
        });
        if (isMountedRef.current) {
          setUnpaidBillsByCustomer(data || {});
        }
      } catch (error) {
        console.error("Failed to load unpaid bills for bulk:", error);
        if (isMountedRef.current) {
          setUnpaidBillsByCustomer({});
        }
      } finally {
        if (isMountedRef.current) {
          setLoadingUnpaidBills(false);
        }
      }
    },
    [],
  );

  // ==================== FULL SYSTEM REFRESH ====================
  const refreshAllData = useCallback(
    async (options?: {
      preserveSelectedCustomer?: boolean;
      preserveSelection?: boolean;
    }): Promise<Customer[]> => {
      const { preserveSelectedCustomer = false, preserveSelection = false } =
        options || {};

      try {
        setRefreshing(true);

        const [freshCustomers] = await Promise.all([
          loadCustomers(
            searchTerm,
            undefined,
            buildingFilter !== "all" ? buildingFilter : undefined,
            planFilter !== "all" ? planFilter : undefined,
            bulkMonthFilter !== "all" ? bulkMonthFilter : undefined,
            showUnpaidOnly,
          ),
          loadSentRecords(),
          loadTemplates(),
        ]);

        if (preserveSelectedCustomer && selectedCustomer) {
          const updatedCustomer = freshCustomers.find(
            (c) => c.applicationId === selectedCustomer.applicationId,
          );
          if (updatedCustomer) {
            setSelectedCustomer(updatedCustomer);
            await loadCustomerBills(updatedCustomer.applicationId);
          }
        }

        if (preserveSelection && selectedCustomers.length > 0) {
          const updatedSelections = freshCustomers.filter((c) =>
            selectedCustomers.some(
              (sc) => sc.applicationId === c.applicationId,
            ),
          );
          setSelectedCustomers(updatedSelections);
        }

        setRefreshKey((prev) => prev + 1);
        return freshCustomers;
      } catch (error) {
        console.error("Refresh failed:", error);
        throw error;
      } finally {
        if (isMountedRef.current) {
          setRefreshing(false);
        }
      }
    },
    [
      searchTerm,
      buildingFilter,
      planFilter,
      bulkMonthFilter,
      showUnpaidOnly,
      selectedCustomer,
      selectedCustomers,
      loadCustomers,
      loadSentRecords,
      loadTemplates,
      loadCustomerBills,
    ],
  );

  // ==================== INITIAL LOAD ====================
  useEffect(() => {
    isMountedRef.current = true;

    if (!initialLoadDone.current) {
      const loadAllData = async () => {
        setLoading(true);
        try {
          await Promise.all([
            loadCustomers(""),
            loadTemplates(),
            loadSentRecords(),
            loadBuildings(),
            loadPlans(),
          ]);
          initialLoadDone.current = true;
        } finally {
          if (isMountedRef.current) {
            setLoading(false);
          }
        }
      };

      loadAllData();
    }

    return () => {
      isMountedRef.current = false;
    };
  }, [loadCustomers, loadTemplates, loadSentRecords, loadBuildings, loadPlans]);

  // ✅ RELOAD CUSTOMERS WHEN FILTERS CHANGE
  useEffect(() => {
    if (!initialLoadDone.current) return;
    if (!isMountedRef.current) return;

    const reload = async () => {
      try {
        await loadCustomers(
          searchTerm,
          undefined,
          buildingFilter !== "all" ? buildingFilter : undefined,
          planFilter !== "all" ? planFilter : undefined,
          bulkMonthFilter !== "all" ? bulkMonthFilter : undefined,
          showUnpaidOnly,
        );
      } catch (err) {
        console.error("Filter reload failed:", err);
      }
    };

    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [buildingFilter, planFilter, bulkMonthFilter, showUnpaidOnly]);

  // ✅ Load unpaid bills when in Bulk tab
  useEffect(() => {
    if (activeTab !== "bulk") return;
    if (customers.length === 0) return;
    const appIds = customers.map((c) => c.applicationId);
    loadUnpaidBillsForBulk(appIds, bulkMonthFilter);
  }, [activeTab, customers, bulkMonthFilter, loadUnpaidBillsForBulk]);

  // ==================== TEMPLATE APPLY (WORKS IN BOTH TABS) ====================
  const handleTemplateSelect = useCallback(
    (templateId: string) => {
      setSelectedTemplateId(templateId);
      if (!templateId) return;

      const template = templates.find((t) => t.id === templateId);
      if (!template) return;

      setSubject(template.subject || "");

      const templateMessage = template.message || "";
      const hasHtml = /<[a-z][\s\S]*>/i.test(templateMessage);

      if (hasHtml) {
        setRichTextContent(templateMessage);
        const tempDiv = document.createElement("div");
        tempDiv.innerHTML = templateMessage;
        setMessage(tempDiv.textContent || "");
      } else {
        const htmlContent = templateMessage.replace(/\n/g, "<br>");
        setRichTextContent(htmlContent);
        setMessage(templateMessage);
      }

      setIncludeBilling(template.includeBillingDefault || false);
      toast.success(`Template "${template.name}" loaded`);
    },
    [templates],
  );

  // ==================== SELECT ALL / DESELECT ALL (BULK) ====================
  const allVisibleSelected = useMemo(() => {
    if (customers.length === 0) return false;
    return customers.every((c) =>
      selectedCustomers.some((s) => s.applicationId === c.applicationId),
    );
  }, [customers, selectedCustomers]);

  const toggleSelectAll = useCallback(() => {
    if (allVisibleSelected) {
      setSelectedCustomers([]);
      setSelectedBillsByCustomer({});
    } else {
      setSelectedCustomers(customers);
    }
  }, [allVisibleSelected, customers]);

  const toggleCustomerSelection = useCallback(
    (customer: Customer, checked: boolean) => {
      setSelectedCustomers((prev) => {
        const exists = prev.some(
          (c) => c.applicationId === customer.applicationId,
        );
        if (checked && !exists) return [...prev, customer];
        if (!checked && exists) {
          return prev.filter((c) => c.applicationId !== customer.applicationId);
        }
        return prev;
      });

      if (!checked) {
        setSelectedBillsByCustomer((prev) => {
          const next = { ...prev };
          delete next[customer.applicationId];
          return next;
        });
      }
    },
    [],
  );

  const toggleSpecificBill = useCallback(
    (applicationId: string, billId: string, checked: boolean) => {
      setSelectedBillsByCustomer((prev) => {
        const current = prev[applicationId] || [];
        if (checked) {
          if (current.includes(billId)) return prev;
          return { ...prev, [applicationId]: [...current, billId] };
        }
        return {
          ...prev,
          [applicationId]: current.filter((id) => id !== billId),
        };
      });
    },
    [],
  );

  const toggleAllBillsForCustomer = useCallback(
    (applicationId: string, checked: boolean) => {
      const bills = unpaidBillsByCustomer[applicationId] || [];
      if (checked) {
        setSelectedBillsByCustomer((prev) => ({
          ...prev,
          [applicationId]: bills.map((b) => b._id),
        }));
      } else {
        setSelectedBillsByCustomer((prev) => {
          const next = { ...prev };
          delete next[applicationId];
          return next;
        });
      }
    },
    [unpaidBillsByCustomer],
  );

  // ==================== HANDLERS ====================
  const handleCustomerSelect = async (customer: Customer | null) => {
    setSelectedCustomer(customer);
    if (customer) {
      await loadCustomerBills(customer.applicationId);
    } else {
      setCustomerBills([]);
      setSelectedBillIds([]);
    }
  };

  const toggleBillSelection = (billId: string) => {
    setSelectedBillIds((prev) =>
      prev.includes(billId)
        ? prev.filter((id) => id !== billId)
        : [...prev, billId],
    );
  };

  const selectAllBills = () => {
    setSelectedBillIds(customerBills.map((bill) => bill._id));
  };

  const deselectAllBills = () => {
    setSelectedBillIds([]);
  };

  const handlePreview = async () => {
    if (!selectedCustomer) {
      toast.error("Please select a customer first");
      return;
    }

    try {
      setLoading(true);
      const preview = await emailService.previewEmail({
        subject,
        message: richTextContent || message,
        richTextContent: richTextContent || message,
        includeBilling,
        applicationId: selectedCustomer.applicationId,
        billIds: includeBilling ? selectedBillIds : undefined,
        senderType,
      });
      setPreviewHtml(preview.html || "");
      setPreviewLocation(preview.location || "unknown");
      setPreviewSenderInfo(preview.senderInfo || "");
      setPreviewOpen(true);
    } catch (error) {
      console.error("Failed to generate preview:", error);
      toast.error("Failed to generate preview");
    } finally {
      setLoading(false);
    }
  };

  // ✅ SEND SINGLE
  const handleSendEmail = async () => {
    if (!selectedCustomer) {
      toast.error("Please select a customer");
      return;
    }

    if (!subject.trim() || !(message.trim() || richTextContent.trim())) {
      toast.error("Please enter subject and message");
      return;
    }

    if (includeBilling && selectedBillIds.length === 0) {
      toast.error("Please select at least one bill to include");
      return;
    }

    try {
      setLoading(true);
      await emailService.sendEmail({
        applicationId: selectedCustomer.applicationId,
        subject,
        message: richTextContent || message,
        richTextContent: richTextContent || message,
        includeBilling,
        billIds: includeBilling ? selectedBillIds : undefined,
        sendCopyToAdmin,
        senderType,
      });

      const senderDisplay =
        SENDER_OPTIONS.find((s) => s.value === senderType)?.label || senderType;
      toast.success(
        `✅ Email sent via ${senderDisplay} to ${selectedCustomer.firstName} ${selectedCustomer.lastName}`,
      );

      await refreshAllData({ preserveSelectedCustomer: true });

      setSubject("");
      setMessage("");
      setRichTextContent("");
      setIncludeBilling(false);
      setSelectedBillIds([]);
      setSelectedTemplateId("");
    } catch (error: any) {
      console.error("Failed to send email:", error);
      toast.error(error.response?.data?.message || "Failed to send email");
    } finally {
      setLoading(false);
    }
  };

  // ✅ SEND BULK (WITH SPECIFIC BILLS / MONTH / TEMPLATE)
  const handleSendBulkEmails = async () => {
    if (selectedCustomers.length === 0) {
      toast.error("Please select at least one customer");
      return;
    }

    if (!subject.trim() || !(message.trim() || richTextContent.trim())) {
      toast.error("Please enter subject and message");
      return;
    }

    const billIdsByCustomer: Record<string, string[]> = {};
    if (includeBilling && bulkBillType === "specific") {
      for (const [appId, ids] of Object.entries(selectedBillsByCustomer)) {
        if (Array.isArray(ids) && ids.length > 0) {
          billIdsByCustomer[appId] = ids;
        }
      }
      if (Object.keys(billIdsByCustomer).length === 0) {
        toast.error("Please select at least one specific bill");
        return;
      }
    }

    try {
      setLoading(true);
      const payload: any = {
        applicationIds: selectedCustomers.map((c) => c.applicationId),
        subject,
        message: richTextContent || message,
        richTextContent: richTextContent || message,
        includeBilling,
        billType: bulkBillType === "specific" ? "unpaid" : bulkBillType,
        sendCopyToAdmin,
        senderType,
        useAdminSender: senderType === "admin",
        locationFilter: buildingFilter !== "all" ? buildingFilter : undefined,
        buildingFilter: buildingFilter !== "all" ? buildingFilter : undefined,
        planFilter: planFilter !== "all" ? planFilter : undefined,
      };

      if (bulkMonthFilter !== "all") {
        payload.billingMonth = bulkMonthFilter;
      }

      if (bulkBillType === "specific") {
        payload.billIdsByCustomer = billIdsByCustomer;
      }

      const result = await emailService.sendBulkEmails(payload);

      const senderDisplay =
        SENDER_OPTIONS.find((s) => s.value === senderType)?.label || senderType;
      toast.success(
        `✅ Bulk emails sent via ${senderDisplay} - ${result.message || ""}`,
      );

      await refreshAllData({ preserveSelection: false });

      setSelectedCustomers([]);
      setSelectedBillsByCustomer({});
      setSubject("");
      setMessage("");
      setRichTextContent("");
      setIncludeBilling(false);
      setSelectedTemplateId("");
    } catch (error: any) {
      console.error("Failed to send bulk emails:", error);
      toast.error(
        error.response?.data?.message || "Failed to send bulk emails",
      );
    } finally {
      setLoading(false);
    }
  };

  // ==================== TEMPLATE CRUD ====================
  const handleSaveTemplate = async () => {
    if (!newTemplate.name || !newTemplate.subject || !newTemplate.message) {
      toast.error("Please fill in all template fields");
      return;
    }

    try {
      await emailService.saveTemplate(newTemplate);
      toast.success("Template saved successfully");
      setShowTemplateDialog(false);
      setNewTemplate({
        name: "",
        subject: "",
        message: "",
        category: "general",
        includeBillingDefault: false,
      });
      await loadTemplates();
    } catch (error: any) {
      console.error("Failed to save template:", error);
      toast.error(error.response?.data?.message || "Failed to save template");
    }
  };

  const handleEditTemplate = (template: EmailTemplate) => {
    setEditingTemplate(template);

    const templateMessage = template.message || "";
    const hasHtml = /<[a-z][\s\S]*>/i.test(templateMessage);

    let richTextContent = templateMessage;
    let plainText = templateMessage;

    if (hasHtml) {
      richTextContent = templateMessage;
      const tempDiv = document.createElement("div");
      tempDiv.innerHTML = templateMessage;
      plainText = tempDiv.textContent || "";
    } else {
      richTextContent = templateMessage.replace(/\n/g, "<br>");
      plainText = templateMessage;
    }

    setEditTemplateData({
      name: template.name || "",
      subject: template.subject || "",
      message: plainText,
      richTextContent: richTextContent,
      category: template.category || "general",
      includeBillingDefault: template.includeBillingDefault || false,
    });

    setShowEditTemplateDialog(true);
  };

  const handleUpdateTemplate = async () => {
    if (!editingTemplate) {
      toast.error("No template selected for editing");
      return;
    }

    if (
      !editTemplateData.name ||
      !editTemplateData.subject ||
      !editTemplateData.richTextContent
    ) {
      toast.error("Please fill in all template fields");
      return;
    }

    try {
      await emailService.updateTemplate(editingTemplate.id, {
        name: editTemplateData.name,
        subject: editTemplateData.subject,
        message: editTemplateData.richTextContent,
        category: editTemplateData.category,
        includeBillingDefault: editTemplateData.includeBillingDefault,
      });

      toast.success("Template updated successfully");
      setShowEditTemplateDialog(false);
      setEditingTemplate(null);
      setEditTemplateData({
        name: "",
        subject: "",
        message: "",
        richTextContent: "",
        category: "general",
        includeBillingDefault: false,
      });
      await loadTemplates();
    } catch (error: any) {
      console.error("Failed to update template:", error);
      toast.error(error.response?.data?.message || "Failed to update template");
    }
  };

  const handleDeleteTemplate = async (templateId: string) => {
    if (window.confirm("Are you sure you want to delete this template?")) {
      try {
        await emailService.deleteTemplate(templateId);
        toast.success("Template deleted successfully");
        await loadTemplates();
      } catch (error) {
        console.error("Failed to delete template:", error);
        toast.error("Failed to delete template");
      }
    }
  };

  const handleDeleteSentRecord = async (recordId: string) => {
    if (window.confirm("Are you sure you want to delete this record?")) {
      try {
        await emailService.deleteSentRecord(recordId);
        toast.success("Record deleted successfully");
        await loadSentRecords();
      } catch (error) {
        console.error("Failed to delete record:", error);
        toast.error("Failed to delete record");
      }
    }
  };

  const handleRefresh = async () => {
    try {
      await refreshAllData({ preserveSelectedCustomer: true });
      toast.success("✅ All data refreshed from database!");
    } catch (error) {
      console.error("Refresh failed:", error);
      toast.error("Failed to refresh data");
    }
  };

  // ==================== CLIENT-SIDE FILTERS ====================
  const filteredCustomers = useMemo(() => {
    return customers.filter((c) => {
      const q = searchTerm.toLowerCase();
      const matchesSearch =
        (c.firstName?.toLowerCase() || "").includes(q) ||
        (c.lastName?.toLowerCase() || "").includes(q) ||
        (c.email?.toLowerCase() || "").includes(q) ||
        (c.applicationId?.toLowerCase() || "").includes(q);

      let matchesBuilding = true;
      if (buildingFilter === "breeze") {
        matchesBuilding = (c.buildingName || "")
          .toLowerCase()
          .includes("breeze");
      } else if (buildingFilter === "sil") {
        matchesBuilding =
          (c.buildingName || "").toLowerCase().includes("sil") ||
          (c.buildingName || "").toLowerCase().includes("silk");
      } else if (buildingFilter === "other") {
        matchesBuilding =
          !(c.buildingName || "").toLowerCase().includes("breeze") &&
          !(c.buildingName || "").toLowerCase().includes("sil") &&
          !(c.buildingName || "").toLowerCase().includes("silk");
      } else if (buildingFilter !== "all") {
        const selectedBuilding = buildings.find(
          (b) => b._id === buildingFilter || b.buildingName === buildingFilter,
        );
        if (selectedBuilding) {
          matchesBuilding =
            (c.buildingName || "").toLowerCase() ===
            (selectedBuilding.buildingName || "").toLowerCase();
        }
      }

      let matchesPlan = true;
      if (planFilter !== "all") {
        const selectedPlan = plans.find((p) => p._id === planFilter);
        if (selectedPlan) {
          const cPlanId = (c.planId || "").toString().trim();
          const cPlanName = (c.planName || "").toString().trim().toLowerCase();
          const targetId = (selectedPlan._id || "").toString().trim();
          const targetName = (selectedPlan.name || "")
            .toString()
            .trim()
            .toLowerCase();

          // ✅ FIX: coerce to boolean so TypeScript sees a pure boolean result
          matchesPlan =
            Boolean(cPlanId && cPlanId === targetId) ||
            Boolean(cPlanName && targetName && cPlanName === targetName);
        }
      }

      return matchesSearch && matchesBuilding && matchesPlan;
    });
  }, [customers, searchTerm, buildingFilter, planFilter, buildings, plans]);

  const filteredUnpaidCustomers = useMemo(
    () => filteredCustomers.filter((c) => c.hasUnpaidBills === true),
    [filteredCustomers],
  );

  const displayCustomers = showUnpaidOnly
    ? filteredUnpaidCustomers
    : filteredCustomers;

  const breezeCount = customers.filter((c) =>
    (c.buildingName || "").toLowerCase().includes("breeze"),
  ).length;

  const silCount = customers.filter(
    (c) =>
      (c.buildingName || "").toLowerCase().includes("sil") ||
      (c.buildingName || "").toLowerCase().includes("silk"),
  ).length;

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // ==================== AUTO-DETECT COLLECTION FOR BULK ====================
  const bulkDetectedLocation = useMemo(() => {
    if (buildingFilter !== "all") {
      const b = buildings.find(
        (x) => x._id === buildingFilter || x.buildingName === buildingFilter,
      );
      const bName = b?.buildingName || buildingFilter;
      if (isWilconnect(bName))
        return {
          location: "wilconnect",
          email: "workselpueblo@fyberblizz.com",
        };
      const loc = getLocationFromBuildingName(bName);
      return {
        location: loc,
        email: getCollectionEmailForLocation(loc, bName),
      };
    }
    if (selectedCustomers.length > 0) {
      const first = selectedCustomers[0];
      const loc = getLocationFromBuildingName(first.buildingName);
      return {
        location: loc,
        email: getCollectionEmailForLocation(loc, first.buildingName),
      };
    }
    return {
      location: "other",
      email:
        process.env.NEXT_PUBLIC_COLLECTION_EMAIL_DEFAULT ||
        "admin@misterfyber.com",
    };
  }, [
    buildingFilter,
    buildings,
    selectedCustomers,
    isWilconnect,
    getLocationFromBuildingName,
    getCollectionEmailForLocation,
  ]);

  // ==================== SENDER SELECTOR COMPONENT ====================
  const SenderSelector = ({ isBulk = false }: { isBulk?: boolean }) => {
    const activeLocation = isBulk
      ? bulkDetectedLocation.location
      : customerLocation;
    const activeCollectionEmail = isBulk
      ? bulkDetectedLocation.email
      : collectionEmail;

    return (
      <div className="mb-6">
        <label className="block text-sm font-semibold text-slate-700 mb-3">
          Send From (Choose Sender Email)
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {SENDER_OPTIONS.map((option) => {
            const isSelected = senderType === option.value;
            const isCollection = option.value === "collection";

            const colorClasses: Record<string, string> = {
              emerald: isSelected
                ? "border-emerald-500 bg-emerald-50 ring-1 ring-emerald-500"
                : "border-slate-200 bg-white hover:border-emerald-300 hover:bg-emerald-50/50",
              blue: isSelected
                ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500"
                : "border-slate-200 bg-white hover:border-blue-300 hover:bg-blue-50/50",
              indigo: isSelected
                ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500"
                : "border-slate-200 bg-white hover:border-indigo-300 hover:bg-indigo-50/50",
              orange: isSelected
                ? "border-orange-500 bg-orange-50 ring-1 ring-orange-500"
                : "border-slate-200 bg-white hover:border-orange-300 hover:bg-orange-50/50",
            };

            const displayEmail = isCollection
              ? activeCollectionEmail || "admin@misterfyber.com"
              : option.email;

            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSenderType(option.value)}
                className={`px-4 py-3 rounded-lg border text-left transition-all duration-200 ${colorClasses[option.color]}`}
              >
                <span
                  className={`block text-sm font-semibold ${isSelected ? "text-slate-900" : "text-slate-700"}`}
                >
                  {option.icon} {option.label}
                </span>
                <span className="text-xs text-slate-500 truncate block mt-0.5">
                  {displayEmail}
                </span>
              </button>
            );
          })}
        </div>

        {senderType === "collection" && (
          <p className="text-xs font-medium text-emerald-600 mt-2 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
            Using location-specific email:{" "}
            {activeCollectionEmail || "admin@misterfyber.com"} (
            {getLocationDisplay(activeLocation)})
          </p>
        )}
        {senderType === "workselpueblo" && (
          <p className="text-xs font-medium text-indigo-600 mt-2 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-500"></span>
            Using workselpueblo@fyberblizz.com as sender
          </p>
        )}
        {senderType === "fbsilkresidence" && (
          <p className="text-xs font-medium text-orange-600 mt-2 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-orange-500"></span>
            Using fbsilkresidence@gmail.com as sender
          </p>
        )}
        {senderType === "admin" && (
          <p className="text-xs font-medium text-blue-600 mt-2 flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
            Using admin@misterfyber.com as sender
          </p>
        )}
      </div>
    );
  };

  // ==================== RENDER ====================
  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Header with Stats */}
        <div className="mb-6 sm:mb-8">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
                Manual Email Center
              </h1>
              <p className="text-sm text-slate-500 mt-1">
                Manage, compose, and schedule custom emails for your customers.
              </p>
              <div className="flex flex-wrap items-center gap-2 sm:gap-3 text-xs text-slate-400 mt-2">
                <span>Updated: {lastUpdated || "Never"}</span>
                <span className="hidden sm:inline">•</span>
                <span>{customers.length} Customers</span>
                <span className="hidden sm:inline">•</span>
                <span>{buildings.length} Buildings</span>
                <span className="hidden sm:inline">•</span>
                <span>{plans.length} Plans</span>
              </div>
            </div>
            <button
              onClick={handleRefresh}
              disabled={loading || refreshing}
              className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold transition-all shadow-sm ${
                loading || refreshing
                  ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                  : "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              {loading || refreshing ? "Refreshing..." : "Refresh Data"}
            </button>
          </div>

          {/* Stats Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mt-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5">
              <p className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Customers
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-slate-900 mt-1">
                {customers.length}
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5">
              <p className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Total Sent
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-blue-600 mt-1">
                {totalEmailsSent}
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5">
              <p className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider">
                Breeze
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-emerald-600 mt-1">
                {breezeCount}
              </p>
            </div>
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5">
              <p className="text-[10px] sm:text-xs font-semibold text-slate-500 uppercase tracking-wider">
                SIL
              </p>
              <p className="text-2xl sm:text-3xl font-bold text-indigo-600 mt-1">
                {silCount}
              </p>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="bg-white border border-slate-200 rounded-t-xl px-2 pt-2 overflow-x-auto no-scrollbar">
          <nav className="flex space-x-1 min-w-max" aria-label="Tabs">
            {[
              { id: "single", name: "Single Email", icon: "✉️" },
              { id: "bulk", name: "Bulk Email", icon: "👥" },
              { id: "templates", name: "Templates", icon: "📄" },
              { id: "sent", name: "Sent Records", icon: "📨" },
              { id: "scheduled", name: "Scheduled", icon: "📅" },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`flex items-center gap-2 py-3 px-4 text-sm font-semibold rounded-t-lg transition-colors whitespace-nowrap border-b-2 ${
                    isActive
                      ? "border-blue-600 text-blue-700 bg-blue-50/50"
                      : "border-transparent text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <span className="text-base">{tab.icon}</span>
                  {tab.name}
                  {tab.id === "sent" && totalEmailsSent > 0 && (
                    <span
                      className={`ml-1 px-2 py-0.5 rounded-full text-[10px] ${isActive ? "bg-blue-100 text-blue-700" : "bg-slate-100 text-slate-600"}`}
                    >
                      {totalEmailsSent}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Tab Content Area */}
        <div
          className="bg-slate-50/50 pt-4 sm:pt-6"
          key={`content-${refreshKey}`}
        >
          {/* ==================== SINGLE EMAIL TAB ==================== */}
          {activeTab === "single" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column - Customer Selection */}
              <div className="lg:col-span-5 bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-col lg:h-[calc(100vh-250px)] lg:min-h-[600px]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-slate-900">
                    Select Customer
                  </h2>
                  <span className="bg-slate-100 text-slate-600 text-xs font-semibold px-2.5 py-1 rounded-full">
                    {displayCustomers.length} results
                  </span>
                </div>

                <div className="space-y-4 mb-4 shrink-0">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Building
                      </label>
                      <select
                        value={buildingFilter}
                        onChange={(e) => setBuildingFilter(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      >
                        <option value="all">All Buildings</option>
                        {buildings.map((building) => (
                          <option key={building._id} value={building._id}>
                            {building.buildingName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                        Plan
                      </label>
                      <select
                        value={planFilter}
                        onChange={(e) => setPlanFilter(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                      >
                        <option value="all">All Plans</option>
                        {plans.map((plan) => (
                          <option key={plan._id} value={plan._id}>
                            {plan.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Search name, email, or ID..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>

                {/* Customer List */}
                <div className="flex-1 overflow-y-auto space-y-2 max-h-[400px] lg:max-h-none">
                  {loading && customers.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 text-sm">
                      Loading customers...
                    </div>
                  ) : displayCustomers.length === 0 ? (
                    <div className="py-10 text-center text-slate-500 text-sm">
                      No customers found
                    </div>
                  ) : (
                    displayCustomers.map((customer) => {
                      const location = getLocationFromBuildingName(
                        customer.buildingName,
                      );
                      const isSelected =
                        selectedCustomer?.applicationId ===
                        customer.applicationId;

                      return (
                        <button
                          key={customer._id || customer.applicationId}
                          onClick={() => handleCustomerSelect(customer)}
                          className={`w-full text-left p-3 rounded-lg border transition-all ${
                            isSelected
                              ? "border-blue-500 bg-blue-50 shadow-sm ring-1 ring-blue-500"
                              : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex justify-between items-start">
                            <div className="flex-1 min-w-0 pr-2">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {customer.firstName || ""}{" "}
                                {customer.lastName || ""}
                              </p>
                              <p className="text-xs text-slate-500 truncate mt-0.5">
                                {customer.email || "No email"}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-2">
                                {customer.buildingName && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600 border border-slate-200">
                                    🏢 {customer.buildingName}
                                  </span>
                                )}
                                {customer.planName && (
                                  <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium bg-indigo-50 text-indigo-700 border border-indigo-100">
                                    📦 {customer.planName}
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              {location !== "other" && (
                                <span
                                  className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-full border ${getLocationBadgeColor(location)}`}
                                >
                                  {location}
                                </span>
                              )}
                              {customer.hasUnpaidBills && (
                                <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-red-50 text-red-700 border border-red-100">
                                  Unpaid
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column - Compose Email */}
              <div className="lg:col-span-7 bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-col lg:h-[calc(100vh-250px)] lg:min-h-[600px] lg:overflow-y-auto">
                <h2 className="text-lg font-bold text-slate-900 mb-4 shrink-0">
                  Compose Email
                </h2>

                {!selectedCustomer ? (
                  <div className="flex-1 flex flex-col items-center justify-center text-slate-400 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50 py-12">
                    <p className="text-sm font-medium text-slate-500">
                      No customer selected
                    </p>
                    <p className="text-xs mt-1">
                      Select a customer from the left to start composing.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* Context Banner */}
                    <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          Sending to: {selectedCustomer.firstName}{" "}
                          {selectedCustomer.lastName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {selectedCustomer.email}
                        </p>
                      </div>
                      {customerLocation !== "other" && (
                        <span
                          className={`px-2.5 py-1 text-xs font-bold uppercase rounded-md border ${getLocationBadgeColor(customerLocation)}`}
                        >
                          {getLocationDisplay(customerLocation)}
                        </span>
                      )}
                    </div>

                    {/* Templates */}
                    {templates.length > 0 && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Load Template
                        </label>
                        <select
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 bg-white"
                          value={selectedTemplateId}
                          onChange={(e) => handleTemplateSelect(e.target.value)}
                        >
                          <option value="">— Start from scratch —</option>
                          {templates.map((template) => (
                            <option key={template.id} value={template.id}>
                              {template.name} ({template.category})
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    <SenderSelector isBulk={false} />

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Subject
                      </label>
                      <input
                        type="text"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        placeholder="e.g., Important update regarding your account"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Message Body
                      </label>
                      <RichTextEditor
                        value={richTextContent || message}
                        onChange={(content) => {
                          setRichTextContent(content);
                          const tempDiv = document.createElement("div");
                          tempDiv.innerHTML = content;
                          setMessage(tempDiv.textContent || "");
                        }}
                        placeholder="Write your email message here..."
                        minHeight="200px"
                        maxHeight="300px"
                      />
                    </div>

                    {/* Attachments / Billing */}
                    <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
                      <label className="flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-4 h-4 text-blue-600 border-slate-300 rounded"
                          checked={includeBilling}
                          onChange={(e) => {
                            setIncludeBilling(e.target.checked);
                            if (!e.target.checked) setSelectedBillIds([]);
                          }}
                        />
                        <span className="ml-2 text-sm font-medium text-slate-800">
                          Include Billing Information
                        </span>
                      </label>

                      {includeBilling && (
                        <div className="mt-4 space-y-3">
                          {customerBills.length > 0 ? (
                            <>
                              <div className="flex justify-between items-center">
                                <span className="text-xs text-slate-500">
                                  {selectedBillIds.length} bill(s) selected
                                </span>
                                <div className="flex gap-2 text-xs">
                                  <button
                                    onClick={selectAllBills}
                                    className="text-blue-600 hover:underline"
                                  >
                                    Select All
                                  </button>
                                  <button
                                    onClick={deselectAllBills}
                                    className="text-slate-500 hover:underline"
                                  >
                                    Clear
                                  </button>
                                </div>
                              </div>
                              <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                                {customerBills.map((bill) => (
                                  <label
                                    key={bill._id}
                                    className={`flex items-center p-2 rounded border cursor-pointer ${selectedBillIds.includes(bill._id) ? "border-blue-300 bg-blue-50" : "border-slate-200 bg-white"}`}
                                  >
                                    <input
                                      type="checkbox"
                                      className="w-4 h-4 text-blue-600"
                                      checked={selectedBillIds.includes(
                                        bill._id,
                                      )}
                                      onChange={() =>
                                        toggleBillSelection(bill._id)
                                      }
                                    />
                                    <div className="ml-2 flex-1 flex justify-between items-center">
                                      <span className="text-xs font-medium text-slate-700">
                                        {bill.invoiceNumber}
                                      </span>
                                      <span className="text-xs font-bold text-slate-900">
                                        ₱{(bill.total || 0).toLocaleString()}
                                      </span>
                                    </div>
                                  </label>
                                ))}
                              </div>
                            </>
                          ) : (
                            <p className="text-xs text-amber-600 bg-amber-50 p-2 rounded">
                              No bills found for this customer.
                            </p>
                          )}
                        </div>
                      )}
                    </div>

                    <label className="flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        className="w-4 h-4 text-blue-600"
                        checked={sendCopyToAdmin}
                        onChange={(e) => setSendCopyToAdmin(e.target.checked)}
                      />
                      <span className="ml-2 text-sm text-slate-700">
                        Send a copy to admin
                      </span>
                    </label>

                    {/* Action Buttons */}
                    <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row gap-3">
                      <button
                        onClick={handlePreview}
                        disabled={
                          !subject.trim() ||
                          !(message.trim() || richTextContent.trim())
                        }
                        className="flex-1 px-4 py-2.5 border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm hover:bg-slate-50 disabled:opacity-50"
                      >
                        Preview
                      </button>
                      <button
                        onClick={handleSendEmail}
                        disabled={
                          loading ||
                          !subject.trim() ||
                          !(message.trim() || richTextContent.trim()) ||
                          (includeBilling && selectedBillIds.length === 0)
                        }
                        className="flex-1 px-4 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 disabled:opacity-50"
                      >
                        {loading ? "Sending..." : "Send Email"}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ==================== BULK EMAIL TAB ==================== */}
          {activeTab === "bulk" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left Column - Customer Selection */}
              <div className="lg:col-span-5 bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-col lg:h-[calc(100vh-250px)] lg:min-h-[600px]">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-slate-900">
                    Select Recipients
                  </h2>
                  <span className="bg-blue-50 text-blue-700 text-xs font-bold px-2.5 py-1 rounded-full border border-blue-200">
                    {selectedCustomers.length} selected
                  </span>
                </div>

                <div className="space-y-3 mb-4 shrink-0">
                  {/* Filters: Building, Plan, Month */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        Building
                      </label>
                      <select
                        value={buildingFilter}
                        onChange={(e) => setBuildingFilter(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="all">All Buildings</option>
                        {buildings.map((building) => (
                          <option key={building._id} value={building._id}>
                            {building.buildingName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        Plan
                      </label>
                      <select
                        value={planFilter}
                        onChange={(e) => setPlanFilter(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        <option value="all">All Plans</option>
                        {plans.map((plan) => (
                          <option key={plan._id} value={plan._id}>
                            {plan.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-600 mb-1">
                        Billing Month
                      </label>
                      <select
                        value={bulkMonthFilter}
                        onChange={(e) => setBulkMonthFilter(e.target.value)}
                        className="w-full px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                      >
                        {monthOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <input
                    type="text"
                    placeholder="Search customers..."
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />

                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        className="w-4 h-4 text-blue-600"
                        checked={showUnpaidOnly}
                        onChange={(e) => setShowUnpaidOnly(e.target.checked)}
                      />
                      <span className="text-xs text-slate-700">
                        Show unpaid only
                      </span>
                    </label>

                    <button
                      onClick={toggleSelectAll}
                      className="px-2.5 py-1 text-xs bg-blue-600 text-white rounded-md hover:bg-blue-700 font-semibold"
                    >
                      {allVisibleSelected ? "Deselect All" : "Select All"}
                    </button>
                  </div>
                </div>

                {/* Customer List with per-customer bills */}
                <div className="flex-1 overflow-y-auto space-y-2 border-t border-slate-100 pt-3 max-h-[400px] lg:max-h-none">
                  {loading && customers.length === 0 ? (
                    <div className="py-10 text-center text-slate-400 text-sm">
                      Loading...
                    </div>
                  ) : displayCustomers.length === 0 ? (
                    <div className="py-10 text-center text-slate-500 text-sm">
                      No customers found
                    </div>
                  ) : (
                    displayCustomers.map((customer) => {
                      const isSelected = selectedCustomers.some(
                        (c) => c.applicationId === customer.applicationId,
                      );
                      const bills =
                        unpaidBillsByCustomer[customer.applicationId] || [];
                      const selectedBills =
                        selectedBillsByCustomer[customer.applicationId] || [];
                      const isExpanded =
                        expandedBillCustomers[customer.applicationId];

                      return (
                        <div
                          key={customer._id || customer.applicationId}
                          className={`rounded-lg border transition-all ${
                            isSelected
                              ? "border-blue-500 bg-blue-50 ring-1 ring-blue-500"
                              : "border-slate-200 bg-white"
                          }`}
                        >
                          <label className="flex items-start p-3 cursor-pointer">
                            <input
                              type="checkbox"
                              className="w-4 h-4 mt-0.5 text-blue-600"
                              checked={isSelected}
                              onChange={(e) =>
                                toggleCustomerSelection(
                                  customer,
                                  e.target.checked,
                                )
                              }
                            />
                            <div className="ml-3 flex-1 min-w-0">
                              <p className="text-sm font-semibold text-slate-900 truncate">
                                {customer.firstName || ""}{" "}
                                {customer.lastName || ""}
                              </p>
                              <p className="text-xs text-slate-500 truncate">
                                {customer.email || "No email"}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 mt-1">
                                {customer.hasUnpaidBills && (
                                  <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-red-100 text-red-700 uppercase">
                                    Unpaid ({bills.length || "1"})
                                  </span>
                                )}
                                {customer.planName && (
                                  <span className="text-[10px] text-slate-500">
                                    Plan: {customer.planName}
                                  </span>
                                )}
                              </div>
                            </div>

                            {isSelected && bills.length > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.preventDefault();
                                  setExpandedBillCustomers((prev) => ({
                                    ...prev,
                                    [customer.applicationId]:
                                      !prev[customer.applicationId],
                                  }));
                                }}
                                className="text-[10px] text-blue-600 font-semibold underline ml-2"
                              >
                                {isExpanded ? "Hide Bills" : "Select Bills"}
                              </button>
                            )}
                          </label>

                          {isSelected && isExpanded && bills.length > 0 && (
                            <div className="px-3 pb-3 pl-9">
                              <div className="bg-white border border-slate-200 rounded p-2">
                                <div className="flex justify-between items-center mb-1">
                                  <span className="text-[10px] font-bold text-slate-600 uppercase">
                                    Unpaid Bills ({bills.length})
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      toggleAllBillsForCustomer(
                                        customer.applicationId,
                                        selectedBills.length !== bills.length,
                                      )
                                    }
                                    className="text-[10px] text-blue-600 underline"
                                  >
                                    {selectedBills.length === bills.length
                                      ? "Clear"
                                      : "Select All"}
                                  </button>
                                </div>
                                {bills.map((bill) => (
                                  <label
                                    key={bill._id}
                                    className="flex items-center gap-2 text-[11px] py-0.5 cursor-pointer"
                                  >
                                    <input
                                      type="checkbox"
                                      className="w-3.5 h-3.5 text-blue-600"
                                      checked={selectedBills.includes(bill._id)}
                                      onChange={(e) =>
                                        toggleSpecificBill(
                                          customer.applicationId,
                                          bill._id,
                                          e.target.checked,
                                        )
                                      }
                                    />
                                    <span className="flex-1 truncate">
                                      {bill.invoiceNumber} - ₱
                                      {(bill.total || 0).toLocaleString()}
                                    </span>
                                  </label>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Right Column - Compose Bulk Email */}
              <div className="lg:col-span-7 bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-6 flex flex-col lg:h-[calc(100vh-250px)] lg:min-h-[600px] lg:overflow-y-auto">
                <h2 className="text-lg font-bold text-slate-900 mb-4 shrink-0">
                  Compose Bulk Email
                </h2>

                <div className="space-y-5 flex-1">
                  {/* Summary Banner */}
                  <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                    <p className="text-sm font-semibold text-blue-900">
                      Sending to {selectedCustomers.length} customer(s)
                    </p>
                    <p className="text-xs text-blue-700 mt-0.5">
                      {buildingFilter !== "all" &&
                        `Building: ${
                          buildings.find((b) => b._id === buildingFilter)
                            ?.buildingName || buildingFilter
                        }`}
                      {buildingFilter !== "all" &&
                        planFilter !== "all" &&
                        " • "}
                      {planFilter !== "all" &&
                        `Plan: ${
                          plans.find((p) => p._id === planFilter)?.name ||
                          planFilter
                        }`}
                      {bulkMonthFilter !== "all" &&
                        ` • Month: ${monthOptions.find((m) => m.value === bulkMonthFilter)?.label || bulkMonthFilter}`}
                    </p>
                  </div>

                  {/* ✅ TEMPLATE SELECTOR IN BULK */}
                  {templates.length > 0 && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Load Template
                      </label>
                      <select
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        value={selectedTemplateId}
                        onChange={(e) => handleTemplateSelect(e.target.value)}
                      >
                        <option value="">— Start from scratch —</option>
                        {templates.map((template) => (
                          <option key={template.id} value={template.id}>
                            {template.name} ({template.category})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {/* ✅ SENDER SELECTOR WITH WORKING LOCATION DETECTION */}
                  <SenderSelector isBulk={true} />

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Subject
                    </label>
                    <input
                      type="text"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="e.g., System Maintenance Notice"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Message Body
                    </label>
                    <RichTextEditor
                      value={richTextContent || message}
                      onChange={(content) => {
                        setRichTextContent(content);
                        const tempDiv = document.createElement("div");
                        tempDiv.innerHTML = content;
                        setMessage(tempDiv.textContent || "");
                      }}
                      placeholder="Write your bulk email message here..."
                      minHeight="200px"
                      maxHeight="300px"
                    />
                  </div>

                  {/* Billing Options */}
                  <div className="space-y-2">
                    <label className="flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        className="w-4 h-4 text-blue-600"
                        checked={includeBilling}
                        onChange={(e) => setIncludeBilling(e.target.checked)}
                      />
                      <span className="ml-2 text-sm text-slate-800">
                        Include Billing Information
                      </span>
                    </label>

                    {includeBilling && (
                      <div className="ml-6">
                        <select
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                          value={bulkBillType}
                          onChange={(e) =>
                            setBulkBillType(e.target.value as any)
                          }
                        >
                          <option value="unpaid">
                            Attach All Unpaid Bills
                          </option>
                          <option value="latest">
                            Attach Latest Bill Only
                          </option>
                          <option value="installation">
                            Attach Installation Bill Only
                          </option>
                          <option value="specific">
                            Specific Bills Selected per Customer
                          </option>
                        </select>
                        {bulkBillType === "specific" && (
                          <p className="text-[11px] text-slate-500 mt-1">
                            Click &quot;Select Bills&quot; beside a selected
                            customer on the left to choose their unpaid bills.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <label className="flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      className="w-4 h-4 text-blue-600"
                      checked={sendCopyToAdmin}
                      onChange={(e) => setSendCopyToAdmin(e.target.checked)}
                    />
                    <span className="ml-2 text-sm text-slate-700">
                      Send a copy to admin
                    </span>
                  </label>
                </div>

                <div className="pt-4 border-t border-slate-200 mt-4">
                  <button
                    onClick={handleSendBulkEmails}
                    disabled={
                      loading ||
                      selectedCustomers.length === 0 ||
                      !subject.trim() ||
                      !(message.trim() || richTextContent.trim())
                    }
                    className="w-full px-4 py-2.5 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700 disabled:opacity-50"
                  >
                    {loading
                      ? "Sending..."
                      : `Send Bulk Emails (${selectedCustomers.length})`}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* ==================== TEMPLATES TAB ==================== */}
          {activeTab === "templates" && (
            <div className="space-y-6">
              <div className="flex justify-between items-center">
                <h2 className="text-lg font-bold text-slate-900">
                  Saved Templates
                </h2>
                <button
                  onClick={() => setShowTemplateDialog(true)}
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700"
                >
                  + New Template
                </button>
              </div>

              {templates.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center">
                  <p className="text-slate-500 font-medium">No templates yet</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                  {templates.map((template) => (
                    <div
                      key={template.id}
                      className="bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col"
                    >
                      <div className="p-5 flex-1">
                        <div className="flex justify-between items-start mb-2">
                          <h3 className="font-bold text-slate-900 truncate pr-2">
                            {template.name || "Untitled"}
                          </h3>
                          <span className="text-[10px] font-bold uppercase bg-slate-100 text-slate-600 px-2 py-1 rounded">
                            {template.category || "General"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mb-3 truncate">
                          Subject: {template.subject || ""}
                        </p>
                        <div
                          className="text-sm text-slate-600 line-clamp-3 bg-slate-50 p-3 rounded-lg border border-slate-100"
                          dangerouslySetInnerHTML={{
                            __html: template.message || "",
                          }}
                        />
                      </div>
                      <div className="px-5 py-3 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center rounded-b-xl">
                        <button
                          onClick={() => {
                            handleTemplateSelect(template.id);
                            setActiveTab("single");
                          }}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-800"
                        >
                          Use Template
                        </button>
                        <div className="flex gap-2">
                          <button
                            onClick={() => handleEditTemplate(template)}
                            className="text-xs text-slate-500 hover:text-blue-600"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => handleDeleteTemplate(template.id)}
                            className="text-xs text-slate-500 hover:text-red-600"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ==================== SENT RECORDS TAB ==================== */}
          {activeTab === "sent" && (
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex justify-between items-center">
                <h2 className="text-lg font-bold text-slate-900">
                  Sent Records
                </h2>
                <span className="text-sm text-slate-500">
                  {sentRecords.length} total emails
                </span>
              </div>

              {sentRecords.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  No records found
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left min-w-[700px]">
                    <thead className="bg-slate-50 text-slate-600 font-semibold border-b border-slate-200 uppercase text-[11px]">
                      <tr>
                        <th className="px-4 py-3">Date Sent</th>
                        <th className="px-4 py-3">Customer</th>
                        <th className="px-4 py-3">Subject</th>
                        <th className="px-4 py-3">Sender</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {sentRecords.map((record) => {
                        const senderOption = SENDER_OPTIONS.find(
                          (s) => s.value === record.senderType,
                        );
                        return (
                          <tr key={record.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3 text-slate-500 text-xs whitespace-nowrap">
                              {formatDate(record.sentAt)}
                            </td>
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900 text-sm">
                                {record.customerName}
                              </p>
                              <p className="text-xs text-slate-500">
                                {record.customerEmail}
                              </p>
                            </td>
                            <td className="px-4 py-3 text-slate-700 max-w-[200px] truncate">
                              {record.subject}
                            </td>
                            <td className="px-4 py-3">
                              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-slate-100 text-slate-700 text-xs">
                                {senderOption?.icon || "📍"}{" "}
                                {senderOption?.label || record.senderType}
                              </span>
                            </td>
                            <td className="px-4 py-3">
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                  record.status === "sent"
                                    ? "bg-emerald-50 text-emerald-700"
                                    : record.status === "failed"
                                      ? "bg-red-50 text-red-700"
                                      : "bg-amber-50 text-amber-700"
                                }`}
                              >
                                {record.status}
                              </span>
                              {record.isBulk && (
                                <span className="ml-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase bg-purple-50 text-purple-700">
                                  Bulk
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                onClick={() =>
                                  handleDeleteSentRecord(record.id)
                                }
                                className="text-xs text-red-600 hover:underline"
                              >
                                Delete
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* ==================== SCHEDULED TAB ==================== */}
          {activeTab === "scheduled" && (
            <ScheduledEmailsTab
              customers={customers}
              customersLoading={loading}
              onRefresh={handleRefresh}
            />
          )}
        </div>
      </div>

      {/* Preview Modal */}
      {previewOpen && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center bg-slate-50">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Email Preview
                </h3>
                {previewLocation && previewLocation !== "unknown" && (
                  <p className="text-xs text-slate-500 mt-1">
                    📍 {getLocationDisplay(previewLocation)} •{" "}
                    {previewSenderInfo}
                  </p>
                )}
              </div>
              <button
                onClick={() => setPreviewOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1 bg-slate-100">
              <div className="bg-white mx-auto shadow-sm max-w-3xl rounded-lg overflow-hidden border border-slate-200">
                <div dangerouslySetInnerHTML={{ __html: previewHtml }} />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end">
              <button
                onClick={() => setPreviewOpen(false)}
                className="px-5 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Save Template Dialog */}
      {showTemplateDialog && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-900">
                Save New Template
              </h3>
              <button
                onClick={() => setShowTemplateDialog(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Template Name *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Monthly Reminder"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    value={newTemplate.name}
                    onChange={(e) =>
                      setNewTemplate({ ...newTemplate, name: e.target.value })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    placeholder="e.g., Billing, Maintenance"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    value={newTemplate.category}
                    onChange={(e) =>
                      setNewTemplate({
                        ...newTemplate,
                        category: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  placeholder="Enter email subject..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  value={newTemplate.subject}
                  onChange={(e) =>
                    setNewTemplate({ ...newTemplate, subject: e.target.value })
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Message Body *
                </label>
                <RichTextEditor
                  value={newTemplate.message}
                  onChange={(content) =>
                    setNewTemplate({ ...newTemplate, message: content })
                  }
                  placeholder="Write your template message here..."
                  minHeight="200px"
                  maxHeight="400px"
                />
              </div>

              <label className="flex items-center cursor-pointer p-3 border border-slate-200 rounded-lg bg-slate-50">
                <input
                  type="checkbox"
                  className="w-4 h-4 text-blue-600"
                  checked={newTemplate.includeBillingDefault}
                  onChange={(e) =>
                    setNewTemplate({
                      ...newTemplate,
                      includeBillingDefault: e.target.checked,
                    })
                  }
                />
                <span className="ml-2 text-sm text-slate-800">
                  Include billing by default when using this template
                </span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                onClick={() => setShowTemplateDialog(false)}
                className="px-5 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveTemplate}
                className="px-5 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700"
              >
                Save Template
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Template Dialog */}
      {showEditTemplateDialog && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-3xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
              <h3 className="text-lg font-bold text-slate-900">
                Edit Template
              </h3>
              <button
                onClick={() => {
                  setShowEditTemplateDialog(false);
                  setEditingTemplate(null);
                }}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>

            <div className="p-6 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Template Name *
                  </label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    value={editTemplateData.name}
                    onChange={(e) =>
                      setEditTemplateData({
                        ...editTemplateData,
                        name: e.target.value,
                      })
                    }
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Category
                  </label>
                  <input
                    type="text"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    value={editTemplateData.category}
                    onChange={(e) =>
                      setEditTemplateData({
                        ...editTemplateData,
                        category: e.target.value,
                      })
                    }
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Subject *
                </label>
                <input
                  type="text"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  value={editTemplateData.subject}
                  onChange={(e) =>
                    setEditTemplateData({
                      ...editTemplateData,
                      subject: e.target.value,
                    })
                  }
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Message Body *
                </label>
                <RichTextEditor
                  value={editTemplateData.richTextContent}
                  onChange={(content) => {
                    setEditTemplateData({
                      ...editTemplateData,
                      richTextContent: content,
                      message: content,
                    });
                  }}
                  placeholder="Write your email message here..."
                  minHeight="200px"
                  maxHeight="400px"
                />
              </div>

              <label className="flex items-center cursor-pointer p-3 border border-slate-200 rounded-lg bg-slate-50">
                <input
                  type="checkbox"
                  className="w-4 h-4 text-blue-600"
                  checked={editTemplateData.includeBillingDefault}
                  onChange={(e) =>
                    setEditTemplateData({
                      ...editTemplateData,
                      includeBillingDefault: e.target.checked,
                    })
                  }
                />
                <span className="ml-2 text-sm text-slate-800">
                  Include billing by default when using this template
                </span>
              </label>
            </div>

            <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowEditTemplateDialog(false);
                  setEditingTemplate(null);
                }}
                className="px-5 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg font-semibold text-sm"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateTemplate}
                className="px-5 py-2 bg-blue-600 text-white rounded-lg font-semibold text-sm hover:bg-blue-700"
              >
                Update Template
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
