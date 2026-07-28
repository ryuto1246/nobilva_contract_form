import PDFDocument from "pdfkit";

// Noto Sans JP Regular. Cached in module scope so the ~6MB TTF only downloads
// once per server instance. Override with NOTO_SANS_JP_URL to swap sources.
const DEFAULT_FONT_URL =
  "https://github.com/notofonts/noto-cjk/raw/main/Sans/OTF/Japanese/NotoSansCJKjp-Regular.otf";

let cachedFont: Buffer | null = null;
let cachedFontLoad: Promise<Buffer> | null = null;

async function loadJapaneseFont(): Promise<Buffer> {
  if (cachedFont) return cachedFont;
  if (cachedFontLoad) return cachedFontLoad;
  const url = process.env.NOTO_SANS_JP_URL ?? DEFAULT_FONT_URL;
  cachedFontLoad = (async () => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`font download failed: ${res.status}`);
    const arrayBuf = await res.arrayBuffer();
    cachedFont = Buffer.from(arrayBuf);
    return cachedFont;
  })();
  try {
    return await cachedFontLoad;
  } finally {
    cachedFontLoad = null;
  }
}

// Renders the plain contract text into a paginated PDF. The exact glyph layout
// isn't legally meaningful (the SHA-256 of `documentText` is), but a readable
// PDF matters for human review and archival.
//
// metadata は PDF Info dictionary に埋め込まれ、ブラウザのタブタイトルや保存
// ダイアログのデフォルト名として使われる。無指定だと URL 末尾 (/pdf) がタイ
// トル扱いされて "pdf" と表示されるので、送信元の情報から必ず埋める。
export async function renderContractPdf(
  documentText: string,
  sha256: string,
  metadata?: { title?: string; author?: string; subject?: string }
): Promise<Buffer> {
  const font = await loadJapaneseFont();
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 60,
      info: {
        Title: metadata?.title ?? "Nobilva 契約書",
        Author: metadata?.author ?? "Nectere / Nobilva",
        Subject: metadata?.subject ?? "電子契約書",
        Creator: "nectere_contract_form",
        Producer: "pdfkit",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("jp", font);
    doc.font("jp");
    doc.fontSize(11).text(documentText, { lineGap: 4 });
    doc.moveDown(2);
    doc
      .fontSize(8)
      .fillColor("#666666")
      .text(`SHA-256: ${sha256}`, { align: "left" });
    doc.end();
  });
}
