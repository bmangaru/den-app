import React from 'react';
import { Text, View } from 'react-native';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { COLORS } from '../icons';
import type { TileView } from '../layout';
import { C } from '../theme';
import DragBar from './DragBar';
import { Button, SectionLabel } from './ui';

/** Brightness for a light, or a folder all together and one at a time. */
export default function LightPanel({ view, onClose }: { view: TileView; onClose: () => void }) {
  const { dim } = useDen();
  const color = (COLORS[view.tile.color] ?? COLORS.orange).color;
  const dims = view.devices.filter((d) => d.brightness != null);
  const done = () => haptic.tick();
  return (
    <View style={{ gap: 22 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
        <Text style={{ flex: 1, color: C.text, fontSize: 24, fontWeight: '700' }} numberOfLines={1}>
          {view.name}
        </Text>
        <Text style={{ color: C.text, fontSize: 28, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{view.on ? `${view.level ?? 100}%` : 'Off'}</Text>
      </View>
      <DragBar
        label={`${view.name} brightness`}
        height={72}
        color={view.on ? color : '#3A424E'}
        value={view.level ?? 50}
        disabled={!view.reachable}
        onChange={(v) => dim(dims, v, false)}
        onDone={(v) => {
          dim(dims, v, true);
          done();
        }}
      />
      {dims.length > 1 ? (
        <View style={{ gap: 14 }}>
          <SectionLabel>One at a time</SectionLabel>
          {dims.map((d) => (
            <View key={d.key} style={{ gap: 8, opacity: d.reachable ? 1 : 0.5 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 4 }}>
                <Text style={{ color: C.text, fontSize: 15, fontWeight: '600' }}>{d.name}</Text>
                <Text style={{ color: C.sub, fontSize: 15 }}>{!d.reachable ? 'No response' : d.on ? `${d.brightness}%` : 'Off'}</Text>
              </View>
              <DragBar
                label={`${d.name} brightness`}
                height={44}
                color={d.on ? color : '#3A424E'}
                value={d.brightness ?? 50}
                disabled={!d.reachable}
                onChange={(v) => dim([d], v, false)}
                onDone={(v) => {
                  dim([d], v, true);
                  done();
                }}
              />
            </View>
          ))}
        </View>
      ) : null}
      <Button label="Done" onPress={onClose} />
    </View>
  );
}
