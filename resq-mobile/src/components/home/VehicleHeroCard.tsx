// VehicleHeroCard: thẻ Hero thông tin chủ xe, gói dịch vụ & xe mặc định.
// Thiết kế 3 tầng gói (Free / ReSOS / Premium) với bo góc squircle (continuous) và dữ liệu thật từ server.
import React, { memo, useEffect, useRef } from 'react';
import { Animated, Easing, Image, Pressable, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import Svg, { Circle, Path } from 'react-native-svg';

import { FONTS, METRICS, TYPOGRAPHY } from '../../theme/tokens';
import { greeting, type PlanLabel, type PlanTone } from '../../features/home/homeLogic';

const PREMIUM_DRAGON_BG: ImageSourcePropType = require('../../assets/premium-dragon-bg.jpg');
const RESOS_TURTLE_BG: ImageSourcePropType = require('../../assets/resos-turtle-bg.jpg');

function triggerLightHaptic() {
  if (process.env.EXPO_OS === 'ios') {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
  }
}

interface PlanTheme {
  gradient: readonly [string, string, string];
  bgImage?: ImageSourcePropType;
  scrimColors?: readonly [string, string, string];
  border: string;
  borderWidth: number;
  shadow: string;
  svgStroke: string;
  orbFill: string;
  greetingColor: string;
  dividerColor: string;
  pillBg: string;
  pillBorder: string;
  pillIcon: keyof typeof Ionicons.glyphMap;
  pillIconColor: string;
  pillTextColor: string;
  carBoxBg: string;
  carIconColor: string;
  plateBg: string;
  plateBorder: string;
  plateTextColor: string;
  statusDot: string;
  statusPulse: boolean;
  statusText: string;
  statusColor: string;
  chevronColor: string;
}

const PLAN_THEMES: Record<PlanTone, PlanTheme> = {
  free: {
    gradient: ['#1E293B', '#334155', '#475569'],
    border: 'rgba(148, 163, 184, 0.30)',
    borderWidth: 1,
    shadow: '0 8px 20px rgba(15, 23, 42, 0.16)',
    svgStroke: '#CBD5E1',
    orbFill: '#94A3B8',
    greetingColor: '#CBD5E1',
    dividerColor: 'rgba(203, 213, 225, 0.22)',
    pillBg: 'rgba(255, 255, 255, 0.12)',
    pillBorder: 'rgba(203, 213, 225, 0.32)',
    pillIcon: 'sparkles-outline',
    pillIconColor: '#E2E8F0',
    pillTextColor: '#F1F5F9',
    carBoxBg: 'rgba(255, 255, 255, 0.12)',
    carIconColor: '#E2E8F0',
    plateBg: 'rgba(15, 23, 42, 0.52)',
    plateBorder: 'rgba(148, 163, 184, 0.38)',
    plateTextColor: '#F1F5F9',
    statusDot: '#94A3B8',
    statusPulse: false,
    statusText: 'Xe mặc định · Cơ bản',
    statusColor: '#CBD5E1',
    chevronColor: '#CBD5E1',
  },
  resos: {
    gradient: ['#07142E', '#0F2B5B', '#0EA5E9'],
    bgImage: RESOS_TURTLE_BG,
    scrimColors: ['rgba(6, 18, 44, 0.68)', 'rgba(7, 22, 54, 0.32)', 'rgba(7, 22, 54, 0.05)'],
    border: 'rgba(125, 211, 252, 0.62)',
    borderWidth: 1.25,
    shadow: '0 10px 26px rgba(14, 165, 233, 0.30)',
    svgStroke: '#FFFFFF',
    orbFill: '#7DD3FC',
    greetingColor: '#BFDBFE',
    dividerColor: 'rgba(191, 219, 254, 0.25)',
    pillBg: 'rgba(11, 24, 48, 0.68)',
    pillBorder: 'rgba(52, 211, 153, 0.50)',
    pillIcon: 'shield-checkmark',
    pillIconColor: '#34D399',
    pillTextColor: '#6EE7B7',
    carBoxBg: 'rgba(125, 211, 252, 0.18)',
    carIconColor: '#7DD3FC',
    plateBg: 'rgba(7, 18, 40, 0.72)',
    plateBorder: 'rgba(125, 211, 252, 0.50)',
    plateTextColor: '#E0F2FE',
    statusDot: '#34D399',
    statusPulse: true,
    statusText: 'ReSOS · Bảo vệ 24/7',
    statusColor: '#6EE7B7',
    chevronColor: '#BAE6FD',
  },
  premium: {
    gradient: ['#0E0B07', '#21180D', '#3D2A10'],
    bgImage: PREMIUM_DRAGON_BG,
    scrimColors: ['rgba(10, 8, 6, 0.72)', 'rgba(10, 8, 6, 0.34)', 'rgba(10, 8, 6, 0.06)'],
    border: 'rgba(251, 191, 36, 0.65)',
    borderWidth: 1.25,
    shadow: '0 12px 30px rgba(146, 64, 14, 0.36)',
    svgStroke: '#FDE68A',
    orbFill: '#F59E0B',
    greetingColor: '#FDE68A',
    dividerColor: 'rgba(251, 191, 36, 0.26)',
    pillBg: 'rgba(18, 13, 8, 0.72)',
    pillBorder: 'rgba(251, 191, 36, 0.55)',
    pillIcon: 'diamond',
    pillIconColor: '#FBBF24',
    pillTextColor: '#FDE68A',
    carBoxBg: 'rgba(251, 191, 36, 0.16)',
    carIconColor: '#FCD34D',
    plateBg: 'rgba(12, 10, 8, 0.74)',
    plateBorder: 'rgba(251, 191, 36, 0.55)',
    plateTextColor: '#FEF3C7',
    statusDot: '#FBBF24',
    statusPulse: true,
    statusText: 'Premium · Bảo vệ toàn diện',
    statusColor: '#FDE68A',
    chevronColor: '#FDE68A',
  },
};

const PulseDot: React.FC<{ color: string; pulse?: boolean; size?: number }> = ({ color, pulse = true, size = 7 }) => {
  const a = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!pulse) return;
    const loop = Animated.loop(
      Animated.timing(a, { toValue: 1, duration: 1600, easing: Easing.out(Easing.ease), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [a, pulse]);

  return (
    <View style={{ width: size + 10, height: size + 10, alignItems: 'center', justifyContent: 'center' }}>
      {pulse ? (
        <Animated.View
          style={{
            position: 'absolute',
            width: size + 10,
            height: size + 10,
            borderRadius: (size + 10) / 2,
            borderWidth: 2,
            borderColor: color,
            opacity: a.interpolate({ inputRange: [0, 1], outputRange: [0.55, 0] }),
            transform: [{ scale: a.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1.5] }) }],
          }}
        />
      ) : null}
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }} />
    </View>
  );
};

export interface VehicleHeroCardProps {
  ownerName: string;
  plan: PlanLabel;
  vehicleName: string | null;
  plate: string;
  vehicleColor?: string | null;
  loading?: boolean;
  onPressPlan: () => void;
  onPressVehicle: () => void;
}

export const VehicleHeroCard = memo<VehicleHeroCardProps>(({
  ownerName,
  plan,
  vehicleName,
  plate,
  vehicleColor,
  loading,
  onPressPlan,
  onPressVehicle,
}) => {
  const hour = new Date().getHours();
  const theme = PLAN_THEMES[plan.tone];
  const pillDisplay = plan.tone === 'free' ? 'Gói Free · Nâng cấp' : plan.text;

  return (
    // Tách wrapper bóng ngoài khỏi overflow: 'hidden' để không bị cắt boxShadow khi bo góc squircle
    <View style={[styles.shadowWrap, { boxShadow: theme.shadow }]}>
      <View
        style={[
          styles.heroCard,
          {
            backgroundColor: theme.gradient[0],
            borderColor: theme.border,
            borderWidth: theme.borderWidth,
          },
        ]}
      >
        <LinearGradient
          colors={theme.gradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        {theme.bgImage ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image
              source={theme.bgImage}
              resizeMode="cover"
              style={styles.bgImage}
              accessible={false}
            />
            {theme.scrimColors ? (
              <LinearGradient
                colors={theme.scrimColors}
                locations={[0, 0.55, 1]}
                start={{ x: 0, y: 0.5 }}
                end={{ x: 1, y: 0.5 }}
                style={StyleSheet.absoluteFill}
              />
            ) : null}
          </View>
        ) : (
          <Svg
            width="100%"
            height="100%"
            viewBox="0 0 360 170"
            preserveAspectRatio="none"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Path d="M -20 150 C 90 90, 200 175, 380 95" stroke={theme.svgStroke} strokeWidth={30} opacity={0.07} fill="none" />
            <Path d="M -20 160 C 95 100, 205 182, 380 104" stroke={theme.svgStroke} strokeWidth={2} strokeDasharray="9 11" opacity={0.22} fill="none" />
            <Circle cx={318} cy={30} r={40} fill={theme.orbFill} opacity={0.11} />
            <Circle cx={342} cy={58} r={2} fill={theme.svgStroke} opacity={0.5} />
          </Svg>
        )}

        <View style={styles.heroTop}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.heroGreeting, { color: theme.greetingColor }]}>{greeting(hour)},</Text>
            <Text style={styles.heroOwner} numberOfLines={1}>{ownerName || 'Chủ xe ResQ'}</Text>
          </View>

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={plan.tone === 'free' ? 'Gói Free. Xem gói nâng cấp' : `${plan.text}. Mở quản lý gói`}
            hitSlop={8}
            onPress={() => {
              triggerLightHaptic();
              onPressPlan();
            }}
            style={({ pressed }) => [
              styles.planPill,
              { backgroundColor: theme.pillBg, borderColor: theme.pillBorder },
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name={theme.pillIcon} size={14} color={theme.pillIconColor} />
            <Text style={[styles.planText, { color: theme.pillTextColor }]} numberOfLines={1}>
              {pillDisplay}
            </Text>
            <Ionicons name="chevron-forward" size={12} color={theme.pillTextColor} />
          </Pressable>
        </View>

        <View style={[styles.carDivider, { backgroundColor: theme.dividerColor }]} />

        <Pressable
          onPress={() => {
            triggerLightHaptic();
            onPressVehicle();
          }}
          accessibilityRole="button"
          accessibilityLabel={vehicleName ? `${vehicleName}, biển số ${plate}. Quản lý xe` : 'Chưa có xe. Thêm xe'}
          style={({ pressed }) => [styles.carRow, pressed && styles.pressed]}
        >
          <View style={[styles.carIconBox, { backgroundColor: theme.carBoxBg }]}>
            <Ionicons name="car-sport" size={26} color={theme.carIconColor} />
          </View>

          <View style={styles.carInfo}>
            {vehicleName ? (
              <>
                <View style={styles.carTitleRow}>
                  <Text style={styles.carName} numberOfLines={1}>{vehicleName}</Text>
                  {vehicleColor ? (
                    <View style={styles.colorChip}>
                      <Text style={styles.colorChipText} numberOfLines={1}>{vehicleColor}</Text>
                    </View>
                  ) : null}
                </View>
                <View style={styles.plateRow}>
                  <View style={[styles.plateBadge, { backgroundColor: theme.plateBg, borderColor: theme.plateBorder }]}>
                    <Text selectable style={[styles.plateText, { color: theme.plateTextColor }]}>
                      {plate || 'Chưa có biển số'}
                    </Text>
                  </View>
                  <View style={styles.safeRow}>
                    <PulseDot color={theme.statusDot} pulse={theme.statusPulse} size={7} />
                    <Text style={[styles.safeText, { color: theme.statusColor }]} numberOfLines={1}>
                      {theme.statusText}
                    </Text>
                  </View>
                </View>
              </>
            ) : loading ? (
              <Text style={styles.carSub}>Đang tải thông tin xe…</Text>
            ) : (
              <>
                <Text style={styles.carName}>Thêm xe của bạn</Text>
                <Text style={styles.carSub} numberOfLines={1}>Biển số được điền sẵn khi gọi cứu hộ</Text>
              </>
            )}
          </View>

          <Ionicons
            name={vehicleName ? 'chevron-forward' : 'add-circle'}
            size={vehicleName ? 20 : 26}
            color={theme.chevronColor}
          />
        </Pressable>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  shadowWrap: {
    borderRadius: 26,
    borderCurve: 'continuous',
  },
  heroCard: {
    borderRadius: 26,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 20,
    gap: 14,
    overflow: 'hidden',
  },
  bgImage: {
    width: '100%',
    height: '100%',
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  heroGreeting: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  heroOwner: {
    fontFamily: FONTS.extraBold,
    fontSize: TYPOGRAPHY.xl,
    color: '#FFFFFF',
    marginTop: 2,
  },
  planPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    paddingHorizontal: 11,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
    maxWidth: 180,
  },
  planText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xs,
    flexShrink: 1,
  },
  carDivider: {
    height: 1,
  },
  carRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  carIconBox: {
    width: 48,
    height: 48,
    borderRadius: 16,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  carInfo: {
    flex: 1,
    minWidth: 0,
    gap: 6,
  },
  carTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  carName: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  colorChip: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    borderCurve: 'continuous',
  },
  colorChipText: {
    fontFamily: FONTS.medium,
    fontSize: 10,
    color: '#F8FAFC',
  },
  carSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    color: '#E2E8F0',
  },
  plateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  plateBadge: {
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  plateText: {
    fontFamily: FONTS.monoBold,
    fontSize: TYPOGRAPHY.xs,
    fontVariant: ['tabular-nums'],
  },
  safeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  safeText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.xs,
  },
});
