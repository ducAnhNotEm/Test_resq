// WeatherCard.tsx: Thẻ thời tiết gọn nhẹ (150-180dp) trên HomeScreen, dùng GPS thực và Open-Meteo API.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../../theme/tokens';
import { useLocation } from '../../features/location/LocationProvider';
import { mapWeatherCode, type WeatherData } from '../../features/weather/weatherLogic';
import { weatherService } from '../../services/weatherService';

export const WeatherCard: React.FC = () => {
  const { colors } = useAppTheme();
  const loc = useLocation();

  const lng = loc.fix?.pos[0] ?? null;
  const lat = loc.fix?.pos[1] ?? null;

  const [data, setData] = useState<WeatherData | null>(() =>
    lat != null && lng != null ? weatherService.getCached(lat, lng) : null,
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Animation trôi nhẹ cho icon thời tiết (chạy trên native driver)
  const floatAnim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: -3,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 3,
          duration: 1800,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [floatAnim]);

  const loadWeather = useCallback(
    async (forceRefresh = false) => {
      if (lat == null || lng == null) return;
      if (!forceRefresh) {
        const cached = weatherService.getCached(lat, lng);
        if (cached) {
          setData(cached);
          setError(null);
          return;
        }
      }
      setLoading(true);
      setError(null);
      try {
        const res = await weatherService.getCurrentWeather(lat, lng, forceRefresh);
        setData(res);
      } catch (err) {
        setError((err as Error)?.message || 'Không tải được thời tiết');
      } finally {
        setLoading(false);
      }
    },
    [lat, lng],
  );

  useEffect(() => {
    if (lat != null && lng != null) {
      void loadWeather(false);
    }
  }, [lat, lng, loadWeather]);

  // Trạng thái 1: Chưa có tọa độ GPS (chưa cấp quyền hoặc tắt dịch vụ vị trí)
  if (lat == null || lng == null) {
    const isChecking = loc.status === 'checking';
    if (isChecking) {
      return (
        <View style={[styles.card, styles.skeletonWrap, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <View style={styles.topRow}>
            <View style={{ gap: 8, flex: 1 }}>
              <View style={[styles.skelLine, { width: 120, height: 13, backgroundColor: colors.bgSubtle }]} />
              <View style={[styles.skelLine, { width: 84, height: 34, backgroundColor: colors.bgSubtle }]} />
              <View style={[styles.skelLine, { width: 140, height: 13, backgroundColor: colors.bgSubtle }]} />
            </View>
            <View style={[styles.skelCircle, { backgroundColor: colors.bgSubtle }]} />
          </View>
          <View style={[styles.bottomRow, { borderTopColor: colors.borderSubtle }]}>
            <View style={[styles.skelLine, { width: '100%', height: 14, backgroundColor: colors.bgSubtle }]} />
          </View>
        </View>
      );
    }

    const blocked = loc.status === 'blocked' || loc.status === 'services-off';
    return (
      <View style={[styles.card, styles.compactState, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
        <View style={[styles.stateIconBox, { backgroundColor: colors.blueBg }]}>
          <Ionicons name="partly-sunny-outline" size={26} color={colors.blue} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>Thời tiết tại vị trí của bạn</Text>
          <Text style={[styles.stateSub, { color: colors.textSecondary }]} numberOfLines={2}>
            {blocked
              ? 'Vị trí đang bị tắt — mở cài đặt để xem thời tiết theo GPS.'
              : 'Bật định vị để cập nhật nhiệt độ, độ ẩm và khả năng mưa.'}
          </Text>
        </View>
        <Pressable
          onPress={blocked ? loc.openSettings : loc.request}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionPill, { backgroundColor: colors.blueBg }, pressed && { opacity: 0.8 }]}
        >
          <Text style={[styles.actionPillText, { color: colors.blue }]}>
            {blocked ? 'Cài đặt' : 'Bật GPS'}
          </Text>
        </Pressable>
      </View>
    );
  }

  // Trạng thái 2: Đang tải lần đầu (chưa có dữ liệu)
  if (loading && !data) {
    return (
      <View style={[styles.card, styles.skeletonWrap, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
        <View style={styles.topRow}>
          <View style={{ gap: 8, flex: 1 }}>
            <View style={[styles.skelLine, { width: 120, height: 13, backgroundColor: colors.bgSubtle }]} />
            <View style={[styles.skelLine, { width: 84, height: 34, backgroundColor: colors.bgSubtle }]} />
            <View style={[styles.skelLine, { width: 140, height: 13, backgroundColor: colors.bgSubtle }]} />
          </View>
          <View style={[styles.skelCircle, { backgroundColor: colors.bgSubtle }]} />
        </View>
        <View style={[styles.bottomRow, { borderTopColor: colors.borderSubtle }]}>
          <View style={[styles.skelLine, { width: '100%', height: 14, backgroundColor: colors.bgSubtle }]} />
        </View>
      </View>
    );
  }

  // Trạng thái 3: Lỗi API khi chưa có dữ liệu cũ
  if (error && !data) {
    return (
      <View style={[styles.card, styles.compactState, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
        <View style={[styles.stateIconBox, { backgroundColor: colors.amberBg }]}>
          <Ionicons name="cloud-offline-outline" size={24} color={colors.amberText} />
        </View>
        <View style={{ flex: 1, gap: 3 }}>
          <Text style={[styles.stateTitle, { color: colors.textPrimary }]}>Không tải được thời tiết</Text>
          <Text style={[styles.stateSub, { color: colors.textSecondary }]} numberOfLines={2}>
            {error}
          </Text>
        </View>
        <Pressable
          onPress={() => void loadWeather(true)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.actionPill, { backgroundColor: colors.blueBg }, pressed && { opacity: 0.8 }]}
        >
          <Text style={[styles.actionPillText, { color: colors.blue }]}>Thử lại</Text>
        </Pressable>
      </View>
    );
  }

  if (!data) return null;

  const visual = mapWeatherCode(data.weatherCode, data.isDay);
  const placeName = loc.place?.shortLabel || `${lat.toFixed(2)}, ${lng.toFixed(2)}`;

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
      ]}
    >
      {/* Phần trên: Trái (Địa điểm + Nhiệt độ + Mô tả), Phải (Icon thời tiết) */}
      <View style={styles.topRow}>
        <View style={styles.leftCol}>
          <View style={styles.locationRow}>
            <Ionicons name="location-sharp" size={13} color={colors.blue} />
            <Text style={[styles.locationText, { color: colors.textSecondary }]} numberOfLines={1}>
              {placeName}
            </Text>
          </View>

          <View style={styles.tempRow}>
            <Text style={[styles.tempValue, { color: colors.textPrimary }]}>
              {data.temperature}°
            </Text>
            <Text style={[styles.tempUnit, { color: colors.textSecondary }]}>C</Text>
          </View>

          <Text style={[styles.descText, { color: colors.textPrimary }]} numberOfLines={1}>
            {visual.label} · Cảm nhận {data.apparentTemperature}°
          </Text>
        </View>

        <View style={styles.rightCol}>
          <View style={[styles.iconHalo, { backgroundColor: colors.bgSubtle }]}>
            <Animated.View style={{ transform: [{ translateY: floatAnim }] }}>
              <Ionicons name={visual.icon} size={46} color={visual.tint} />
            </Animated.View>
          </View>
        </View>
      </View>

      {/* Phần dưới: 1 hàng nhỏ gọn Độ ẩm · Khả năng mưa · Tốc độ gió */}
      <View style={[styles.bottomRow, { borderTopColor: colors.borderSubtle }]}>
        <View style={styles.metricItem}>
          <Ionicons name="water-outline" size={14} color={colors.blue} />
          <Text style={[styles.metricText, { color: colors.textSecondary }]} numberOfLines={1}>
            Độ ẩm <Text style={[styles.metricStrong, { color: colors.textPrimary }]}>{data.humidity}%</Text>
          </Text>
        </View>

        <View style={styles.metricItem}>
          <Ionicons name="umbrella-outline" size={14} color={colors.blue} />
          <Text style={[styles.metricText, { color: colors.textSecondary }]} numberOfLines={1}>
            Mưa <Text style={[styles.metricStrong, { color: colors.textPrimary }]}>{data.precipitationProbability}%</Text>
          </Text>
        </View>

        <View style={styles.metricItem}>
          <Ionicons name="speedometer-outline" size={14} color={colors.blue} />
          <Text style={[styles.metricText, { color: colors.textSecondary }]} numberOfLines={1}>
            Gió <Text style={[styles.metricStrong, { color: colors.textPrimary }]}>{data.windSpeed} km/h</Text>
          </Text>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 150,
    justifyContent: 'space-between',
    ...SHADOWS.card,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  leftCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  locationText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    flexShrink: 1,
  },
  tempRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginTop: 2,
  },
  tempValue: {
    fontFamily: FONTS.extraBold,
    fontSize: 34,
    lineHeight: 38,
    letterSpacing: -0.5,
  },
  tempUnit: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    marginTop: 4,
    marginLeft: 2,
  },
  descText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
    marginTop: 2,
  },
  rightCol: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconHalo: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 10,
    marginTop: 10,
    gap: 8,
  },
  metricItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
  },
  metricText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
  },
  metricStrong: {
    fontFamily: FONTS.bold,
  },
  skeletonWrap: {
    gap: 12,
  },
  skelLine: {
    borderRadius: 6,
  },
  skelCircle: {
    width: 68,
    height: 68,
    borderRadius: 34,
  },
  compactState: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 88,
  },
  stateIconBox: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stateTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
  },
  stateSub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  actionPill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  actionPillText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
});
