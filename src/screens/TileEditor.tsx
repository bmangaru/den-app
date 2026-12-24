import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import type { Go } from '../../App';
import Look from '../components/Look';
import Page from '../components/Page';
import { Button, Card, Chip, Divider, Pill, SectionLabel } from '../components/ui';
import { useDen } from '../den';
import * as haptic from '../haptics';
import { TILE_ICONS } from '../icons';
import { deleteFolder, inAllOff, findTile, newId, patchTile, saveFolder, viewTile } from '../layout';
import { C } from '../theme';
import type { Section, Tile } from '../types';

/** Edits a tile's name, icon and color. For a folder, also what's inside. id null = a new folder. */
export default function TileEditor({ id, section, go }: { id: string | null; section: Section; go: Go }) {
  const { layout, byKey, edit, say } = useDen();
  const [draft, setDraft] = useState<Tile>(
    () => (id ? findTile(layout, id)?.tile : null) ?? { id: `f:${newId()}`, name: '', icon: section === 'lights' ? 'bulb' : 'plug', color: section === 'lights' ? 'orange' : 'blue', refs: [], folder: true, hidden: false, charger: false, allOff: null, scenes: [], speed: 5 },
  );
  const [place, setPlace] = useState<Section>(section);
  const patch = (p: Partial<Tile>) => setDraft((d) => ({ ...d, ...p }));
  const now = viewTile(draft, place, byKey);
  const everyOff = now ? inAllOff(now) : (draft.allOff ?? true);
  const apple = byKey.get(draft.refs[0])?.name ?? '';

  // Everything that could go in this folder: this section's devices, hidden ones too.
  const options = layout[section]
    .flatMap((t) => t.refs)
    .map((r) => byKey.get(r))
    .filter((d) => !!d);

  const save = () => {
    const name = (draft.name ?? '').trim();
    if (draft.folder) {
      if (!name) return say('Give the folder a name first');
      if (!draft.refs.length) return say('Pick at least one thing to put inside');
      edit((l) => saveFolder(l, section, { ...draft, name }, byKey));
    } else {
      const tile = { ...draft, name: name || null, charger: place === 'outlets' && draft.charger };
      edit((l) => {
        if (place === section) return patchTile(l, tile.id, tile);
        return { ...l, [section]: l[section].filter((t) => t.id !== tile.id), [place]: [...l[place], tile] };
      });
    }
    haptic.success();
    go.back();
  };

  return (
    <Page title={!draft.folder ? 'Edit' : id ? 'Folder' : 'New folder'} onBack={go.back} right={<Pill label="Save" onPress={save} />}>
      <Look name={draft.name ?? ''} placeholder={draft.folder ? 'Name' : apple} icon={draft.icon} color={draft.color} icons={TILE_ICONS} onName={(name) => patch({ name })} onIcon={(icon) => patch({ icon })} onColor={(color) => patch({ color })} />

      {draft.folder ? (
        <View style={{ gap: 10 }}>
          <SectionLabel>In this folder</SectionLabel>
          <Card style={{ overflow: 'hidden' }}>
            {options.map((d, i) => {
              const on = draft.refs.includes(d.key);
              return (
                <View key={d.key}>
                  {i > 0 ? <Divider /> : null}
                  <Pressable
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on }}
                    onPress={() => {
                      haptic.tick();
                      patch({ refs: on ? draft.refs.filter((r) => r !== d.key) : [...draft.refs, d.key] });
                    }}
                    style={st.row}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={st.name} numberOfLines={1}>
                        {d.name}
                      </Text>
                      {d.room ? <Text style={st.sub}>{d.room}</Text> : null}
                    </View>
                    <View style={[st.check, on && { backgroundColor: C.green }]}>{on ? <Ionicons name="checkmark" size={18} color={C.bg} /> : null}</View>
                  </Pressable>
                </View>
              );
            })}
          </Card>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          <SectionLabel>Show under</SectionLabel>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Chip label="Lights" selected={place === 'lights'} onPress={() => setPlace('lights')} />
            <Chip label="Outlets" selected={place === 'outlets'} onPress={() => setPlace('outlets')} />
          </View>
          {place === 'outlets' ? (
            <Card style={{ marginTop: 10 }}>
              <View style={st.row}>
                <Text style={[st.name, { flex: 1 }]}>Use for charging</Text>
                <Switch
                  value={draft.charger}
                  onValueChange={(charger) => {
                    haptic.tick();
                    patch({ charger });
                  }}
                  trackColor={{ true: C.green, false: '#3A424E' }}
                />
              </View>
            </Card>
          ) : null}
        </View>
      )}

      {place === 'lights' ? (
        <View style={{ gap: 6 }}>
          <Card>
            <View style={st.row}>
              <Text style={[st.name, { flex: 1 }]}>Turn off with All off</Text>
              <Switch
                value={everyOff}
                onValueChange={(allOff) => {
                  haptic.tick();
                  patch({ allOff });
                }}
                trackColor={{ true: C.green, false: '#3A424E' }}
              />
            </View>
          </Card>
        </View>
      ) : null}

      {draft.folder && id ? (
        <Button
          label="Delete folder"
          kind="danger"
          onPress={() => {
            haptic.thud();
            edit((l) => deleteFolder(l, id, byKey));
            say('Folder deleted. What was inside is back on the page.', true);
            go.back();
          }}
        />
      ) : null}
    </Page>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, paddingVertical: 8 },
  name: { color: C.text, fontSize: 16 },
  sub: { color: C.sub, fontSize: 13 },
  check: { width: 26, height: 26, borderRadius: 13, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
});
