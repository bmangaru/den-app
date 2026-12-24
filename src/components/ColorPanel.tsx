import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Go } from '../../App';
import { lookOf, nearestWhite, paint, sameLook, shuffleHues, turn, WHITES, whitesFor } from '../color';
import { type LookChange, useDen } from '../den';
import * as haptic from '../haptics';
import { useHue } from '../hueLink';
import { COLORS } from '../icons';
import type { Keyed } from '../keys';
import { newId, patchTile, type TileView } from '../layout';
import { C } from '../theme';
import type { Look, Scene } from '../types';
import DragBar from './DragBar';
import HueBar from './HueBar';
import Notches from './Notches';
import Pie from './Pie';
import PowerButton from './PowerButton';
import { Button } from './ui';


/** A light, or a folder's lights: color, whites, saved scenes, Play and brightness. Only shows what they can do. */
export default function ColorPanel({ view, go, onClose }: { view: TileView; go: Go; onClose: () => void }) {
  const { toggle, dim, paintLights, edit } = useDen();
  const hue = useHue();
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState<number | null>(null);

  const canPlay = hue.canPlay(view);
  const playing = canPlay && hue.playing(view);
  /** While it fades, the bridge knows the real color. Apple Home is behind. */
  const looks = (d: Keyed): Look | null => (playing && hue.colorOf(d.key)) || (d.white != null ? { k: d.white } : lookOf(d));
  const ask = useRef(() => {});
  ask.current = () => void hue.peek(view);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => ask.current(), 2000);
    return () => clearInterval(t);
  }, [playing]);

  const lights = view.devices.filter((d) => d.brightness != null || d.hue != null || d.temp != null);
  const many = lights.length > 1;
  const chosen = lights.filter((d) => d.reachable && (picked == null || d.key === picked));
  const colored = chosen.filter((d) => d.hue != null);
  const whites = chosen.length ? WHITES.filter((w) => chosen.some((d) => whitesFor(d).includes(w))) : [];
  const lead = colored[0];
  const leadLook = lead ? looks(lead) : null;
  const firstLook = chosen[0] ? looks(chosen[0]) : null;
  const dims = chosen.filter((d) => d.brightness != null);
  const lit = dims.filter((d) => d.on);
  const level = dims.length ? Math.round((lit.length ? lit : dims).reduce((n, d) => n + d.brightness!, 0) / (lit.length || dims.length)) : null;
  const accent = (COLORS[view.tile.color] ?? COLORS.orange).color;

  const save = (patch: Parameters<typeof patchTile>[2]) => edit((l) => patchTile(l, view.tile.id, patch));

  /** Changes made by hand end the fade. */
  const set = (changes: LookChange[], final: boolean) => {
    if (playing) hue.touched(changes.map((c) => c.d.key));
    paintLights(changes, final);
  };

  // ---------------- Color ----------------

  /** All the picked lights turn around the wheel together, so they keep matching. */
  const turnTo = (h: number, final: boolean) => {
    if (!lead) return;
    const from = leadLook && 'h' in leadLook ? leadLook.h : null;
    const changes = colored.map((d) => {
      const at = looks(d);
      // From white there's nothing to keep: they all take the color you picked.
      const next = d === lead || from == null || !at || 'k' in at ? h : turn(at.h + h - from);
      return { d, look: { h: next, s: 100 }, level: null };
    });
    set(changes, final);
    if (final) haptic.tick();
  };

  const shuffle = async () => {
    haptic.thud();
    setPicked(null);
    const all = lights.filter((d) => d.reachable && d.hue != null);
    if (!all.length) return;
    const first = looks(all[0]);
    const hues = shuffleHues(all.length, first && 'h' in first ? first.h : Math.random() * 360);
    if (playing) {
      setBusy(true);
      await hue.play(view, view.tile.speed, hues);
      return setBusy(false);
    }
    paintLights(all.map((d, i) => ({ d, look: { h: hues[i], s: 100 }, level: null })), true);
  };

  const white = (k: number) => {
    haptic.tap();
    set(chosen.filter((d) => whitesFor(d).some((w) => w.k === k)).map((d) => ({ d, look: { k }, level: null })), true);
  };

  // ---------------- Play ----------------

  const togglePlay = async () => {
    haptic.thud();
    if (!hue.linked) return go.page({ name: 'hue' });
    setPicked(null);
    setBusy(true);
    if (playing) await hue.pause(view);
    else await hue.play(view, view.tile.speed);
    setBusy(false);
  };
  const [notch, setNotch] = useState<number | null>(null);
  const setSpeed = async (v: number) => {
    setNotch(v);
    haptic.tick();
    save({ speed: v });
    if (playing) await hue.play(view, v);
    setNotch(null);
  };

  // ---------------- Scenes ----------------

  const shows = (s: Scene) => lights.every((d) => !s.lights[d.key] || (sameLook(looks(d), s.lights[d.key].look) && (d.brightness == null || Math.abs(d.brightness - s.lights[d.key].level) < 4)));
  const scenes = view.tile.scenes.filter((s) => lights.some((d) => s.lights[d.key]));
  const saved = !playing && view.on && scenes.some(shows);
  const [held, setHeld] = useState<string | null>(null);
  const keep = () => {
    if (saved) return haptic.warn();
    haptic.success();
    setHeld(null);
    const entries = lights.flatMap((d) => {
      const look = looks(d);
      return look ? [[d.key, { look: 'h' in look ? { h: Math.round(look.h), s: Math.round(look.s) } : look, level: d.brightness ?? 100 }] as const] : [];
    });
    save({ scenes: [{ id: newId(), lights: Object.fromEntries(entries) }, ...view.tile.scenes].slice(0, 24) });
  };
  const use = (s: Scene) => {
    haptic.tap();
    setPicked(null);
    setHeld(null);
    set(lights.filter((d) => d.reachable && s.lights[d.key]).map((d) => ({ d, ...s.lights[d.key] })), true);
  };

  const colorful = lights.some((d) => d.hue != null);
  const someWhite = whites.length > 0;
  const showWhites = someWhite && !playing && (!colorful || (!!firstLook && 'k' in firstLook));
  const speed = notch ?? view.tile.speed;
  const swatch = firstLook && 'k' in firstLook ? nearestWhite(firstLook.k) : null;
  const pickedName = lights.find((d) => d.key === picked)?.name;

  return (
    <View style={{ gap: 18 }}>
      <View style={st.between}>
        <Text style={st.title} numberOfLines={1}>
          {view.name}
        </Text>
        <PowerButton on={view.on} color={accent} size={44} label={`${view.name} on or off`} disabled={!view.reachable} onPress={() => toggle(view)} />
      </View>

      <View style={{ gap: 10 }}>
        <View style={st.lamps}>
          {lights.map((d) => {
            const on = d.reachable && d.on;
            const color = paint(looks(d)) ?? accent;
            return (
              <Pressable
                key={d.key}
                accessibilityRole="button"
                accessibilityState={{ selected: picked === d.key }}
                accessibilityLabel={`${d.name}, ${!d.reachable ? 'no response' : d.on ? `${d.brightness ?? 100}%` : 'off'}`}
                disabled={!many || !d.reachable}
                onPress={() => {
                  haptic.tap();
                  setPicked(picked === d.key ? null : d.key);
                }}
                style={{ width: 98, alignItems: 'center', gap: 4, opacity: !d.reachable ? 0.4 : picked && picked !== d.key ? 0.45 : 1 }}
              >
                <View style={[st.ring, picked === d.key && { borderColor: C.text }]}>
                  <View style={[st.lamp, { backgroundColor: on ? color : C.line }]}>
                    <Ionicons name="bulb-outline" size={26} color={on ? C.bg : C.sub} />
                  </View>
                </View>
                <Text style={st.lampName} numberOfLines={1}>
                  {many ? d.name : view.name}
                </Text>
                <Text style={st.sub}>{!d.reachable ? 'No response' : d.on ? `${d.brightness ?? 100}%` : 'Off'}</Text>
              </Pressable>
            );
          })}
        </View>
        {many ? <Text style={[st.sub, { paddingHorizontal: 4 }]}>{playing ? 'Fading between matching colors' : picked ? `Changing ${pickedName} only. Tap it again for all.` : 'Tap a light to change just that one'}</Text> : null}
      </View>

      {many && colorful ? (
        <View style={{ gap: 6 }}>
          <View style={[st.between, st.label]}>
            <Text style={st.name}>Scenes</Text>
            {held ? (
              <Pressable
                accessibilityRole="button"
                hitSlop={12}
                onPress={() => {
                  haptic.thud();
                  save({ scenes: view.tile.scenes.filter((s) => s.id !== held) });
                  setHeld(null);
                }}
              >
                <Text style={[st.name, { color: C.red }]}>Delete scene</Text>
              </Pressable>
            ) : (
              <Text style={st.note}>{saved ? 'Saved' : 'Tap + to keep these colors'}</Text>
            )}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Save these colors as a scene" onPress={keep} style={[st.add, (saved || !view.on) && { opacity: 0.4 }]} disabled={!view.on}>
              <Ionicons name="add" size={24} color={C.text} />
            </Pressable>
            {scenes.map((s, i) => {
              const ring = held === s.id ? C.red : !held && saved && shows(s) ? C.text : 'transparent';
              return (
                <Pressable
                  key={s.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Scene ${i + 1}`}
                  onPress={() => use(s)}
                  onLongPress={() => {
                    haptic.thud();
                    setHeld(s.id);
                  }}
                  delayLongPress={350}
                  style={[st.scene, { borderColor: ring }]}
                >
                  <Pie size={42} colors={lights.flatMap((d) => (s.lights[d.key] ? [paint(s.lights[d.key].look)!] : []))} />
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {colorful ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Big icon="shuffle" label={many ? 'Shuffle' : 'Random'} color={C.purple} bg={C.purpleDeep} disabled={busy || !view.reachable} onPress={shuffle} />
            {canPlay ? <Big icon={playing ? 'pause' : 'play'} label={busy ? 'One moment' : playing ? 'Pause' : 'Play'} color={playing ? C.bg : C.green} bg={playing ? C.green : C.greenDeep} disabled={busy || !view.reachable} onPress={togglePlay} /> : null}
            {someWhite ? <Big icon="sunny-outline" label="White" color={C.text} bg={C.card} disabled={busy || !view.reachable} onPress={() => white(whites[0].k)} /> : null}
          </View>
          {playing ? (
            <View style={{ gap: 8 }}>
              <View style={[st.between, st.label]}>
                <Text style={st.name}>Speed</Text>
                <Text style={st.note}>{`${speed} of 10`}</Text>
              </View>
              <Notches label="Speed" color={C.green} value={speed} onChange={setNotch} onDone={setSpeed} />
            </View>
          ) : null}
        </View>
      ) : null}

      {showWhites ? (
        <View style={{ gap: 8 }}>
          <View style={[st.between, st.label]}>
            <Text style={st.name}>White</Text>
            <Text style={st.note}>{swatch ? `${swatch.name}, ${swatch.k}K` : ''}</Text>
          </View>
          <View style={{ flexDirection: 'row' }}>
            {whites.map((w) => (
              <Pressable key={w.k} accessibilityRole="button" accessibilityLabel={`${w.name} white, ${w.k}K`} accessibilityState={{ selected: swatch?.k === w.k }} onPress={() => white(w.k)} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                <View style={[st.scene, { width: 46, height: 46, borderRadius: 23, borderColor: swatch?.k === w.k ? C.text : 'transparent' }]}>
                  <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: w.paint }} />
                </View>
                <Text style={{ color: C.text, fontSize: 12 }}>{`${w.k}K`}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {colorful ? (
        <View style={{ gap: 8 }}>
          <View style={[st.between, st.label]}>
            <Text style={st.name}>Color</Text>
            <Text style={st.note}>{!many ? '' : picked ? `${pickedName} only` : `All ${colored.length}, kept matching`}</Text>
          </View>
          <HueBar disabled={!colored.length} hues={colored.flatMap((d) => { const l = looks(d); return l && 'h' in l ? [l.h] : []; })} onChange={(h) => turnTo(h, false)} onDone={(h) => turnTo(h, true)} />
        </View>
      ) : null}

      {level != null ? (
        <View style={{ gap: 8 }}>
          <View style={[st.between, st.label]}>
            <Text style={st.name}>Brightness</Text>
            <Text style={st.note}>{`${drag ?? level}%`}</Text>
          </View>
          <DragBar
            label={`${view.name} brightness`}
            color={view.on ? C.orange : '#3A424E'}
            value={level}
            onChange={(v) => {
              setDrag(v);
              dim(dims, v, false);
            }}
            onDone={(v) => {
              setDrag(null);
              dim(dims, v, true);
              haptic.tick();
            }}
          />
        </View>
      ) : null}
      <Button label="Done" onPress={onClose} />
    </View>
  );
}

function Big({ icon, label, color, bg, disabled, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; color: string; bg: string; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [st.big, { backgroundColor: bg, opacity: disabled ? 0.5 : pressed ? 0.8 : 1 }]}>
      <Ionicons name={icon} size={22} color={color} />
      <Text style={{ color, fontSize: 15, fontWeight: '600' }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const st = StyleSheet.create({
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  label: { paddingHorizontal: 4 },
  title: { flex: 1, color: C.text, fontSize: 24, fontWeight: '700' },
  lamps: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-evenly', rowGap: 12, backgroundColor: C.card, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 6 },
  ring: { width: 70, height: 70, borderRadius: 35, borderWidth: 3, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  lamp: { width: 58, height: 58, borderRadius: 29, alignItems: 'center', justifyContent: 'center' },
  lampName: { color: C.text, fontSize: 15, fontWeight: '600' },
  sub: { color: C.sub, fontSize: 13 },
  name: { color: C.text, fontSize: 15, fontWeight: '600' },
  note: { color: C.sub, fontSize: 15 },
  add: { width: 50, height: 50, borderRadius: 25, backgroundColor: C.line, alignItems: 'center', justifyContent: 'center' },
  scene: { width: 50, height: 50, borderRadius: 25, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  big: { flex: 1, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3 },
});
