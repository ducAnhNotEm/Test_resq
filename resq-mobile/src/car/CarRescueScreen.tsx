import React from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { LocationGate } from '../components/LocationGate';
import { useAppTheme } from '../context/ThemeContext';
import { ISSUES_DATA } from '../data/mockData';
import { useLocation } from '../features/location/LocationProvider';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../theme/tokens';
import type { RootStackParamList, SupportLocation } from '../types';
import { useCarLayout } from './carLayout';

const HOTLINE = '19006868';

export const CarRescueScreen: React.FC = () => {
  const { colors, openSosModal } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const loc = useLocation('high');
  const layout = useCarLayout();
  const { fix, place } = loc;
  const ready = loc.status === 'ready' && !!fix;

  const accent = (type: 'sos' | 'amber' | 'blue' | 'green') =>
    type === 'sos' ? { bg: colors.sosBg, fg: colors.sos }
      : type === 'amber' ? { bg: colors.amberBg, fg: colors.amber }
      : type === 'blue' ? { bg: colors.blueBg, fg: colors.blue }
      : { bg: colors.greenBg, fg: colors.green };

  const chooseIssue = (issueId: (typeof ISSUES_DATA)[number]['id']) => {
    if (!fix) return;
    const support: SupportLocation = {
      pos: fix.pos,
      accuracyM: fix.accuracyM,
      address: place?.address ?? null,
      source: 'gps',
      capturedAt: fix.ts,
    };
    navigation.navigate('GarageList', {
      issueId,
      initialTab: issueId === 'tow' ? 'tow' : 'repair',
      support,
    });
  };

  const callHotline = () =>
    Linking.openURL(`tel:${HOTLINE}`).catch(() =>
      Alert.alert('Không mở được trình gọi điện', 'Hãy gọi 1900 6868 từ điện thoại.'),
    );

  return (
    <View style={[styles.root, { gap: layout.colGap }]}>
      {/* Left column: GPS status + Emergency SOS + Hotline */}
      <ScrollView
        style={[styles.leftCol, { flex: layout.leftFlex }]}
        contentContainerStyle={[styles.colContent, layout.tablet && { gap: 16 }]}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.heading, { color: colors.textPrimary }]}>Cứu hộ & SOS</Text>

        {ready ? (
          <View style={[styles.locCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
            <Ionicons name="location" size={22} color={colors.blue} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.locLabel, { color: colors.textSecondary }]}>Vị trí hiện tại</Text>
              <Text numberOfLines={2} style={[styles.locMain, { color: colors.textPrimary }]}>
                {place?.address ?? 'Đang tìm địa chỉ…'}
              </Text>
              {fix.accuracyM != null ? (
                <Text style={[styles.locAcc, { color: fix.accuracyM > 100 ? colors.sos : colors.greenText }]}>
                  Sai số ±{Math.round(fix.accuracyM)} m
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={loc.refresh}
              accessibilityRole="button"
              style={[styles.gpsBtn, { backgroundColor: colors.bgSubtle }]}
            >
              <Ionicons name="locate" size={18} color={colors.blue} />
            </Pressable>
          </View>
        ) : loc.status === 'checking' ? (
          <View style={[styles.locCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
            <ActivityIndicator color={colors.blue} />
            <Text style={[styles.locMain, { color: colors.textSecondary }]}>Đang xác định vị trí GPS…</Text>
          </View>
        ) : (
          <LocationGate status={loc.status} onRecheck={loc.request} onOpenSettings={loc.openSettings} />
        )}

        <Pressable
          onPress={openSosModal}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.sosCard,
            { backgroundColor: colors.sos },
            pressed && { transform: [{ scale: 0.985 }] },
          ]}
        >
          <Ionicons name="warning" size={30} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.sosTitle}>Phát tín hiệu SOS 24/7</Text>
            <Text style={styles.sosSub}>Ưu tiên kết nối tổng đài & người thân</Text>
          </View>
          <Ionicons name="arrow-forward" size={22} color="#FFFFFF" />
        </Pressable>

        <Pressable
          onPress={callHotline}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.hotlineCard,
            { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
            pressed && { opacity: 0.85 },
          ]}
        >
          <View style={[styles.hotlineIcon, { backgroundColor: colors.greenBg }]}>
            <Ionicons name="call" size={22} color={colors.greenText} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.hotlineTitle, { color: colors.textPrimary }]}>Gọi tổng đài 1900 6868</Text>
            <Text style={[styles.hotlineSub, { color: colors.textSecondary }]}>Hỗ trợ trực tiếp 24/7</Text>
          </View>
        </Pressable>
      </ScrollView>

      {/* Right column: ReFix issue picker */}
      <ScrollView
        style={styles.rightCol}
        contentContainerStyle={styles.colContent}
        showsVerticalScrollIndicator={false}
      >
        <Text style={[styles.heading, { color: colors.textPrimary }]}>Xe gặp sự cố gì?</Text>
        <View style={[styles.issueGrid, { opacity: ready ? 1 : 0.45 }]}>
          {ISSUES_DATA.map((item) => {
            const a = accent(item.accentType);
            return (
              <Pressable
                key={item.id}
                disabled={!ready}
                onPress={() => chooseIssue(item.id)}
                accessibilityRole="button"
                accessibilityState={{ disabled: !ready }}
                style={({ pressed }) => [
                  styles.issueCard,
                  { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                  pressed && ready && { opacity: 0.85 },
                ]}
              >
                <View style={[styles.issueIcon, { backgroundColor: a.bg }]}>
                  <Ionicons
                    name={item.icon as React.ComponentProps<typeof Ionicons>['name']}
                    size={26}
                    color={a.fg}
                  />
                </View>
                <Text style={[styles.issueTitle, { color: colors.textPrimary }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.issueDesc, { color: colors.textSecondary }]} numberOfLines={2}>
                  {item.desc}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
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
    flex: 0.9,
    minWidth: 0,
  },
  rightCol: {
    flex: 1.1,
    minWidth: 0,
  },
  colContent: {
    gap: 12,
    paddingBottom: 8,
  },
  heading: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xl,
  },
  locCard: {
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  locLabel: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.xs,
  },
  locMain: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  locAcc: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.xs,
    marginTop: 2,
  },
  gpsBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosCard: {
    minHeight: 72,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    ...SHADOWS.sos,
  },
  sosTitle: {
    fontFamily: FONTS.extraBold,
    fontSize: TYPOGRAPHY.lg,
    color: '#FFFFFF',
  },
  sosSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    color: 'rgba(255,255,255,0.88)',
    marginTop: 2,
  },
  hotlineCard: {
    minHeight: 62,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  hotlineIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hotlineTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  hotlineSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  issueGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  issueCard: {
    width: '48%',
    minHeight: 118,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  issueIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  issueTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  issueDesc: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    lineHeight: 17,
  },
});
