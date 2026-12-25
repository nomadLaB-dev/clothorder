import { requireAuth } from "@/lib/auth/profile";
import { ROLE_LABELS } from "@/lib/auth/roles";
import { PasswordForm } from "./password-form";
import { PageTitle } from "../../page-title";

export default async function PasswordPage() {
  const auth = await requireAuth();

  return (
    <div className="stack">
      <div className="page-head">
        <div>
          <PageTitle tip={<>{auth.profile.displayName} さん（{ROLE_LABELS[auth.profile.role]}）のログイン用パスワードを、変更します。</>}>パスワードの変更</PageTitle>
        </div>
      </div>

      <section className="card stack" style={{ maxWidth: "32rem" }}>
        <PasswordForm />
        <p className="muted" style={{ margin: 0 }}>
          管理者から受け取った最初のパスワードは、必ず、ご自身で、変更してください。パスワードは、他の人に教えないでください。
          忘れたときは、システム管理者に、再発行を依頼してください。
        </p>
      </section>
    </div>
  );
}
