// HomeScreen: một câu hỏi — "Xe của bạn thế nào?" — và MỘT lối vào cứu hộ rõ ràng (tab ReFix).
// Mọi khối đều là dữ liệu THẬT, không có thì ẩn hẳn (kể cả tiêu đề):
//  - tên, xe mặc định, đơn đang mở, danh bạ khẩn cấp (tài khoản);
//  - gói Premium / Free (tổng đài đặt, server tính hạn);
//  - giá xăng, khuyến mãi (tổng đài nhập ở trang admin);
//  - chuông: số chưa đọc thật từ nhật ký đơn; server chưa có tính năng thông báo → không hiện chuông.
import React, { useCallback, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { HeaderIconButton, ScreenHeader } from '../../components/ScreenHeader';
import { InfoBanner } from '../../components/ui/Controls';
import { QBIN_FAB_SIZE } from '../../components/QBinFab';
import { DraggableChatBubble } from '../../components/DraggableChatBubble';
import { LoadingOverlay } from '../../components/LoadingOverlay';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useAccountData } from '../../context/AccountDataContext';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../../theme/tokens';
import { RootStackParamList } from '../../types';
import { useLocation } from '../../features/location/LocationProvider';
import { ApiError, homeApi, ORDER_STATUS_LABEL, ordersApi, sosApi, type HomeContent, type HomeOverview, type Order, type SosAlert } from '../../services/api';
import { useUnreadNotifications } from '../../features/notifications/useUnreadNotifications';
import { formatPrice, planLabel, safeHttps, updatedLabel } from '../../features/home/homeLogic';
import { fuelApi, FuelPricesData, formatFuelPrice } from '../../services/fuelApi';
import { newsService } from '../../services/newsService';
import type { NewsArticle } from '../../features/news/newsTypes';
import { NewsCarousel } from '../../components/news/NewsCarousel';
import { WeatherCard } from '../../components/weather/WeatherCard';
import { ServerIssueBanner } from '../../components/ServerIssueBanner';
import { VehicleHeroCard } from '../../components/home/VehicleHeroCard';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
type HomeNewsCategory = 'automotive';
type NewsFeedState = { articles: NewsArticle[]; loading: boolean; error: string | null };

const HOME_NEWS_SECTIONS: Array<{ key: HomeNewsCategory; title: string; subtitle: string }> = [
  { key: 'automotive', title: 'Tin tức ô tô', subtitle: 'Cập nhật tin tức mới nhất' },
];

const INITIAL_NEWS_STATE: Record<HomeNewsCategory, NewsFeedState> = {
  automotive: { articles: [], loading: true, error: null },
};

const ME_REFRESH_MS = 60_000;          // hồ sơ (gói vừa được tổng đài đổi) tải lại tối đa 1 lần / phút

export const HomeScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const { user, refreshMe } = useAuth();
  const { defaultVehicle, vehiclesStatus, contacts, contactsStatus } = useAccountData();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const loc = useLocation();
  const [order, setOrder] = useState<Order | null>(null);
  /** SOS đang mở (rời màn SOS rồi quay lại Trang chủ): luôn hiện trên cùng để mở lại 1 chạm. */
  const [sos, setSos] = useState<SosAlert | null>(null);
  const [content, setContent] = useState<HomeContent | null>(null);
  const [overview, setOverview] = useState<HomeOverview | null>(null);
  const [fuelData, setFuelData] = useState<FuelPricesData | null>(null);
  const [newsMap, setNewsMap] = useState<Record<HomeNewsCategory, NewsFeedState>>(INITIAL_NEWS_STATE);
  const [homeBootLoading, setHomeBootLoading] = useState(true);
  const hasBootedRef = useRef(false);
  /** null = server chưa có thông báo (bản cũ) / chưa tải được → không hiện chuông. */
  const unread = useUnreadNotifications();
  const lastMe = useRef(0);

  const navigateToTab = (tabName: 'ReFixTab' | 'ReMapsTab' | 'SettingsTab' | 'ReSosTab') => {
    (navigation as unknown as { navigate: (n: string) => void }).navigate(tabName);
  };

  const fetchCategoryNews = useCallback(async (cat: HomeNewsCategory, isCancelled?: () => boolean) => {
    setNewsMap(prev => ({
      ...prev,
      [cat]: { ...prev[cat], error: null },
    }));
    try {
      const res = await newsService.getNews({ page: 1, limit: 10, category: cat, sort: 'newest' });
      if (!isCancelled?.()) {
        setNewsMap(prev => ({
          ...prev,
          [cat]: { articles: res.data, loading: false, error: null },
        }));
      }
    } catch (err) {
      if (!isCancelled?.()) {
        setNewsMap(prev => ({
          ...prev,
          [cat]: {
            ...prev[cat],
            loading: false,
            error: (err as Error)?.message || 'Không thể tải tin tức',
          },
        }));
      }
    }
  }, []);

  // Mỗi lần quay về Home: đơn đang mở, nội dung tổng đài, số thông báo. Không polling.
  useFocusEffect(useCallback(() => {
    let cancelled = false;
    const finishBoot = () => {
      if (!cancelled && !hasBootedRef.current) {
        hasBootedRef.current = true;
        setHomeBootLoading(false);
      }
    };
    const bootGuard = !hasBootedRef.current ? setTimeout(finishBoot, 1500) : null;

    Promise.allSettled([
      ordersApi.active().then(o => { if (!cancelled) setOrder(o); }).catch(() => { if (!cancelled) setOrder(null); }),
      sosApi.active().then(a => { if (!cancelled) setSos(a); }).catch(() => {}),
      homeApi.content()
        .then(c => { if (!cancelled) setContent(c); })
        .catch((e: ApiError) => { if (!cancelled && e.code === 'route_missing') setContent(null); }),
      homeApi.overview()
        .then(ov => { if (!cancelled) setOverview(ov); })
        .catch(() => {}),
      fuelApi.getPrices()
        .then(f => { if (!cancelled) setFuelData(f); })
        .catch(() => {}),
    ]).finally(finishBoot);

    for (const s of HOME_NEWS_SECTIONS) {
      void fetchCategoryNews(s.key, () => cancelled);
    }
    if (Date.now() - lastMe.current > ME_REFRESH_MS) {
      lastMe.current = Date.now();
      refreshMe().catch(() => {});
    }
    return () => {
      cancelled = true;
      if (bootGuard) clearTimeout(bootGuard);
    };
  }, [fetchCategoryNews, refreshMe]));

  const ownerName = overview?.ownerName || user?.name || 'Chủ xe ResQ';
  const plan = planLabel(
    overview
      ? {
          plan: overview.plan,
          premiumActive: overview.premiumActive,
          planActive: overview.planActive,
          planExpiresAt: overview.planExpiresAt,
          planDaysLeft: overview.planDaysLeft,
        }
      : user,
    Date.now(),
  );
  // xe: ưu tiên xe mặc định từ AccountDataContext (cập nhật ngay khi vừa thêm/sửa xe) hoặc từ /api/home/overview
  const activeVehicle = vehiclesStatus === 'ready' ? defaultVehicle : (defaultVehicle ?? overview?.defaultVehicle ?? null);
  const plate = activeVehicle?.plate ?? user?.vehiclePlate ?? '';
  const carName = activeVehicle?.name ?? (plate ? 'Xe của bạn' : null);
  const vehiclesLoading = !activeVehicle && (vehiclesStatus === 'idle' || vehiclesStatus === 'loading');
  const noContacts = contactsStatus === 'ready' && contacts.length === 0;
  const gas = content?.gas ?? null;
  const promos = (content?.promos ?? []).slice(0, 3);

  const quick: Array<{ icon: IconName; label: string; sub: string; onPress: () => void; tint: string; bg: string }> = [
    { icon: 'flame', label: 'Giá xăng dầu', sub: 'Bảng giá Petrolimex & 63 tỉnh thành', onPress: () => navigation.navigate('FuelPrices'), tint: '#F59E0B', bg: colors.amberBg },
    { icon: 'map', label: 'Bản đồ ReMaps', sub: 'Gara, cây xăng, trạm sạc gần bạn', onPress: () => navigateToTab('ReMapsTab'), tint: colors.blue, bg: colors.blueBg },
    { icon: 'bookmark', label: 'Địa điểm đã lưu', sub: 'Nhà, cơ quan, nơi hay đến', onPress: () => navigation.navigate('SavedPlaces'), tint: colors.greenText, bg: colors.greenBg },
    { icon: 'people', label: 'Người thân', sub: contacts.length ? `${contacts.length} người nhận vị trí khi SOS` : 'Chưa thêm ai', onPress: () => navigation.navigate('EmergencyContacts'), tint: colors.sos, bg: colors.sosBg },
    { icon: 'time', label: 'Lịch sử', sub: 'Các lần gọi cứu hộ', onPress: () => navigation.navigate('ActivityHistory'), tint: colors.amberText, bg: colors.amberBg },
  ];

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSurface }]}>
      <ScreenHeader
        brandLogo
        onLocationPress={() => navigateToTab('ReMapsTab')}
        right={unread != null
          ? <HeaderIconButton icon="notifications-outline" label="Thông báo" badge={unread} onPress={() => navigation.navigate('Notifications')} />
          : undefined}
      />

      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: 32 + QBIN_FAB_SIZE + 16 }]} showsVerticalScrollIndicator={false}>
        <ServerIssueBanner />

        {/* Thẻ Hero thông tin chủ xe, gói dịch vụ & xe mặc định (giao diện Hieu) */}
        <VehicleHeroCard
          ownerName={ownerName}
          plan={plan}
          vehicleName={carName}
          plate={plate}
          vehicleColor={activeVehicle?.color}
          loading={vehiclesLoading}
          onPressPlan={() => navigateToTab('ReSosTab')}
          onPressVehicle={() => navigation.navigate('VehicleManagement', carName ? undefined : { openAdd: true })}
        />

        {/* SOS đang mở — trên cùng, đỏ, 1 chạm mở lại */}
        {sos ? (
          <Pressable
            onPress={() => navigation.navigate('SosAlert', { sosId: sos.id })}
            accessibilityRole="button"
            accessibilityLabel={`Tín hiệu SOS ${sos.id} đang mở: ${sos.status === 'acknowledged' ? 'tổng đài đã tiếp nhận' : 'chờ tổng đài tiếp nhận'}. Mở`}
            style={[styles.card, { backgroundColor: colors.sos, borderColor: colors.sos }]}
          >
            <View style={[styles.carIcon, { backgroundColor: 'rgba(255,255,255,0.18)' }]}>
              <Ionicons name="warning" size={26} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.orderKicker, { color: '#FFE4E6' }]}>SOS ĐANG MỞ · {sos.id}</Text>
              <Text style={[styles.carName, { color: '#FFFFFF' }]}>{sos.status === 'acknowledged' ? 'Tổng đài đã tiếp nhận' : 'Chờ tổng đài tiếp nhận'}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </Pressable>
        ) : null}

        {/* Đơn đang xử lý — chỉ khi có đơn thật */}
        {order ? (
          <Pressable
            onPress={() => navigation.navigate('OrderTracking', { orderId: order.id })}
            accessibilityRole="button"
            accessibilityLabel={`Yêu cầu ${order.id}: ${ORDER_STATUS_LABEL[order.status]}. Xem chi tiết`}
            style={[styles.card, { backgroundColor: colors.greenBg, borderColor: colors.green }]}
          >
            <View style={[styles.carIcon, { backgroundColor: colors.bgCard }]}>
              <Ionicons name="navigate" size={24} color={colors.green} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.orderKicker, { color: colors.greenText }]}>ĐANG XỬ LÝ · {order.id}</Text>
              <Text style={[styles.carName, { color: colors.textPrimary }]}>{ORDER_STATUS_LABEL[order.status]}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.greenText} />
          </Pressable>
        ) : null}

        {/* Hành động chính — duy nhất */}
        <Pressable
          onPress={() => navigateToTab('ReFixTab')}
          accessibilityRole="button"
          accessibilityLabel="Cần cứu hộ. Chọn sự cố, ResQ tìm nơi gần bạn nhất"
          style={({ pressed }) => [styles.primary, { backgroundColor: colors.sos }, pressed && { transform: [{ scale: 0.99 }] }]}
        >
          <View style={styles.primaryIcon}>
            <Ionicons name="construct" size={28} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.primaryTitle}>Cần cứu hộ</Text>
            <Text style={styles.primarySub}>Chọn sự cố — ResQ tìm nơi gần bạn nhất</Text>
          </View>
          <Ionicons name="arrow-forward" size={24} color="#FFFFFF" />
        </Pressable>
        <Text style={[styles.sosHint, { color: colors.textSecondary }]}>
          Khẩn cấp? Chạm <Text style={{ fontFamily: FONTS.extraBold, color: colors.sos }}>SOS</Text> ở thanh dưới và giữ 3 giây.
        </Text>

        {noContacts ? (
          <InfoBanner tone="amber" icon="people-outline" text="Chưa có người liên hệ khẩn cấp — thêm để báo vị trí nhanh khi gặp sự cố."
            action={{ label: 'Thêm', onPress: () => navigation.navigate('EmergencyContacts') }} />
        ) : null}

        {/* Thời tiết tại vị trí GPS hiện tại (Open-Meteo) */}
        <WeatherCard />

        {/* Giá xăng dầu — Tích hợp tự động từ API Petrolimex / VietFuel, hiển thị RON 95, E10 & E5 */}
        {fuelData?.items?.length || gas ? (
          <Pressable
            onPress={() => navigation.navigate('FuelPrices')}
            accessibilityRole="button"
            accessibilityLabel="Xem chi tiết giá xăng dầu 63 tỉnh thành"
            style={({ pressed }) => [
              styles.section,
              {
                backgroundColor: colors.bgCard,
                borderColor: colors.borderSubtle,
                borderCurve: 'continuous',
                boxShadow: '0 2px 10px rgba(15, 23, 42, 0.06)',
              },
              pressed && { opacity: 0.94 },
            ]}
          >
            <View style={styles.sectionHead}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={styles.fuelHeaderIcon}>
                  <Ionicons name="flame" size={16} color="#FF6B35" />
                </View>
                <View>
                  <Text style={[styles.sectionTitle, { color: colors.textPrimary }]} accessibilityRole="header">Giá xăng dầu</Text>
                  <Text style={[styles.fuelMetaSub, { color: colors.textSecondary }]}>
                    {fuelData ? `Vùng 1 · ${fuelData.meta.priceDateDisplay || fuelData.meta.lastUpdated}` : updatedLabel(gas?.updatedAt ?? 0, Date.now())}
                  </Text>
                </View>
              </View>
              <View style={[styles.fuelDetailPill, { backgroundColor: colors.blueBg }]}>
                <Text style={[styles.fuelViewDetail, { color: colors.blue }]}>Chi tiết</Text>
                <Ionicons name="chevron-forward" size={13} color={colors.blue} />
              </View>
            </View>

            {fuelData?.items?.length ? (
              <View style={styles.fuelGrid}>
                {fuelData.items.slice(0, 4).map((f) => {
                  const accent =
                    f.category === 'e10' ? '#22C55E'
                    : f.category === 'ron92' ? '#06B6D4'
                    : f.category === 'diesel' ? '#F59E0B'
                    : '#FF5722';
                  const tag =
                    f.category === 'e10' ? 'E10'
                    : f.category === 'ron92' ? 'E5'
                    : f.name.includes('95-V') ? '95-V'
                    : f.name.includes('95-III') ? '95-III'
                    : 'DO';
                  return (
                    <View
                      key={f.id || f.name}
                      style={[
                        styles.fuelMiniCard,
                        { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle },
                      ]}
                    >
                      <View style={styles.fuelMiniTop}>
                        <View style={[styles.fuelTagBadge, { backgroundColor: `${accent}1F` }]}>
                          <Text style={[styles.fuelTagText, { color: accent }]}>{tag}</Text>
                        </View>
                        <Text style={[styles.fuelMiniName, { color: colors.textSecondary }]} numberOfLines={1}>
                          {f.name.replace(/^Xăng\s+/i, '')}
                        </Text>
                      </View>
                      <Text selectable style={[styles.fuelMiniPrice, { color: colors.textPrimary }]}>
                        {formatFuelPrice(f.region1)}
                      </Text>
                    </View>
                  );
                })}
              </View>
            ) : (
              gas?.items.map((g, i) => (
                <View key={`${g.label}-${i}`} style={[styles.gasRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle }]}>
                  <Ionicons name="water" size={16} color={colors.amber} />
                  <Text style={[styles.gasLabel, { color: colors.textPrimary }]} numberOfLines={1}>{g.label}</Text>
                  <Text selectable style={[styles.gasPrice, { color: colors.textPrimary }]}>{formatPrice(g.price, g.unit)}</Text>
                </View>
              ))
            )}
          </Pressable>
        ) : null}

        {/* Chuyên mục tin tức RSS ô tô */}
        {HOME_NEWS_SECTIONS.map(sec => {
          const feed = newsMap[sec.key];
          return (
            <NewsCarousel
              key={sec.key}
              title={sec.title}
              subtitle={sec.subtitle}
              articles={feed.articles}
              loading={feed.loading}
              error={feed.error}
              onRetry={() => {
                setNewsMap(prev => ({
                  ...prev,
                  [sec.key]: { ...prev[sec.key], loading: true, error: null },
                }));
                void fetchCategoryNews(sec.key);
              }}
              onPressSeeAll={() => navigation.navigate('News', { category: sec.key, title: sec.title })}
              onPressArticle={article =>
                navigation.navigate('NewsDetail', {
                  url: article.link,
                  title: article.title,
                  sourceName: article.sourceName,
                })
              }
            />
          );
        })}

        {/* Khuyến mãi — chỉ khi có; chỉ bấm được khi có link https thật */}
        {promos.length ? (
          <View style={{ gap: 8 }}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]} accessibilityRole="header">Dành cho bạn</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10, paddingRight: 4 }}>
              {promos.map(p => {
                const url = safeHttps(p.ctaUrl);
                const inner = (
                  <>
                    <Text style={[styles.promoTitle, { color: colors.textPrimary }]} numberOfLines={2}>{p.title}</Text>
                    {p.body ? <Text style={[styles.promoBody, { color: colors.textSecondary }]} numberOfLines={3}>{p.body}</Text> : null}
                    {url ? <Text style={[styles.promoCta, { color: colors.blue }]}>{p.ctaLabel ?? 'Xem chi tiết'} ›</Text> : null}
                  </>
                );
                return url ? (
                  <Pressable key={p.id} onPress={() => { Linking.openURL(url).catch(() => {}); }} accessibilityRole="link"
                    accessibilityLabel={`${p.title}. ${p.ctaLabel ?? 'Xem chi tiết'}`}
                    style={({ pressed }) => [styles.promo, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }, pressed && { opacity: 0.9 }]}>
                    {inner}
                  </Pressable>
                ) : (
                  <View key={p.id} style={[styles.promo, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>{inner}</View>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {/* Hỗ trợ nhanh — danh sách dễ đọc, mọi dòng tới màn thật */}
        <View style={{ gap: 8 }}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]} accessibilityRole="header">Hỗ trợ nhanh</Text>
          <View style={[styles.list, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
            {quick.map((q, i) => (
              <Pressable
                key={q.label}
                onPress={q.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${q.label}. ${q.sub}`}
                style={({ pressed }) => [styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.borderSubtle }, pressed && { backgroundColor: colors.bgSubtle }]}
              >
                <View style={[styles.rowIcon, { backgroundColor: q.bg }]}><Ionicons name={q.icon} size={18} color={q.tint} /></View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.rowTitle, { color: colors.textPrimary }]} numberOfLines={1}>{q.label}</Text>
                  <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>{q.sub}</Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
              </Pressable>
            ))}
          </View>
        </View>

        {/* Chưa có vị trí: 1 lời mời bật, không xin quyền tự động */}
        {loc.status === 'idle' || loc.status === 'denied' ? (
          <Pressable onPress={loc.request} accessibilityRole="button" style={[styles.locHint, { backgroundColor: colors.blueBg }]}>
            <Ionicons name="location" size={18} color={colors.blue} />
            <Text style={[styles.locHintText, { color: colors.blue }]}>Bật định vị để tìm gara gần bạn</Text>
          </Pressable>
        ) : null}
      </ScrollView>

      <LoadingOverlay
        visible={homeBootLoading}
        mascotSource={require('../../assets/qbin-red.png')}
      />

      <DraggableChatBubble onPress={() => navigation.navigate('QBinAssistant')} />
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 18, gap: 14 },
  card: { borderRadius: METRICS.radiusCard, borderWidth: 1, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, ...SHADOWS.card },
  carIcon: { width: 50, height: 50, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  carName: { fontFamily: FONTS.extraBold, fontSize: TYPOGRAPHY.base },
  orderKicker: { fontFamily: FONTS.bold, fontSize: 11, letterSpacing: 0.6 },
  primary: { borderRadius: METRICS.radiusCard, padding: 18, flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 96, ...SHADOWS.sos },
  primaryIcon: { width: 52, height: 52, borderRadius: 16, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' },
  primaryTitle: { fontFamily: FONTS.extraBold, fontSize: 22, color: '#FFFFFF' },
  primarySub: { fontFamily: FONTS.semiBold, fontSize: TYPOGRAPHY.xs, color: 'rgba(255,255,255,0.92)', marginTop: 2 },
  sosHint: { fontFamily: FONTS.regular, fontSize: TYPOGRAPHY.xs, textAlign: 'center', marginTop: -4 },
  section: { borderRadius: METRICS.radiusCard, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 10, ...SHADOWS.card },
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, marginBottom: 4 },
  sectionTitle: { fontFamily: FONTS.extraBold, fontSize: TYPOGRAPHY.base },
  sectionMeta: { fontFamily: FONTS.regular, fontSize: 12, flexShrink: 1, textAlign: 'right' },
  fuelHeaderIcon: { width: 32, height: 32, borderRadius: 10, borderCurve: 'continuous', backgroundColor: 'rgba(255, 107, 53, 0.14)', alignItems: 'center', justifyContent: 'center' },
  fuelMetaSub: { fontFamily: FONTS.regular, fontSize: 11, marginTop: 1 },
  fuelDetailPill: { flexDirection: 'row', alignItems: 'center', gap: 2, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  fuelViewDetail: { fontFamily: FONTS.bold, fontSize: 12 },
  fuelGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  fuelMiniCard: { width: '48.5%', borderRadius: 12, borderCurve: 'continuous', borderWidth: 1, paddingHorizontal: 10, paddingVertical: 9, gap: 5 },
  fuelMiniTop: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fuelTagBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, borderCurve: 'continuous' },
  fuelTagText: { fontFamily: FONTS.extraBold, fontSize: 10 },
  fuelMiniName: { flex: 1, fontFamily: FONTS.medium, fontSize: 11 },
  fuelMiniPrice: { fontFamily: FONTS.monoBold, fontSize: 14, fontVariant: ['tabular-nums'] },
  fuelDot: { width: 8, height: 8, borderRadius: 4 },
  gasRow: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 40 },
  gasLabel: { flex: 1, fontFamily: FONTS.semiBold, fontSize: TYPOGRAPHY.sm },
  gasPrice: { fontFamily: FONTS.monoBold, fontSize: TYPOGRAPHY.sm, fontVariant: ['tabular-nums'] },
  promo: { width: 230, borderRadius: METRICS.radiusCard, borderWidth: 1, padding: 14, gap: 6 },
  promoTitle: { fontFamily: FONTS.extraBold, fontSize: TYPOGRAPHY.sm },
  promoBody: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 17 },
  promoCta: { fontFamily: FONTS.bold, fontSize: 12, marginTop: 2 },
  list: { borderRadius: METRICS.radiusCard, borderWidth: 1, overflow: 'hidden', ...SHADOWS.card },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 14, paddingVertical: 10 },
  rowIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontFamily: FONTS.bold, fontSize: TYPOGRAPHY.sm },
  rowSub: { fontFamily: FONTS.regular, fontSize: 12, marginTop: 1 },
  locHint: { borderRadius: METRICS.radiusBtn, padding: 12, flexDirection: 'row', alignItems: 'center', gap: 8 },
  locHintText: { fontFamily: FONTS.bold, fontSize: TYPOGRAPHY.xs },
});
