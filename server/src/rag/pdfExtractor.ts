// pdfExtractor.ts: Trích xuất văn bản theo từng trang từ file PDF kỹ thuật sửa xe bằng unpdf.
import { readFile } from 'node:fs/promises';
import { extractText } from 'unpdf';

export interface PdfPageText {
  pageNumber: number;
  text: string;
}

export interface ExtractedPdf {
  totalPages: number;
  pages: PdfPageText[];
}

function cleanPageText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Trích xuất văn bản từ Buffer của một file PDF. */
export async function extractPdfFromBuffer(buffer: Buffer | Uint8Array): Promise<ExtractedPdf> {
  const bytes = buffer instanceof Uint8Array ? new Uint8Array(buffer) : new Uint8Array(buffer);
  const result = await extractText(bytes, { mergePages: false });
  const rawPages = Array.isArray(result.text) ? result.text : [String(result.text ?? '')];

  const pages: PdfPageText[] = [];
  for (let i = 0; i < rawPages.length; i++) {
    const cleaned = cleanPageText(rawPages[i] ?? '');
    if (cleaned.length > 0) {
      pages.push({ pageNumber: i + 1, text: cleaned });
    }
  }

  return {
    totalPages: result.totalPages || rawPages.length,
    pages,
  };
}

/** Đọc và trích xuất văn bản từ đường dẫn file PDF trên đĩa. */
export async function extractPdfFromFile(filePath: string): Promise<ExtractedPdf> {
  const buf = await readFile(filePath);
  return extractPdfFromBuffer(buf);
}
