// FuelPricesScreen: Màn hình theo dõi giá xăng dầu Việt Nam thời gian thực (VietFuelAPI).
// Thiết kế cao cấp phong cách automotive (dark navy, lime/teal accents, chữ số lớn, biểu đồ lịch sử SVG).
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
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
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop, Text as SvgText } from 'react-native-svg';

import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../../theme/tokens';
import { RootStackParamList } from '../../types';
import {
  fuelApi,
  formatFuelPrice,
  FuelItem,
  FuelPricesData,
  FuelProvince,
  VIETNAM_PROVINCES,
} from '../../services/fuelApi';

// Bảng màu automotive đặc thù cho xăng dầu
const FUEL_THEME = {
  navyDark: '#080E1E',
  navyCard: '#111A30',
  navyCardHover: '#17223F',
  navyBorder: 'rgba(255, 255, 255, 0.08)',
  accentLime: '#10E79D',
  accentTeal: '#14B8A6',
  accentCyan: '#06B6D4',
  accentAmber: '#F59E0B',
  accentRed: '#EF4444',
  textMuted: '#94A3B8',
  textLight: '#F8FAFC',
};

export const FuelPricesScreen: React.FC = () => {
  const { colors, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<FuelPricesData | null>(null);

  // Vùng đang chọn: '1' hoặc '2'
  const [region, setRegion] = useState<'1' | '2'>('1');
  // Tỉnh/Thành đang chọn (null = Toàn quốc)
  const [selectedProvince, setSelectedProvince] = useState<FuelProvince | null>(null);
  // Modal chọn tỉnh thành
  const [provinceModalVisible, setProvinceModalVisible] = useState(false);
  const [provinceSearch, setProvinceSearch] = useState('');
  // Modal giải thích Vùng 1 vs Vùng 2
  const [regionInfoVisible, setRegionInfoVisible] = useState(false);

  const loadData = useCallback(async (isPull = false) => {
    if (isPull) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const res = await fuelApi.getPrices(selectedProvince?.slug);
      setData(res);
    } catch (e) {
      setError((e as Error).message || 'Không thể tải dữ liệu giá xăng dầu');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [selectedProvince?.slug]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Khi chọn tỉnh thành mới -> tự động chuyển tab vùng tương ứng với tỉnh đó
  const handleSelectProvince = (prov: FuelProvince | null) => {
    setSelectedProvince(prov);
    if (prov) {
      setRegion(prov.region);
    }
    setProvinceModalVisible(false);
    setProvinceSearch('');
  };

  // Danh sách tỉnh lọc theo từ khóa tìm kiếm
  const filteredProvinces = useMemo(() => {
    if (!provinceSearch.trim()) return VIETNAM_PROVINCES;
    const q = provinceSearch.trim().toLowerCase();
    return VIETNAM_PROVINCES.filter(
      p => p.name.toLowerCase().includes(q) || p.slug.includes(q)
    );
  }, [provinceSearch]);

  // Nhiên liệu tiêu biểu (RON 95-III) làm thẻ Hero
  const heroFuel = useMemo(() => {
    if (!data?.items?.length) return null;
    return (
      data.items.find(x => x.category === 'ron95' && x.name.includes('III')) ||
      data.items.find(x => x.category === 'ron95') ||
      data.items[0]
    );
  }, [data?.items]);

  // Danh sách các loại nhiên liệu còn lại
  const listFuels = useMemo(() => {
    if (!data?.items?.length) return [];
    if (!heroFuel) return data.items;
    return data.items.filter(x => x.id !== heroFuel.id);
  }, [data?.items, heroFuel]);

  const onFindGasStations = () => {
    (navigation as unknown as { navigate: (n: string) => void }).navigate('ReMapsTab');
  };

  return (
    <View style={[styles.root, { backgroundColor: isDark ? FUEL_THEME.navyDark : colors.bgSurface }]}>
      <ScreenHeader
        title="Giá xăng dầu"
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            onPress={onFindGasStations}
            accessibilityLabel="Tìm cây xăng gần đây"
            style={[styles.headerBtn, { backgroundColor: colors.blueBg }]}
          >
            <Ionicons name="map-outline" size={17} color={colors.blue} />
            <Text style={[styles.headerBtnText, { color: colors.blue }]}>Cây xăng</Text>
          </Pressable>
        }
      />

      <ScrollView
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
            {/* Bộ chọn Vùng 1 / Vùng 2 */}
            <View style={[styles.regionTabs, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]}>
              <Pressable
                onPress={() => setRegion('1')}
                style={[
                  styles.regionTab,
                  region === '1' && styles.regionTabActive,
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
                onPress={() => setRegion('2')}
                style={[
                  styles.regionTab,
                  region === '2' && styles.regionTabActive,
                  region === '2' && { backgroundColor: FUEL_THEME.accentAmber },
                ]}
              >
                <Text
                  style={[
                    styles.regionTabText,
                    region === '2' ? styles.regionTabTextActive : { color: '#78350F' },
                  ]}
                >
                  Vùng 2 (+2%)
                </Text>
              </Pressable>
            </View>

            {/* Nút thông tin phân vùng */}
            <Pressable
              onPress={() => setRegionInfoVisible(true)}
              hitSlop={8}
              style={[styles.infoIconBtn, { borderColor: colors.borderSubtle }]}
            >
              <Ionicons name="information-circle-outline" size={20} color={colors.textSecondary} />
            </Pressable>
          </View>

          {/* Bộ chọn tỉnh thành nhanh */}
          <Pressable
            onPress={() => setProvinceModalVisible(true)}
            style={[
              styles.provincePill,
              {
                backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard,
                borderColor: selectedProvince ? FUEL_THEME.accentTeal : colors.borderSubtle,
              },
            ]}
          >
            <Ionicons name="location-sharp" size={16} color={selectedProvince ? FUEL_THEME.accentTeal : colors.textSecondary} />
            <Text style={[styles.provincePillText, { color: colors.textPrimary }]} numberOfLines={1}>
              {selectedProvince ? `${selectedProvince.name} (Vùng ${selectedProvince.region})` : 'Toàn quốc (Chọn tỉnh thành)'}
            </Text>
            {selectedProvince ? (
              <Pressable
                onPress={(e) => {
                  e.stopPropagation();
                  handleSelectProvince(null);
                }}
                hitSlop={6}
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
              <Text style={[styles.errorBody, { color: colors.textPrimary }]}>{error}</Text>
              <Pressable onPress={() => loadData()} style={[styles.retryBtn, { backgroundColor: colors.sos }]}>
                <Text style={styles.retryBtnText}>Thử tải lại</Text>
              </Pressable>
            </View>
          </View>
        ) : null}

        {/* Trạng thái đang tải (Skeleton) */}
        {loading && !refreshing && !data ? (
          <View style={styles.skeletonWrap}>
            <View style={[styles.skeletonHero, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]} />
            <View style={[styles.skeletonRow, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]} />
            <View style={[styles.skeletonRow, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]} />
          </View>
        ) : null}

        {/* Nội dung chính khi đã có dữ liệu */}
        {data ? (
          <>
            {/* THẺ HERO: Loại nhiên liệu tiêu biểu (RON 95-III) */}
            {heroFuel ? (
              <View style={[styles.heroCard, { backgroundColor: isDark ? FUEL_THEME.navyCard : '#0F172A' }]}>
                {/* Glow accent bar ở cạnh trên */}
                <View style={[styles.heroAccentBar, { backgroundColor: FUEL_THEME.accentLime }]} />

                <View style={styles.heroTop}>
                  <View style={styles.badgeRow}>
                    <View style={[styles.octaneBadge, { backgroundColor: 'rgba(16, 231, 157, 0.15)', borderColor: FUEL_THEME.accentLime }]}>
                      <Ionicons name="flash" size={13} color={FUEL_THEME.accentLime} />
                      <Text style={[styles.octaneBadgeText, { color: FUEL_THEME.accentLime }]}>95 Octane</Text>
                    </View>
                    <View style={styles.heroTag}>
                      <Text style={styles.heroTagText}>{heroFuel.badge}</Text>
                    </View>
                  </View>

                  <Text style={styles.heroRegionBadge}>
                    Vùng {region}
                  </Text>
                </View>

                <Text style={styles.heroName}>{heroFuel.name}</Text>
                <Text style={styles.heroDesc}>{heroFuel.recommendedFor}</Text>

                <View style={styles.heroPriceRow}>
                  <Text style={[styles.heroPrice, { color: FUEL_THEME.accentLime }]}>
                    {region === '1' ? heroFuel.region1.toLocaleString('vi-VN') : heroFuel.region2.toLocaleString('vi-VN')}
                  </Text>
                  <Text style={styles.heroUnit}>đ/lít</Text>
                </View>

                {/* So sánh giá giữa 2 vùng */}
                <View style={styles.heroCompareBox}>
                  <View style={styles.compareItem}>
                    <Text style={styles.compareLabel}>Vùng 1 (Chuẩn)</Text>
                    <Text style={styles.compareVal}>{formatFuelPrice(heroFuel.region1)}</Text>
                  </View>
                  <View style={styles.compareDivider} />
                  <View style={styles.compareItem}>
                    <Text style={styles.compareLabel}>Vùng 2 (+{heroFuel.diffVnd} đ)</Text>
                    <Text style={styles.compareVal}>{formatFuelPrice(heroFuel.region2)}</Text>
                  </View>
                </View>
              </View>
            ) : null}

            {/* TIÊU ĐỀ DANH SÁCH NHIÊN LIỆU */}
            <View style={styles.sectionHeader}>
              <View style={styles.sectionTitleRow}>
                <Ionicons name="speedometer-outline" size={18} color={FUEL_THEME.accentTeal} />
                <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
                  Bảng giá bán lẻ toàn quốc
                </Text>
              </View>
              <Text style={[styles.sectionSubtitle, { color: colors.textSecondary }]}>
                Áp dụng Vùng {region}
              </Text>
            </View>

            {/* DANH SÁCH CÁC THẺ NHIÊN LIỆU KHÁC */}
            <View style={styles.cardsGrid}>
              {listFuels.map((item) => {
                const currentPrice = region === '1' ? item.region1 : item.region2;
                const altPrice = region === '1' ? item.region2 : item.region1;
                const altRegion = region === '1' ? 'Vùng 2' : 'Vùng 1';

                const isDiesel = item.category === 'diesel';
                const is92 = item.category === 'ron92';
                const iconColor = isDiesel ? FUEL_THEME.accentAmber : is92 ? FUEL_THEME.accentCyan : FUEL_THEME.accentLime;

                return (
                  <View
                    key={item.id}
                    style={[
                      styles.fuelCard,
                      {
                        backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard,
                        borderColor: colors.borderSubtle,
                      },
                    ]}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.cardHeaderLeft}>
                        <View style={[styles.fuelIconCircle, { backgroundColor: `${iconColor}20` }]}>
                          <Ionicons name="water" size={17} color={iconColor} />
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
                    </View>

                    {/* Giá hiển thị chữ lớn */}
                    <View style={styles.cardPriceRow}>
                      <Text style={[styles.cardPrice, { color: iconColor }]}>
                        {currentPrice.toLocaleString('vi-VN')}
                      </Text>
                      <Text style={[styles.cardUnit, { color: colors.textSecondary }]}>
                        đ/lít
                      </Text>
                    </View>

                    <Text style={[styles.cardRecommended, { color: colors.textSecondary }]} numberOfLines={2}>
                      Phù hợp: {item.recommendedFor}
                    </Text>

                    <View style={[styles.cardFooter, { borderTopColor: colors.borderSubtle }]}>
                      <Text style={[styles.cardAltLabel, { color: colors.textSecondary }]}>
                        {altRegion}:
                      </Text>
                      <Text style={[styles.cardAltPrice, { color: colors.textPrimary }]}>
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

            {/* BIỂU ĐỒ SO SÁNH GIÁ VÙNG 1 VS VÙNG 2 (SVG) */}
            <View style={[styles.chartCard, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard, borderColor: colors.borderSubtle }]}>
              <View style={styles.chartHeader}>
                <View>
                  <Text style={[styles.chartTitle, { color: colors.textPrimary }]}>
                    So sánh Vùng 1 & Vùng 2
                  </Text>
                  <Text style={[styles.chartSubtitle, { color: colors.textSecondary }]}>
                    Mức chênh lệch tối đa 2% theo Nghị định 80/2023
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

              {/* Render biểu đồ thanh cột kép SVG */}
              <View style={styles.svgWrap}>
                <Svg height="160" width="100%" viewBox="0 0 320 160">
                  <Defs>
                    <LinearGradient id="tealGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={FUEL_THEME.accentTeal} stopOpacity="1" />
                      <Stop offset="1" stopColor="#0D9488" stopOpacity="0.8" />
                    </LinearGradient>
                    <LinearGradient id="amberGrad" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={FUEL_THEME.accentAmber} stopOpacity="1" />
                      <Stop offset="1" stopColor="#D97706" stopOpacity="0.8" />
                    </LinearGradient>
                  </Defs>

                  {/* Đường kẻ ngang phụ */}
                  <Path d="M 10 30 L 310 30" stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} strokeWidth="1" strokeDasharray="4 4" />
                  <Path d="M 10 75 L 310 75" stroke={isDark ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.06)'} strokeWidth="1" strokeDasharray="4 4" />
                  <Path d="M 10 120 L 310 120" stroke={isDark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)'} strokeWidth="1" />

                  {/* 4 Nhóm cột: RON 95, RON 92, DO, Dầu hỏa */}
                  {[
                    { label: 'RON 95', r1: 23850, r2: 24320, x: 25 },
                    { label: 'E5 RON 92', r1: 22750, r2: 23200, x: 100 },
                    { label: 'Dầu DO', r1: 20890, r2: 21300, x: 175 },
                    { label: 'Dầu hỏa', r1: 20930, r2: 21340, x: 250 },
                  ].map((col, idx) => {
                    // Tỉ lệ scale chiều cao cột
                    const minP = 18000;
                    const maxP = 26000;
                    const h1 = Math.max(20, ((col.r1 - minP) / (maxP - minP)) * 95);
                    const h2 = Math.max(20, ((col.r2 - minP) / (maxP - minP)) * 95);

                    return (
                      <React.Fragment key={idx}>
                        {/* Cột Vùng 1 */}
                        <Rect
                          x={col.x}
                          y={120 - h1}
                          width="18"
                          height={h1}
                          rx="4"
                          fill="url(#tealGrad)"
                        />
                        {/* Cột Vùng 2 */}
                        <Rect
                          x={col.x + 22}
                          y={120 - h2}
                          width="18"
                          height={h2}
                          rx="4"
                          fill="url(#amberGrad)"
                        />
                        {/* Nhãn loại xăng bên dưới */}
                        <SvgText
                          x={col.x + 20}
                          y="142"
                          fontSize="10"
                          fontWeight="bold"
                          textAnchor="middle"
                          fill={isDark ? '#94A3B8' : '#64748B'}
                        >
                          {col.label}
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
                * Giá bán lẻ xăng dầu áp dụng thống nhất theo chu kỳ điều hành của Liên Bộ Công Thương - Tài chính. Vùng 2 áp dụng cho vùng sâu, vùng xa, hải đảo có chi phí vận chuyển cao.
              </Text>
            </View>

            {/* NÚT TÌM CÂY XĂNG TRÊN BẢN ĐỒ */}
            <Pressable
              onPress={onFindGasStations}
              accessibilityRole="button"
              accessibilityLabel="Tìm trạm xăng trên bản đồ ReMaps"
              style={({ pressed }) => [
                styles.actionBtn,
                { backgroundColor: colors.blue },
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
          <View style={[styles.modalSheet, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]}>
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

            {/* Ô tìm kiếm tỉnh */}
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

            {/* Tùy chọn Toàn quốc */}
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

            {/* Danh sách 63 tỉnh */}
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
        <View style={styles.modalOverlay}>
          <View style={[styles.infoModalCard, { backgroundColor: isDark ? FUEL_THEME.navyCard : colors.bgCard }]}>
            <View style={styles.infoModalHeader}>
              <Ionicons name="information-circle" size={24} color={FUEL_THEME.accentTeal} />
              <Text style={[styles.infoModalTitle, { color: colors.textPrimary }]}>Quy định Phân vùng giá</Text>
            </View>

            <Text style={[styles.infoModalBody, { color: colors.textSecondary }]}>
              Theo quy định của Bộ Công Thương và các thương nhân đầu mối xăng dầu (Petrolimex, PVOil...):
            </Text>

            <View style={styles.infoBlock}>
              <Text style={[styles.infoBlockTitle, { color: FUEL_THEME.accentTeal }]}>• Vùng 1 (Giá chuẩn):</Text>
              <Text style={[styles.infoBlockText, { color: colors.textPrimary }]}>
                Bao gồm các tỉnh, thành phố gần cảng biển, kho đầu mối, các nhà máy lọc dầu có chi phí phân phối thấp (như Hà Nội, TP.HCM, Đà Nẵng, Hải Phòng, Cần Thơ...).
              </Text>
            </View>

            <View style={styles.infoBlock}>
              <Text style={[styles.infoBlockTitle, { color: FUEL_THEME.accentAmber }]}>• Vùng 2 (Tối đa +2%):</Text>
              <Text style={[styles.infoBlockText, { color: colors.textPrimary }]}>
                Gồm 15 tỉnh miền núi, vùng sâu, vùng xa, hải đảo có địa bàn vận chuyển khó khăn (như Hà Giang, Cao Bằng, Sơn La, Lào Cai, Kon Tum, Gia Lai, Đắk Lắk, Lâm Đồng...).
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
  scroll: { padding: 16, gap: 16 },

  headerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: METRICS.radiusPill,
  },
  headerBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },

  // Bộ lọc vùng và tỉnh
  filterSection: { gap: 10 },
  filterRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  regionTabs: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: METRICS.radiusBtn,
    padding: 3,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
  },
  regionTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: METRICS.radiusBtn - 2,
  },
  regionTabActive: {
    ...SHADOWS.card,
  },
  regionTabText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  regionTabTextActive: {
    color: '#042F2E',
  },
  infoIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
  },

  provincePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: METRICS.radiusBtn,
    borderWidth: 1,
  },
  provincePillText: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: 13,
  },

  // Thẻ Hero RON 95
  heroCard: {
    borderRadius: 20,
    padding: 18,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(16, 231, 157, 0.25)',
    ...SHADOWS.sos,
  },
  heroAccentBar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  octaneBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
  },
  octaneBadgeText: {
    fontFamily: FONTS.extraBold,
    fontSize: 11,
  },
  heroTag: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: METRICS.radiusPill,
  },
  heroTagText: {
    color: '#E2E8F0',
    fontFamily: FONTS.medium,
    fontSize: 11,
  },
  heroRegionBadge: {
    color: FUEL_THEME.accentTeal,
    fontFamily: FONTS.bold,
    fontSize: 12,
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
    marginBottom: 14,
  },
  heroPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 14,
  },
  heroPrice: {
    fontFamily: FONTS.extraBold,
    fontSize: 38,
    lineHeight: 44,
  },
  heroUnit: {
    color: '#94A3B8',
    fontFamily: FONTS.bold,
    fontSize: 15,
  },
  heroCompareBox: {
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.3)',
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  compareItem: { flex: 1, alignItems: 'center' },
  compareDivider: { width: 1, height: 26, backgroundColor: 'rgba(255,255,255,0.1)' },
  compareLabel: { color: '#94A3B8', fontFamily: FONTS.medium, fontSize: 11 },
  compareVal: { color: '#F8FAFC', fontFamily: FONTS.bold, fontSize: 13, marginTop: 2 },

  // Tiêu đề mục
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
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

  // Grid thẻ nhiên liệu
  cardsGrid: { gap: 12 },
  fuelCard: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  fuelIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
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
  cardPriceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 6,
  },
  cardPrice: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
  },
  cardUnit: {
    fontFamily: FONTS.bold,
    fontSize: 14,
  },
  cardRecommended: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 16,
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
  },
  cardDiffPill: {
    marginLeft: 'auto',
    backgroundColor: 'rgba(245, 158, 11, 0.12)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: METRICS.radiusPill,
  },
  cardDiffText: {
    color: FUEL_THEME.accentAmber,
    fontFamily: FONTS.bold,
    fontSize: 11,
  },

  // Biểu đồ so sánh
  chartCard: {
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    gap: 12,
    ...SHADOWS.card,
  },
  chartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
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

  // Thông tin nguồn
  metaCard: {
    borderRadius: 14,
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

  // Nút hành động
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    height: 48,
    borderRadius: METRICS.radiusBtn,
    marginTop: 4,
    ...SHADOWS.card,
  },
  actionBtnText: {
    color: '#FFFFFF',
    fontFamily: FONTS.bold,
    fontSize: 14,
  },

  // Skeleton
  skeletonWrap: { gap: 14 },
  skeletonHero: { height: 180, borderRadius: 20, opacity: 0.5 },
  skeletonRow: { height: 90, borderRadius: 16, opacity: 0.5 },

  // Error card
  errorCard: {
    flexDirection: 'row',
    padding: 16,
    borderRadius: 14,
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

  // Modal Sheet
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.65)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    height: '75%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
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
    borderRadius: METRICS.radiusBtn,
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

  // Info Modal
  infoModalCard: {
    margin: 24,
    borderRadius: 20,
    padding: 20,
    alignSelf: 'center',
    maxWidth: 400,
    gap: 12,
    ...SHADOWS.card,
  },
  infoModalHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  infoModalTitle: { fontFamily: FONTS.bold, fontSize: 16 },
  infoModalBody: { fontFamily: FONTS.regular, fontSize: 13, lineHeight: 18 },
  infoBlock: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 10,
    padding: 10,
    gap: 4,
  },
  infoBlockTitle: { fontFamily: FONTS.bold, fontSize: 12 },
  infoBlockText: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17 },
  infoCloseBtn: {
    height: 40,
    borderRadius: METRICS.radiusBtn,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  infoCloseBtnText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 13 },
});
