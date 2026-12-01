// chunker.ts: Thuật toán Recursive Character Text Splitting + Parent-Child Context (tham khảo kiến trúc Dify).
import type { PdfPageText } from './pdfExtractor.ts';

export interface TextChunk {
  chunkIndex: number;
  pageNumber: number;
  content: string;
  parentContent: string;
}

export interface ChunkOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  parentMaxSize?: number;
  separators?: string[];
}

const DEFAULT_SEPARATORS = ['\n\n', '\n', '. ', '; ', ', ', ' '];

/** Tách đệ quy văn bản thành các mảnh nhỏ <= maxSize theo thứ tự separator ưu tiên. */
function recursiveSplit(text: string, maxSize: number, separators: string[]): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxSize) return [trimmed];

  let chosenSep = '';
  for (const sep of separators) {
    if (trimmed.includes(sep)) {
      chosenSep = sep;
      break;
    }
  }

  // Không còn separator phù hợp -> cắt cứng theo độ dài
  if (!chosenSep) {
    const hard: string[] = [];
    for (let i = 0; i < trimmed.length; i += maxSize) {
      hard.push(trimmed.slice(i, i + maxSize).trim());
    }
    return hard.filter(Boolean);
  }

  const parts = trimmed.split(chosenSep);
  const nextSeps = separators.slice(separators.indexOf(chosenSep) + 1);
  const out: string[] = [];
  let current = '';

  for (const rawPart of parts) {
    const part = rawPart.trim();
    if (!part) continue;

    if (part.length > maxSize) {
      if (current) {
        out.push(current);
        current = '';
      }
      out.push(...recursiveSplit(part, maxSize, nextSeps));
      continue;
    }

    const candidate = current ? `${current}${chosenSep}${part}` : part;
    if (candidate.length <= maxSize) {
      current = candidate;
    } else {
      if (current) out.push(current);
      current = part;
    }
  }

  if (current) out.push(current);
  return out;
}

/** Thêm phần gối đầu (overlap) giữa các chunk liên tiếp để bảo toàn ngữ cảnh câu/quy trình. */
function applyOverlap(pieces: string[], chunkSize: number, overlap: number): string[] {
  if (overlap <= 0 || pieces.length <= 1) return pieces;
  const result: string[] = [pieces[0]];

  for (let i = 1; i < pieces.length; i++) {
    const prev = pieces[i - 1];
    const curr = pieces[i];
    const tail = prev.slice(Math.max(0, prev.length - overlap)).trim();
    if (!tail || curr.startsWith(tail)) {
      result.push(curr);
      continue;
    }
    const merged = `${tail} ${curr}`;
    result.push(merged.length <= chunkSize + overlap ? merged : curr);
  }
  return result;
}

/**
 * Chia danh sách trang PDF thành các chunk chuẩn bị cho Embedding & Hybrid Search.
 * Mỗi chunk con (content) đi kèm parentContent lớn hơn để LLM hiểu đầy đủ ngữ cảnh.
 */
export function chunkPages(pages: PdfPageText[], opts: ChunkOptions = {}): TextChunk[] {
  const chunkSize = Math.max(200, opts.chunkSize ?? 700);
  const chunkOverlap = Math.max(0, Math.min(chunkSize - 50, opts.chunkOverlap ?? 120));
  const parentMaxSize = Math.max(chunkSize, opts.parentMaxSize ?? 1600);
  const separators = opts.separators ?? DEFAULT_SEPARATORS;

  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const rawPieces = recursiveSplit(page.text, chunkSize, separators);
    const overlapped = applyOverlap(rawPieces, chunkSize, chunkOverlap);

    for (let i = 0; i < overlapped.length; i++) {
      const content = overlapped[i];
      // Xây dựng parentContent bằng cách ghép thêm đoạn trước/sau trên cùng trang trong ngưỡng parentMaxSize
      let parentContent = content;
      if (i > 0 && parentContent.length + overlapped[i - 1].length + 2 <= parentMaxSize) {
        parentContent = `${overlapped[i - 1]}\n${parentContent}`;
      }
      if (i + 1 < overlapped.length && parentContent.length + overlapped[i + 1].length + 2 <= parentMaxSize) {
        parentContent = `${parentContent}\n${overlapped[i + 1]}`;
      }

      chunks.push({
        chunkIndex: globalIndex++,
        pageNumber: page.pageNumber,
        content,
        parentContent,
      });
    }
  }

  return chunks;
}
