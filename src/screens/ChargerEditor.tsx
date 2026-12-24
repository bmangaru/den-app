import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Go } from '../../App';
import Look from '../components/Look';
import Page from '../components/Page';
import { Button, Card, Divider, Pill, SectionLabel } from '../components/ui';
import { duration } from '../charging';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { CHARGER_ICONS } from '../icons';
import { newId } from '../layout';
import { C } from '../theme';
import type { Charger } from '../types';

const KINDS: { mode: Charger['mode']; label: string; note: string }[] = [
  { mode: 'time', label: 'Set time', note: 'Turns off after this long, like the JBL speaker.' },
  { mode: 'level', label: 'Battery %', note: 'You set the battery when you plug it in, and Den works out the time.' },
  { mode: 'auto', label: 'Automation', note: 'For an iPhone or iPad: your battery automation turns the plug off, so Den sets no timer.' },
];

/** Adds or edits something you charge. id null = a new one. */
export default function ChargerEditor({ id, go }: { id: string | null; go: Go }) {
  const { layout, edit, say } = useDen();
  const [draft, setDraft] = useState<Charger>(() => layout.chargers.find((c) => c.id === id) ?? { id: newId(), name: '', icon: 'mouse', color: 'purple', mode: 'time', mins: 120, stop: 85, rate: 1 });
  const patch = (p: Partial<Charger>) => setDraft((d) => ({ ...d, ...p }));
  const kind = KINDS.find((k) => k.mode === draft.mode)!;

  const save = () => {
    const name = draft.name.trim();
    if (!name) return say('Give it a name first');
    const next = { ...draft, name };
    edit((l) => ({ ...l, chargers: id ? l.chargers.map((c) => (c.id === id ? next : c)) : [...l.chargers, next] }));
    haptic.success();
    go.back();
  };

  return (
    <Page title={id ? 'Edit device' : 'Add device'} onBack={go.back} right={<Pill label="Save" onPress={save} />}>
      <Look name={draft.name} placeholder="Name" icon={draft.icon} color={draft.color} icons={CHARGER_ICONS} onName={(name) => patch({ name })} onIcon={(icon) => patch({ icon })} onColor={(color) => patch({ color })} />
      <View style={{ gap: 10 }}>
        <SectionLabel>Turn off after</SectionLabel>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {KINDS.map((k) => {
            const on = k.mode === draft.mode;
            return (
              <Pressable
                key={k.mode}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => {
                  haptic.tap();
                  patch({ mode: k.mode });
                }}
                style={[st.kind, on && { backgroundColor: C.blue }]}
              >
                <Text style={[st.kindText, on && { color: C.bg }]}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Card>
          {draft.mode === 'time' ? <Stepper label="Time" value={duration(draft.mins)} onLess={() => patch({ mins: Math.max(15, draft.mins - 15) })} onMore={() => patch({ mins: Math.min(720, draft.mins + 15) })} /> : null}
          {draft.mode !== 'time' ? <Stepper label="Stop at" value={`${draft.stop}%`} onLess={() => patch({ stop: Math.max(50, draft.stop - 5) })} onMore={() => patch({ stop: Math.min(100, draft.stop + 5) })} /> : null}
          {draft.mode === 'level' ? (
            <>
              <Divider />
              <Stepper label="1% takes" value={`${draft.rate} min`} onLess={() => patch({ rate: Math.max(0.25, draft.rate - 0.25) })} onMore={() => patch({ rate: Math.min(5, draft.rate + 0.25) })} />
            </>
          ) : null}
        </Card>
        <Text style={st.note}>{draft.mode === 'auto' ? `${kind.note} “Stop at” is only for Den’s guess. If you change it, change your automation in Shortcuts too.` : kind.note}</Text>
      </View>
      {id && layout.chargers.length > 1 ? (
        <Button
          label="Delete device"
          kind="danger"
          onPress={() => {
            haptic.thud();
            edit((l) => ({ ...l, chargers: l.chargers.filter((c) => c.id !== id) }));
            go.back();
          }}
        />
      ) : null}
    </Page>
  );
}

function Stepper({ label, value, onLess, onMore }: { label: string; value: string; onLess: () => void; onMore: () => void }) {
  const press = (fn: () => void) => () => {
    haptic.tap();
    fn();
  };
  return (
    <View style={st.stepper}>
      <Text style={st.label}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Less, ${label}`} onPress={press(onLess)} style={st.step}>
        <Ionicons name="remove" size={20} color={C.text} />
      </Pressable>
      <Text style={st.value} numberOfLines={1}>
        {value}
      </Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`More, ${label}`} onPress={press(onMore)} style={st.step}>
        <Ionicons name="add" size={20} color={C.text} />
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  kind: { flex: 1, height: 46, borderRadius: 999, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  kindText: { color: C.text, fontSize: 15, fontWeight: '600' },
  note: { color: C.sub, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 64, paddingHorizontal: 16 },
  label: { flex: 1, color: C.text, fontSize: 16, fontWeight: '600' },
  step: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 96, textAlign: 'center', color: C.text, fontSize: 18, fontWeight: '700', fontVariant: ['tabular-nums'] },
});
