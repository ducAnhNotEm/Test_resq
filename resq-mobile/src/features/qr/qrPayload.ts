import QRCode from 'qrcode';

export interface QrMatrix {
  size: number;
  data: Uint8Array;
}

/** Tạo ma trận QR (pure JS) dùng error correction mức M. */
export function generateQrMatrix(value: string): QrMatrix {
  const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
  return {
    size: qr.modules.size,
    data: qr.modules.data,
  };
}

/**
 * Trích xuất `qrId` từ chuỗi quét được (hỗ trợ `resq://qr-login?qrId=...`,
 * URL có query `qrId`, JSON `{"qrId": "..."}`, hoặc chuỗi qrId thuần).
 */
export function parseQrPayload(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as { qrId?: unknown };
      if (typeof parsed.qrId === 'string' && parsed.qrId.trim().length > 0) {
        return parsed.qrId.trim();
      }
    } catch {
      return null;
    }
  }

  const queryMatch = /[?&]qrId=([^&#\s]+)/i.exec(trimmed);
  if (queryMatch?.[1]) {
    try {
      const decoded = decodeURIComponent(queryMatch[1]).trim();
      return decoded.length > 0 ? decoded : null;
    } catch {
      return queryMatch[1].trim() || null;
    }
  }

  if (trimmed.includes('://')) {
    return null;
  }

  if (/^[A-Za-z0-9_-]{6,128}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}
