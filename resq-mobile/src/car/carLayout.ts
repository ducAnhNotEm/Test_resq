import { useWindowDimensions } from 'react-native';

export interface CarLayoutMetrics {
  width: number;
  height: number;
  isLandscape: boolean;
  /** Phone landscape (~360–429pt height, ~2.1:1 aspect ratio) */
  compact: boolean;
  /** Tablet / iPad Pro 11" (e.g. 1194x834pt, ~1.43:1 aspect ratio) */
  tablet: boolean;
  railBaseWidth: number;
  navMinHeight: number;
  navIconSize: number;
  navFontSize: number;
  sosMinHeight: number;
  colGap: number;
  contentPaddingH: number;
  contentPaddingV: number;
  leftFlex: number;
  rightFlex: number;
  mapMinHeight: number;
  qrSize: number;
}

/**
 * Responsive metrics for Car Mode covering both phone landscape (~2.16:1)
 * and iPad Pro 11" 3rd-gen (2388x1668px = 1194x834pt, ~1.43:1).
 */
export function useCarLayout(): CarLayoutMetrics {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const tablet = Math.max(width, height) >= 900 && Math.min(width, height) >= 600;
  const compact = !tablet && height < 430;

  return {
    width,
    height,
    isLandscape,
    compact,
    tablet,
    railBaseWidth: tablet ? 114 : compact ? 80 : 90,
    navMinHeight: tablet ? 66 : compact ? 42 : 50,
    navIconSize: tablet ? 24 : compact ? 18 : 22,
    navFontSize: tablet ? 12 : 11,
    sosMinHeight: tablet ? 68 : compact ? 44 : 56,
    colGap: tablet ? 20 : 14,
    contentPaddingH: tablet ? 22 : 16,
    contentPaddingV: tablet ? 18 : 12,
    leftFlex: tablet ? 0.92 : 1,
    rightFlex: tablet ? 1.08 : 1,
    mapMinHeight: tablet ? 300 : compact ? 140 : 180,
    qrSize: tablet
      ? Math.min(280, Math.floor(height * 0.34))
      : isLandscape
        ? Math.min(230, Math.max(170, Math.floor(height * 0.54)))
        : 220,
  };
}
