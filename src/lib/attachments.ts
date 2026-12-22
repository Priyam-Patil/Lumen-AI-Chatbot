import { parse as parseCsv } from "csv-parse/sync";
import mammoth from "mammoth";
import yauzl from "yauzl";
import { join } from "node:path";
import { validateImage } from "./image";
import {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  MAX_EXTRACTED_TEXT_PER_FILE,
  MAX_EXTRACTED_TEXT_TOTAL,
  MAX_PDF_PAGES,
  MAX_SHEET_ROWS,
  MAX_SHEET_COLUMNS,
  MAX_SHEET_CELLS,
  attachmentMimeByExtension,
} from "./attachment-constants";

export {
  MAX_ATTACHMENTS,
  MAX_ATTACHMENT_BYTES,
  MAX_TOTAL_ATTACHMENT_BYTES,
  MAX_EXTRACTED_TEXT_PER_FILE,
  MAX_EXTRACTED_TEXT_TOTAL,
} from "./attachment-constants";
export const MAX_ZIP_ENTRIES = 500;
export const MAX_ZIP_EXPANDED_BYTES = 12 * 1024 * 1024;

export type IncomingAttachment = {
  name: string;
  mimeType: string;
  data: string;
};

export type ExtractedAttachment = {
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "document";
  text?: string;
};

export class AttachmentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AttachmentError";
  }
}

function fail(message: string): never {
  throw new AttachmentError(message);
}

function safeName(name: string) {
  const baseName = name.replace(/\\/g, "/").split("/").at(-1) ?? "";
  if (
    !baseName ||
    baseName.length > 160 ||
    /[\u0000-\u001f\u007f]/.test(baseName) ||
    baseName === "." ||
    baseName === ".."
  ) {
    fail("One attachment has an invalid file name.");
  }
  return baseName;
}

function decodeBase64(data: unknown) {
  if (
    typeof data !== "string" ||
    data.length < 8 ||
    data.length > Math.ceil((MAX_ATTACHMENT_BYTES * 4) / 3) + 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      data,
    )
  ) {
    fail("An attachment is empty or has invalid encoding.");
  }
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length > MAX_ATTACHMENT_BYTES) {
    fail("Each attachment must be 2 MB or smaller.");
  }
  return bytes;
}

function normalizeInput(value: unknown): {
  input: IncomingAttachment;
  name: string;
  extension: string;
  mimeType: string;
  bytes: Buffer;
} {
  if (!value || typeof value !== "object") {
    fail("An attachment is invalid.");
  }
  const candidate = value as Partial<IncomingAttachment>;
  if (
    typeof candidate.name !== "string" ||
    typeof candidate.mimeType !== "string" ||
    typeof candidate.data !== "string"
  ) {
    fail("An attachment is missing required file information.");
  }
  const name = safeName(candidate.name);
  const extension = name.split(".").at(-1)?.toLowerCase() ?? "";
  const expectedMime = attachmentMimeByExtension[extension];
  if (!expectedMime) {
    fail("Supported files: PNG, JPG, WebP, PDF, DOCX, TXT, MD, CSV, and XLSX.");
  }
  const suppliedMime = candidate.mimeType.split(";")[0].trim().toLowerCase();
  const acceptedMime = new Set([
    "",
    "application/octet-stream",
    expectedMime,
    ...(extension === "md" ? ["text/plain", "text/x-markdown"] : []),
    ...(extension === "csv" ? ["application/vnd.ms-excel", "text/plain"] : []),
  ]);
  if (!acceptedMime.has(suppliedMime)) {
    fail(`The file type does not match ${name}.`);
  }
  const bytes = decodeBase64(candidate.data);
  if (bytes.length > MAX_ATTACHMENT_BYTES) {
    fail("Each attachment must be 2 MB or smaller.");
  }
  return {
    input: candidate as IncomingAttachment,
    name,
    extension,
    mimeType: expectedMime,
    bytes,
  };
}

function isZip(bytes: Buffer) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b;
}

async function inspectZip(bytes: Buffer) {
  return new Promise<{ names: Set<string>; expandedBytes: number }>((resolve, reject) => {
    yauzl.fromBuffer(
      bytes,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, zipFile) => {
        if (error || !zipFile) {
          reject(new AttachmentError("The compressed document is corrupted."));
          return;
        }
        let entryCount = 0;
        let expandedBytes = 0;
        const names = new Set<string>();
        let settled = false;
        const rejectZip = (message: string) => {
          if (settled) return;
          settled = true;
          zipFile.close();
          reject(new AttachmentError(message));
        };
        zipFile.on("error", () =>
          rejectZip("The compressed document is corrupted."),
        );
        zipFile.on("entry", (entry) => {
          entryCount += 1;
          expandedBytes += entry.uncompressedSize;
          const segments = entry.fileName.replace(/\\/g, "/").split("/");
          const ratio =
            entry.uncompressedSize / Math.max(1, entry.compressedSize);
          if (entryCount > MAX_ZIP_ENTRIES) {
            rejectZip("The document contains too many compressed entries.");
            return;
          }
          if (
            (entry.generalPurposeBitFlag & 1) !== 0 ||
            entry.fileName.startsWith("/") ||
            segments.includes("..") ||
            entry.fileName.length > 240
          ) {
            rejectZip(
              "Encrypted or unsafe compressed documents are not supported.",
            );
            return;
          }
          if (
            entry.uncompressedSize > 8 * 1024 * 1024 ||
            expandedBytes > MAX_ZIP_EXPANDED_BYTES ||
            ratio > 150
          ) {
            rejectZip("The document expands beyond the safe processing limit.");
            return;
          }
          if (/vbaProject|macros/i.test(entry.fileName)) {
            rejectZip("Macro-enabled documents are not supported.");
            return;
          }
          names.add(entry.fileName);
          zipFile.readEntry();
        });
        zipFile.on("end", () => {
          if (settled) return;
          settled = true;
          resolve({ names, expandedBytes });
        });
        zipFile.readEntry();
      },
    );
  });
}

async function readZipEntries(bytes: Buffer, wanted: Set<string>) {
  return new Promise<Map<string, Buffer>>((resolve, reject) => {
    yauzl.fromBuffer(
      bytes,
      { lazyEntries: true, validateEntrySizes: true, strictFileNames: true },
      (error, zipFile) => {
        if (error || !zipFile) {
          reject(new AttachmentError("The compressed document is corrupted."));
          return;
        }
        const files = new Map<string, Buffer>();
        let settled = false;
        const rejectZip = (message: string) => {
          if (settled) return;
          settled = true;
          zipFile.close();
          reject(new AttachmentError(message));
        };
        zipFile.on("error", () =>
          rejectZip("The compressed document is corrupted."),
        );
        zipFile.on("entry", (entry) => {
          if (!wanted.has(entry.fileName)) {
            zipFile.readEntry();
            return;
          }
          zipFile.openReadStream(entry, (streamError, stream) => {
            if (streamError || !stream) {
              rejectZip("A workbook XML entry could not be read.");
              return;
            }
            const chunks: Buffer[] = [];
            let total = 0;
            stream.on("data", (chunk: Buffer) => {
              total += chunk.length;
              if (total > MAX_ZIP_EXPANDED_BYTES) {
                rejectZip(
                  "The workbook XML exceeds the safe processing limit.",
                );
                return;
              }
              chunks.push(chunk);
            });
            stream.on("error", () =>
              rejectZip("A workbook XML entry is corrupted."),
            );
            stream.on("end", () => {
              if (settled) return;
              files.set(entry.fileName, Buffer.concat(chunks));
              zipFile.readEntry();
            });
          });
        });
        zipFile.on("end", () => {
          if (settled) return;
          settled = true;
          resolve(files);
        });
        zipFile.readEntry();
      },
    );
  });
}

function xmlUnescape(value: string) {
  return value.replace(
    /&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (entity, code: string) => {
      if (code === "amp") return "&";
      if (code === "lt") return "<";
      if (code === "gt") return ">";
      if (code === "quot") return '"';
      if (code === "apos") return "'";
      const numeric =
        code[0] === "#" && code[1]?.toLowerCase() === "x"
          ? parseInt(code.slice(2), 16)
          : Number(code.slice(1));
      return Number.isFinite(numeric) && numeric > 0 && numeric <= 0x10ffff
        ? String.fromCodePoint(numeric)
        : "�";
    },
  );
}

function xmlAttribute(attributes: string, name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = attributes.match(
    new RegExp(`(?:^|\\s)${escaped}=(?:"([^"]*)"|'([^']*)')`),
  );
  return match ? xmlUnescape(match[1] ?? match[2] ?? "") : "";
}

function xmlText(block: string) {
  return [...block.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gi)]
    .map((match) => xmlUnescape(match[1]))
    .join("");
}

function columnNumber(reference: string) {
  const letters = reference.match(/^[A-Z]+/i)?.[0];
  if (!letters) return 0;
  let number = 0;
  for (const letter of letters.toUpperCase()) {
    number = number * 26 + letter.charCodeAt(0) - 64;
    if (number > MAX_SHEET_COLUMNS) return number;
  }
  return number;
}

function parseXlsxCell(
  attributes: string,
  body: string,
  sharedStrings: string[],
) {
  const type = xmlAttribute(attributes, "t");
  const formula = body.match(/<f\b[^>]*>([\s\S]*?)<\/f>/i)?.[1];
  const raw = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/i)?.[1];
  const value = raw === undefined ? "" : xmlUnescape(raw);
  if (formula !== undefined) {
    return `Formula ${xmlUnescape(formula)}${value ? ` (cached result: ${value})` : " (not calculated)"}`;
  }
  if (type === "s") {
    const index = Number(value);
    return Number.isInteger(index) ? (sharedStrings[index] ?? "") : "";
  }
  if (type === "inlineStr") return xmlText(body);
  if (type === "b") return value === "1" ? "TRUE" : "FALSE";
  if (type === "e") return `[Excel error: ${value}]`;
  return value;
}

function parseXlsxSheet(
  name: string,
  sheetName: string,
  xml: string,
  sharedStrings: string[],
  cellCounter: { value: number },
) {
  const rows: string[][] = [];
  let rowCount = 0;
  let truncated = false;
  for (const rowMatch of xml.matchAll(/<row\b([^>]*)>([\s\S]*?)<\/row>/gi)) {
    rowCount += 1;
    if (rowCount > MAX_SHEET_ROWS + 1) {
      truncated = true;
      break;
    }
    const cells = new Map<number, string>();
    for (const cellMatch of rowMatch[2].matchAll(
      /<c\b([^>]*)>([\s\S]*?)<\/c>/gi,
    )) {
      const reference = xmlAttribute(cellMatch[1], "r");
      const column = columnNumber(reference);
      if (!column || column > MAX_SHEET_COLUMNS) {
        fail(
          `Sheet "${sheetName}" exceeds the ${MAX_SHEET_COLUMNS}-column limit.`,
        );
      }
      cellCounter.value += 1;
      if (cellCounter.value > MAX_SHEET_CELLS) {
        fail(`Workbooks are limited to ${MAX_SHEET_CELLS} cells.`);
      }
      cells.set(
        column - 1,
        parseXlsxCell(cellMatch[1], cellMatch[2], sharedStrings),
      );
    }
    const width = cells.size ? Math.max(...cells.keys()) + 1 : 0;
    rows.push(
      Array.from({ length: width }, (_, index) => cells.get(index) ?? ""),
    );
  }
  return tabularText(name, rows, truncated, sheetName);
}

function decodeUtf8(bytes: Buffer) {
  try {
    const value = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (value.includes("\u0000"))
      fail("Binary or malformed text files are not supported.");
    return value;
  } catch {
    fail("The text document is not valid UTF-8.");
  }
}

function truncateText(text: string, name: string) {
  const trimmed = text.replace(/\u0000/g, "").trim();
  if (!trimmed) return `No extractable text was found in ${name}.`;
  if (trimmed.length <= MAX_EXTRACTED_TEXT_PER_FILE) return trimmed;
  const marker = "\n[Content truncated at the safe per-file character limit.]";
  return `${trimmed.slice(0, MAX_EXTRACTED_TEXT_PER_FILE - marker.length)}${marker}`;
}

function tabularText(
  name: string,
  rows: string[][],
  truncated: boolean,
  sheetName?: string,
) {
  const header = rows[0] ?? [];
  const values = rows.slice(1);
  const lines = [`${sheetName ? `Sheet "${sheetName}" in ` : ""}${name}`];
  if (header.length) lines.push(`Columns: ${header.join(" | ")}`);
  for (let index = 0; index < values.length; index += 1) {
    lines.push(`Row ${index + 2}: ${values[index].join(" | ")}`);
  }
  if (truncated) lines.push("[Rows truncated at the safe row limit.]");

  const summaries = header
    .map((column, columnIndex) => {
      const numbers = values
        .map((row) => row[columnIndex] ?? "")
        .filter((value) => value.trim() !== "")
        .map(Number)
        .filter(Number.isFinite);
      if (!numbers.length) return "";
      const sum = numbers.reduce((total, number) => total + number, 0);
      if (!Number.isFinite(sum)) return "";
      return `${column || `Column ${columnIndex + 1}`}: ${numbers.length} numeric values, sum ${sum}, mean ${sum / numbers.length}, min ${Math.min(...numbers)}, max ${Math.max(...numbers)}`;
    })
    .filter(Boolean);
  if (summaries.length)
    lines.push(`Deterministic numeric summaries: ${summaries.join("; ")}`);
  return lines.join("\n");
}

async function extractPdf(name: string, bytes: Buffer) {
  if (bytes.length < 12 || bytes.toString("ascii", 0, 5) !== "%PDF-") {
    fail("The PDF signature is invalid or the file is corrupted.");
  }
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    enableXfa: false,
    standardFontDataUrl: `${join(process.cwd(), "node_modules", "pdfjs-dist", "standard_fonts")}/`,
    useSystemFonts: false,
  });
  try {
    const document = await task.promise;
    if (document.numPages > MAX_PDF_PAGES) {
      await task.destroy();
      fail(`PDFs are limited to ${MAX_PDF_PAGES} pages.`);
    }
    const pages: string[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = content.items
        .map((item) =>
          "str" in item && typeof item.str === "string" ? item.str : "",
        )
        .filter(Boolean)
        .join(" ");
      pages.push(
        `Page ${pageNumber}: ${text || "[No selectable text on this page]"}`,
      );
      page.cleanup();
    }
    await task.destroy();
    if (
      pages.every((page) => page.endsWith("[No selectable text on this page]"))
    ) {
      return "No selectable text was found. This may be a scanned or image-only PDF; OCR is not available, so its page images were not analyzed.";
    }
    return truncateText(pages.join("\n"), name);
  } catch (error) {
    await task.destroy().catch(() => undefined);
    if (error instanceof AttachmentError) throw error;
    fail("The PDF is encrypted, malformed, or could not be safely read.");
  }
}

async function extractDocx(name: string, bytes: Buffer) {
  if (!isZip(bytes))
    fail("The DOCX signature is invalid or the file is corrupted.");
  const { names, expandedBytes } = await inspectZip(bytes);
  if (!names.has("[Content_Types].xml") || !names.has("word/document.xml")) {
    fail("The ZIP file is not a valid DOCX document.");
  }
  try {
    const result = await mammoth.extractRawText({ buffer: bytes });
    return { text: truncateText(result.value, name), expandedBytes };
  } catch {
    fail("The DOCX document is malformed or could not be read.");
  }
}

async function extractXlsx(name: string, bytes: Buffer) {
  if (!isZip(bytes))
    fail("The XLSX signature is invalid or the file is corrupted.");
  const { names, expandedBytes } = await inspectZip(bytes);
  if (!names.has("[Content_Types].xml") || !names.has("xl/workbook.xml")) {
    fail("The ZIP file is not a valid XLSX workbook.");
  }
  const workbookRelsPath = "xl/_rels/workbook.xml.rels";
  if (!names.has(workbookRelsPath)) {
    fail("The XLSX workbook relationships are missing.");
  }
  const workbookFiles = await readZipEntries(
    bytes,
    new Set(["xl/workbook.xml", workbookRelsPath, "xl/sharedStrings.xml"]),
  );
  const workbookXml = workbookFiles.get("xl/workbook.xml")?.toString("utf8");
  const relationshipXml = workbookFiles.get(workbookRelsPath)?.toString("utf8");
  if (!workbookXml || !relationshipXml) fail("The XLSX workbook is malformed.");
  const relationships = new Map<
    string,
    { target: string; external: boolean }
  >();
  for (const relationship of relationshipXml.matchAll(
    /<Relationship\b([^>]*)\/?\s*>/gi,
  )) {
    const attributes = relationship[1];
    relationships.set(xmlAttribute(attributes, "Id"), {
      target: xmlAttribute(attributes, "Target"),
      external:
        xmlAttribute(attributes, "TargetMode").toLowerCase() === "external",
    });
  }
  const sheetDescriptors = [
    ...workbookXml.matchAll(/<sheet\b([^>]*)\/?\s*>/gi),
  ].map((match) => ({
    name: xmlAttribute(match[1], "name"),
    relationshipId: xmlAttribute(match[1], "r:id"),
  }));
  if (!sheetDescriptors.length)
    fail("The XLSX workbook contains no readable sheets.");
  if (sheetDescriptors.length > 5) {
    fail("Workbooks are limited to 5 sheets.");
  }
  const sheetPaths = sheetDescriptors.map((sheet) => {
    const relationship = relationships.get(sheet.relationshipId);
    if (!relationship || relationship.external || !relationship.target) {
      fail("The XLSX workbook contains an invalid sheet relationship.");
    }
    const target = relationship.target.replace(/\\/g, "/");
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    if (path.split("/").includes("..") || !names.has(path)) {
      fail("The XLSX workbook references an unsafe or missing sheet.");
    }
    return path;
  });
  const sheetFiles = await readZipEntries(bytes, new Set(sheetPaths));
  const sharedXml =
    workbookFiles.get("xl/sharedStrings.xml")?.toString("utf8") ?? "";
  const sharedStrings = [
    ...sharedXml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/gi),
  ].map((match) => xmlText(match[1]));
  if (sharedStrings.length > 100_000) {
    fail("The XLSX workbook contains too many shared text values.");
  }
  const cellCounter = { value: 0 };
  const parts: string[] = [];
  for (let index = 0; index < sheetDescriptors.length; index += 1) {
    const sheetXml = sheetFiles.get(sheetPaths[index])?.toString("utf8");
    if (!sheetXml) fail("An XLSX worksheet could not be read.");
    parts.push(
      parseXlsxSheet(
        name,
        sheetDescriptors[index].name || `Sheet ${index + 1}`,
        sheetXml,
        sharedStrings,
        cellCounter,
      ),
    );
  }
  if (!parts.length) {
    fail("The XLSX workbook contains no readable data.");
  }
  return { text: truncateText(parts.join("\n\n"), name), expandedBytes };
}

async function extractCsv(name: string, bytes: Buffer) {
  const source = decodeUtf8(bytes);
  let records: string[][];
  try {
    records = parseCsv(source, {
      bom: true,
      columns: false,
      max_record_size: 16_384,
      relax_quotes: false,
      skip_empty_lines: true,
      to_line: MAX_SHEET_ROWS + 2,
    }) as string[][];
  } catch {
    fail("The CSV is malformed or contains a row that is too large.");
  }
  if (!records.length) return `No rows were found in ${name}.`;
  if (records.some((row) => row.length > MAX_SHEET_COLUMNS)) {
    fail(`CSV files are limited to ${MAX_SHEET_COLUMNS} columns.`);
  }
  const normalized = records.map((row) =>
    row.map((cell) => cell.slice(0, 2000)),
  );
  return truncateText(
    tabularText(name, normalized, records.length > MAX_SHEET_ROWS),
    name,
  );
}

async function extractTextFile(name: string, bytes: Buffer) {
  return truncateText(decodeUtf8(bytes), name);
}

export async function validateAndExtractAttachments(
  input: unknown,
): Promise<ExtractedAttachment[]> {
  if (
    !Array.isArray(input) ||
    !input.length ||
    input.length > MAX_ATTACHMENTS
  ) {
    fail(`Attach between 1 and ${MAX_ATTACHMENTS} files at a time.`);
  }
  const normalized = input.map(normalizeInput);
  const totalBytes = normalized.reduce(
    (sum, file) => sum + file.bytes.length,
    0,
  );
  if (totalBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
    fail("The combined attachment size must be 3 MB or smaller.");
  }
  const results: ExtractedAttachment[] = [];
  let extractedTotal = 0;
  let expandedZipTotal = 0;
  for (const file of normalized) {
    let result: ExtractedAttachment;
    if (
      file.extension === "png" ||
      file.extension === "jpg" ||
      file.extension === "jpeg" ||
      file.extension === "webp"
    ) {
      if (!validateImage({ mimeType: file.mimeType, data: file.input.data })) {
        fail(`The image ${file.name} has an invalid file signature.`);
      }
      result = {
        name: file.name,
        mimeType: file.mimeType,
        size: file.bytes.length,
        kind: "image",
      };
    } else {
      let text: string;
      let expandedBytes = 0;
      if (file.extension === "pdf")
        text = await extractPdf(file.name, file.bytes);
      else if (file.extension === "docx") {
        const result = await extractDocx(file.name, file.bytes);
        text = result.text;
        expandedBytes = result.expandedBytes;
      } else if (file.extension === "xlsx") {
        const result = await extractXlsx(file.name, file.bytes);
        text = result.text;
        expandedBytes = result.expandedBytes;
      }
      else if (file.extension === "csv")
        text = await extractCsv(file.name, file.bytes);
      else text = await extractTextFile(file.name, file.bytes);
      expandedZipTotal += expandedBytes;
      if (expandedZipTotal > MAX_ZIP_EXPANDED_BYTES) {
        fail("Combined compressed attachment content exceeds the safe processing limit.");
      }
      const remaining = Math.max(0, MAX_EXTRACTED_TEXT_TOTAL - extractedTotal);
      if (!remaining)
        fail("The combined extracted text exceeds the safe context limit.");
      if (text.length > remaining) {
        const marker = "\n[Combined attachment text truncated at the safe context limit.]";
        text = `${text.slice(0, Math.max(0, remaining - marker.length))}${marker.slice(0, remaining)}`;
      }
      extractedTotal += text.length;
      result = {
        name: file.name,
        mimeType: file.mimeType,
        size: file.bytes.length,
        kind: "document",
        text,
      };
    }
    results.push(result);
  }
  return results;
}
