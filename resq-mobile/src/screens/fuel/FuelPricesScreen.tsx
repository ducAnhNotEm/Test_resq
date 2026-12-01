// FuelPricesScreen: Màn hình theo dõi giá xăng dầu Việt Nam thời gian thực (VietFuelAPI).
// Thiết kế theo chuẩn expo-native-ui: tabular-nums, selectable text, continuous corners, boxShadow, haptics, và hỗ trợ E10/E5.
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Defs, LinearGradient as SvgGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, METRICS, TYPOGRAPHY } from '../../theme/tokens';
import { RootStackParamList } from '../../types';
import {
  fuelApi,
  formatFuelPrice,
  FuelItem,
  FuelPricesData,
  FuelProvince,
  VIETNAM_PROVINCES,
} from '../../services/fuelApi';

type FuelFilter = 'all' | 'ron95' | 'bio' | 'diesel';

const FUEL_FILTERS: { key: FuelFilter; label: string }[] = [
  { key: 'all', label: 'Tất cả' },
  { key: 'ron95', label: 'RON 95' },
  { key: 'bio', label: 'E10 & E5' },
  { key: 'diesel', label: 'Dầu DO' },
];

const FUEL_THEME = {
  navyDark: '#080E1E',
  navyCard: '#111A30',
  accentLime: '#10E79D',
  accentTeal: '#14B8A6',
  accentCyan: '#06B6D4',
  accentBio: '#22C55E',
  accentAmber: '#F59E0B',
  accentRed: '#EF4444',
};

const CARD_SHADOW_LIGHT = '0 2px 10px rgba(15, 23, 42, 0.06)';
const CARD_SHADOW_DARK = '0 4px 14px rgba(0, 0, 0, 0.32)';
const HERO_SHADOW = '0 10px 28px rgba(6, 78, 59, 0.28)';

function triggerSelectionHaptic() {
  if (process.env.EXPO_OS === 'ios') {
    void Haptics.selectionAsync();
  }
}

function getFuelVisualMeta(item: FuelItem): {
  accent: string;
  shortTag: string;
  icon: keyof typeof Ionicons.glyphMap;
} {
  if (item.category === 'e10') {
    return { accent: FUEL_THEME.accentBio, shortTag: 'E10', icon: 'leaf' };
  }
  if (item.category === 'ron92') {
    return { accent: FUEL_THEME.accentCyan, shortTag: 'E5', icon: 'leaf-outline' };
  }
  if (item.category === 'diesel') {
    return { accent: FUEL_THEME.accentAmber, shortTag: 'DO', icon: 'car-sport' };
  }
  if (item.category === 'kerosene' || item.category === 'mazut') {
    return { accent: '#8B5CF6', shortTag: 'DẦU', icon: 'flame-outline' };
  }
  return {
    accent: FUEL_THEME.accentLime,
    shortTag: item.name.includes('95-V') ? '95-V' : '95',
    icon: 'flash',
  };
}

export const FuelPricesScreen: React.FC = () => {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FuelPricesData | null>(null);

  const [region, setRegion] = useState<'1' | '2'>('1');
  const [filter, setFilter] = useState<FuelFilter>('all');
  const [selectedProvince, setSelectedProvince] = useState<FuelProvince | null>(null);
  const [provinceModalVisible, setProvinceModalVisible] = useState(false);
  const [provinceSearch, setProvinceSearch] = useState('');
  const [regionInfoVisible, setRegionInfoVisible] = useState(false);

  const cardSurface = isDark ? FUEL_THEME.navyCard : colors.bgCard;
  const cardShadow = isDark ? CARD_SHADOW_DARK : CARD_SHADOW_LIGHT;

  const loadData = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fuelApi.getPrices(selectedProvince?.slug, isPull);
      setData(res);
    } catch (e) {
      setError((e as Error).message || 'Không thể tải dữ liệu giá xăng dầu');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedProvince?.slug]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSelectRegion = (next: '1' | '2') => {
    if (region !== next) {
      triggerSelectionHaptic();
      setRegion(next);
    }
  };

  const handleSelectFilter = (next: FuelFilter) => {
    if (filter !== next) {
      triggerSelectionHaptic();
      setFilter(next);
    }
  };

  const handleSelectProvince = (prov: FuelProvince | null) => {
    triggerSelectionHaptic();
    setSelectedProvince(prov);
    if (prov) {
      setRegion(prov.region);
    }
    setProvinceModalVisible(false);
    setProvinceSearch('');
  };

  const filteredProvinces = useMemo(() => {
    if (!provinceSearch.trim()) return VIETNAM_PROVINCES;
    const q = provinceSearch.trim().toLowerCase();
    return VIETNAM_PROVINCES.filter(
      p => p.name.toLowerCase().includes(q) || p.slug.includes(q)
    );
  }, [provinceSearch]);

  const heroFuel = useMemo(() => {
    if (!data?.items?.length) return null;
    return (
      data.items.find(x => x.category === 'ron95' && x.name.includes('III')) ||
      data.items.find(x => x.category === 'ron95') ||
      data.items[0]
    );
  }, [data?.items]);

  const listFuels = useMemo(() => {
    if (!data?.items?.length) return [];
    const base = filter === 'all' && heroFuel
      ? data.items.filter(x => x.id !== heroFuel.id)
      : data.items;

    if (filter === 'all') return base;
    if (filter === 'ron95') return base.filter(x => x.category === 'ron95');
    if (filter === 'bio') return base.filter(x => x.category === 'e10' || x.category === 'ron92');
    if (filter === 'diesel') return base.filter(x => x.category === 'diesel' || x.category === 'kerosene' || x.category === 'mazut');
    return base;
  }, [data?.items, heroFuel, filter]);

  const chartColumns = useMemo(() => {
    const items = data?.items ?? [];
    const pick = (pred: (x: FuelItem) => boolean, fallbackLabel: string, fallbackR1: number, fallbackR2: number) => {
      const found = items.find(pred);
      return {
        label: fallbackLabel,
        r1: found?.region1 ?? fallbackR1,
        r2: found?.region2 ?? fallbackR2,
      };
    };
    return [
      { ...pick(x => x.category === 'ron95' && x.name.includes('III'), 'RON 95', 23850, 24320), x: 25 },
      { ...pick(x => x.category === 'e10', 'E10', 23350, 23810), x: 100 },
      { ...pick(x => x.category === 'ron92', 'E5 RON 92', 22880, 23330), x: 175 },
      { ...pick(x => x.category === 'diesel', 'Dầu DO', 21250, 21670), x: 250 },
    ];
  }, [data?.items]);

  const onFindGasStations = () => {
    navigation.navigate('MainTabs', {
      screen: 'ReMapsTab',
      params: { category: 'fuel', radiusM: 10_000 },
    });
  };

  return (
    <View style={[styles.root, { backgroundColor: isDark ? FUEL_THEME.navyDark : colors.bgSurface }]}>
      <ScreenHeader
        title="Giá xăng dầu"
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            onPress={onFindGasStations}
            accessibilityRole="button"
            accessibilityLabel="Tìm cây xăng gần đây"
            style={({ pressed }) => [
              styles.headerBtn,
              { backgroundColor: colors.blueBg },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="map-outline" size={16} color={colors.blue} />
            <Text style={[styles.headerBtnText, { color: colors.blue }]}>Cây xăng</Text>
          </Pressable>
        }
      />

      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={[styles.scroll, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadData(true)}
            tintColor={FUEL_THEME.accentLime}
            colors={[FUEL_THEME.accentLime]}
          />
        }
      >
        {/* Thanh chọn Khu vực & Tỉnh thành */}
        <View style={styles.filterSection}>
          <View style={styles.filterRow}>
            <View
              style={[
                styles.regionTabs,
                {
                  backgroundColor: cardSurface,
                  borderColor: colors.borderSubtle,
                  boxShadow: cardShadow,
                },
              ]}
            >
              <Pressable
                onPress={() => handleSelectRegion('1')}
                accessibilityRole="button"
                accessibilityState={{ selected: region === '1' }}
                style={[
                  styles.regionTab,
                  region === '1' && { backgroundColor: FUEL_THEME.accentTeal },
                ]}
              >
                <Text
                  style={[
                    styles.regionTabText,
                    region === '1' ? styles.regionTabTextActive : { color: colors.textSecondary },
                  ]}
                >
                  Vùng 1 (Chuẩn)
                </Text>
              </Pressable>

              <Pressable
                onPress={() => handleSelectRegion('2')}
                accessibilityRole="button"
                accessibilityState={{ selected: region === '2' }}
                style={[
                  styles.regionTab,
                  region === '2' && { backgroundColor: FUEL_THEME.accentAmber },
                ]}
              >
                <Text
                  style={[
                    styles.regionTabText,
                    region === '2' ? styles.regionTabTextActiveAmber : { color: colors.textSecondary },
                  ]}
                >
                  Vùng 2 (+2%)
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={() => setRegionInfoVisible(true)}
              accessibilityRole="button"
              accessibilityLabel="Thông tin phân vùng giá"
              hitSlop={8}
              style={[
                styles.infoIconBtn,
                { backgroundColor: cardSurface, borderColor: colors.borderSubtle },
              ]}
            >
              <Ionicons name="information-circle-outline" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          <Pressable
            onPress={() => setProvinceModalVisible(true)}
            accessibilityRole="button"
            accessibilityLabel="Chọn tỉnh thành phố"
            style={({ pressed }) => [
              styles.provincePill,
              {
                backgroundColor: cardSurface,
                borderColor: selectedProvince ? FUEL_THEME.accentTeal : colors.borderSubtle,
                boxShadow: cardShadow,
              },
              pressed && { opacity: 0.9 },
            ]}
          >
            <Ionicons
              name="location-sharp"
              size={16}
              color={selectedProvince ? FUEL_THEME.accentTeal : colors.textSecondary}
            />
            <Text style={[styles.provincePillText, { color: colors.textPrimary }]} numberOfLines={1}>
              {selectedProvince ? `${selectedProvince.name} (Vùng ${selectedProvince.region})` : 'Toàn quốc (Chọn tỉnh thành)'}
            </Text>
            {selectedProvince ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  handleSelectProvince(null);
                }}
                hitSlop={8}
                accessibilityLabel="Xóa tỉnh đã chọn"
              >
                <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
              </Pressable>
            ) : (
              <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
            )}
          </Pressable>
        </View>

        {/* Trạng thái lỗi */}
        {error && !data ? (
          <View style={[styles.errorCard, { backgroundColor: colors.sosBg, borderColor: colors.sos }]}>
            <Ionicons name="alert-circle-outline" size={28} color={colors.sos} />
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={[styles.errorTitle, { color: colors.sos }]}>Không tải được dữ liệu giá xăng</Text>
              <Text selectable style={[styles.errorBody, { color: colors.textPrimary }]}>{error}</Text>
              <Pressable onPress={() => loadData()} style={[styles.retryBtn, { backgroundColor: colors.sos }]}>
                <Text style={styles.retryBtnText}>Thử tải lại</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Trạng thái đang tải (Skeleton) */}
        {loading && !refreshing && !data ? (
          <View style={styles.skeletonWrap}>
            <View style={[styles.skeletonHero, { backgroundColor: cardSurface }]} />
            <View style={[styles.skeletonRow, { backgroundColor: cardSurface }]} />
            <View style={[styles.skeletonRow, { backgroundColor: cardSurface }]} />
          </View>
        ) : null}

        {/* Nội dung chính */}
        {data ? (
          <>
            {/* THẺ HERO: RON 95-III với LinearGradient */}
            {heroFuel && filter === 'all' ? (
              <LinearGradient
                colors={isDark ? ['#0F2933', '#111A30', '#0B1324'] : ['#0F172A', '#132E3B', '#0F172A']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={[styles.heroCard, { boxShadow: HERO_SHADOW }]}
              >
                <View style={styles.heroTop}>
                  <View style={styles.badgeRow}>
                    <View style={styles.octaneBadge}>
                      <Ionicons name="flash" size={12} color={FUEL_THEME.accentLime} />
                      <Text style={styles.octaneBadgeText}>95 Octane</Text>
                    </View>
                    <View style={styles.heroTag}>
                      <Text style={styles.heroTagText}>{heroFuel.badge}</Text>
                    </View>
                  </View>

                  <View style={styles.heroRegionPill}>
                    <Text style={styles.heroRegionBadge}>Vùng {region}</Text>
                  </View>
                </View>

                <Text style={styles.heroName}>{heroFuel.name}</Text>
                <Text style={styles.heroDesc}>{heroFuel.recommendedFor}</Text>

                <View style={styles.heroPriceRow}>
                  <Text selectable style={styles.heroPrice}>
                    {(region === '1' ? heroFuel.region1 : heroFuel.region2).toLocaleString('vi-VN')}
                  </Text>
                  <Text style={styles.heroUnit}>đ/lít</Text>
                  {typeof heroFuel.changePct === 'number' && heroFuel.changePct !== 0 ? (
                    <View
                      style={[
                        styles.changePill,
                        {
                          backgroundColor: heroFuel.changePct > 0
                            ? 'rgba(239, 68, 68, 0.18)'
                            : 'rgba(16, 231, 157, 0.18)',
                        },
                      ]}
                    >
                      <Ionicons
                        name={heroFuel.changePct > 0 ? 'trending-up' : 'trending-down'}
                        size={12}
                        color={heroFuel.changePct > 0 ? '#FCA5A5' : FUEL_THEME.accentLime}
                      />
                      <Text
                        style={[
                          styles.changePillText,
                          { color: heroFuel.changePct > 0 ? '#FCA5A5' : FUEL_THEME.accentLime },
                        ]}
                      >
                        {heroFuel.changePct > 0 ? `+${heroFuel.changePct}%` : `${heroFuel.changePct}%`}
                      </Text>
                    </View>
                  ) : null}
                </View>

                <View style={styles.heroCompareBox}>
                  <View style={styles.compareItem}>
                    <Text style={styles.compareLabel}>Vùng 1 (Chuẩn)</Text>
                    <Text selectable style={styles.compareVal}>{formatFuelPrice(heroFuel.region1)}</Text>
                  </View>
                  <View style={styles.compareDivider} />
                  <View style={styles.compareItem}>
                    <Text style={styles.compareLabel}>Vùng 2 (+{heroFuel.diffVnd} đ)</Text>
                    <Text selectable style={styles.compareVal}>{formatFuelPrice(heroFuel.region2)}</Text>
                  </View>
                </View>
              </LinearGradient>
            ) : null}

            {/* BỘ LỌC NHANH LOẠI NHIÊN LIỆU (bao gồm E10 & E5) */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
            >
              {FUEL_FILTERS.map((f) => {
                const active = filter === f.key;
                return (
                  <Pressable
                    key={f.key}
                    onPress={() => handleSelectFilter(f.key)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={[
                      styles.filterChip,
                      {
                        backgroundColor: active ? FUEL_THEME.accentTeal : cardSurface,
                        borderColor: active ? FUEL_THEME.accentTeal : colors.borderSubtle,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        { color: active ? '#042F2E' : colors.textSecondary },
                      ]}
                    >
                      {f.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {/* TIÊU ĐỀ DANH SÁCH NHIÊN LIỆU */}
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="speedometer-outline" size={18} color={FUEL_THEME.accentTeal} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Bảng giá bán lẻ
                </Text>
              </View>
              <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
                Áp dụng Vùng {region} · {listFuels.length} loại
              </Text>
            </View>

            {/* DANH SÁCH CÁC THẺ NHIÊN LIỆU */}
            <View style={styles.cardsGrid}>
              {listFuels.map((item) => {
                const currentPrice = region === '1' ? item.region1 : item.region2;
                const altPrice = region === '1' ? item.region2 : item.region1;
                const altRegion = region === '1' ? 'Vùng 2' : 'Vùng 1';
                const visual = getFuelVisualMeta(item);
                const isBio = item.category === 'e10' || item.category === 'ron92';

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.fuelCard,
                      {
                        backgroundColor: cardSurface,
                        borderColor: isBio ? `${visual.accent}45` : colors.borderSubtle,
                        boxShadow: cardShadow,
                      },
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardHeaderLeft}>
                        <View style={[styles.fuelIconCircle, { backgroundColor: `${visual.accent}1F` }]}>
                          <Ionicons name={visual.icon} size={17} color={visual.accent} />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.cardFuelName, { color: colors.textPrimary }]} numberOfLines={1}>
                            {item.name}
                          </Text>
                          <Text style={[styles.cardBadgeText, { color: colors.textSecondary }]} numberOfLines={1}>
                            {item.badge}
                          </Text>
                        </View>
                      </View>

                      <View style={[styles.shortTagPill, { backgroundColor: `${visual.accent}1A`, borderColor: `${visual.accent}55` }]}>
                        <Text style={[styles.shortTagText, { color: visual.accent }]}>{visual.shortTag}</Text>
                      </View>
                    </View>

                    <View style={styles.cardPriceRow}>
                      <Text selectable style={[styles.cardPrice, { color: isDark ? visual.accent : colors.textPrimary }]}>
                        {currentPrice.toLocaleString('vi-VN')}
                      </Text>
                      <Text style={[styles.cardUnit, { color: colors.textSecondary }]}>đ/lít</Text>
                    </View>

                    <Text style={[styles.cardRecommended, { color: colors.textSecondary }]} numberOfLines={2}>
                      Phù hợp: {item.recommendedFor}
                    </Text>

                    <View style={[styles.cardFooter, { borderTopColor: colors.borderSubtle }]}>
                      <Text style={[styles.cardAltLabel, { color: colors.textSecondary }]}>
                        {altRegion}:
                      </Text>
                      <Text selectable style={[styles.cardAltPrice, { color: colors.textPrimary }]}>
                        {formatFuelPrice(altPrice)}
                      </Text>
                      <View style={styles.cardDiffPill}>
                        <Text style={styles.cardDiffText}>
                          {item.diffVnd > 0 ? `+${item.diffVnd} đ` : '0 đ'}
                        </Text>
                      </View>
                    </View>
                  </View>
                );
              })}
            </View>

            {/* BIỂU ĐỒ SO SÁNH GIÁ VÙNG 1 VS VÙNG 2 (SVG ĐỘNG) */}
            <View
              style={[
                styles.chartCard,
                {
                  backgroundColor: cardSurface,
                  borderColor: colors.borderSubtle,
                  boxShadow: cardShadow,
                },
              ]}
            >
              <View style={styles.chartHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.chartTitle, { color: colors.textPrimary }]}>
                    So sánh Vùng 1 & Vùng 2
                  </Text>
                  <Text style={[styles.chartSubtitle, { color: colors.textSecondary }]}>
                    Gồm RON 95, E10, E5 RON 92 và Dầu DO
                  </Text>
                </View>
                <View style={styles.chartLegend}>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: FUEL_THEME.accentTeal }]} />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>Vùng 1</Text>
                  </View>
                  <View style={styles.legendItem}>
                    <View style={[styles.legendDot, { backgroundColor: FUEL_THEME.accentAmber }]} />
                    <Text style={[styles.legendText, { color: colors.textSecondary }]}>Vùng 2</Text>
                  </View>
                </View>
              </View>

              <View style={styles.svgWrap}>
                <Svg height="164" width="100%" viewBox="0 0 320 164">
                  <Defs>
                    <SvgGradient id="tealGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={FUEL_THEME.accentTeal} stopOpacity="1" />
                      <Stop offset="1" stopColor="#0D9488" stopOpacity="0.82" />
                    </SvgGradient>
                    <SvgGradient id="amberGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={FUEL_THEME.accentAmber} stopOpacity="1" />
                      <Stop offset="1" stopColor="#D97706" stopOpacity="0.82" />
                    </SvgGradient>
                  </Defs>

                  <Path d="M 10 30 L 310 30" stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} strokeWidth="1" strokeDasharray="4 4" />
                  <Path d="M 10 75 L 310 75" stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} strokeWidth="1" strokeDasharray="4 4" />
                  <Path d="M 10 120 L 310 120" stroke={isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} strokeWidth="1" />

                  {chartColumns.map((col, idx) => {
                    const minP = 18000;
                    const maxP = 26500;
                    const h1 = Math.max(20, Math.min(96, ((col.r1 - minP) / (maxP - minP)) * 96));
                    const h2 = Math.max(20, Math.min(96, ((col.r2 - minP) / (maxP - minP)) * 96));

                    return (
                      <React.Fragment key={idx}>
                        <Rect x={col.x} y={120 - h1} width="18" height={h1} rx="4" fill="url(#tealGrad)" />
                        <Rect x={col.x + 22} y={120 - h2} width="18" height={h2} rx="4" fill="url(#amberGrad)" />
                        <SvgText
                          x={col.x + 20}
                          y="140"
                          fontSize="10"
                          fontWeight="bold"
                          textAnchor="middle"
                          fill={isDark ? '#CBD5E1' : '#475569'}
                        >
                          {col.label}
                        </SvgText>
                        <SvgText
                          x={col.x + 20}
                          y="154"
                          fontSize="9"
                          textAnchor="middle"
                          fill={isDark ? '#64748B' : '#94A3B8'}
                        >
                          {(col.r1 / 1000).toFixed(2)}k
                        </SvgText>
                      </React.Fragment>
                    );
                  })}
                </Svg>
              </View>
            </View>

            {/* THÔNG TIN NGUỒN & QUY ĐỊNH */}
            <View style={[styles.metaCard, { backgroundColor: isDark ? 'rgba(255,255,255,0.03)' : colors.bgSubtle }]}>
              <View style={styles.metaRow}>
                <Ionicons name="shield-checkmark-outline" size={16} color={FUEL_THEME.accentTeal} />
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  Nguồn dữ liệu: <Text style={{ fontFamily: FONTS.bold, color: colors.textPrimary }}>{data.meta.primarySource}</Text>
                </Text>
              </View>

              <View style={styles.metaRow}>
                <Ionicons name="calendar-outline" size={16} color={FUEL_THEME.accentTeal} />
                <Text style={[styles.metaText, { color: colors.textSecondary }]}>
                  Ngày điều hành: <Text style={{ fontFamily: FONTS.bold, color: colors.textPrimary }}>{data.meta.priceDateDisplay}</Text>
                </Text>
              </View>

              <Text style={[styles.disclaimerText, { color: colors.textSecondary }]}>
                * Giá bán lẻ xăng dầu áp dụng thống nhất theo chu kỳ điều hành của Liên Bộ Công Thương - Tài chính. Xăng sinh học E10 & E5 giúp giảm phát thải, phù hợp với lộ trình nhiên liệu sạch.
              </Text>
            </View>

            {/* NÚT TÌM CÂY XĂNG TRÊN BẢN ĐỒ */}
            <Pressable
              onPress={onFindGasStations}
              accessibilityRole="button"
              accessibilityLabel="Tìm trạm xăng trên bản đồ ReMaps"
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: colors.blue, boxShadow: cardShadow },
                pressed && { opacity: 0.9, transform: [{ scale: 0.99 }] },
              ]}
            >
              <Ionicons name="navigate" size={19} color="#FFFFFF" />
              <Text style={styles.actionBtnText}>Tìm cây xăng gần nhất trên ReMaps</Text>
            </Pressable>
          </>
        ) : null}
      </ScrollView>

      {/* MODAL CHỌN TỈNH THÀNH (63 TỈNH) */}
      <Modal
        visible={provinceModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setProvinceModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalSheet, { backgroundColor: cardSurface }]}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>Chọn Tỉnh / Thành phố</Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  63 tỉnh thành Việt Nam (Tự động nhận diện Vùng 1 & 2)
                </Text>
              </View>
              <Pressable
                onPress={() => setProvinceModalVisible(false)}
                hitSlop={8}
                style={styles.modalCloseBtn}
              >
                <Ionicons name="close" size={22} color={colors.textSecondary} />
              </Pressable>
            </View>

            <View style={[styles.searchBox, { backgroundColor: isDark ? FUEL_THEME.navyDark : colors.bgSubtle, borderColor: colors.borderSubtle }]}>
              <Ionicons name="search" size={18} color={colors.textSecondary} />
              <TextInput
                value={provinceSearch}
                onChangeText={setProvinceSearch}
                placeholder="Tìm tên tỉnh thành (Hà Nội, Đà Nẵng, Cà Mau...)"
                placeholderTextColor={colors.textSecondary}
                style={[styles.searchInput, { color: colors.textPrimary }]}
                autoCorrect={false}
              />
              {provinceSearch ? (
                <Pressable onPress={() => setProvinceSearch('')} hitSlop={6}>
                  <Ionicons name="close-circle" size={18} color={colors.textSecondary} />
                </Pressable>
              ) : null}
            </View>

            <Pressable
              onPress={() => handleSelectProvince(null)}
              style={[
                styles.provinceItem,
                !selectedProvince && styles.provinceItemActive,
                { borderBottomColor: colors.borderSubtle },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.provinceName, { color: colors.textPrimary, fontFamily: !selectedProvince ? FONTS.bold : FONTS.medium }]}>
                  Toàn quốc (Bảng giá chuẩn)
                </Text>
                <Text style={[styles.provinceMeta, { color: colors.textSecondary }]}>
                  Áp dụng bảng giá gộp các đầu mối phân phối
                </Text>
              </View>
              {!selectedProvince ? <Ionicons name="checkmark-circle" size={20} color={FUEL_THEME.accentTeal} /> : null}
            </Pressable>

            <ScrollView style={styles.provinceList} keyboardShouldPersistTaps="handled">
              {filteredProvinces.map((prov) => {
                const isSelected = selectedProvince?.id === prov.id;
                const isVung2 = prov.region === '2';
                return (
                  <Pressable
                    key={prov.id}
                    onPress={() => handleSelectProvince(prov)}
                    style={[
                      styles.provinceItem,
                      isSelected && styles.provinceItemActive,
                      { borderBottomColor: colors.borderSubtle },
                    ]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.provinceName, { color: colors.textPrimary, fontFamily: isSelected ? FONTS.bold : FONTS.medium }]}>
                        {prov.name}
                      </Text>
                      <Text style={[styles.provinceMeta, { color: colors.textSecondary }]}>
                        Thuộc {isVung2 ? 'Vùng 2 (+2% cước vận chuyển)' : 'Vùng 1 (Giá chuẩn)'}
                      </Text>
                    </View>
                    <View style={[styles.regionTagSmall, { backgroundColor: isVung2 ? 'rgba(245, 158, 11, 0.15)' : 'rgba(20, 184, 166, 0.15)' }]}>
                      <Text style={[styles.regionTagSmallText, { color: isVung2 ? FUEL_THEME.accentAmber : FUEL_THEME.accentTeal }]}>
                        Vùng {prov.region}
                      </Text>
                    </View>
                    {isSelected ? (
                      <Ionicons name="checkmark-circle" size={20} color={FUEL_THEME.accentTeal} style={{ marginLeft: 8 }} />
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* MODAL GIẢI THÍCH PHÂN VÙNG 1 VÀ 2 */}
      <Modal
        visible={regionInfoVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRegionInfoVisible(false)}
      >
        <View style={[styles.modalOverlay, { justifyContent: 'center' }]}>
          <View style={[styles.infoModalCard, { backgroundColor: cardSurface, boxShadow: cardShadow }]}>
            <View style={styles.infoModalHeader}>
              <Ionicons name="information-circle" size={24} color={FUEL_THEME.accentTeal} />
              <Text style={[styles.infoModalTitle, { color: colors.textPrimary }]}>Quy định Phân vùng giá</Text>
            </View>

            <Text style={[styles.infoModalBody, { color: colors.textSecondary }]}>
              Theo quy định của Bộ Công Thương và các thương nhân đầu mối xăng dầu (Petrolimex, PVOil...):
            </Text>

            <View style={[styles.infoBlock, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : colors.bgSubtle }]}>
              <Text style={[styles.infoBlockTitle, { color: FUEL_THEME.accentTeal }]}>• Vùng 1 (Giá chuẩn):</Text>
              <Text style={[styles.infoBlockText, { color: colors.textPrimary }]}>
                Bao gồm các tỉnh, thành phố gần cảng biển, kho đầu mối, các nhà máy lọc dầu có chi phí phân phối thấp (như Hà Nội, TP.HCM, Đà Nẵng, Hải Phòng, Cần Thơ...).
              </Text>
            </View>

            <View style={[styles.infoBlock, { backgroundColor: isDark ? 'rgba(255,255,255,0.05)' : colors.bgSubtle }]}>
              <Text style={[styles.infoBlockTitle, { color: FUEL_THEME.accentAmber }]}>• Vùng 2 (Tối đa +2%):</Text>
              <Text style={[styles.infoBlockText, { color: colors.textPrimary }]}>
                Gồm các tỉnh miền núi, vùng sâu, vùng xa, hải đảo có địa bàn vận chuyển khó khăn (như Hà Giang, Cao Bằng, Sơn La, Lào Cai, Kon Tum, Gia Lai, Đắk Lắk, Lâm Đồng...).
              </Text>
            </View>

            <Pressable
              onPress={() => setRegionInfoVisible(false)}
              style={[styles.infoCloseBtn, { backgroundColor: colors.blue }]}
            >
              <Text style={styles.infoCloseBtnText}>Đã hiểu</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: 16, gap: 14 },

  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: METRICS.radiusPill,
  },
  headerBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },

  filterSection: { gap: 10 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  regionTabs: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 4,
    borderWidth: 1,
  },
  regionTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  regionTabText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  regionTabTextActive: {
    color: '#042F2E',
  },
  regionTabTextActiveAmber: {
    color: '#451A03',
  },
  infoIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },

  provincePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  provincePillText: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 13,
  },

  heroCard: {
    borderRadius: 22,
    borderCurve: 'continuous',
    padding: 18,
    borderWidth: 1,
    borderColor: 'rgba(16, 231, 157, 0.25)',
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  octaneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
    backgroundColor: 'rgba(16, 231, 157, 0.14)',
    borderWidth: 1,
    borderColor: 'rgba(16, 231, 157, 0.5)',
  },
  octaneBadgeText: {
    color: FUEL_THEME.accentLime,
    fontFamily: FONTS.extraBold,
    fontSize: 11,
  },
  heroTag: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
  },
  heroTagText: {
    color: '#E2E8F0',
    fontFamily: FONTS.medium,
    fontSize: 11,
  },
  heroRegionPill: {
    backgroundColor: 'rgba(20, 184, 166, 0.16)',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
  },
  heroRegionBadge: {
    color: FUEL_THEME.accentLime,
    fontFamily: FONTS.bold,
    fontSize: 11,
  },
  heroName: {
    color: '#FFFFFF',
    fontFamily: FONTS.extraBold,
    fontSize: 22,
    letterSpacing: -0.3,
  },
  heroDesc: {
    color: '#94A3B8',
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 2,
    marginBottom: 12,
  },
  heroPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 14,
  },
  heroPrice: {
    color: FUEL_THEME.accentLime,
    fontFamily: FONTS.extraBold,
    fontSize: 38,
    lineHeight: 44,
    fontVariant: ['tabular-nums'],
  },
  heroUnit: {
    color: '#94A3B8',
    fontFamily: FONTS.bold,
    fontSize: 15,
  },
  changePill: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: METRICS.radiusPill,
  },
  changePillText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },
  heroCompareBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.28)',
    borderRadius: 14,
    borderCurve: 'continuous',
    padding: 11,
    alignItems: 'center',
  },
  compareItem: { flex: 1, alignItems: 'center' },
  compareDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.12)' },
  compareLabel: { color: '#94A3B8', fontFamily: FONTS.medium, fontSize: 11 },
  compareVal: {
    color: '#F8FAFC',
    fontFamily: FONTS.bold,
    fontSize: 13,
    marginTop: 2,
    fontVariant: ['tabular-nums'],
  },

  filterChipsRow: {
    gap: 8,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
  },
  filterChipText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },

  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  sectionTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sectionTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  sectionSubtitle: {
    fontFamily: FONTS.medium,
    fontSize: 12,
  },

  cardsGrid: { gap: 12 },
  fuelCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 16,
    borderWidth: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 8,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  fuelIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardFuelName: {
    fontFamily: FONTS.bold,
    fontSize: 16,
  },
  cardBadgeText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    marginTop: 1,
  },
  shortTagPill: {
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
  },
  shortTagText: {
    fontFamily: FONTS.extraBold,
    fontSize: 11,
  },
  cardPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 6,
  },
  cardPrice: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    fontVariant: ['tabular-nums'],
  },
  cardUnit: {
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  cardRecommended: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 17,
    marginBottom: 12,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  cardAltLabel: {
    fontFamily: FONTS.medium,
    fontSize: 12,
  },
  cardAltPrice: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    fontVariant: ['tabular-nums'],
  },
  cardDiffPill: {
    marginLeft: 'auto',
    backgroundColor: 'rgba(245, 158, 11, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: METRICS.radiusPill,
  },
  cardDiffText: {
    color: FUEL_THEME.accentAmber,
    fontFamily: FONTS.bold,
    fontSize: 11,
    fontVariant: ['tabular-nums'],
  },

  chartCard: {
    borderRadius: 18,
    borderCurve: 'continuous',
    padding: 16,
    borderWidth: 1,
    gap: 12,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 8,
  },
  chartTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
  },
  chartSubtitle: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    marginTop: 2,
  },
  chartLegend: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendText: { fontFamily: FONTS.medium, fontSize: 11 },
  svgWrap: { alignItems: 'center' },

  metaCard: {
    borderRadius: 16,
    borderCurve: 'continuous',
    padding: 14,
    gap: 8,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  metaText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
  },
  disclaimerText: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    lineHeight: 16,
    fontStyle: 'italic',
    marginTop: 4,
  },

  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 50,
    borderRadius: 14,
    borderCurve: 'continuous',
    marginTop: 2,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },

  skeletonWrap: { gap: 14 },
  skeletonHero: { height: 184, borderRadius: 22, borderCurve: 'continuous', opacity: 0.5 },
  skeletonRow: { height: 96, borderRadius: 18, borderCurve: 'continuous', opacity: 0.5 },

  errorCard: {
    flexDirection: 'row',
    padding: 16,
    borderRadius: 16,
    borderCurve: 'continuous',
    borderWidth: 1,
    gap: 12,
  },
  errorTitle: { fontFamily: FONTS.bold, fontSize: 14 },
  errorBody: { fontFamily: FONTS.regular, fontSize: 12 },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: METRICS.radiusPill,
    marginTop: 4,
  },
  retryBtnText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 12 },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '75%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderCurve: 'continuous',
    paddingTop: 18,
    paddingHorizontal: 16,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 14,
  },
  modalTitle: { fontFamily: FONTS.extraBold, fontSize: 18 },
  modalSubtitle: { fontFamily: FONTS.regular, fontSize: 12, marginTop: 2 },
  modalCloseBtn: { padding: 4 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    height: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    gap: 8,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 13,
  },
  provinceList: { flex: 1 },
  provinceItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  provinceItemActive: { opacity: 0.9 },
  provinceName: { fontSize: 14 },
  provinceMeta: { fontSize: 11, marginTop: 2 },
  regionTagSmall: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: METRICS.radiusPill,
  },
  regionTagSmallText: { fontFamily: FONTS.bold, fontSize: 11 },

  infoModalCard: {
    margin: 24,
    borderRadius: 20,
    borderCurve: 'continuous',
    padding: 20,
    alignSelf: 'center',
    maxWidth: 400,
    gap: 12,
  },
  infoModalHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoModalTitle: { fontFamily: FONTS.bold, fontSize: 16 },
  infoModalBody: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18 },
  infoBlock: {
    borderRadius: 12,
    borderCurve: 'continuous',
    padding: 12,
    gap: 4,
  },
  infoBlockTitle: { fontFamily: FONTS.bold, fontSize: 12 },
  infoBlockText: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17 },
  infoCloseBtn: {
    height: 42,
    borderRadius: 12,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  infoCloseBtnText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 13 },
});
