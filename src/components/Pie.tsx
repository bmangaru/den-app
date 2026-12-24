import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

/** A circle cut into equal slices, one for each color. */
export default function Pie({ colors, size, children }: { colors: string[]; size: number; children?: React.ReactNode }) {
  const r = size / 2;
  // Whole numbers of degrees from the top, going clockwise.
  const at = (part: number) => {
    const a = part * Math.PI * 2 - Math.PI / 2;
    return `${(r + r * Math.cos(a)).toFixed(2)} ${(r + r * Math.sin(a)).toFixed(2)}`;
  };
  const n = colors.length;
  return (
    <View style={{ width: size, height: size, borderRadius: r, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: colors[0] }}>
      {n > 1 ? (
        <Svg width={size} height={size} style={{ position: 'absolute', left: 0, top: 0 }}>
          {colors.map((c, i) => (
            <Path key={i} d={`M${r} ${r}L${at(i / n)}A${r} ${r} 0 0 1 ${at((i + 1) / n)}Z`} fill={c} />
          ))}
        </Svg>
      ) : null}
      {children}
    </View>
  );
}
