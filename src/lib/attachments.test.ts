import { describe, expect, it } from "vitest";
import JSZip from "jszip";
import { AttachmentError, validateAndExtractAttachments } from "./attachments";
import { MAX_PDF_PAGES } from "./attachment-constants";

function input(name: string, bytes: Buffer, mimeType = "") {
  return { name, mimeType, data: bytes.toString("base64") };
}

function makePdf(pageText: string[]) {
  const pageIds = pageText.map((_, index) => 4 + index * 2);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageIds.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  pageText.forEach((text, index) => {
    const pageId = pageIds[index];
    const contentId = pageId + 1;
    const stream = `BT /F1 12 Tf 72 720 Td (${text.replace(/[()\\]/g, "\\$&")}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    );
  });
  let content = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(content));
    content += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(content);
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) {
    content += `${String(offset).padStart(10, "0")} 00000 n \n`;
  }
  content += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return Buffer.from(content, "utf8");
}

async function makeDocx(text: string) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
  );
  zip.file(
    "word/document.xml",
    `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:body></w:document>`,
  );
  return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
}

async function makeXlsx() {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
  );
  zip.file(
    "xl/workbook.xml",
    '<?xml version="1.0"?><workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Quarterly data" sheetId="1" r:id="rId1"/></sheets></workbook>',
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
  );
  zip.file(
    "xl/worksheets/sheet1.xml",
    '<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>Month</t></is></c><c r="B1" t="inlineStr"><is><t>Revenue</t></is></c><c r="C1" t="inlineStr"><is><t>Units</t></is></c></row><row r="2"><c r="A2" t="inlineStr"><is><t>Jan</t></is></c><c r="B2"><v>10</v></c><c r="C2"><v>2</v></c></row><row r="3"><c r="A3" t="inlineStr"><is><t>Feb</t></is></c><c r="B3"><v>30</v></c><c r="C3"><v>4</v></c></row></sheetData></worksheet>',
  );
  return Buffer.from(await zip.generateAsync({ type: "uint8array" }));
}

describe("secure attachment extraction", () => {
  it("extracts UTF-8 text and Markdown", async () => {
    const files = await validateAndExtractAttachments([
      input("notes.txt", Buffer.from("A readable note."), "text/plain"),
      input(
        "outline.md",
        Buffer.from("# Outline\n\nA section."),
        "text/markdown",
      ),
    ]);
    expect(files.map((file) => file.text)).toEqual([
      "A readable note.",
      "# Outline\n\nA section.",
    ]);
  });

  it("extracts PDF text with page numbers and enforces the page cap", async () => {
    const files = await validateAndExtractAttachments([
      input(
        "brief.pdf",
        makePdf(["Page one summary", "Page two result"]),
        "application/pdf",
      ),
    ]);
    expect(files[0].text).toContain("Page 1: Page one summary");
    expect(files[0].text).toContain("Page 2: Page two result");
    const large = makePdf(
      Array.from({ length: MAX_PDF_PAGES + 1 }, (_, i) => `Page ${i + 1}`),
    );
    await expect(
      validateAndExtractAttachments([input("large.pdf", large)]),
    ).rejects.toThrow(`PDFs are limited to ${MAX_PDF_PAGES} pages.`);
  });

  it("extracts DOCX text without converting its markup to executable content", async () => {
    const file = input("memo.docx", await makeDocx("Budget review summary"));
    const result = await validateAndExtractAttachments([file]);
    expect(result[0].text).toContain("Budget review summary");
  });

  it("extracts XLSX sheets, headers, values, and deterministic numeric summaries", async () => {
    const result = await validateAndExtractAttachments([
      input("metrics.xlsx", await makeXlsx()),
    ]);
    expect(result[0].text).toContain('Sheet "Quarterly data"');
    expect(result[0].text).toContain("Columns: Month | Revenue | Units");
    expect(result[0].text).toContain("sum 40");
    expect(result[0].text).toContain("mean 20");
  });

  it("parses quoted CSV cells and computes numeric values deterministically", async () => {
    const source = 'Name,Amount\n"Jan, north",4\nFeb,6\n';
    const result = await validateAndExtractAttachments([
      input("totals.csv", Buffer.from(source), "text/csv"),
    ]);
    expect(result[0].text).toContain("Row 2: Jan, north | 4");
    expect(result[0].text).toContain(
      "Amount: 2 numeric values, sum 10, mean 5, min 4, max 6",
    );
  });

  it("validates an image signature and returns no image bytes to the parser response", async () => {
    const onePixelPng = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
      "base64",
    );
    const result = await validateAndExtractAttachments([
      input("diagram.png", onePixelPng, "image/png"),
    ]);
    expect(result).toEqual([
      {
        name: "diagram.png",
        mimeType: "image/png",
        size: onePixelPng.length,
        kind: "image",
      },
    ]);
  });

  it("rejects unsupported, mismatched, malformed, oversized, and too many files", async () => {
    await expect(
      validateAndExtractAttachments([input("script.exe", Buffer.from("MZ"))]),
    ).rejects.toBeInstanceOf(AttachmentError);
    await expect(
      validateAndExtractAttachments([
        input("bad.pdf", Buffer.from("not a pdf")),
      ]),
    ).rejects.toThrow("PDF signature");
    await expect(
      validateAndExtractAttachments([
        input("bad.txt", Buffer.from([0xff, 0xfe, 0x00])),
      ]),
    ).rejects.toThrow();
    const large = Buffer.alloc(2 * 1024 * 1024 + 1, 65);
    await expect(
      validateAndExtractAttachments([input("large.txt", large)]),
    ).rejects.toThrow("2 MB");
    const small = input("a.txt", Buffer.from("a"));
    await expect(
      validateAndExtractAttachments([small, small, small, small]),
    ).rejects.toThrow("at a time");
  });

  it("rejects ZIP expansion attacks and macro-enabled workbooks", async () => {
    const zipBomb = new JSZip();
    zipBomb.file("[Content_Types].xml", "x".repeat(300_000));
    zipBomb.file("word/document.xml", "x".repeat(300_000));
    const compressed = Buffer.from(
      await zipBomb.generateAsync({
        type: "uint8array",
        compression: "DEFLATE",
      }),
    );
    await expect(
      validateAndExtractAttachments([input("bomb.docx", compressed)]),
    ).rejects.toThrow("safe processing limit");

    const macro = new JSZip();
    macro.file("[Content_Types].xml", "content types");
    macro.file("word/document.xml", "document");
    macro.file("word/vbaProject.bin", "macro payload");
    await expect(
      validateAndExtractAttachments([
        input(
          "macro.docx",
          Buffer.from(await macro.generateAsync({ type: "uint8array" })),
        ),
      ]),
    ).rejects.toThrow("Macro-enabled");
  });
});
