"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { QRCodeSVG } from "qrcode.react";
import {
  Activity,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronRight,
  CloudUpload,
  Cpu,
  FolderPlus,
  GripVertical,
  HardDrive,
  ImagePlus,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MessageCircle,
  Menu,
  Moon,
  Package,
  Palette,
  PlugZap,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import { API_URL, ApiError, apiFetch, apiJson } from "@/lib/api";
import { defaultStudioSettings, type StudioSettings, useStudioTheme, useUpdateStudioSettings } from "@/lib/studio-settings";

type AdminUser = { id: string; name: string; email: string; role: "USER" | "COUPLE" | "ADMIN"; emailVerified: string | null };
type Booking = {
  id: string;
  eventDate: string;
  timeSlot: string;
  venue: string;
  status: string;
  notes?: string | null;
  suggestedPrice?: string | number | null;
  agreedPrice: string | number | null;
  amountPaid: string | number;
  paymentDueDate: string | null;
  requestedServicesJson?: Array<{ id: string; title: string; category: string; subcategory: string; price: string | number }>;
  user: { name: string };
  package: { title: string; price: string | number; durationHours: number; deliverablesJson: string[] };
};
type Media = { id: string; originalFilename: string; s3Url: string; thumbnailUrl?: string | null; driveUrl?: string | null; mediaType: "IMAGE" | "VIDEO"; category: string; sortOrder: number; isPortfolio: boolean; processingStatus: string; isCoupleSelected: boolean };
type StudioEvent = { id: string; title: string; coupleNames: string; coupleWhatsappNumber?: string | null; marriageDate: string; slug: string; isPublished: boolean; selectionsSubmittedAt?: string | null; coverImageUrl?: string | null; media: Media[]; faceClusters: Array<{ id: string; label: string }>; _count?: { media: number; guestEnrollments: number } };
type Hardware = { status: string; provider?: string; devices?: Array<{ name: string; generation?: string; memoryTotalMiB?: number; memoryUsedMiB?: number; utilizationPercent?: number; driverVersion?: string }>; faceProviders?: string[]; setupCommand?: string };
type DashboardData = { revenue: string; upcomingBookings: Booking[]; bookingRecords: Booking[]; paymentAlerts: Booking[]; events: number; mediaCount: number; storageBytes: string; worker: Hardware };
type ServicePackage = { id: string; title: string; category: string; subcategory: string; isAddOn: boolean; price: string | number; durationHours: number; deliverablesJson: string[]; isActive: boolean };
type IntegrationStatus = { storage: boolean; google: boolean; email: boolean; sms: boolean; whatsapp: boolean };

const tabs = [
  { id: "overview", label: "Overview", icon: Activity },
  { id: "bookings", label: "Bookings", icon: CalendarDays },
  { id: "galleries", label: "Events & galleries", icon: ImagePlus },
  { id: "services", label: "Services & pricing", icon: Package },
  { id: "content", label: "Site & branding", icon: Palette },
  { id: "integrations", label: "Integrations", icon: PlugZap },
  { id: "automation", label: "AI & automation", icon: Sparkles },
  { id: "users", label: "People", icon: Users },
] as const;
type Tab = (typeof tabs)[number]["id"];
const tabGroups = [
  { label: "Workspace", items: ["overview", "bookings", "galleries"] },
  { label: "Website", items: ["services", "content"] },
  { label: "System", items: ["integrations", "automation", "users"] },
] as const;

const humanBytes = (raw: string) => {
  const bytes = Number(raw);
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / 1024 ** unit).toFixed(unit ? 1 : 0)} ${units[unit]}`;
};

const categoryOptions = [
  ["WEDDING", "Wedding"],
  ["PRE_WEDDING", "Pre-wedding"],
  ["CANDID", "Candid"],
  ["CINEMATOGRAPHY", "Film"],
  ["EVENT", "Event"],
];
const mimeByExtension: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  mp4: "video/mp4",
  cr2: "image/x-canon-cr2",
  nef: "image/x-nikon-nef",
  arw: "image/x-sony-arw",
};

export function AdminDashboard() {
  const setPublicSettings = useUpdateStudioSettings();
  const { theme, setStudioTheme } = useStudioTheme();
  const [user, setUser] = useState<AdminUser | null>(null);
  const [tab, setTab] = useState<Tab>("overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [data, setData] = useState<DashboardData | null>(null);
  const [events, setEvents] = useState<StudioEvent[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [packages, setPackages] = useState<ServicePackage[]>([]);
  const [settings, setSettings] = useState<StudioSettings>(defaultStudioSettings);
  const [integrations, setIntegrations] = useState<IntegrationStatus | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<StudioEvent | null>(null);
  const [eventCredentials, setEventCredentials] = useState<{ id: string; slug: string; passcode: string; guestUrl: string; whatsappNumber: string; whatsappSent: boolean } | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploadProgress, setUploadProgress] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [blackoutDate, setBlackoutDate] = useState("");
  const [blackoutReason, setBlackoutReason] = useState("");
  const [category, setCategory] = useState("WEDDING");
  const [portfolioUpload, setPortfolioUpload] = useState(false);
  const [siteImageUploading, setSiteImageUploading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { user: account } = await apiFetch<{ user: AdminUser }>("/me");
      if (account.role !== "ADMIN") {
        setUser(account);
        setError("This account does not have studio administrator access.");
        return;
      }
      setUser(account);
      const [dashboard, eventList] = await Promise.all([
        apiFetch<DashboardData>("/admin/dashboard"),
        apiFetch<{ events: StudioEvent[] }>("/admin/events"),
      ]);
      setData(dashboard);
      setEvents(eventList.events);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 401) {
        setUser(null);
        setError("");
      } else {
        setError(cause instanceof Error ? cause.message : "The studio dashboard could not load.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void loadData(); }, [loadData]);

  async function submitAdminLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await apiFetch("/auth/login", apiJson("POST", { email: loginEmail.trim(), password: loginPassword }));
      setLoginPassword("");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Administrator sign-in failed.");
    } finally {
      setBusy(false);
    }
  }

  async function signOutAdmin() {
    setBusy(true);
    setError("");
    try {
      await apiFetch("/auth/logout", apiJson("POST"));
      setUser(null);
      setData(null);
      setEvents([]);
      setTab("overview");
      setNotice("You have been signed out.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not sign out.");
    } finally {
      setBusy(false);
    }
  }

  function selectTab(nextTab: Tab) {
    if (nextTab === "users") void openUsers();
    else if (nextTab === "services") void openServices();
    else if (nextTab === "content") void openContent();
    else if (nextTab === "integrations") void openIntegrations();
    else setTab(nextTab);
    setSidebarOpen(false);
  }

  async function loadEvent(eventId: string) {
    try {
      const result = await apiFetch<{ event: StudioEvent }>(`/admin/events/${eventId}`);
      setSelectedEvent(result.event);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Event details could not load.");
    }
  }

  async function reopenSelections(event: StudioEvent) {
    try {
      await apiFetch(`/admin/events/${event.id}/reopen-selections`, apiJson("POST"));
      setNotice("Album choices are open again for the couple.");
      await loadEvent(event.id);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The couple's album choices could not be reopened.");
    }
  }

  async function updateBooking(booking: Booking, status: "CONFIRMED" | "REJECTED") {
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/admin/bookings/${booking.id}/status`, apiJson("PATCH", { status }));
      setNotice(status === "CONFIRMED" ? "Booking confirmed and calendar sync completed." : "Booking request declined.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Booking status could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function updateBookingPayment(bookingId: string, event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ quotationSent: boolean; warning?: string }>(`/admin/bookings/${bookingId}/payment`, apiJson("PATCH", {
        agreedPrice: String(form.get("agreedPrice") ?? "").trim() || null,
        amountPaid: String(form.get("amountPaid") ?? "").trim(),
        paymentDueDate: String(form.get("paymentDueDate") ?? "").trim() || null,
      }));
      setNotice(result.quotationSent
        ? "Payment details saved. The quotation was sent automatically via WhatsApp."
        : result.warning
          ? `Payment details saved, but WhatsApp quotation was not sent: ${result.warning}`
          : "Payment details saved. WhatsApp quotation will send when the client has a phone number and WhatsApp is configured.");
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Payment details could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function createEvent(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await apiFetch<{ event: StudioEvent; couplePasscode: string; guestUrl: string }>(
        "/admin/events",
        apiJson("POST", {
          title: form.get("title"),
          coupleNames: form.get("coupleNames"),
          coupleWhatsappNumber: form.get("coupleWhatsappNumber"),
          marriageDate: form.get("marriageDate"),
          isPublished: false,
        }),
      );
      setEventCredentials({ id: result.event.id, slug: result.event.slug, passcode: result.couplePasscode, guestUrl: result.guestUrl, whatsappNumber: result.event.coupleWhatsappNumber ?? "", whatsappSent: false });
      setNotice("Private event created. Save the passcode now; it is only shown once.");
      formElement.reset();
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not create the event.");
    } finally {
      setBusy(false);
    }
  }

  async function sendCoupleWhatsApp() {
    if (!eventCredentials) return;
    setBusy(true);
    setError("");
    try {
      await apiFetch(`/admin/events/${eventCredentials.id}/send-couple-whatsapp`, apiJson("POST", { passcode: eventCredentials.passcode }));
      setEventCredentials({ ...eventCredentials, whatsappSent: true });
      setNotice("The couple's private gallery invitation was sent on WhatsApp.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The couple's WhatsApp invitation could not be sent.");
    } finally {
      setBusy(false);
    }
  }

  async function addBlackout(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    try {
      await apiFetch("/admin/blocked-dates", apiJson("POST", { date: blackoutDate, reason: blackoutReason }));
      setBlackoutDate("");
      setBlackoutReason("");
      setNotice("Blackout date added to availability.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not block this date.");
    }
  }

  async function changePublish(event: StudioEvent) {
    try {
      const result = await apiFetch<{ event: StudioEvent }>(`/admin/events/${event.id}`, apiJson("PATCH", { isPublished: !event.isPublished }));
      await loadEvent(event.id);
      await loadData();
      setNotice(result.event.isPublished ? "Guest link is live." : "Event gallery is now private.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Event visibility could not be changed.");
    }
  }

  async function syncFolder(event: StudioEvent, route: "sync" | "recluster") {
    setError("");
    try {
      const result = await apiFetch<{ taskId?: string }>(`/admin/events/${event.id}/${route}`, apiJson("POST"));
      setNotice(`${route === "sync" ? "Folder sync" : "Face reclustering"} queued${result.taskId ? ` (${result.taskId})` : ""}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The AI worker could not accept this job.");
    }
  }

  async function uploadFiles(files: FileList | null) {
    if (!selectedEvent || !files?.length) return;
    const list = Array.from(files);
    setBusy(true);
    setError("");
    let completed = 0;
    try {
      for (const file of list) {
        const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
        const contentType = mimeByExtension[extension];
        if (!contentType || file.size > 5_000_000_000) {
          throw new Error(`${file.name}: file type is unsupported or exceeds the 5 GB single-upload limit.`);
        }
        setUploadProgress(`Uploading ${completed + 1} of ${list.length}: ${file.name}`);
        const mediaType = extension === "mp4" ? "VIDEO" : "IMAGE";
        const common = {
          filename: file.name,
          contentType,
          mediaType,
          category,
          fileSizeBytes: file.size,
          isPortfolio: portfolioUpload,
        };
        const upload = await apiFetch<{ key: string; uploadUrl: string }>("/admin/events/" + selectedEvent.id + "/uploads/presign", apiJson("POST", common));
        const uploaded = await fetch(upload.uploadUrl, { method: "PUT", headers: { "content-type": contentType }, body: file });
        if (!uploaded.ok) throw new Error(`${file.name}: object storage rejected the upload (${uploaded.status}).`);
        await apiFetch(`/admin/events/${selectedEvent.id}/uploads/complete`, apiJson("POST", {
          ...common,
          key: upload.key,
        }));
        completed += 1;
      }
      setNotice(`${completed} file${completed === 1 ? "" : "s"} uploaded. Image processing and face clustering will continue in the background.`);
      await loadEvent(selectedEvent.id);
      await loadData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Some files could not be uploaded.");
    } finally {
      setBusy(false);
      setUploadProgress("");
    }
  }

  async function reorderAssets(next: Media[]) {
    if (!selectedEvent) return;
    setSelectedEvent({ ...selectedEvent, media: next });
    try {
      await apiFetch(`/admin/events/${selectedEvent.id}/reorder`, apiJson("PATCH", { mediaIds: next.map((item) => item.id) }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gallery order could not be saved.");
      await loadEvent(selectedEvent.id);
    }
  }

  async function updateRole(target: AdminUser, role: AdminUser["role"]) {
    try {
      await apiFetch(`/admin/users/${target.id}/role`, apiJson("PATCH", { role }));
      const { users: current } = await apiFetch<{ users: AdminUser[] }>("/admin/users");
      setUsers(current);
      setNotice(`${target.name}'s role is now ${role}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "User role could not be updated.");
    }
  }

  async function openUsers() {
    setTab("users");
    try {
      const { users: current } = await apiFetch<{ users: AdminUser[] }>("/admin/users");
      setUsers(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "User list could not load.");
    }
  }

  async function openServices() {
    setTab("services");
    try {
      const { packages: current } = await apiFetch<{ packages: ServicePackage[] }>("/admin/packages");
      setPackages(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Service packages could not load.");
    }
  }

  async function openContent() {
    setTab("content");
    try {
      const { settings: current } = await apiFetch<{ settings: StudioSettings }>("/admin/settings");
      setSettings(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Site settings could not load.");
    }
  }

  async function openIntegrations() {
    setTab("integrations");
    try {
      const { integrations: status } = await apiFetch<{ integrations: IntegrationStatus }>("/admin/integrations");
      setIntegrations(status);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Integration status could not load.");
    }
  }

  async function savePackage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    try {
      await apiFetch("/admin/packages", apiJson("POST", {
        title: form.get("title"),
        category: form.get("category"),
        subcategory: form.get("subcategory"),
        isAddOn: form.get("isAddOn") === "on",
        price: Number(form.get("price")),
        durationHours: Number(form.get("durationHours")),
        deliverablesJson: String(form.get("deliverables")).split("\n").map((item) => item.trim()).filter(Boolean),
      }));
      setNotice("Service collection created.");
      formElement.reset();
      const { packages: current } = await apiFetch<{ packages: ServicePackage[] }>("/admin/packages");
      setPackages(current);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Service collection could not be saved.");
    }
  }

  async function updatePackage(servicePackage: ServicePackage, values: Partial<ServicePackage>) {
    try {
      const { package: updated } = await apiFetch<{ package: ServicePackage }>(
        `/admin/packages/${servicePackage.id}`,
        apiJson("PATCH", values),
      );
      setPackages((current) => current.map((item) => item.id === updated.id ? updated : item));
      setNotice(`${updated.title} was updated.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Service package could not be updated.");
    }
  }

  async function saveSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const read = (key: keyof StudioSettings) => String(form.get(key) ?? "");
    const values: StudioSettings = {
      studioName: read("studioName"),
      logoLabel: read("logoLabel"),
      brandColor: read("brandColor"),
      contactEmail: read("contactEmail"),
      studioPhone: read("studioPhone"),
      personalEmail: read("personalEmail"),
      studioAddress: read("studioAddress"),
      mapUrl: read("mapUrl"),
      instagramUrl: read("instagramUrl"),
      youtubeUrl: read("youtubeUrl"),
      reelsUrl: read("reelsUrl"),
      clientFeedback: read("clientFeedback"),
      demoMode: form.get("demoMode") === "on",
      tagline: read("tagline"),
      heroEyebrow: read("heroEyebrow"),
      heroTitle: read("heroTitle"),
      heroAccent: read("heroAccent"),
      heroDescription: read("heroDescription"),
      heroImageUrl: read("heroImageUrl"),
      portfolioEyebrow: read("portfolioEyebrow"),
      portfolioTitle: read("portfolioTitle"),
      experienceEyebrow: read("experienceEyebrow"),
      experienceTitle: read("experienceTitle"),
    };
    try {
      const { settings: saved } = await apiFetch<{ settings: StudioSettings }>("/admin/settings", apiJson("PATCH", values));
      setSettings(saved);
      setPublicSettings(saved);
      setNotice("Site content and branding saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Site settings could not be saved.");
    }
  }

  async function uploadHeroImage(file: File | null) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Choose a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      setError("The homepage image must be 20 MB or smaller.");
      return;
    }
    setSiteImageUploading(true);
    setError("");
    setNotice("");
    try {
      const upload = await apiFetch<{ key: string; uploadUrl: string }>("/admin/site-images/presign", apiJson("POST", {
        filename: file.name,
        contentType: file.type,
        fileSizeBytes: file.size,
      }));
      const uploaded = await fetch(upload.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploaded.ok) throw new Error("The image could not be uploaded to storage.");
      const { assetUrl } = await apiFetch<{ assetUrl: string }>("/admin/site-images/complete", apiJson("POST", {
        key: upload.key,
        contentType: file.type,
        fileSizeBytes: file.size,
      }));
      setSettings((current) => ({ ...current, heroImageUrl: assetUrl }));
      setNotice("Homepage image uploaded. Save site content to publish the change.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Homepage image upload failed.");
    } finally {
      setSiteImageUploading(false);
    }
  }

  const pendingBookings = useMemo(() => data?.upcomingBookings.filter((booking) => booking.status === "PENDING") ?? [], [data]);
  const activeTab = tabs.find((item) => item.id === tab)!;

  return (
    <main className="admin-shell">
      <header className="admin-topbar">
        <div className="flex min-w-0 items-center gap-3">
          {user?.role === "ADMIN" && <button type="button" className="admin-menu-toggle md:hidden" onClick={() => setSidebarOpen((open) => !open)} aria-label={sidebarOpen ? "Close admin menu" : "Open admin menu"}>{sidebarOpen ? <X size={19} /> : <Menu size={19} />}</button>}
          <Link href="/" className="admin-brand-mark" aria-label="View public website">{settings.logoLabel}</Link>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold tracking-[.04em]">{settings.studioName}</p>
            <p className="admin-brand-caption text-[.55rem] uppercase tracking-[.17em] text-neutral-500">Studio control panel</p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {user?.role === "ADMIN" && <span className="hidden max-w-36 truncate text-xs text-neutral-500 lg:block">{user.name}</span>}
          <button type="button" className="admin-top-action" onClick={() => setStudioTheme(theme === "dark" ? "light" : "dark")} aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`} title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}<span className="hidden sm:inline">{theme === "dark" ? "Light theme" : "Dark theme"}</span>
          </button>
          <Link href="/" aria-label="View public website" className="admin-top-action admin-top-site-link"><ArrowUpRight size={15} /><span>View site</span></Link>
          {user?.role === "ADMIN" && <button type="button" aria-label="Sign out" disabled={busy} onClick={() => void signOutAdmin()} className="admin-top-action"><LogOut size={15} /><span className="hidden sm:inline">Sign out</span></button>}
        </div>
      </header>

      <div className="admin-workspace">
        {user?.role === "ADMIN" && <>
          {sidebarOpen && <button type="button" className="admin-sidebar-backdrop md:hidden" onClick={() => setSidebarOpen(false)} aria-label="Close admin menu" />}
          <aside className={`admin-sidebar ${sidebarOpen ? "is-open" : ""}`} aria-label="Studio administration">
            <div className="admin-sidebar-brand">
              <span className="eyebrow flex items-center gap-2"><Shield size={12} /> Workspace</span>
              <p className="mt-2 text-xs text-neutral-500">Manage your studio in one place.</p>
            </div>
            <nav className="grid gap-5" aria-label="Admin sections">
              {tabGroups.map((group) => <div key={group.label}>
                <p className="admin-nav-heading">{group.label}</p>
                <div className="grid gap-1">
                  {group.items.map((id) => {
                    const item = tabs.find((entry) => entry.id === id);
                    if (!item) return null;
                    return <button key={item.id} type="button" onClick={() => selectTab(item.id)} aria-current={tab === item.id ? "page" : undefined} className={`admin-nav-item ${tab === item.id ? "is-active" : ""}`}>
                      <item.icon size={16} /><span>{item.label}</span>{item.id === "bookings" && pendingBookings.length > 0 && <span className="admin-nav-count">{pendingBookings.length}</span>}
                    </button>;
                  })}
                </div>
              </div>)}
            </nav>
            <div className="admin-sidebar-bottom">
              <div className="admin-account-card">
                <span className="admin-account-avatar">{user.name.slice(0, 1).toUpperCase()}</span>
                <span className="min-w-0"><span className="block truncate text-xs">{user.name}</span><span className="mt-1 block text-[.55rem] uppercase tracking-[.13em] text-neutral-500">Administrator</span></span>
              </div>
              <Link href="/" className="admin-sidebar-link"><ArrowUpRight size={14} /> Open public website</Link>
            </div>
          </aside>
        </>}

        <section className="admin-content">
          <div className="admin-page-heading">
            <div>
              <p className="admin-breadcrumb">{user?.role === "ADMIN" ? `Studio / ${activeTab.label}` : "Studio / Secure access"}</p>
              <h1 className="display-title mt-2 text-3xl sm:text-4xl">{user?.role === "ADMIN" ? activeTab.label : user ? "Access restricted" : "Administrator sign in"}</h1>
              <p className="mt-2 text-xs text-neutral-500">{user?.role === "ADMIN" ? `Signed in as ${user.name}` : "A private workspace for bookings, galleries, services and site content."}</p>
            </div>
            {user?.role === "ADMIN" && <button onClick={() => void loadData()} className="outline-button self-start"><RefreshCw size={13} /> Refresh</button>}
          </div>

          {error && <div role="alert" className="mb-5 flex items-start justify-between gap-3 border border-red-900/70 bg-red-950/30 p-4 text-sm text-red-200">{error}<button onClick={() => setError("")} aria-label="Dismiss error"><X size={15} /></button></div>}
          {notice && <div role="status" className="mb-5 flex items-center justify-between border border-gold/30 bg-gold/[.06] p-3 text-sm text-gold">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss notice"><X size={14} /></button></div>}
          {loading && <div className="grid min-h-60 place-items-center border border-line bg-panel"><LoaderCircle className="animate-spin text-gold" /></div>}

          {!loading && !user && <div className="admin-login-layout">
            <div className="admin-login-intro">
              <span className="eyebrow flex items-center gap-2"><Shield size={12} /> Private studio workspace</span>
              <h2 className="display-title mt-5 text-4xl leading-tight sm:text-5xl">Your studio,<br />beautifully in order.</h2>
              <p className="mt-4 max-w-md text-sm leading-7 text-neutral-500">Manage bookings, event galleries, packages, website content, team access and integrations from one dedicated dashboard.</p>
              <div className="mt-8 grid gap-3 text-xs text-neutral-500 sm:grid-cols-2">
                {["Edit public packages & pricing", "Publish studio content", "Manage private galleries", "Review client inquiries"].map((item) => <span key={item} className="flex items-center gap-2"><Check size={14} className="text-gold" />{item}</span>)}
              </div>
            </div>
            <form onSubmit={submitAdminLogin} className="admin-login-form">
              <LockKeyhole className="text-gold" size={21} />
              <h2 className="display-title mt-3 text-2xl">Sign in to admin</h2>
              <p className="mt-1 text-xs text-neutral-500">Use an account with the administrator role.</p>
              <label className="mt-6 grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">Email address<input type="email" autoComplete="username" value={loginEmail} onChange={(event) => setLoginEmail(event.target.value)} className="field normal-case tracking-normal" required /></label>
              <label className="mt-4 grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">Password<input type="password" autoComplete="current-password" value={loginPassword} onChange={(event) => setLoginPassword(event.target.value)} className="field normal-case tracking-normal" required /></label>
              <button type="submit" disabled={busy} className="gold-button mt-6 w-full">{busy ? "Signing in…" : "Sign in to workspace"} <ArrowRight size={14} /></button>
              <p className="mt-5 text-center text-[.62rem] text-neutral-600">Need a client account? <Link href="/portal" className="text-gold hover:underline">Go to client sign in</Link></p>
            </form>
          </div>}

          {!loading && user && user.role !== "ADMIN" && <div className="admin-login-form max-w-xl">
            <LockKeyhole className="text-gold" size={21} /><h2 className="display-title mt-3 text-2xl">Administrator access required.</h2>
            <p className="mt-2 text-sm leading-6 text-neutral-500">The signed-in account does not have permission to manage this studio.</p>
            <button type="button" disabled={busy} onClick={() => void signOutAdmin()} className="outline-button mt-5"><LogOut size={14} /> Sign out and switch account</button>
          </div>}

          {!loading && user?.role === "ADMIN" && (
            <div className="min-w-0">
              <div className="mb-5 flex items-center gap-2"><activeTab.icon size={16} className="text-gold" /><h2 className="text-xs uppercase tracking-[.16em] text-neutral-300">{activeTab.label}</h2></div>
              {tab === "overview" && data && <Overview data={data} pendingCount={pendingBookings.length} onOpenBookings={() => selectTab("bookings")} />}
              {tab === "bookings" && <Bookings bookings={data?.bookingRecords ?? []} busy={busy} onUpdate={updateBooking} onUpdatePayment={updateBookingPayment} onBlackout={addBlackout} blackoutDate={blackoutDate} setBlackoutDate={setBlackoutDate} blackoutReason={blackoutReason} setBlackoutReason={setBlackoutReason} />}
              {tab === "galleries" && <Galleries events={events} selectedEvent={selectedEvent} credentials={eventCredentials} onCreate={createEvent} onOpen={loadEvent} onClose={() => { setSelectedEvent(null); setEventCredentials(null); }} onSendWhatsApp={sendCoupleWhatsApp} onPublish={changePublish} onReopenSelections={reopenSelections} onFiles={uploadFiles} busy={busy} uploadProgress={uploadProgress} category={category} setCategory={setCategory} portfolioUpload={portfolioUpload} setPortfolioUpload={setPortfolioUpload} onReorder={reorderAssets} onSync={syncFolder} />}
              {tab === "services" && <Services packages={packages} onCreate={savePackage} onUpdate={updatePackage} />}
              {tab === "content" && <ContentEditor settings={settings} onSave={saveSettings} onUploadHeroImage={uploadHeroImage} uploadingImage={siteImageUploading} />}
              {tab === "integrations" && <Integrations status={integrations} />}
              {tab === "automation" && <Automation data={data} events={events} onSync={syncFolder} />}
              {tab === "users" && <People users={users} onRole={updateRole} />}
            </div>
          )}
          <footer className="admin-footer">{settings.studioName} · Private administration</footer>
        </section>
      </div>
    </main>
  );
}

function Overview({ data, pendingCount, onOpenBookings }: { data: DashboardData; pendingCount: number; onOpenBookings: () => void }) {
  const dateAlerts = data.upcomingBookings.filter((booking) => {
    const eventDate = Date.parse(`${booking.eventDate.slice(0, 10)}T00:00:00Z`);
    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);
    const daysUntil = Math.round((eventDate - today.getTime()) / 86_400_000);
    return daysUntil >= 0 && daysUntil <= 7;
  });
  const tiles = [
    { title: "Confirmed revenue", value: `$${Number(data.revenue).toLocaleString()}`, icon: Activity },
    { title: "Upcoming shoots", value: String(data.upcomingBookings.length), icon: CalendarDays },
    { title: "Curated assets", value: data.mediaCount.toLocaleString(), icon: ImagePlus },
    { title: "Storage tracked", value: humanBytes(data.storageBytes), icon: HardDrive },
  ];
  return (
    <div className="grid gap-5">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{tiles.map((tile) => <div key={tile.title} className="border border-line bg-panel p-5"><div className="flex items-center justify-between text-neutral-600"><span className="text-[.58rem] uppercase tracking-[.13em]">{tile.title}</span><tile.icon size={15} className="text-gold/70" /></div><p className="display-title mt-5 text-3xl">{tile.value}</p></div>)}</div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="border border-amber-400/20 bg-amber-400/[.035] p-5" aria-label="Upcoming date alerts">
          <span className="eyebrow flex items-center gap-2"><CalendarDays size={13} /> Date alerts · next 7 days</span>
          <p className="display-title mt-3 text-3xl">{dateAlerts.length} <span className="text-base text-neutral-500">event{dateAlerts.length === 1 ? "" : "s"}</span></p>
          <div className="mt-4 grid gap-2">{dateAlerts.map((booking) => <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs"><span>{booking.user.name} · {booking.package.title}</span><span className="text-amber-300">{new Date(`${booking.eventDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" })}</span></div>)}</div>
          {!dateAlerts.length && <p className="mt-3 text-xs text-neutral-600">No shoots scheduled in the next seven days.</p>}
        </section>
        <section className="border border-line bg-panel p-5" aria-label="Payment reminders">
          <span className="eyebrow flex items-center gap-2"><Activity size={13} /> Payment reminders</span>
          <div className="mt-4 grid gap-2">{data.paymentAlerts.map((booking) => {
            const dueDate = booking.paymentDueDate ? Date.parse(`${booking.paymentDueDate.slice(0, 10)}T00:00:00Z`) : 0;
            const today = new Date();
            today.setUTCHours(0, 0, 0, 0);
            const overdue = dueDate < today.getTime();
            return <div key={booking.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs">
              <span>{booking.user.name} · {booking.package.title}<span className="mt-1 block text-neutral-600">${Number(booking.agreedPrice).toLocaleString()} total · ${Number(booking.amountPaid).toLocaleString()} paid</span></span>
              <span className={overdue ? "text-red-300" : "text-amber-300"}>{overdue ? "Overdue" : "Due"} · {booking.paymentDueDate ? new Date(`${booking.paymentDueDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" }) : ""}</span>
            </div>;
          })}</div>
          {!data.paymentAlerts.length && <p className="mt-3 text-xs text-neutral-600">No unpaid invoices are overdue or due within seven days.</p>}
          <button type="button" onClick={onOpenBookings} className="mt-4 text-[.58rem] uppercase tracking-[.14em] text-gold">Manage bookings <ArrowRight size={12} className="inline" /></button>
        </section>
      </div>
      <div className="grid gap-5 xl:grid-cols-[1.2fr_.8fr]">
        <div className="border border-line bg-panel p-5 sm:p-6">
          <div className="flex items-center justify-between"><div><span className="eyebrow">On the horizon</span><h3 className="display-title mt-2 text-2xl">Next celebrations</h3></div><button onClick={onOpenBookings} className="text-[.58rem] uppercase tracking-[.14em] text-gold">View all <ArrowRight size={12} className="inline" /></button></div>
          <div className="mt-5 grid gap-2">{data.upcomingBookings.slice(0, 5).map((booking) => <div key={booking.id} className="flex flex-wrap items-center justify-between gap-3 border border-line bg-[#080808] px-4 py-3"><div><p className="text-xs text-white">{booking.user.name} · {booking.package.title}</p><p className="mt-1 text-[.62rem] text-neutral-600">{new Date(`${booking.eventDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" })} · {booking.timeSlot} · {booking.venue}</p></div><span className={`status-pill ${booking.status === "PENDING" ? "text-amber-300" : "text-gold"}`}>{booking.status}</span></div>)}</div>
          {!data.upcomingBookings.length && <p className="py-8 text-center text-xs text-neutral-600">No upcoming celebrations are on the calendar.</p>}
        </div>
        <div className="border border-line bg-panel p-5 sm:p-6">
          <span className="eyebrow flex items-center gap-2"><Cpu size={13} /> Compute status</span>
          <div className="mt-5 flex items-center gap-3"><span className={`h-2 w-2 rounded-full ${data.worker.status === "gpu" ? "bg-emerald-400" : "bg-amber-300"}`} /><h3 className="display-title text-2xl">{data.worker.status === "gpu" ? "CUDA ready" : data.worker.status === "cpu" ? "CPU fallback" : "Worker unavailable"}</h3></div>
          <p className="mt-2 text-xs text-neutral-600">{data.worker.provider ?? "No hardware telemetry received"}</p>
          {data.worker.devices?.map((device) => <div key={device.name} className="mt-4 border border-line bg-[#080808] p-4"><p className="text-xs text-neutral-200">{device.name}</p><p className="mt-1 text-[.62rem] text-neutral-600">{device.generation} {device.memoryTotalMiB ? `· ${device.memoryUsedMiB} / ${device.memoryTotalMiB} MiB` : ""}</p></div>)}
          <p className="mt-5 border-t border-line pt-4 text-[.62rem] leading-5 text-neutral-600">AI workload uses InsightFace buffalo_l with CPU fallback when CUDA is unavailable.</p>
        </div>
      </div>
      {pendingCount > 0 && <button onClick={onOpenBookings} className="flex items-center gap-3 border border-gold/25 bg-gold/[.05] p-4 text-left text-xs text-gold"><CalendarDays size={15} /> {pendingCount} booking request{pendingCount === 1 ? "" : "s"} need a response <ArrowRight size={13} className="ml-auto" /></button>}
    </div>
  );
}

function Bookings({
  bookings, busy, onUpdate, onUpdatePayment, onBlackout, blackoutDate, setBlackoutDate, blackoutReason, setBlackoutReason,
}: {
  bookings: Booking[];
  busy: boolean;
  onUpdate: (booking: Booking, status: "CONFIRMED" | "REJECTED") => void;
  onUpdatePayment: (bookingId: string, event: React.FormEvent<HTMLFormElement>) => void;
  onBlackout: (event: React.FormEvent<HTMLFormElement>) => void;
  blackoutDate: string;
  setBlackoutDate: (value: string) => void;
  blackoutReason: string;
  setBlackoutReason: (value: string) => void;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_320px]">
      <div className="border border-line bg-panel p-5">
        <span className="eyebrow">Client relationship manager</span><h3 className="display-title mt-2 text-2xl">Bookings & payments</h3>
        <p className="mt-2 text-[.62rem] leading-5 text-neutral-600">Latest 100 client bookings, including completed and past events. Any client-suggested budget is negotiable and is not a confirmed quote.</p>
        <div className="mt-5 grid gap-3">{bookings.map((booking) => <div key={booking.id} className="flex flex-col justify-between gap-4 border border-line bg-[#080808] p-4 sm:flex-row sm:items-start">
          <div className="min-w-0 flex-1">
            <p className="text-xs">{booking.user.name} · {booking.package.title}</p>
            <p className="mt-1 text-[.62rem] text-neutral-600">{new Date(`${booking.eventDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "long" })} · {booking.timeSlot} · {booking.venue}</p>
            <span className="status-pill mt-2">{booking.status}</span>
            <div className="mt-4 grid gap-3 border-t border-line pt-3 text-[.65rem] sm:grid-cols-2">
              <div>
                <p className="text-neutral-300">Published package · ${Number(booking.package.price).toLocaleString()}</p>
                <p className="mt-1 text-neutral-600">{booking.package.durationHours} hours · {booking.package.deliverablesJson.join(" · ")}</p>
              </div>
              <div>
                <p className="text-neutral-300">Requested add-ons</p>
                {booking.requestedServicesJson?.length
                  ? booking.requestedServicesJson.map((service) => <p key={service.id} className="mt-1 text-neutral-600">{service.subcategory} — ${Number(service.price).toLocaleString()}</p>)
                  : <p className="mt-1 text-neutral-600">None selected</p>}
              </div>
            </div>
            {booking.suggestedPrice != null && <p className="mt-3 text-[.68rem] text-gold">Client suggested budget (negotiable): ${Number(booking.suggestedPrice).toLocaleString()}</p>}
            {booking.notes && <p className="mt-3 whitespace-pre-wrap text-[.68rem] leading-5 text-neutral-400"><span className="text-neutral-300">Custom requests: </span>{booking.notes}</p>}
            <form onSubmit={(event) => onUpdatePayment(booking.id, event)} className="mt-4 grid gap-3 border-t border-line pt-4 sm:grid-cols-2 xl:grid-cols-4">
              <label className="grid gap-1 text-[.58rem] uppercase tracking-[.12em] text-neutral-500">Agreed total<input name="agreedPrice" type="number" min="0" max="99999999" step="0.01" defaultValue={booking.agreedPrice ?? ""} className="field text-xs normal-case tracking-normal" placeholder="Not set" /></label>
              <label className="grid gap-1 text-[.58rem] uppercase tracking-[.12em] text-neutral-500">Amount paid<input name="amountPaid" type="number" min="0" max="99999999" step="0.01" defaultValue={Number(booking.amountPaid ?? 0).toFixed(2)} className="field text-xs normal-case tracking-normal" required /></label>
              <label className="grid gap-1 text-[.58rem] uppercase tracking-[.12em] text-neutral-500">Payment due date<input name="paymentDueDate" type="date" defaultValue={booking.paymentDueDate?.slice(0, 10) ?? ""} className="field text-xs normal-case tracking-normal" /></label>
              <button type="submit" disabled={busy} className="outline-button self-end !px-3 !py-2"><Check size={12} /> Save payment</button>
              <p className="text-[.58rem] text-neutral-600 sm:col-span-2 xl:col-span-4">Manual payment tracking only. Saved totals, payments and due dates appear in the client portal; online checkout is not configured.</p>
            </form>
          </div>
          {booking.status === "PENDING" && <div className="flex shrink-0 gap-2"><button disabled={busy} onClick={() => onUpdate(booking, "REJECTED")} className="outline-button !px-3 !py-2">Decline</button><button disabled={busy} onClick={() => onUpdate(booking, "CONFIRMED")} className="gold-button !px-3 !py-2"><Check size={12} /> Confirm</button></div>}
        </div>)}</div>
        {!bookings.length && <p className="py-8 text-center text-xs text-neutral-600">There are no client bookings yet.</p>}
      </div>
      <div className="grid content-start gap-5">
        <form onSubmit={onBlackout} className="border border-line bg-panel p-5">
          <span className="eyebrow">Availability control</span><h3 className="display-title mt-2 text-2xl">Block a date.</h3>
          <input type="date" value={blackoutDate} onChange={(event) => setBlackoutDate(event.target.value)} className="field mt-5 text-xs" required />
          <input value={blackoutReason} onChange={(event) => setBlackoutReason(event.target.value)} className="field mt-2 text-xs" placeholder="Reason shown to clients" minLength={2} maxLength={300} required />
          <button className="outline-button mt-3 w-full"><Plus size={13} /> Add blackout date</button>
        </form>
      </div>
    </div>
  );
}

function Services({
  packages, onCreate, onUpdate,
}: {
  packages: ServicePackage[];
  onCreate: (event: React.FormEvent<HTMLFormElement>) => void;
  onUpdate: (servicePackage: ServicePackage, values: Partial<ServicePackage>) => void;
}) {
  return (
    <div className="grid gap-5">
      <form onSubmit={onCreate} className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow">Service menu</span><h3 className="display-title mt-2 text-2xl">Add a collection.</h3>
        <div className="mt-4 grid gap-2 sm:grid-cols-2">
          <input name="title" className="field text-xs" placeholder="Collection name" required minLength={2} />
          <input name="category" className="field text-xs" placeholder="Category (Wedding, Pre-wedding…)" defaultValue="Wedding" required />
          <input name="subcategory" className="field text-xs" placeholder="Ritual or subcategory (Haldi, Mehndi…)" defaultValue="General" required />
          <label className="flex items-center gap-2 border border-line px-3 text-xs text-neutral-400"><input type="checkbox" name="isAddOn" className="accent-[#d4af37]" /> Optional client-selected add-on</label>
          <input name="price" type="number" min="1" step="0.01" className="field text-xs" placeholder="Price" required />
          <input name="durationHours" type="number" min="1" max="72" className="field text-xs" placeholder="Coverage hours" required />
          <textarea name="deliverables" rows={3} className="field text-xs sm:col-span-2" placeholder="Deliverables, one per line" required />
          <button type="submit" className="gold-button sm:col-span-2"><Plus size={13} /> Create collection</button>
        </div>
      </form>
      <section className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow">Packages visible on the public site</span><h3 className="display-title mt-2 text-2xl">Collections & pricing.</h3>
        <p className="mt-2 text-[.62rem] leading-5 text-neutral-600">Only published packages and their saved deliverables appear in the inquiry form. Update a package here to change its public offer and starting price.</p>
        <div className="mt-5 grid gap-3">
          {packages.map((servicePackage) => (
            <form key={servicePackage.id} onSubmit={(event) => {
              event.preventDefault();
              const form = new FormData(event.currentTarget);
              onUpdate(servicePackage, {
                title: String(form.get("title")),
                category: String(form.get("category")),
                subcategory: String(form.get("subcategory")),
                price: Number(form.get("price")),
                durationHours: Number(form.get("durationHours")),
                deliverablesJson: String(form.get("deliverables")).split("\n").map((item) => item.trim()).filter(Boolean),
              });
            }} className="border border-line bg-[#080808] p-4">
              <div className="mb-3 flex items-center justify-between gap-3">
                <p className="text-xs text-neutral-300">{servicePackage.title} · {servicePackage.category} / {servicePackage.subcategory}{servicePackage.isAddOn ? " · optional add-on" : ""}</p>
                <label className="flex items-center gap-2 text-[.62rem] text-neutral-500">
                  <input type="checkbox" checked={servicePackage.isActive} onChange={(event) => onUpdate(servicePackage, { isActive: event.target.checked })} className="accent-[#d4af37]" />
                  {servicePackage.isActive ? "Published" : "Hidden"}
                </label>
              </div>
              <div className="grid gap-2 sm:grid-cols-2">
                <input name="title" className="field text-xs" defaultValue={servicePackage.title} aria-label="Collection name" required minLength={2} />
                <input name="category" className="field text-xs" defaultValue={servicePackage.category} aria-label="Category" required />
                <input name="subcategory" className="field text-xs" defaultValue={servicePackage.subcategory} aria-label="Ritual or subcategory" required />
                <label className="flex items-center gap-2 border border-line px-3 text-xs text-neutral-400"><input type="checkbox" name="isAddOn" defaultChecked={servicePackage.isAddOn} className="accent-[#d4af37]" /> Optional add-on</label>
                <input name="price" type="number" min="1" step="0.01" className="field text-xs" defaultValue={Number(servicePackage.price)} aria-label="Price" required />
                <input name="durationHours" type="number" min="1" max="72" className="field text-xs" defaultValue={servicePackage.durationHours} aria-label="Coverage hours" required />
                <textarea name="deliverables" rows={3} className="field text-xs sm:col-span-2" defaultValue={servicePackage.deliverablesJson.join("\n")} aria-label="Deliverables, one per line" required />
                <button type="submit" className="outline-button sm:col-span-2"><Check size={13} /> Save changes</button>
              </div>
            </form>
          ))}
        </div>
        {!packages.length && <p className="py-8 text-center text-xs text-neutral-600">No collections yet. Create one above to show it on the website.</p>}
      </section>
    </div>
  );
}

function ContentEditor({ settings, onSave, onUploadHeroImage, uploadingImage }: {
  settings: StudioSettings;
  onSave: (event: React.FormEvent<HTMLFormElement>) => void;
  onUploadHeroImage: (file: File | null) => void;
  uploadingImage: boolean;
}) {
  const [draft, setDraft] = useState(settings);
  useEffect(() => setDraft(settings), [settings]);
  const field = (key: Exclude<keyof StudioSettings, "demoMode">, label: string, help?: string) => (
    <label className="grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">
      {label}
      <input
        name={key}
        value={draft[key]}
        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
        className="field normal-case tracking-normal"
        required={!["contactEmail", "personalEmail", "studioAddress", "mapUrl", "instagramUrl", "youtubeUrl", "reelsUrl", "heroImageUrl"].includes(key)}
        type={key === "contactEmail" || key === "personalEmail" ? "email" : ["mapUrl", "instagramUrl", "youtubeUrl", "reelsUrl", "heroImageUrl"].includes(key) ? "url" : "text"}
      />
      {help && <span className="normal-case tracking-normal text-neutral-700">{help}</span>}
    </label>
  );
  return (
    <form onSubmit={onSave} className="grid gap-5">
      <section className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow">Brand identity</span><h3 className="display-title mt-2 text-2xl">Studio profile.</h3>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {field("studioName", "Studio name")}
          {field("logoLabel", "Logo monogram", "One to six characters shown in the navigation mark.")}
          {field("tagline", "Studio tagline")}
          {field("contactEmail", "Official public email")}
          {field("studioPhone", "Studio mobile number")}
          {field("personalEmail", "Personal/public email")}
          <label className="grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">
            Brand accent color
            <input name="brandColor" type="color" value={draft.brandColor} onChange={(event) => setDraft((current) => ({ ...current, brandColor: event.target.value }))} className="h-12 w-full border border-line bg-[#080808] p-1" />
          </label>
        </div>
      </section>
      <section className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow">Homepage editor</span><h3 className="display-title mt-2 text-2xl">Words visitors see.</h3>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          {field("heroEyebrow", "Hero eyebrow")}
          {field("heroTitle", "Hero heading")}
          {field("heroAccent", "Hero italic accent")}
          {field("heroDescription", "Hero description")}
          {field("heroImageUrl", "Hero image URL", "Use an image URL visible to your website visitors.")}
          <label className="grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">
            Upload homepage image
            <input type="file" accept="image/jpeg,image/png,image/webp" disabled={uploadingImage} onChange={(event) => onUploadHeroImage(event.currentTarget.files?.[0] ?? null)} className="field text-xs normal-case tracking-normal file:mr-3 file:border-0 file:bg-glass file:px-3 file:py-2 file:text-xs file:text-gold" />
            <span className="normal-case tracking-normal text-neutral-700">{uploadingImage ? "Uploading image…" : "JPEG, PNG or WebP · max 20 MB. The uploaded URL fills the field; save below to publish."}</span>
          </label>
          {field("portfolioEyebrow", "Portfolio eyebrow")}
          {field("portfolioTitle", "Portfolio heading")}
          {field("experienceEyebrow", "Experience eyebrow")}
          {field("experienceTitle", "Experience heading")}
        </div>
        <div className="mt-6 border-t border-line pt-5">
          <p className="eyebrow">Contact & social footer</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {field("studioAddress", "Studio address")}
            {field("mapUrl", "Map link")}
            {field("instagramUrl", "Instagram profile URL", "Use the official public profile URL, such as https://instagram.com/your-handle.")}
            {field("youtubeUrl", "YouTube channel URL", "Use the studio’s public channel URL.")}
            {field("reelsUrl", "Reels / short-video URL", "Optional: link to the studio’s reels page or a featured reel.")}
          </div>
          <p className="mt-4 text-[.62rem] leading-5 text-neutral-600">These links are blank until you add the studio’s real profiles. Empty links are allowed and stay hidden from visitors.</p>
          <label className="mt-4 grid gap-2 text-[.62rem] uppercase tracking-[.12em] text-neutral-500">
            Verified couple feedback
            <textarea name="clientFeedback" value={draft.clientFeedback} onChange={(event) => setDraft((current) => ({ ...current, clientFeedback: event.target.value }))} rows={7} maxLength={8000} className="field normal-case tracking-normal" placeholder="One verified review per line: Their exact words | Couple names | Celebration" />
            <span className="normal-case tracking-normal text-neutral-700">Only publish feedback you have permission to share. Format each line as: quote | couple names | celebration.</span>
          </label>
          <label className="mt-5 flex items-center gap-3 text-xs text-neutral-400"><input type="checkbox" name="demoMode" defaultChecked={settings.demoMode} className="accent-[#d4af37]" /> Enable testing-only demo behavior</label>
        </div>
        <button type="submit" className="gold-button mt-6"><Check size={13} /> Save and publish content</button>
      </section>
    </form>
  );
}

function Integrations({ status }: { status: IntegrationStatus | null }) {
  const integrations = [
    { key: "storage", label: "Media storage (S3)", variables: "S3_BUCKET, S3_REGION, S3_ACCESS_KEY_ID, S3_SECRET_ACCESS_KEY" },
    { key: "google", label: "Google Calendar & Drive", variables: "GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN" },
    { key: "email", label: "Email delivery", variables: "SMTP_HOST, SMTP_USER, SMTP_PASSWORD, SMTP_FROM" },
    { key: "sms", label: "SMS notifications", variables: "TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM" },
    { key: "whatsapp", label: "WhatsApp delivery", variables: "WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID" },
  ] as const;
  return (
    <section className="border border-line bg-panel p-5 sm:p-7">
      <span className="eyebrow">Connection status</span><h3 className="display-title mt-2 text-2xl">Connected services.</h3>
      <p className="mt-3 text-xs leading-6 text-neutral-500">Credentials stay in your private <code>.env</code> file and are never displayed here. Update a value there and restart the API service to apply changes.</p>
      <div className="mt-5 grid gap-2">
        {integrations.map((item) => {
          const configured = status?.[item.key] ?? false;
          return <div key={item.key} className="flex flex-col justify-between gap-3 border border-line bg-[#080808] p-4 sm:flex-row sm:items-center"><div><p className="text-xs text-neutral-200">{item.label}</p><p className="mt-1 break-words text-[.58rem] text-neutral-600">{item.variables}</p></div><span className={`status-pill shrink-0 ${configured ? "text-emerald-300" : "text-amber-300"}`}>{status ? configured ? "Configured" : "Needs setup" : "Checking"}</span></div>;
        })}
      </div>
    </section>
  );
}

function Galleries({
  events, selectedEvent, credentials, onCreate, onOpen, onClose, onSendWhatsApp, onPublish, onReopenSelections, onFiles, busy, uploadProgress,
  category, setCategory, portfolioUpload, setPortfolioUpload, onReorder, onSync,
}: {
  events: StudioEvent[];
  selectedEvent: StudioEvent | null;
  credentials: { id: string; slug: string; passcode: string; guestUrl: string; whatsappNumber: string; whatsappSent: boolean } | null;
  onCreate: (event: React.FormEvent<HTMLFormElement>) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onSendWhatsApp: () => void;
  onPublish: (event: StudioEvent) => void;
  onReopenSelections: (event: StudioEvent) => void;
  onFiles: (files: FileList | null) => void;
  busy: boolean;
  uploadProgress: string;
  category: string;
  setCategory: (value: string) => void;
  portfolioUpload: boolean;
  setPortfolioUpload: (value: boolean) => void;
  onReorder: (media: Media[]) => void;
  onSync: (event: StudioEvent, route: "sync" | "recluster") => void;
}) {
  return (
    <div className="grid gap-5">
      {credentials && <div className="relative grid gap-5 border border-gold/30 bg-[#100f09] p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:p-7"><button onClick={onClose} className="absolute right-3 top-3 text-neutral-600 hover:text-white" aria-label="Close event credentials"><X size={16} /></button><div><span className="eyebrow">Save these private credentials now</span><h3 className="display-title mt-3 text-2xl">Couple passcode: <span className="text-gold">{credentials.passcode}</span></h3><p className="mt-2 text-xs text-neutral-500">Event code: {credentials.slug}</p><a href={credentials.guestUrl} className="mt-2 inline-block text-xs text-gold underline underline-offset-4">{credentials.guestUrl}</a>{credentials.whatsappNumber && <div className="mt-4"><button type="button" disabled={busy || credentials.whatsappSent} onClick={onSendWhatsApp} className="outline-button !px-3 !py-2 disabled:cursor-not-allowed disabled:opacity-60"><MessageCircle size={13} />{credentials.whatsappSent ? `Invitation sent to ${credentials.whatsappNumber}` : `Send passcode via WhatsApp to ${credentials.whatsappNumber}`}</button><p className="mt-2 max-w-lg text-[.58rem] leading-5 text-neutral-600">This sends the private passcode to the number entered for the couple. Confirm the number before sending.</p></div>}</div><QRCodeSVG value={credentials.guestUrl} size={112} bgColor="#0A0A0A" fgColor="#D4AF37" level="M" /></div>}
      {!selectedEvent && <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <form onSubmit={onCreate} className="h-fit border border-line bg-panel p-5">
          <span className="eyebrow">Create private event</span><h3 className="display-title mt-2 text-2xl">A new chapter.</h3>
          <div className="mt-5 grid gap-2"><input name="title" className="field text-xs" placeholder="Event title" required minLength={2} /><input name="coupleNames" className="field text-xs" placeholder="Couple names" required minLength={2} /><input name="coupleWhatsappNumber" type="tel" className="field text-xs" placeholder="Couple WhatsApp (+ country code)" pattern="\+?[1-9][0-9]{7,14}" /><input name="marriageDate" type="date" className="field text-xs" required /><button disabled={busy} className="gold-button mt-2 w-full"><FolderPlus size={14} /> Create private event</button></div>
          <p className="mt-4 text-[.6rem] leading-5 text-neutral-600">Creates a unique couple code, one-time passcode and guest QR link. Add a verified WhatsApp number to send the private passcode; Drive folders are created when Google is configured.</p>
        </form>
        <div className="border border-line bg-panel p-5">
          <span className="eyebrow">Your event archive</span><h3 className="display-title mt-2 text-2xl">Celebrations.</h3>
          <div className="mt-5 grid gap-2">{events.map((event) => <button key={event.id} onClick={() => onOpen(event.id)} className="flex items-center justify-between gap-4 border border-line bg-[#080808] p-4 text-left transition hover:border-gold/40"><div><p className="text-xs text-white">{event.title}</p><p className="mt-1 text-[.62rem] text-neutral-600">{event.coupleNames} · {new Date(`${event.marriageDate.slice(0, 10)}T00:00:00`).toLocaleDateString(undefined, { dateStyle: "medium" })} · {event._count?.media ?? 0} assets</p></div><div className="flex items-center gap-2"><span className="status-pill">{event.isPublished ? "LIVE" : "PRIVATE"}</span><ChevronRight size={14} className="text-neutral-600" /></div></button>)}</div>
          {!events.length && <p className="py-7 text-center text-xs text-neutral-600">Create your first event to begin.</p>}
        </div>
      </div>}
      {selectedEvent && <EventGallery event={selectedEvent} onClose={onClose} onPublish={onPublish} onReopenSelections={onReopenSelections} onFiles={onFiles} busy={busy} uploadProgress={uploadProgress} category={category} setCategory={setCategory} portfolioUpload={portfolioUpload} setPortfolioUpload={setPortfolioUpload} onReorder={onReorder} onSync={onSync} />}
    </div>
  );
}

function EventGallery({
  event, onClose, onPublish, onReopenSelections, onFiles, busy, uploadProgress, category, setCategory, portfolioUpload, setPortfolioUpload, onReorder, onSync,
}: {
  event: StudioEvent;
  onClose: () => void;
  onPublish: (event: StudioEvent) => void;
  onReopenSelections: (event: StudioEvent) => void;
  onFiles: (files: FileList | null) => void;
  busy: boolean;
  uploadProgress: string;
  category: string;
  setCategory: (value: string) => void;
  portfolioUpload: boolean;
  setPortfolioUpload: (value: boolean) => void;
  onReorder: (media: Media[]) => void;
  onSync: (event: StudioEvent, route: "sync" | "recluster") => void;
}) {
  function dragEnd({ active, over }: DragEndEvent) {
    if (!over || active.id === over.id) return;
    const oldIndex = event.media.findIndex((asset) => asset.id === active.id);
    const newIndex = event.media.findIndex((asset) => asset.id === over.id);
    onReorder(arrayMove(event.media, oldIndex, newIndex));
  }
  return (
    <div className="border border-line bg-panel p-5 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div><button onClick={onClose} className="mb-3 text-[.58rem] uppercase tracking-[.13em] text-neutral-600 hover:text-gold">← All events</button><span className="eyebrow">Event gallery</span><h3 className="display-title mt-2 text-3xl">{event.title}</h3><p className="mt-1 text-xs text-neutral-600">{event.coupleNames} · {event.media.length} assets · {event.faceClusters.length} face clusters</p></div>
        <div className="flex flex-wrap gap-2"><a className="outline-button !px-3 !py-2" href={`${API_URL}/api/admin/events/${event.id}/selections.csv`}><ArrowDownToLine size={12} /> Album CSV</a>{event.selectionsSubmittedAt && <button onClick={() => onReopenSelections(event)} className="outline-button !px-3 !py-2">Reopen album choices</button>}<button onClick={() => onPublish(event)} className="gold-button !px-3 !py-2">{event.isPublished ? "Make private" : "Publish guest gallery"}</button></div>
      </div>
      {event.selectionsSubmittedAt && <p className="mt-3 border border-gold/20 bg-gold/[.04] p-3 text-[.62rem] text-gold">Couple submitted album choices {new Date(event.selectionsSubmittedAt).toLocaleString()}. The couple can&apos;t change them until you reopen the selection.</p>}
      <div className="mt-5 grid gap-3 border border-line bg-[#080808] p-4 sm:grid-cols-[1fr_auto_auto] sm:items-end">
        <div><label className="eyebrow block">Bulk upload · RAW / JPEG / film</label><input type="file" multiple accept=".jpg,.jpeg,.png,.webp,.mp4,.cr2,.nef,.arw" onChange={(event) => onFiles(event.target.files)} disabled={busy} className="mt-3 block w-full text-xs text-neutral-500 file:mr-3 file:border-0 file:bg-glass file:px-3 file:py-2 file:text-xs file:text-gold" />{uploadProgress && <p className="mt-2 flex items-center gap-2 text-[.62rem] text-gold"><LoaderCircle size={12} className="animate-spin" />{uploadProgress}</p>}</div>
        <select value={category} onChange={(event) => setCategory(event.target.value)} className="field text-xs">{categoryOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        <label className="flex items-center gap-2 text-[.65rem] text-neutral-400"><input type="checkbox" checked={portfolioUpload} onChange={(event) => setPortfolioUpload(event.target.checked)} className="accent-[#d4af37]" /> Feature on public portfolio</label>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3"><span className="text-[.58rem] uppercase tracking-[.15em] text-neutral-600">Drag to reorder · {event.media.length} items</span><div className="flex flex-wrap gap-2"><button onClick={() => onSync(event, "sync")} className="outline-button !px-3 !py-2"><RefreshCw size={12} /> Sync folder</button><button onClick={() => onSync(event, "recluster")} className="outline-button !px-3 !py-2"><Sparkles size={12} /> Recluster faces</button></div></div>
      <DndContext collisionDetection={closestCenter} onDragEnd={dragEnd}>
        <SortableContext items={event.media.map((asset) => asset.id)} strategy={verticalListSortingStrategy}>
          <div className="mt-3 grid gap-2">
            {event.media.map((asset) => <SortableAsset key={asset.id} asset={asset} />)}
          </div>
        </SortableContext>
      </DndContext>
      {!event.media.length && <p className="py-8 text-center text-xs text-neutral-600">Upload event photographs to begin.</p>}
    </div>
  );
}

function SortableAsset({ asset }: { asset: Media }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: asset.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className={`flex items-center gap-3 border border-line bg-[#080808] p-2 ${isDragging ? "z-10 opacity-60" : ""}`} {...attributes} {...listeners}>
      <GripVertical size={16} className="shrink-0 text-neutral-700" />
      <div className="relative h-12 w-14 shrink-0 overflow-hidden bg-panel">
        {asset.mediaType === "IMAGE" && <Image src={asset.thumbnailUrl ?? asset.s3Url} alt="" fill sizes="56px" unoptimized className="object-cover" />}
      </div>
      <div className="min-w-0 flex-1"><p className="truncate text-xs text-neutral-300">{asset.originalFilename}</p><p className="mt-1 text-[.57rem] uppercase tracking-[.12em] text-neutral-600">{asset.category} · {asset.processingStatus}{asset.isPortfolio ? " · PORTFOLIO" : ""}{asset.isCoupleSelected ? " · FAVORITE" : ""}</p></div>
      {asset.driveUrl && <a href={asset.driveUrl} target="_blank" rel="noreferrer" className="text-[.55rem] uppercase tracking-[.12em] text-gold">Drive</a>}
      <span className={`status-pill hidden sm:inline-flex ${asset.processingStatus === "FAILED" ? "text-red-300" : asset.processingStatus === "READY" ? "text-emerald-300" : "text-amber-300"}`}>{asset.processingStatus}</span>
    </div>
  );
}

function Automation({ data, events, onSync }: { data: DashboardData | null; events: StudioEvent[]; onSync: (event: StudioEvent, route: "sync" | "recluster") => void }) {
  const hardware = data?.worker;
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
      <section className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow flex items-center gap-2"><Cpu size={13} /> Hardware detection wizard</span>
        <h3 className="display-title mt-3 text-3xl">{hardware?.status === "gpu" ? "GPU acceleration is ready." : "CPU fallback is active."}</h3>
        <p className="mt-3 max-w-xl text-xs leading-6 text-neutral-500">InsightFace buffalo_l automatically prefers CUDAExecutionProvider when available, and falls back to CPUExecutionProvider without losing the face-matching pipeline.</p>
        <div className="mt-5 border border-line bg-[#080808] p-4">
          <div className="flex items-center gap-2 text-xs text-neutral-300"><span className={`h-2 w-2 rounded-full ${hardware?.status === "gpu" ? "bg-emerald-400" : "bg-amber-300"}`} />{hardware?.provider ?? "Worker telemetry unavailable"}</div>
          {hardware?.devices?.map((device) => <div key={device.name} className="mt-4 border-t border-line pt-4"><p className="text-xs">{device.name}</p><p className="mt-1 text-[.62rem] text-neutral-600">{device.generation} · Driver {device.driverVersion ?? "detected"}</p><div className="mt-3 h-1.5 overflow-hidden bg-glass"><div className="h-full bg-gold" style={{ width: `${device.utilizationPercent ?? 0}%` }} /></div><p className="mt-1 text-right text-[.55rem] text-neutral-700">{device.utilizationPercent ?? 0}% utilization</p></div>)}
        </div>
        {hardware?.status === "cpu" && <div className="mt-4 border border-gold/20 bg-gold/[.04] p-4"><p className="text-xs text-gold">To enable CUDA</p><p className="mt-2 text-[.65rem] leading-5 text-neutral-500">Use an NVIDIA-compatible Linux host/container with matching CUDA and cuDNN runtime libraries, then run <code className="text-neutral-300">sh ai-worker/scripts/setup_cuda.sh</code>. Host drivers are not installed from the app.</p></div>}
        <p className="mt-5 text-[.6rem] text-neutral-600">Providers: {(hardware?.faceProviders ?? ["CPUExecutionProvider"]).join(", ")}</p>
      </section>
      <section className="border border-line bg-panel p-5 sm:p-7">
        <span className="eyebrow flex items-center gap-2"><Sparkles size={13} /> Event automation</span>
        <h3 className="display-title mt-3 text-3xl">Index the moments.</h3>
        <p className="mt-3 text-xs leading-6 text-neutral-500">Monitor folders, convert camera RAW originals, extract 512-dimensional face embeddings, and rebuild person clusters.</p>
        <div className="mt-5 grid gap-2">{events.map((event) => <div key={event.id} className="flex flex-wrap items-center justify-between gap-3 border border-line bg-[#080808] p-4"><div><p className="text-xs text-neutral-200">{event.title}</p><p className="mt-1 text-[.6rem] text-neutral-600">{event._count?.media ?? 0} media · {event.faceClusters?.length ?? 0} people</p></div><div className="flex gap-2"><button onClick={() => onSync(event, "sync")} className="outline-button !px-3 !py-2"><CloudUpload size={12} /> Sync</button><button onClick={() => onSync(event, "recluster")} className="outline-button !px-3 !py-2"><RefreshCw size={12} /> Rebuild</button></div></div>)}</div>
        {!events.length && <p className="mt-5 text-xs text-neutral-600">Create an event before starting a media sync.</p>}
        <div className="mt-6 grid grid-cols-2 gap-2 text-[.6rem] text-neutral-600"><span className="flex items-center gap-2 border border-line p-3"><HardDrive size={13} className="text-gold" /> S3 & CDN storage</span><span className="flex items-center gap-2 border border-line p-3"><MessageCircleIcon /> WhatsApp queued</span></div>
      </section>
    </div>
  );
}

function People({ users, onRole }: { users: AdminUser[]; onRole: (user: AdminUser, role: AdminUser["role"]) => void }) {
  return (
    <section className="border border-line bg-panel p-5">
      <span className="eyebrow">Access management</span><h3 className="display-title mt-2 text-2xl">People & roles.</h3>
      <div className="mt-5 grid gap-2">{users.map((person) => <div key={person.id} className="flex flex-col justify-between gap-3 border border-line bg-[#080808] p-4 sm:flex-row sm:items-center"><div><p className="text-xs text-white">{person.name}</p><p className="mt-1 text-[.62rem] text-neutral-600">{person.email} · {person.emailVerified ? "verified" : "not verified"}</p></div><select aria-label={`Role for ${person.name}`} value={person.role} onChange={(event) => onRole(person, event.target.value as AdminUser["role"])} className="field max-w-48 text-xs"><option value="USER">USER</option><option value="COUPLE">COUPLE</option><option value="ADMIN">ADMIN</option></select></div>)}</div>
      {!users.length && <p className="py-8 text-center text-xs text-neutral-600">No accounts are available.</p>}
    </section>
  );
}

function MessageCircleIcon() {
  return <span aria-hidden="true" className="inline-flex h-3 w-3 items-center justify-center rounded-full border border-gold text-[.45rem] text-gold">W</span>;
}