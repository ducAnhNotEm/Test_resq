import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LocationGate } from '../components/LocationGate';
import { PlaceCard } from '../components/PlaceCard';
import { sortPlacesByTier } from '../components/PlanBadge';
import { useAppTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useLocation } from '../features/location/LocationProvider';
import { GoongMapView, type MapPoi } from '../features/route/map/GoongMapView';
import { useRoutePreview } from '../features/route/useRoutePreview';
import { previewSummary } from '../features/route/routePreview';
import { friendlyError } from '../features/account/accountLogic';
import {
  CATEGORY_LABEL,
  geoApi,
  placesApi,
  type PlaceCategory,
  type PlaceDetail,
  type PlaceSuggestion,
  type RankedPlaceDto,
} from '../services/api';
import { FONTS, METRICS, TYPOGRAPHY } from '../theme/tokens';
import type { RootStackParamList } from '../types';
import { useCarLayout } from './carLayout';

const CATS: Array<{ k: PlaceCategory; icon: React.ComponentProps<typeof Ionicons>['name'] }> = [
  { k: 'garage', icon: 'construct' },
  { k: 'fuel', icon: 'flame' },
  { k: 'charging', icon: 'flash' },
  { k: 'parking', icon: 'car' },
];

interface CarMapScreenProps {
  initialCategory?: PlaceCategory | null;
}

export const CarMapScreen: React.FC<CarMapScreenProps> = ({ initialCategory = null }) => {
  const { colors } = useAppTheme();
  const { mapKey } = useAuth();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const loc = useLocation();
  const layout = useCarLayout();
  const fix = loc.fix;

  const [cat, setCat] = useState<PlaceCategory | null>(initialCategory);
  const [query, setQuery] = useState('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<RankedPlaceDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [hits, setHits] = useState<PlaceSuggestion[] | null>(null);
  const [picked, setPicked] = useState<PlaceDetail | null>(null);

  useEffect(() => {
    setCat(initialCategory ?? null);
  }, [initialCategory]);

  useEffect(() => {
    const t = setTimeout(() => setQ(query.trim()), 350);
    return () => clearTimeout(t);
  }, [query]);

  const key = fix ? `${fix.pos[0].toFixed(3)},${fix.pos[1].toFixed(3)}` : '';
  useEffect(() => {
    if (!fix) return;
    let cancelled = false;
    setError(null);
    setSelected(null);
    const effectiveRadius = q ? 20_000 : (cat === 'fuel' ? 10_000 : 6000);
    const req =
      cat === 'fuel'
        ? placesApi.fuelStationsNearby({ lat: fix.pos[1], lng: fix.pos[0], radiusM: effectiveRadius, limit: 25, q: q || undefined })
        : placesApi.nearby({ lat: fix.pos[1], lng: fix.pos[0], category: cat ?? undefined, radiusM: effectiveRadius, limit: 25, q: q || undefined });
    req
      .then((r) => {
        if (cancelled) return;
        setItems(r.items);
        if (r.mode === 'far' && r.items[0]) {
          setSelected(r.items[0].id);
        }
      })
      .catch((e) => {
        if (!cancelled) setError((e as Error).message);
      });
    return () => { cancelled = true; };
  }, [key, cat, q]);

  const nearKey = fix ? `${fix.pos[0].toFixed(2)},${fix.pos[1].toFixed(2)}` : '';
  useEffect(() => {
    if (q.length < 2) { setHits(null); return; }
    let cancelled = false;
    geoApi
      .search(q, fix?.pos ?? null)
      .then((r) => { if (!cancelled) setHits(r.items); })
      .catch(() => { if (!cancelled) setHits([]); });
    return () => { cancelled = true; };
  }, [q, nearKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!query.trim()) setPicked(null);
  }, [query]);

  const pickSuggestion = async (h: PlaceSuggestion) => {
    Keyboard.dismiss();
    try {
      const d = await geoApi.place(h.placeId);
      setPicked({ ...d, name: d.name || h.name, address: d.address || h.address });
      setSelected(null);
      setHits(null);
    } catch (e) {
      Alert.alert('Không lấy được vị trí', friendlyError(e));
    }
  };

  const tierSorted = useMemo(() => (items ? sortPlacesByTier(items) : null), [items]);
  const pois = useMemo<MapPoi[] | null>(
    () => tierSorted?.map((p, i) => ({ id: p.id, pos: p.pos, cat: p.category, label: p.name, rank: i + 1 })) ?? null,
    [tierSorted],
  );
  const sel = useMemo(() => tierSorted?.find((i) => i.id === selected) ?? null, [tierSorted, selected]);
  const target = picked ? picked.pos : sel?.pos ?? null;
  const pv = useRoutePreview(fix?.pos ?? null, target);

  const ordered = useMemo(() => {
    if (!tierSorted || !selected) return tierSorted;
    const s = tierSorted.find((i) => i.id === selected);
    return s ? [s, ...tierSorted.filter((i) => i.id !== selected)] : tierSorted;
  }, [tierSorted, selected]);

  return (
    <View style={[styles.root, { gap: layout.colGap }]}>
      {/* Left column: Search, category chips, place list */}
      <View style={[styles.leftCol, { flex: layout.tablet ? 0.85 : 1 }, layout.tablet && { maxWidth: 440 }]}>
        <View style={[styles.searchBox, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <Ionicons name="search" size={18} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Tìm gara, trạm xăng, địa chỉ…"
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, { color: colors.textPrimary }]}
            returnKeyType="search"
          />
          {query ? (
            <Pressable onPress={() => { setQuery(''); setPicked(null); setHits(null); }} hitSlop={8}>
              <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
            </Pressable>
          ) : null}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll} contentContainerStyle={{ gap: 8 }}>
          <Pressable
            onPress={() => setCat(null)}
            style={[
              styles.catChip,
              {
                backgroundColor: cat === null ? colors.blue : colors.bgCard,
                borderColor: cat === null ? colors.blue : colors.borderSubtle,
              },
            ]}
          >
            <Ionicons name="apps" size={16} color={cat === null ? '#FFFFFF' : colors.textSecondary} />
            <Text style={[styles.catText, { color: cat === null ? '#FFFFFF' : colors.textPrimary }]}>Tất cả</Text>
          </Pressable>
          {CATS.map((c) => {
            const active = cat === c.k;
            return (
              <Pressable
                key={c.k}
                onPress={() => setCat(c.k)}
                style={[
                  styles.catChip,
                  {
                    backgroundColor: active ? colors.blue : colors.bgCard,
                    borderColor: active ? colors.blue : colors.borderSubtle,
                  },
                ]}
              >
                <Ionicons name={c.icon} size={16} color={active ? '#FFFFFF' : colors.textSecondary} />
                <Text style={[styles.catText, { color: active ? '#FFFFFF' : colors.textPrimary }]}>
                  {CATEGORY_LABEL[c.k]}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        {!fix ? (
          loc.status === 'checking' ? (
            <View style={[styles.infoBox, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
              <ActivityIndicator color={colors.blue} />
              <Text style={[styles.infoText, { color: colors.textSecondary }]}>Đang lấy vị trí GPS…</Text>
            </View>
          ) : (
            <LocationGate status={loc.status} onRecheck={loc.request} onOpenSettings={loc.openSettings} />
          )
        ) : (
          <ScrollView style={styles.listScroll} contentContainerStyle={{ gap: 10, paddingBottom: 12 }} showsVerticalScrollIndicator={false}>
            {hits?.length ? (
              <View style={[styles.hitsCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
                {hits.slice(0, 4).map((h) => (
                  <Pressable
                    key={h.placeId}
                    onPress={() => void pickSuggestion(h)}
                    style={[styles.hitRow, { borderBottomColor: colors.borderSubtle }]}
                  >
                    <Ionicons name="location-outline" size={18} color={colors.blue} />
                    <View style={{ flex: 1 }}>
                      <Text numberOfLines={1} style={[styles.hitTitle, { color: colors.textPrimary }]}>{h.name}</Text>
                      <Text numberOfLines={1} style={[styles.hitSub, { color: colors.textSecondary }]}>{h.address}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {picked ? (
              <View style={[styles.pickedCard, { backgroundColor: colors.bgCard, borderColor: colors.blue }]}>
                <Text numberOfLines={1} style={[styles.pickedTitle, { color: colors.textPrimary }]}>{picked.name}</Text>
                <Text numberOfLines={2} style={[styles.pickedSub, { color: colors.textSecondary }]}>{picked.address}</Text>
                {pv.route ? (
                  <Text style={[styles.pvText, { color: colors.blue }]}>{previewSummary(pv, fix?.pos ?? null, picked.pos)}</Text>
                ) : null}
                <Pressable
                  onPress={() =>
                    navigation.navigate('ReMapsNavigation', {
                      destinationName: picked.name,
                      destCoords: picked.pos,
                    })
                  }
                  style={[styles.navBtn, { backgroundColor: colors.blue }]}
                >
                  <Ionicons name="navigate" size={18} color="#FFFFFF" />
                  <Text style={styles.navBtnText}>Dẫn đường tới đây</Text>
                </Pressable>
              </View>
            ) : null}

            {error ? (
              <Text style={[styles.infoText, { color: colors.sos }]}>{error}</Text>
            ) : null}

            {ordered?.map((item) => {
              const isSelected = item.id === selected;
              return (
                <View key={item.id} style={{ gap: 6 }}>
                  <PlaceCard
                    item={item}
                    rank={(tierSorted?.findIndex((i) => i.id === item.id) ?? 0) + 1}
                    highlighted={isSelected}
                    onPress={() => {
                      setPicked(null);
                      setSelected(item.id);
                    }}
                  />
                  {isSelected ? (
                    <View style={styles.selActions}>
                      <Pressable
                        onPress={() =>
                          navigation.navigate('ReMapsNavigation', {
                            destinationName: item.name,
                            destCoords: item.pos,
                          })
                        }
                        style={[styles.selBtn, { backgroundColor: colors.blue }]}
                      >
                        <Ionicons name="navigate" size={16} color="#FFFFFF" />
                        <Text style={styles.navBtnText}>Dẫn đường</Text>
                      </Pressable>
                      <Pressable
                        onPress={() =>
                          navigation.navigate('PlaceDetail', {
                            placeId: item.id,
                            name: item.name,
                            distanceM: item.distanceM,
                            etaMin: item.etaMin,
                          })
                        }
                        style={[styles.selBtn, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle, borderWidth: 1 }]}
                      >
                        <Text style={[styles.detailText, { color: colors.textPrimary }]}>Chi tiết</Text>
                      </Pressable>
                    </View>
                  ) : null}
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      {/* Right column: Interactive Goong Map */}
      <View style={[styles.rightCol, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
        {mapKey ? (
          <GoongMapView
            mapKey={mapKey}
            mode={target ? 'overview' : 'follow'}
            me={fix ? { pos: fix.pos, accuracyM: fix.accuracyM } : null}
            pois={pois}
            selectedPoiId={selected}
            onPoiPress={(id) => {
              setPicked(null);
              setSelected(id);
            }}
            destination={target ? { pos: target } : null}
            route={pv.route?.coords ?? null}
            place={picked ? { pos: picked.pos, label: picked.name } : null}
            style={{ flex: 1 }}
          />
        ) : (
          <View style={[styles.mapEmpty, { backgroundColor: colors.mapBg }]}>
            <Ionicons name="map-outline" size={38} color={colors.textSecondary} />
            <Text style={[styles.infoText, { color: colors.textSecondary }]}>Đang khởi tạo bản đồ…</Text>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
  },
  leftCol: {
    flex: 0.44,
    minWidth: 260,
    gap: 10,
  },
  rightCol: {
    flex: 0.56,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  searchBox: {
    minHeight: 48,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
    paddingVertical: 8,
  },
  catScroll: {
    flexGrow: 0,
  },
  catChip: {
    minHeight: 42,
    paddingHorizontal: 12,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  catText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.xs,
  },
  listScroll: {
    flex: 1,
  },
  infoBox: {
    padding: 16,
    borderRadius: METRICS.radiusBtn,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  infoText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
  },
  hitsCard: {
    borderRadius: METRICS.radiusBtn,
    borderWidth: 1,
    overflow: 'hidden',
  },
  hitRow: {
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  hitTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  hitSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  pickedCard: {
    borderRadius: METRICS.radiusBtn,
    borderWidth: 1.5,
    padding: 12,
    gap: 6,
  },
  pickedTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  pickedSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  pvText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.xs,
  },
  navBtn: {
    minHeight: 46,
    borderRadius: METRICS.radiusSm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  navBtnText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    color: '#FFFFFF',
  },
  selActions: {
    flexDirection: 'row',
    gap: 8,
  },
  selBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: METRICS.radiusSm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  detailText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  mapEmpty: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
