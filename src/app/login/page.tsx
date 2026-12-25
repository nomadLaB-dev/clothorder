import { redirect } from "next/navigation";
import { safeNextPath } from "@/lib/auth/redirect";
import { isSetupNeeded } from "@/lib/setup/queries";
import { BrandLogo } from "../brand-logo";
import { LoginForm } from "./login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  // まだ、誰も設定していない（最初の起動）なら、初回設定の画面へ
  if (await isSetupNeeded()) redirect("/setup");

  const params = await searchParams;
  const next = safeNextPath(Array.isArray(params.next) ? params.next[0] : params.next);

  return (
    <main className="center-page">
      <div className="auth-stack">
        <div className="card">
          <div className="auth-brand">
            <h1 className="auth-brand-heading">
              <BrandLogo height={34} />
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              介護施設・厨房向け 食箋管理システム
            </p>
          </div>
          <LoginForm next={next} />
        </div>
        <p className="auth-credit">ClothOrder by nomadLaB</p>
      </div>
    </main>
  );
}
