"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useTerms } from "./terms-context";

interface NavItem {
  href: string;
  label: string;
  badge?: number;
  badgeLabel?: string;
  icon: ReactNode;
  exact?: boolean;
}

function IconHome() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9.5" />
    </svg>
  );
}

function IconKitchen() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 11h16" />
      <path d="M5 11a7 7 0 0 1 14 0" />
      <path d="M3 15h18" />
      <path d="M6 19h12" />
    </svg>
  );
}

function IconRequests() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2" />
      <rect x="9" y="3" width="6" height="4" rx="1" />
      <path d="M9 12h6" />
      <path d="M9 16h4" />
    </svg>
  );
}

function IconBell() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

function IconCards() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="M3 10h18" />
      <path d="M9 10v9" />
    </svg>
  );
}

function IconResidents() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

function IconStaff() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="9" cy="10" r="2" />
      <path d="M6 16a3 3 0 0 1 6 0" />
      <path d="M15 9h3" />
      <path d="M15 13h3" />
    </svg>
  );
}

function IconMasters() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

function IconAccounts() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
      <path d="M17 11l2 2 3.5-3.5" />
    </svg>
  );
}

function IconAuditLog() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
      <path d="M9 13h6" />
      <path d="M9 17h6" />
    </svg>
  );
}

export function NavLinks({
  pending,
  unread,
  canSeeNotifications,
  canManageCards,
  canManageAccounts,
  canManageSettings,
  canViewAuditLogs,
}: {
  pending: number;
  unread: number;
  canSeeNotifications: boolean;
  canManageCards: boolean;
  canManageAccounts: boolean;
  canManageSettings: boolean;
  canViewAuditLogs: boolean;
}) {
  const pathname = usePathname();
  const terms = useTerms();

  const isActive = (item: NavItem) =>
    item.exact ? pathname === item.href : pathname === item.href || pathname.startsWith(`${item.href}/`);

  const overviewItems: NavItem[] = [
    { href: "/", label: "ホーム", icon: <IconHome />, exact: true },
  ];

  const dailyItems: NavItem[] = [
    { href: "/kitchen", label: terms.instruction, icon: <IconKitchen /> },
    {
      href: "/requests",
      label: terms.request,
      badge: pending > 0 ? pending : undefined,
      badgeLabel: pending > 0 ? `承認待ち ${pending} 件` : undefined,
      icon: <IconRequests />,
    },
    ...(canSeeNotifications
      ? [
          {
            href: "/notifications",
            label: "通知",
            badge: unread > 0 ? unread : undefined,
            badgeLabel: unread > 0 ? `未読 ${unread} 件` : undefined,
            icon: <IconBell />,
          },
        ]
      : []),
    ...(canManageCards
      ? [{ href: "/cards", label: "食札", icon: <IconCards /> }]
      : []),
  ];

  const ledgerItems: NavItem[] = [
    { href: "/residents", label: "利用者", icon: <IconResidents /> },
    { href: "/staff", label: "職員", icon: <IconStaff /> },
    { href: "/masters", label: "マスタ", icon: <IconMasters /> },
    ...(canManageAccounts ? [{ href: "/accounts", label: "アカウント", icon: <IconAccounts /> }] : []),
    ...(canManageSettings ? [{ href: "/settings", label: "施設の設定", icon: <IconMasters /> }] : []),
    ...(canViewAuditLogs ? [{ href: "/audit-logs", label: "操作ログ", icon: <IconAuditLog /> }] : []),
  ];

  const renderGroup = (title: string | null, items: NavItem[]) => (
    <div className="nav-group">
      {title ? <div className="nav-group-label">{title}</div> : null}
      {items.map((item) => {
        const active = isActive(item);
        return (
          <Link
            key={item.href}
            href={item.href}
            className="nav-link"
            aria-current={active ? "page" : undefined}
          >
            {item.icon}
            <span className="nav-label">{item.label}</span>
            {item.badge !== undefined ? (
              <span className="count" aria-label={item.badgeLabel}>
                {item.badge}
              </span>
            ) : null}
          </Link>
        );
      })}
    </div>
  );

  return (
    <nav className="sidebar-nav" aria-label="メインメニュー">
      {renderGroup(null, overviewItems)}
      {renderGroup("日々の業務", dailyItems)}
      {renderGroup("台帳・マスタ", ledgerItems)}
    </nav>
  );
}
