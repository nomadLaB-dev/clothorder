"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { logout } from "@/lib/auth/actions";
import { ROLE_LABELS, type Role } from "@/lib/auth/roles";
import { BrandLogo } from "../brand-logo";
import {
  IconAccounts,
  IconAuditLog,
  IconBell,
  IconCards,
  IconHome,
  IconKitchen,
  IconMasters,
  IconRequests,
  IconResidents,
} from "./nav-links";
import { useTerms } from "./terms-context";

export interface MobileNavProps {
  role: Role;
  siteName: string;
  displayName: string;
  pending: number;
  unread: number;
  canSubmit: boolean;
  canRegisterResident: boolean;
  canSeeNotifications: boolean;
  canManageCards: boolean;
  canManageAccounts: boolean;
  canManageSettings: boolean;
  canViewAuditLogs: boolean;
}

interface BottomTabItem {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  badge?: number;
  badgeLabel?: string;
}

interface DrawerNavItem {
  href: string;
  label: string;
  icon: ReactNode;
  active: boolean;
  badge?: number;
  badgeLabel?: string;
}

function IconRequestNew() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 1 1 3 3L7 19l-4 1 1-4Z" />
    </svg>
  );
}

function IconMenu() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h16" />
      <path d="M4 12h16" />
      <path d="M4 18h16" />
    </svg>
  );
}

function IconClose() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M18 6 6 18" />
      <path d="m6 6 12 12" />
    </svg>
  );
}

function IconReceipt() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 3v18l3-2 3 2 2-2 2 2 3-2 3 2V3Z" />
      <path d="M8 8h8" />
      <path d="M8 12h8" />
      <path d="M8 16h5" />
    </svg>
  );
}

function IconUserPlus() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="8.5" cy="7" r="4" />
      <path d="M20 8v6" />
      <path d="M23 11h-6" />
    </svg>
  );
}

function isExactOrSubpath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function isRequestsListPath(pathname: string): boolean {
  if (pathname === "/requests") return true;
  if (!pathname.startsWith("/requests/")) return false;
  return !isExactOrSubpath(pathname, "/requests/new");
}

function isRequestsListDrawerPath(pathname: string): boolean {
  if (pathname === "/requests") return true;
  if (!pathname.startsWith("/requests/")) return false;
  return (
    !isExactOrSubpath(pathname, "/requests/new") &&
    !isExactOrSubpath(pathname, "/requests/cancellation-fees")
  );
}

function isResidentsListDrawerPath(pathname: string): boolean {
  if (pathname === "/residents") return true;
  if (!pathname.startsWith("/residents/")) return false;
  return !isExactOrSubpath(pathname, "/residents/new");
}

export function MobileNav({
  role,
  siteName,
  displayName,
  pending,
  unread,
  canSubmit,
  canRegisterResident,
  canSeeNotifications,
  canManageCards,
  canManageAccounts,
  canManageSettings,
  canViewAuditLogs,
}: MobileNavProps) {
  const pathname = usePathname();
  const terms = useTerms();
  // パスが変わると自動で閉じる（useEffect 内の setState を避ける）
  const [openPath, setOpenPath] = useState<string | null>(null);
  const isOpen = openPath === pathname;

  const toggleMenu = () => setOpenPath((prev) => (prev === pathname ? null : pathname));
  const closeMenu = () => setOpenPath(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenPath(null);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen]);

  const hasAttention = pending > 0 || (canSeeNotifications && unread > 0);

  const bottomTabs: BottomTabItem[] =
    role === "facility"
      ? [
          {
            href: "/",
            label: "ホーム",
            icon: <IconHome />,
            active: pathname === "/",
          },
          {
            href: "/requests/new",
            label: "依頼入力",
            icon: <IconRequestNew />,
            active: isExactOrSubpath(pathname, "/requests/new"),
          },
          {
            href: "/requests",
            label: "依頼",
            icon: <IconRequests />,
            active: isRequestsListPath(pathname),
            badge: pending > 0 ? pending : undefined,
            badgeLabel: pending > 0 ? `承認待ち ${pending} 件` : undefined,
          },
          {
            href: "/residents",
            label: "利用者",
            icon: <IconResidents />,
            active: isExactOrSubpath(pathname, "/residents"),
          },
        ]
      : [
          {
            href: "/",
            label: "ホーム",
            icon: <IconHome />,
            active: pathname === "/",
          },
          {
            href: "/kitchen",
            label: "調理指示",
            icon: <IconKitchen />,
            active: isExactOrSubpath(pathname, "/kitchen"),
          },
          {
            href: "/requests",
            label: "依頼",
            icon: <IconRequests />,
            active: isExactOrSubpath(pathname, "/requests"),
            badge: pending > 0 ? pending : undefined,
            badgeLabel: pending > 0 ? `承認待ち ${pending} 件` : undefined,
          },
          {
            href: "/notifications",
            label: "通知",
            icon: <IconBell />,
            active: isExactOrSubpath(pathname, "/notifications"),
            badge: unread > 0 ? unread : undefined,
            badgeLabel: unread > 0 ? `未読 ${unread} 件` : undefined,
          },
        ];

  const dailyDrawerItems: DrawerNavItem[] = [
    {
      href: "/kitchen",
      label: `今日の${terms.instruction}`,
      icon: <IconKitchen />,
      active: isExactOrSubpath(pathname, "/kitchen"),
    },
    ...(canSubmit
      ? [
          {
            href: "/requests/new",
            label: `${terms.request}入力`,
            icon: <IconRequestNew />,
            active: isExactOrSubpath(pathname, "/requests/new"),
          },
        ]
      : []),
    {
      href: "/requests",
      label: `${terms.request}一覧`,
      icon: <IconRequests />,
      active: isRequestsListDrawerPath(pathname),
      badge: pending > 0 ? pending : undefined,
      badgeLabel: pending > 0 ? `承認待ち ${pending} 件` : undefined,
    },
    {
      href: "/requests/cancellation-fees",
      label: "キャンセル料・請求確認",
      icon: <IconReceipt />,
      active: isExactOrSubpath(pathname, "/requests/cancellation-fees"),
    },
    ...(canSeeNotifications
      ? [
          {
            href: "/notifications",
            label: "通知",
            icon: <IconBell />,
            active: isExactOrSubpath(pathname, "/notifications"),
            badge: unread > 0 ? unread : undefined,
            badgeLabel: unread > 0 ? `未読 ${unread} 件` : undefined,
          },
        ]
      : []),
    ...(canManageCards
      ? [
          {
            href: "/cards",
            label: "食札",
            icon: <IconCards />,
            active: isExactOrSubpath(pathname, "/cards"),
          },
        ]
      : []),
  ];

  const ledgerDrawerItems: DrawerNavItem[] = [
    {
      href: "/residents",
      label: "利用者",
      icon: <IconResidents />,
      active: isResidentsListDrawerPath(pathname),
    },
    ...(canRegisterResident
      ? [
          {
            href: "/residents/new",
            label: "新規入所",
            icon: <IconUserPlus />,
            active: isExactOrSubpath(pathname, "/residents/new"),
          },
        ]
      : []),
    {
      href: "/masters",
      label: "マスタ",
      icon: <IconMasters />,
      active: isExactOrSubpath(pathname, "/masters"),
    },
    ...(canManageAccounts
      ? [
          {
            href: "/accounts",
            label: "アカウント",
            icon: <IconAccounts />,
            active: isExactOrSubpath(pathname, "/accounts"),
          },
        ]
      : []),
    ...(canManageSettings
      ? [
          {
            href: "/settings",
            label: "施設の設定",
            icon: <IconMasters />,
            active: isExactOrSubpath(pathname, "/settings"),
          },
        ]
      : []),
    ...(canViewAuditLogs
      ? [
          {
            href: "/audit-logs",
            label: "操作ログ",
            icon: <IconAuditLog />,
            active: isExactOrSubpath(pathname, "/audit-logs"),
          },
        ]
      : []),
  ];

  const renderDrawerGroup = (title: string, items: DrawerNavItem[]) => (
    <div className="mobile-drawer-group">
      <div className="mobile-drawer-group-label">{title}</div>
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className="mobile-drawer-link"
          aria-current={item.active ? "page" : undefined}
          onClick={closeMenu}
        >
          {item.icon}
          <span className="mobile-drawer-link-label">{item.label}</span>
          {item.badge !== undefined ? (
            <span className="count" aria-label={item.badgeLabel}>
              {item.badge}
            </span>
          ) : null}
        </Link>
      ))}
    </div>
  );

  return (
    <>
      <header className="mobile-header">
        <div className="mobile-header-left">
          <Link href="/" className="mobile-header-brand" onClick={closeMenu}>
            <BrandLogo height={22} />
          </Link>
          <div className="mobile-header-meta">
            <span className="mobile-header-site">{siteName}</span>
            <span className={`badge role-${role}`}>{ROLE_LABELS[role]}</span>
          </div>
        </div>
        <button
          type="button"
          className="mobile-header-menu-btn"
          aria-expanded={isOpen}
          aria-controls="mobile-nav-drawer"
          aria-label={isOpen ? "メニューを閉じる" : "メニューを開く"}
          onClick={toggleMenu}
        >
          {isOpen ? <IconClose /> : <IconMenu />}
          {hasAttention && !isOpen ? <span className="mobile-header-dot" aria-hidden="true" /> : null}
        </button>
      </header>

      <nav className="mobile-bottom-nav" aria-label="クイックメニュー">
        {bottomTabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            className="mobile-nav-item"
            aria-current={tab.active && !isOpen ? "page" : undefined}
            onClick={closeMenu}
          >
            <span className="mobile-nav-icon">
              {tab.icon}
              {tab.badge !== undefined ? (
                <span className="mobile-nav-badge" aria-label={tab.badgeLabel}>
                  {tab.badge > 99 ? "99+" : tab.badge}
                </span>
              ) : null}
            </span>
            <span className="mobile-nav-label">{tab.label}</span>
          </Link>
        ))}

        <button
          type="button"
          className="mobile-nav-item"
          aria-expanded={isOpen}
          aria-controls="mobile-nav-drawer"
          onClick={toggleMenu}
        >
          <span className="mobile-nav-icon">
            <IconMenu />
            {hasAttention && !isOpen ? <span className="mobile-nav-dot" aria-hidden="true" /> : null}
          </span>
          <span className="mobile-nav-label">メニュー</span>
        </button>
      </nav>

      {isOpen ? (
        <>
          <div className="mobile-drawer-backdrop" aria-hidden="true" onClick={closeMenu} />
          <div
            id="mobile-nav-drawer"
            className="mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="メニュー"
          >
            <div className="mobile-drawer-head">
              <div className="mobile-drawer-brand">
                <BrandLogo height={22} />
                <div className="mobile-drawer-site">
                  <span>{siteName}</span>
                  <span className={`badge role-${role}`}>{ROLE_LABELS[role]}</span>
                </div>
              </div>
              <button
                type="button"
                className="mobile-drawer-close"
                aria-label="メニューを閉じる"
                onClick={closeMenu}
              >
                <IconClose />
              </button>
            </div>

            <nav className="mobile-drawer-body" aria-label="モバイルメニュー">
              <div className="mobile-drawer-group">
                <Link
                  href="/"
                  className="mobile-drawer-link"
                  aria-current={pathname === "/" ? "page" : undefined}
                  onClick={closeMenu}
                >
                  <IconHome />
                  <span className="mobile-drawer-link-label">ホーム</span>
                </Link>
              </div>
              {renderDrawerGroup("日々の業務", dailyDrawerItems)}
              {renderDrawerGroup("台帳・設定", ledgerDrawerItems)}
            </nav>

            <div className="mobile-drawer-footer">
              <div className="mobile-drawer-user">
                <div className="mobile-drawer-user-row">
                  <span className="mobile-drawer-user-name">{displayName} さん</span>
                  <span className={`badge role-${role}`}>{ROLE_LABELS[role]}</span>
                </div>
                <Link href="/account/password" className="mobile-drawer-user-link" onClick={closeMenu}>
                  パスワードを変更
                </Link>
              </div>
              <form action={logout}>
                <button className="button secondary mobile-full-btn" type="submit">
                  ログアウト
                </button>
              </form>
              <p className="sidebar-credit">ClothOrder by nomadLaB</p>
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
