import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import React, { useState } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import type { Go } from '../../App';
import Native from '../../modules/den-home';
import Page from '../components/Page';
import { Group, Row } from '../components/SettingsList';
import { Badge } from '../components/Sym';
import { Card } from '../components/ui';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { chargePlugs, patchTile, viewSection } from '../layout';
import { openMenu } from '../menu';
import { C } from '../theme';

const HOURS = [18, 19, 20, 21, 22, 23];
const hour = (h: number) => `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`;

export default function SetupScreen({ go }: { go: Go }) {
  const { snap, layout, byKey, edit } = useDen();
  const [testing, setTesting] = useState(false);
  const [report, setReport] = useState('');
  const sleep = layout.sleep;
  const patchSleep = (p: Partial<typeof sleep>) => {
    haptic.tap();
    edit((l) => ({ ...l, sleep: { ...l.sleep, ...p } }));
  };

  const lights = [...byKey.values()].filter((d) => d.kind === 'light' || layout.lights.some((t) => t.refs.includes(d.key)));
  const long = (d?: { room: string; name: string }) => (d ? (d.name.toLowerCase().includes(d.room.toLowerCase()) ? d.name : `${d.room} ${d.name}`.trim()) : 'Not picked');
  const plugs = chargePlugs(layout, byKey);
  const hidden = [...viewSection(layout, 'outlets', byKey, true), ...viewSection(layout, 'lights', byKey, true)];
  const cloud = Native?.cloudOn() ?? false;

  const test = async () => {
    if (!Native || testing) return;
    haptic.tap();
    setTesting(true);
    setReport('');
    const r = await Native.testAirPods().catch((e: any) => ({ levels: [], report: String(e?.message ?? e) }));
    setReport(r.report);
    setTesting(false);
    haptic.success();
  };

  return (
    <Page title="Setup" onBack={go.back}>
      <Group label="SLEEP ROUTINE" note="Asks when you charge your iPhone or iPad on this plug at night. You can also start it from the widget, or by holding the light.">
        <Row icon="moon-outline" color={C.purple} bg={C.purpleDeep} title="Light" value={long(sleep.light ? byKey.get(sleep.light) : undefined)} onPress={() => openMenu('Sleep light', lights.map((d) => ({ label: long(d), run: () => patchSleep({ light: d.key }) })))} />
        <Row icon="flash-outline" color={C.blue} bg={C.blueDeep} title="Ask on this plug" value={plugs.find((p) => p.tile.refs[0] === sleep.plug)?.name ?? 'Never'} onPress={() => openMenu('Ask on this plug', [...plugs.map((p) => ({ label: p.name, run: () => patchSleep({ plug: p.tile.refs[0] }) })), { label: 'Never ask', run: () => patchSleep({ plug: null }) }])} />
        <Row icon="time-outline" color={C.orange} bg={C.orangeDeep} title="Ask after" value={hour(sleep.afterHour)} onPress={() => openMenu('Ask after', HOURS.map((h) => ({ label: hour(h), run: () => patchSleep({ afterHour: h }) })))} />
      </Group>

      <Group label="HIDDEN" note={hidden.length ? 'Tap one to put it back on the Home page.' : 'Nothing is hidden. Hold a tile and pick Hide to put it here.'}>
        {hidden.length ? (
          hidden.map((v) => (
            <Row
              key={v.tile.id}
              leading={<Badge icon={v.tile.icon} color={v.tile.color} size={30} off />}
              title={v.name}
              sub={v.sub}
              value="Show"
              onPress={() => {
                haptic.tick();
                edit((l) => patchTile(l, v.tile.id, { hidden: false }));
              }}
            />
          ))
        ) : (
          <Row icon="eye-outline" title="None" />
        )}
      </Group>

      <Group label="AIRPODS" note="A one-time test. Take your AirPods out or open the case next to your phone first. It takes about 12 seconds.">
        <Row icon="bluetooth-outline" color={C.teal} bg={C.tealDeep} title="Test the battery" sub={testing ? 'Listening…' : 'Can Den read it over Bluetooth?'} right={testing ? <ActivityIndicator color={C.sub} /> : undefined} onPress={test} />
      </Group>
      {report ? (
        <Card style={{ padding: 16, marginTop: -8 }}>
          <Text selectable style={{ color: C.text, fontSize: 14, lineHeight: 20 }}>
            {report}
          </Text>
          <Text style={{ color: C.sub, fontSize: 13, marginTop: 8 }}>Send a screenshot of this to Claude.</Text>
        </Card>
      ) : null}

      <Group label="CONNECTIONS">
        <Row icon="home-outline" color={C.orange} bg={C.orangeDeep} title="Apple Home" value={snap.status === 'ready' ? snap.homeName : 'Not connected'} />
        <Row icon="tv-outline" color={C.green} bg={C.greenDeep} title="Home hub" sub="Runs the off timers" value={snap.hub === 'connected' ? 'Connected' : snap.hub === 'disconnected' ? 'Not connected' : 'None'} />
        <Row icon="cloud-outline" color={C.blue} bg={C.blueDeep} title="Shared layout" sub="The same on your iPhone and iPad" value={cloud ? 'iCloud' : 'iCloud is off'} />
      </Group>

      <View style={{ alignItems: 'center' }}>
        <Text style={{ color: '#6B7482', fontSize: 12 }}>{`Den ${Constants.expoConfig?.version ?? ''}${Updates.updateId ? ` · update ${Updates.updateId.slice(0, 6)}` : ''}`}</Text>
      </View>
    </Page>
  );
}
