import React, { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { VehicleHeroCard } from '../components/home/VehicleHeroCard';
import { WeatherCard } from '../components/weather/WeatherCard';
import { useAppTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useAccountData } from '../context/AccountDataContext';
import { useLocation } from '../features/location/LocationProvider';
import { formatPrice, planLabel, updatedLabel } from '../features/home/homeLogic';
import { GoongMapView } from '../features/route/map/GoongMapView';
import {
  homeApi,
  ORDER_STATUS_LABEL,
  ordersApi,
  sosApi,
  type HomeContent,
  type HomeOverview,
  type Order,
  type PlaceCategory,
  type SosAlert,
} from '../services/api';
import { formatFuelPrice, fuelApi, type FuelPricesData } from '../services/fuelApi';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../theme/tokens';
import type { RootStackParamList } from '../types';
import { useCarLayout } from './carLayout';
import type { CarTabKey } from './CarShellLayout';

interface CarHomeScreenProps {
  onNavigateTab: (tab: CarTabKey, mapCategory?: PlaceCategory) => void;
}

export const CarHomeScreen: React.FC<CarHomeScreenProps> = ({ onNavigateTab }) => {
  const { colors, openSosModal } = useAppTheme();
  const { user, mapKey } = useAuth();
  const { defaultVehicle, vehiclesStatus } = useAccountData();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const loc = useLocation();
  const layout = useCarLayout();

  const [order, setOrder] = useState<Order | null>(null);
  const [sos, setSos] = useState<SosAlert | null>(null);
  const [overview, setOverview] = useState<HomeOverview | null>(null);
  const [content, setContent] = useState<HomeContent | null>(null);
  const [fuelData, setFuelData] = useState<FuelPricesData | null>(null);
  const [infoCollapsed, setInfoCollapsed] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      Promise.allSettled([
        ordersApi.active().then((o) => { if (!cancelled) setOrder(o); }).catch(() => { if (!cancelled) setOrder(null); }),
        sosApi.active().then((a) => { if (!cancelled) setSos(a); }).catch(() => {}),
        homeApi.overview().then((ov) => { if (!cancelled) setOverview(ov); }).catch(() => {}),
        homeApi.content().then((c) => { if (!cancelled) setContent(c); }).catch(() => {}),
        fuelApi.getPrices().then((f) => { if (!cancelled) setFuelData(f); }).catch(() => {}),
      ]);
      return () => { cancelled = true; };
    }, []),
  );

  const gas = content?.gas ?? null;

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
  const activeVehicle = vehiclesStatus === 'ready' ? defaultVehicle : (defaultVehicle ?? overview?.defaultVehicle ?? null);
  const plate = activeVehicle?.plate ?? user?.vehiclePlate ?? '';
  const carName = activeVehicle?.name ?? (plate ? 'Xe của bạn' : null);
  const vehiclesLoading = !activeVehicle && (vehiclesStatus === 'idle' || vehiclesStatus === 'loading');

  return (
    <View style={[styles.root, { gap: layout.colGap }]}>
      {/* Left column: Vehicle status/hero, active alerts, SOS trigger, quick actions & fuel prices */}
      {!infoCollapsed ? (
        <ScrollView
          style={[styles.leftCol, { flex: layout.leftFlex }]}
          contentContainerStyle={[styles.colContent, layout.tablet && { gap: 16 }]}
          showsVerticalScrollIndicator={false}
        >
        <VehicleHeroCard
          ownerName={ownerName}
          plan={plan}
          vehicleName={carName}
          plate={plate}
          vehicleColor={activeVehicle?.color}
          loading={vehiclesLoading}
          onPressPlan={() => onNavigateTab('settings')}
          onPressVehicle={() => navigation.navigate('VehicleManagement', carName ? undefined : { openAdd: true })}
        />

        {sos ? (
          <Pressable
            onPress={() => navigation.navigate('SosAlert', { sosId: sos.id })}
            accessibilityRole="button"
            style={[styles.alertCard, { backgroundColor: colors.sos, borderColor: colors.sos }]}
          >
            <Ionicons name="warning" size={24} color="#FFFFFF" />
            <View style={{ flex: 1 }}>
              <Text style={styles.alertKicker}>SOS ĐANG MỞ · {sos.id}</Text>
              <Text style={styles.alertTitle}>
                {sos.status === 'acknowledged' ? 'Tổng đài đã tiếp nhận' : 'Chờ tổng đài tiếp nhận'}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#FFFFFF" />
          </Pressable>
        ) : null}

        {order ? (
          <Pressable
            onPress={() => navigation.navigate('OrderTracking', { orderId: order.id })}
            accessibilityRole="button"
            style={[styles.alertCard, { backgroundColor: colors.greenBg, borderColor: colors.green }]}
          >
            <Ionicons name="navigate" size={22} color={colors.green} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.alertKicker, { color: colors.greenText }]}>ĐƠN ĐANG XỬ LÝ · {order.id}</Text>
              <Text style={[styles.alertTitle, { color: colors.textPrimary }]}>{ORDER_STATUS_LABEL[order.status]}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.greenText} />
          </Pressable>
        ) : null}

        {/* Prominent SOS trigger */}
        <Pressable
          onPress={openSosModal}
          accessibilityRole="button"
          accessibilityLabel="Kích hoạt SOS khẩn cấp"
          style={({ pressed }) => [
            styles.sosHeroBtn,
            { backgroundColor: colors.sos },
            pressed && { transform: [{ scale: 0.985 }] },
          ]}
        >
          <View style={styles.sosIconBox}>
            <Ionicons name="warning" size={28} color="#FFFFFF" />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.sosHeroTitle}>SOS Khẩn cấp</Text>
            <Text style={styles.sosHeroSub}>Chạm để mở giữ 3 giây gửi vị trí GPS</Text>
          </View>
          <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />
        </Pressable>

        {/* Quick actions */}
        <View style={styles.actionsGrid}>
          <Pressable
            onPress={() => onNavigateTab('map', 'fuel')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionTile,
              { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.amberBg }]}>
              <Ionicons name="flame" size={22} color={colors.amber} />
            </View>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              Trạm xăng gần nhất
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onNavigateTab('map', 'garage')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionTile,
              { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.blueBg }]}>
              <Ionicons name="car" size={22} color={colors.blue} />
            </View>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              Garage gần nhất
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onNavigateTab('qbin')}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.actionTile,
              { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.85 },
            ]}
          >
            <View style={[styles.actionIcon, { backgroundColor: colors.greenBg }]}>
              <Ionicons name="chatbubbles" size={22} color={colors.greenText} />
            </View>
            <Text style={[styles.actionTitle, { color: colors.textPrimary }]} numberOfLines={1}>
              Trợ lý Q-Bin
            </Text>
          </Pressable>
        </View>

        {/* Thời tiết */}
        <WeatherCard />

        {/* Giá xăng dầu hôm nay */}
        {fuelData?.items?.length || (gas && gas.items.length > 0) ? (
          <Pressable
            onPress={() => navigation.navigate('FuelPrices')}
            accessibilityRole="button"
            accessibilityLabel="Xem chi tiết giá xăng dầu hôm nay"
            style={({ pressed }) => [
              styles.fuelCard,
              { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.9 },
            ]}
          >
            <View style={styles.fuelHeader}>
              <View style={styles.fuelHeaderLeft}>
                <View style={styles.fuelHeaderIcon}>
                  <Ionicons name="flame" size={18} color="#FF5722" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.fuelTitle, { color: colors.textPrimary }]}>Giá xăng dầu</Text>
                  <Text style={[styles.fuelSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {fuelData ? `Vùng 1 · ${fuelData.meta.priceDateDisplay || fuelData.meta.lastUpdated}` : updatedLabel(gas?.updatedAt ?? 0, Date.now())}
                  </Text>
                </View>
              </View>
              <View style={[styles.fuelDetailPill, { backgroundColor: colors.blueBg }]}>
                <Text style={[styles.fuelDetailText, { color: colors.blue }]}>Chi tiết</Text>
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
        </ScrollView>
      ) : null}

      {/* Right column: Live map preview + Weather (or full-screen map when collapsed) */}
      <View
        style={[
          styles.rightCol,
          { flex: infoCollapsed ? 1 : layout.rightFlex, gap: layout.tablet ? 16 : 12 },
        ]}
      >
        <View
          style={[
            styles.mapCard,
            {
              flex: 1,
              minHeight: infoCollapsed ? undefined : layout.mapMinHeight,
              backgroundColor: colors.bgCard,
              borderColor: colors.borderSubtle,
            },
          ]}
        >
          {mapKey ? (
            <GoongMapView
              mapKey={mapKey}
              mode="follow"
              me={loc.fix ? { pos: loc.fix.pos, accuracyM: loc.fix.accuracyM } : null}
              style={styles.mapView}
            />
          ) : (
            <View style={[styles.mapFallback, { backgroundColor: colors.mapBg }]}>
              <Ionicons name="map-outline" size={34} color={colors.textSecondary} />
              <Text style={[styles.mapFallbackText, { color: colors.textSecondary }]}>
                {loc.place?.address ?? 'Đang tải bản đồ trực tiếp…'}
              </Text>
            </View>
          )}

          <Pressable
            onPress={() => setInfoCollapsed((v) => !v)}
            accessibilityRole="button"
            accessibilityLabel={infoCollapsed ? 'Hiện thông tin trang chủ' : 'Thu gọn thông tin để mở rộng bản đồ'}
            style={({ pressed }) => [
              styles.mapCollapseBtn,
              { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
              pressed && { opacity: 0.85 },
            ]}
          >
            <Ionicons
              name={infoCollapsed ? 'chevron-forward' : 'chevron-back'}
              size={16}
              color={colors.textPrimary}
            />
            <Text style={[styles.mapExpandText, { color: colors.textPrimary }]}>
              {infoCollapsed ? 'Hiện thông tin' : 'Thu gọn'}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onNavigateTab('map')}
            accessibilityRole="button"
            style={[styles.mapExpandBtn, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}
          >
            <Ionicons name="expand" size={16} color={colors.blue} />
            <Text style={[styles.mapExpandText, { color: colors.blue }]}>Mở bản đồ</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    gap: 16,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
  },
  rightCol: {
    flex: 1,
    minWidth: 0,
    gap: 12,
  },
  colContent: {
    gap: 12,
    paddingBottom: 8,
  },
  alertCard: {
    minHeight: 60,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  alertKicker: {
    fontFamily: FONTS.bold,
    fontSize: 11,
    color: '#FFE4E6',
    letterSpacing: 0.4,
  },
  alertTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
    color: '#FFFFFF',
  },
  sosHeroBtn: {
    minHeight: 68,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    ...SHADOWS.sos,
  },
  sosIconBox: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosHeroTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: TYPOGRAPHY.lg,
    color: '#FFFFFF',
  },
  sosHeroSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 2,
  },
  actionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionTile: {
    flex: 1,
    minWidth: 130,
    minHeight: 64,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actionTitle: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  mapCard: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    position: 'relative',
  },
  fuelCard: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  fuelHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  fuelHeaderLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  fuelHeaderIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    backgroundColor: 'rgba(255, 107, 53, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  fuelTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  fuelSub: {
    fontFamily: FONTS.regular,
    fontSize: 11,
    marginTop: 1,
  },
  fuelDetailPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  fuelDetailText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  fuelGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fuelMiniCard: {
    width: '48.5%',
    borderRadius: 12,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    gap: 5,
  },
  fuelMiniTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  fuelTagBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    borderCurve: 'continuous',
  },
  fuelTagText: {
    fontFamily: FONTS.extraBold,
    fontSize: 10,
  },
  fuelMiniName: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: 11,
  },
  fuelMiniPrice: {
    fontFamily: FONTS.monoBold,
    fontSize: 14,
    fontVariant: ['tabular-nums'],
  },
  gasRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 38,
  },
  gasLabel: {
    flex: 1,
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  gasPrice: {
    fontFamily: FONTS.monoBold,
    fontSize: TYPOGRAPHY.sm,
    fontVariant: ['tabular-nums'],
  },
  mapView: {
    flex: 1,
  },
  mapFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    padding: 16,
  },
  mapFallbackText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
    textAlign: 'center',
  },
  mapCollapseBtn: {
    position: 'absolute',
    left: 12,
    top: 12,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    ...SHADOWS.card,
  },
  mapExpandBtn: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    minHeight: 40,
    paddingHorizontal: 12,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    ...SHADOWS.card,
  },
  mapExpandText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xs,
  },
});
