export const MAX_ATTACHMENTS = 3;
export const MAX_ATTACHMENT_BYTES = 2 * 1024 * 1024;
export const MAX_TOTAL_ATTACHMENT_BYTES = 3 * 1024 * 1024;
export const MAX_EXTRACTED_TEXT_PER_FILE = 14_000;
export const MAX_EXTRACTED_TEXT_TOTAL = 42_000;
export const MAX_PDF_PAGES = 20;
export const MAX_SHEET_ROWS = 200;
export const MAX_SHEET_COLUMNS = 50;
export const MAX_SHEET_CELLS = 10_000;

export const attachmentMimeByExtension: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  txt: "text/plain",
  md: "text/markdown",
  csv: "text/csv",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};
