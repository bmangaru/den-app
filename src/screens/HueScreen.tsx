import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Platform, Text, View } from 'react-native';
import type { Go } from '../../App';
import Page from '../components/Page';
import { Group, Row } from '../components/SettingsList';
import { Button, Card } from '../components/ui';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { fullName, isHue } from '../hue';
import { useHue } from '../hueLink';
import { openMenu } from '../menu';
import { C } from '../theme';

/** Connects this iPhone or iPad to the Hue Bridge, and shows which Hue light is which. */
export default function HueScreen({ go }: { go: Go }) {
  const { byKey, patchLocal } = useDen();
  const { linked, host, home, problem, match, connect, stopConnecting, forget, reload } = useHue();
  const [busy, setBusy] = useState(false);
  const [why, setWhy] = useState('');
  useEffect(() => stopConnecting, [stopConnecting]);

  const start = async (typed?: string) => {
    haptic.tap();
    setBusy(true);
    setWhy('');
    const said = await connect(typed);
    if (said === 'stopped') return;
    setBusy(false);
    setWhy(said);
    if (said) haptic.warn();
    else haptic.success();
  };
  const type = () => {
    if (Platform.OS === 'ios') Alert.prompt('Hue Bridge address', 'It’s in the Hue app under Settings, on your bridge. It looks like 192.168.1.20', (text) => text.trim() && start(text), 'plain-text', '', 'decimal-pad');
  };

  // The ones it found first, by name. The rest are WiZ lights, or a name Den can't place.
  const mine = [...byKey.values()]
    .filter((d) => match[d.key] || (d.kind === 'light' && (isHue(d) || !d.maker)))
    .sort((a, b) => Number(!match[a.key]) - Number(!match[b.key]) || fullName(a).localeCompare(fullName(b)));
  const nameOf = (id?: string) => home?.lights.find((l) => l.id === id)?.name;
  const pick = (key: string, title: string) =>
    openMenu(
      title,
      (home?.lights ?? []).map((l) => ({ label: l.room ? `${l.name} (${l.room})` : l.name, run: () => patchLocal((l0) => ({ ...l0, hueMap: { ...Object.fromEntries(Object.entries(l0.hueMap).filter(([, id]) => id !== l.id)), [key]: l.id } })) })),
    );

  return (
    <Page title="Hue Bridge" onBack={go.back}>
      {!linked ? (
        <>
          <Card style={{ padding: 24, gap: 16, alignItems: 'center' }}>
            <View style={{ width: 120, height: 120, borderRadius: 26, backgroundColor: '#F2F4F7', alignItems: 'center', justifyContent: 'center' }}>
              <View style={{ width: 58, height: 58, borderRadius: 29, borderWidth: 3, borderColor: busy ? C.blue : '#C7CED8', backgroundColor: busy ? '#DCEBFF' : 'transparent' }} />
            </View>
            <Text style={{ color: C.text, fontSize: 20, fontWeight: '700', textAlign: 'center' }}>{busy ? 'Press the round button on your bridge' : 'Connect your Hue Bridge'}</Text>
            <Text style={{ color: C.sub, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>
              {busy ? 'Den is waiting for it. Keep this page open.' : 'The bridge can keep your lights fading with Den closed. Do this once on each device, on your home Wi-Fi. If iOS asks about your local network, pick Allow.'}
            </Text>
            {busy ? <ActivityIndicator color={C.sub} /> : null}
            {why ? <Text style={{ color: C.orange, fontSize: 15, lineHeight: 21, textAlign: 'center' }}>{why}</Text> : null}
          </Card>
          {busy ? (
            <Button
              label="Stop"
              kind="secondary"
              onPress={() => {
                stopConnecting();
                setBusy(false);
              }}
            />
          ) : (
            <>
              <Button label={why ? 'Try again' : 'Connect'} onPress={() => start()} />
              <Button label="Type its address" kind="secondary" onPress={type} />
            </>
          )}
        </>
      ) : (
        <>
          <Group label="BRIDGE" note={problem || undefined}>
            <Row icon="color-palette-outline" color={C.purple} bg={C.purpleDeep} title={problem ? 'Not answering' : 'Connected'} sub={host} value={problem ? 'Try again' : undefined} onPress={problem ? reload : undefined} />
          </Group>
          {home ? (
            <Group label="WHICH LIGHT IS WHICH" note="Den matches these by name. If one is wrong, tap it and pick the right light. Play only works for lights on the bridge.">
              {mine.map((d) => (
                <Row
                  key={d.key}
                  title={fullName(d)}
                  sub={nameOf(match[d.key]) ?? 'Not on your bridge'}
                  leading={<Ionicons name={match[d.key] ? 'checkmark-circle' : 'remove-circle-outline'} size={24} color={match[d.key] ? C.green : '#6B7482'} />}
                  onPress={() => pick(d.key, fullName(d))}
                />
              ))}
              {!mine.length ? <Row icon="bulb-outline" title="No Hue lights in Apple Home" /> : null}
            </Group>
          ) : null}
          <Button
            label="Disconnect"
            kind="danger"
            onPress={() => {
              haptic.thud();
              forget();
            }}
          />
        </>
      )}
    </Page>
  );
}
