"use client";
/**
 * Which component renders each /{role}/{view}. Views are code-split per module.
 * To add a screen: create the module file, then map it here and in core/nav.ts.
 */
import dynamic from "next/dynamic";
import type { ComponentType } from "react";
import type { Role } from "@/data/types";
import { Loading } from "@/ui/Async";

/** Shown while a screen's code loads: the outline of a page with its header. */
const RouteLoading = () => <Loading kind="route" />;
const view = (loader: () => Promise<{ default: ComponentType }>) => dynamic(loader, { loading: RouteLoading });

const CertificateBase = view(() => import("@/modules/certificates/CertificateBase"));
const MakerCertificates = view(() => import("@/modules/certificates/MakerCertificates"));
const AdminChat = view(() => import("@/modules/chat/AdminChat"));
const AdminWaitlist = view(() => import("@/modules/waitlist/AdminWaitlist"));
const AdminCertificates = view(() => import("@/modules/certificates/AdminCertificates"));
const AdminEvents = view(() => import("@/modules/events/AdminEvents"));
const AdminGoldBase = view(() => import("@/modules/gold/AdminGoldBase"));
const AdminLogistics = view(() => import("@/modules/cms/AdminLogistics"));
const AdminNews = view(() => import("@/modules/news/AdminNews"));
const AdminRequests = view(() => import("@/modules/requests/AdminRequests"));
const AdminStockPlace = view(() => import("@/modules/cms/AdminStockPlace"));
const AdminTexHunter = view(() => import("@/modules/cms/AdminTexHunter"));
const AdminTokens = view(() => import("@/modules/tokens/AdminTokens"));
const AdminAudit = view(() => import("@/modules/companies/AdminAudit"));
const AdminBuyers = view(() => import("@/modules/companies/AdminBuyers"));
const AdminManufacturers = view(() => import("@/modules/companies/AdminManufacturers"));
const BuyerCatalog = view(() => import("@/modules/companies/BuyerCatalog"));
const BuyerCompany = view(() => import("@/modules/companies/BuyerCompany"));
const MakerAudit = view(() => import("@/modules/companies/MakerAudit"));
const MakerProfile = view(() => import("@/modules/companies/MakerProfile"));
const AdminDashboard = view(() => import("@/modules/dashboard/AdminDashboard"));
const BuyerDashboard = view(() => import("@/modules/dashboard/BuyerDashboard"));
const MakerDashboard = view(() => import("@/modules/dashboard/MakerDashboard"));
const EventsPage = view(() => import("@/modules/events/EventsPage"));
const MakerGoldBase = view(() => import("@/modules/gold/MakerGoldBase"));
const HelpCentre = view(() => import("@/modules/help/HelpCentre"));
const TexHunterPage = view(() => import("@/modules/hunt/TexHunterPage"));
const LogisticsCatalog = view(() => import("@/modules/logistics/LogisticsCatalog"));
const ProductionMap = view(() => import("@/modules/map/ProductionMap"));
const NewsPage = view(() => import("@/modules/news/NewsPage"));
const BuyerRequests = view(() => import("@/modules/requests/BuyerRequests"));
const MakerRequests = view(() => import("@/modules/requests/MakerRequests"));
const ExtraServices = view(() => import("@/modules/services/ExtraServices"));
const SettingsPage = view(() => import("@/modules/settings/SettingsPage"));
const BuyerStock = view(() => import("@/modules/stock/BuyerStock"));
const MakerStock = view(() => import("@/modules/stock/MakerStock"));
const TeamPage = view(() => import("@/modules/team/TeamPage"));
const AdminPasswords = view(() => import("@/modules/team/AdminPasswords"));
const AdminTenders = view(() => import("@/modules/tenders/AdminTenders"));
const BuyerTenders = view(() => import("@/modules/tenders/BuyerTenders"));
const MakerTenders = view(() => import("@/modules/tenders/MakerTenders"));
const TenderWizard = view(() => import("@/modules/tenders/TenderWizard"));
const TokensPage = view(() => import("@/modules/tokens/TokensPage"));
const ProductionTrack = view(() => import("@/modules/tracking/ProductionTrack"));

export const VIEWS: Record<Role, Record<string, ComponentType>> = {
  maker: {
    dashboard: MakerDashboard,
    map: ProductionMap,
    tenders: MakerTenders,
    requests: MakerRequests,
    stock: MakerStock,
    tracking: ProductionTrack,
    events: EventsPage,
    certificates: MakerCertificates,
    logistics: LogisticsCatalog,
    news: NewsPage,
    hunt: TexHunterPage,
    gold: MakerGoldBase,
    help: HelpCentre,
    profile: MakerProfile,
    tokens: TokensPage,
    team: TeamPage,
    audit: MakerAudit,
  },
  buyer: {
    dashboard: BuyerDashboard,
    map: ProductionMap,
    manufacturers: BuyerCatalog,
    tenders: BuyerTenders,
    requests: BuyerRequests,
    stock: BuyerStock,
    tracking: ProductionTrack,
    certificates: CertificateBase,
    events: EventsPage,
    logistics: LogisticsCatalog,
    news: NewsPage,
    hunt: TexHunterPage,
    services: ExtraServices,
    tokens: TokensPage,
    company: BuyerCompany,
    team: TeamPage,
    help: HelpCentre,
    "new-tender": TenderWizard,
  },
  admin: {
    dashboard: AdminDashboard,
    map: ProductionMap,
    chat: AdminChat,
    waitlist: AdminWaitlist,
    manufacturers: AdminManufacturers,
    buyers: AdminBuyers,
    passwords: AdminPasswords,
    audit: AdminAudit,
    tenders: AdminTenders,
    stock: AdminStockPlace,
    orders: ProductionTrack,
    requests: AdminRequests,
    certificates: AdminCertificates,
    logistics: AdminLogistics,
    events: AdminEvents,
    news: AdminNews,
    hunt: AdminTexHunter,
    gold: AdminGoldBase,
    tokens: AdminTokens,
    settings: SettingsPage,
  },
};
