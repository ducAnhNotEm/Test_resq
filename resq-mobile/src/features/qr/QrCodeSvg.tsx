import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { generateQrMatrix, parseQrPayload, type QrMatrix } from './qrPayload';

export { generateQrMatrix, parseQrPayload, type QrMatrix };

interface QrCodeSvgProps {
  value: string;
  size?: number;
  quietZone?: number;
  fgColor?: string;
  bgColor?: string;
}

export const QrCodeSvg: React.FC<QrCodeSvgProps> = ({
  value,
  size = 220,
  quietZone = 3,
  fgColor = '#0F172A',
  bgColor = '#FFFFFF',
}) => {
  const { viewBoxSize, pathData } = useMemo(() => {
    const matrix = generateQrMatrix(value);
    const total = matrix.size + quietZone * 2;
    const segments: string[] = [];

    for (let row = 0; row < matrix.size; row += 1) {
      let col = 0;
      while (col < matrix.size) {
        if (matrix.data[row * matrix.size + col]) {
          const start = col;
          while (col < matrix.size && matrix.data[row * matrix.size + col]) {
            col += 1;
          }
          const runLen = col - start;
          segments.push(`M${start + quietZone} ${row + quietZone}h${runLen}v1h-${runLen}z`);
        } else {
          col += 1;
        }
      }
    }

    return {
      viewBoxSize: total,
      pathData: segments.join(''),
    };
  }, [value, quietZone]);

  return (
    <View style={[styles.frame, { width: size, height: size, backgroundColor: bgColor }]}>
      <Svg width={size} height={size} viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}>
        <Rect x={0} y={0} width={viewBoxSize} height={viewBoxSize} fill={bgColor} />
        <Path d={pathData} fill={fgColor} />
      </Svg>
    </View>
  );
};

const styles = StyleSheet.create({
  frame: {
    borderRadius: 16,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
