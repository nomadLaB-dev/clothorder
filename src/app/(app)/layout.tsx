import Link from "next/link";
import { redirect } from "next/navigation";
import { logout } from "@/lib/auth/actions";
import { getAuthState } from "@/lib/auth/profile";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { hasPermission } from "@/lib/auth/permissions";
import { loadUnreadCount } from "@/lib/notifications/queries";
import { loadPendingCount } from "@/lib/requests/queries";
import { termsFor } from "@/lib/terms/terms";
import { BrandLogo } from "../brand-logo";
import { MobileNav } from "./mobile-nav";
import { NavLinks } from "./nav-links";
import { TermsProvider } from "./terms-context";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const auth = await getAuthState();
  if (auth.kind === "anonymous") redirect("/login");
  if (auth.kind === "no-access") redirect("/no-access");

  const { profile } = auth;
  const canSubmit = hasPermission(profile.role, "submitRequest");
  const canRegisterResident = hasPermission(profile.role, "registerResident");
  const canSeeNotifications = hasPermission(profile.role, "viewNotifications");
  const canManageCards = hasPermission(profile.role, "manageCards");
  const canManageAccounts = hasPermission(profile.role, "manageAccounts");
  const canManageSettings = hasPermission(profile.role, "manageSettings");
  const canViewAuditLogs = hasPermission(profile.role, "viewAuditLogs");
  const [pending, unread] = await Promise.all([
    loadPendingCount(),
    canSeeNotifications ? loadUnreadCount() : Promise.resolve(0),
  ]);

  return (
    <TermsProvider terms={termsFor(profile.role)}>
      <MobileNav
        role={profile.role}
        siteName={profile.siteName}
        displayName={profile.displayName}
        pending={pending}
        unread={unread}
        canSubmit={canSubmit}
        canRegisterResident={canRegisterResident}
        canSeeNotifications={canSeeNotifications}
        canManageCards={canManageCards}
        canManageAccounts={canManageAccounts}
        canManageSettings={canManageSettings}
        canViewAuditLogs={canViewAuditLogs}
      />

      <div className="app-shell">
        <aside className="app-sidebar">
          <div className="sidebar-brand">
            <Link href="/" className="sidebar-brand-link">
              <BrandLogo height={26} />
            </Link>
            <div className="sidebar-site">
              <span>{profile.siteName}</span>
              <span className={`badge role-${profile.role}`}>{ROLE_LABELS[profile.role]}</span>
            </div>
          </div>

          <NavLinks
            pending={pending}
            unread={unread}
            canSeeNotifications={canSeeNotifications}
            canManageCards={canManageCards}
            canManageAccounts={canManageAccounts}
            canManageSettings={canManageSettings}
            canViewAuditLogs={canViewAuditLogs}
          />

          <div className="sidebar-footer">
            <div className="sidebar-user">
              <span className="sidebar-user-name">{profile.displayName} さん</span>
              <span className="sidebar-user-role">{ROLE_LABELS[profile.role]}</span>
              <Link href="/account/password" className="sidebar-user-link">
                パスワードを変更
              </Link>
            </div>
            <form action={logout}>
              <button className="button secondary small" type="submit" style={{ width: "100%" }}>
                ログアウト
              </button>
            </form>
            <p className="sidebar-credit">ClothOrder by nomadLaB</p>
          </div>
        </aside>

        <main className="app-main">{children}</main>
      </div>
    </TermsProvider>
  );
}
