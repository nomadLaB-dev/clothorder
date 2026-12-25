"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Terms } from "@/lib/terms/terms";

const TermsContext = createContext<Terms>({ instruction: "調理指示", request: "依頼", changeRequest: "変更依頼" });

/** ログイン中のロールに合わせた言葉を、クライアントの部品に渡す（サーバーの部品は、termsFor を直接使う） */
export function TermsProvider({ terms, children }: { terms: Terms; children: ReactNode }) {
  return <TermsContext.Provider value={terms}>{children}</TermsContext.Provider>;
}

export function useTerms(): Terms {
  return useContext(TermsContext);
}
