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
//
// watermark を渡すとプレビュー用に全ページ斜め方向に半透明の文字を
// 焼き込む (`bufferPages` を有効化して本文書き込み後に全ページ再訪する)。
export async function renderContractPdf(
  documentText: string,
  sha256: string,
  metadata?: {
    title?: string;
    author?: string;
    subject?: string;
    watermark?: string;
  }
): Promise<Buffer> {
  const font = await loadJapaneseFont();
  const watermark = metadata?.watermark;
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 60,
      bufferPages: Boolean(watermark),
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

    if (watermark) {
      doc
        .fontSize(11)
        .fillColor("#c0392b")
        .text(
          "【プレビュー】これは契約書のプレビュー表示です。締結ボタンを押すまで契約は成立しません。",
          { align: "center" }
        );
      doc.moveDown(1);
      doc.fillColor("#000000");
    }

    doc.fontSize(11).text(documentText, { lineGap: 4 });
    doc.moveDown(2);
    doc
      .fontSize(8)
      .fillColor("#666666")
      .text(
        watermark ? `SHA-256 (プレビュー): ${sha256}` : `SHA-256: ${sha256}`,
        { align: "left" }
      );

    if (watermark) {
      // 本文書き込み後に全ページを再訪して、斜め方向の半透明テキストで
      // 透かしを敷く。pdfkit は bufferPages=true のとき switchToPage で
      // 過去ページに戻って描画できる。opacity は fillOpacity で制御。
      const range = doc.bufferedPageRange();
      for (let i = range.start; i < range.start + range.count; i++) {
        doc.switchToPage(i);
        const w = doc.page.width;
        const h = doc.page.height;
        doc.save();
        doc.rotate(-30, { origin: [w / 2, h / 2] });
        doc.fillOpacity(0.18);
        doc.fillColor("#c0392b");
        doc.fontSize(72).text(watermark, 0, h / 2 - 40, {
          width: w,
          align: "center",
        });
        doc.restore();
      }
    }

    doc.end();
  });
}
