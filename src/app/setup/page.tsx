import { redirect } from "next/navigation";
import { isSetupTokenConfigured } from "@/lib/setup/token";
import { isSetupNeeded } from "@/lib/setup/queries";
import { BrandLogo } from "../brand-logo";
import { SetupForm } from "./setup-form";

/**
 * 初回設定の画面（最初の管理者を作り、施設の名前を設定する）。
 * まだ設定されていないときだけ、開ける。設定済みなら、ログイン画面へ。
 * 使えるのは、サーバーの環境変数 SETUP_TOKEN（合言葉）を知っている人だけ。
 */
export default async function SetupPage() {
  if (!(await isSetupNeeded())) redirect("/login");

  return (
    <main className="center-page">
      <div className="auth-stack" style={{ width: "min(36rem, 100%)" }}>
        <div className="card" style={{ width: "100%" }}>
          <div className="auth-brand">
            <h1 className="auth-brand-heading">
              <BrandLogo height={34} />
            </h1>
            <p className="muted" style={{ margin: 0, fontSize: "0.88rem" }}>
              はじめての設定（最初の管理者と、名前の登録）
            </p>
          </div>
          <SetupForm tokenConfigured={isSetupTokenConfigured(process.env.SETUP_TOKEN)} />
        </div>
        <p className="auth-credit">ClothOrder by nomadLaB</p>
      </div>
    </main>
  );
}
