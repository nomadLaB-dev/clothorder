import Link from "next/link";
import type { OnboardingItem } from "@/lib/onboarding/checklist";

/** ホームに出す「はじめの設定」。すべて済むと、呼び出し側が、出さなくなる。 */
export function OnboardingCard({ items }: { items: readonly OnboardingItem[] }) {
  const doneCount = items.filter((i) => i.done).length;
  return (
    <section className="card stack onboarding-card" aria-labelledby="onboarding-title">
      <div>
        <h2 id="onboarding-title">はじめの設定（{doneCount} / {items.length}）</h2>
        <p className="hint">運用を始める前に、次の設定を済ませてください。済んだ項目には ✓ が付き、すべて済むとこの表示は消えます。</p>
      </div>
      <ol className="onboarding-list">
        {items.map((item) => (
          <li key={item.key} className={item.done ? "done" : ""}>
            <span className="onboarding-mark" aria-hidden="true">
              {item.done ? "✓" : "○"}
            </span>
            <div>
              <Link className="link" href={item.href}>
                {item.title}
              </Link>
              <span className="sr-only">（{item.done ? "完了" : "未完了"}）</span>
              <p className="hint">{item.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
