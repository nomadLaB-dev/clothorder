import Link from "next/link";
import { redirect } from "next/navigation";
import { requireAuth } from "@/lib/auth/profile";
import { hasPermission } from "@/lib/auth/permissions";
import { buildAllergenOptions } from "@/lib/diet/options";
import { loadMasters } from "@/lib/diet/queries";
import { registerLeftoverAction } from "../actions";
import { LeftoverForm } from "../leftover-form";

export default async function NewLeftoverPage() {
  const auth = await requireAuth();
  if (!hasPermission(auth.profile.role, "manageLeftovers")) redirect("/leftovers");

  const masters = await loadMasters();

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <h1>余りを登録</h1>
          <p className="muted" style={{ margin: 0 }}>
            欠食などで余った食事を、賞味期限とアレルゲンつきで登録します。
          </p>
        </div>
        <Link className="button small secondary" href="/leftovers">
          ← 余りの一覧へ
        </Link>
      </div>

      <div className="split-layout">
        <div className="card">
          <LeftoverForm
            action={registerLeftoverAction}
            allergens={buildAllergenOptions(masters)}
            submitLabel="登録する"
          />
        </div>

        <aside className="sticky-panel">
          <section className="card stack">
            <h2 style={{ margin: 0, fontSize: "1rem" }}>登録のポイント</h2>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
              アレルゲンが「未確認」のままだと、安全のため誰にも使えません。パッケージ表示を確認できたら「なし」または「あり」で登録してください。
            </p>
            <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
              賞味期限の 7 日前から一覧に注意表示が出ます。期限切れになった余りは詳細画面から「廃棄」として記録してください。
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
