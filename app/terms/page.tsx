import { TERMS_BODY, TERMS_VERSION } from "@/lib/legal";

export const metadata = {
  title: "利用規約 | Nectere",
};

export default function TermsPage() {
  return (
    <main>
      <h1>利用規約</h1>
      <p style={{ color: "#4b5563", fontSize: 13 }}>バージョン: {TERMS_VERSION}</p>
      <pre className="contract-preview" style={{ maxHeight: "unset", fontSize: 13 }}>
        {TERMS_BODY}
      </pre>
    </main>
  );
}
