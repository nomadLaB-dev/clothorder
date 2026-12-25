import { logout } from "@/lib/auth/actions";
import { BrandLogo } from "../brand-logo";

export default function NoAccessPage() {
  return (
    <main className="center-page">
      <div className="card stack-sm">
        <div className="auth-brand" style={{ marginBottom: 0 }}>
          <BrandLogo height={26} label="" />
          <h1>利用できません</h1>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          このアカウントは無効になっているか、まだ利用の準備ができていません。システム管理者にお問い合わせください。
        </p>
        <form action={logout}>
          <button className="button secondary" type="submit" style={{ width: "100%" }}>
            ログアウト
          </button>
        </form>
      </div>
    </main>
  );
}
