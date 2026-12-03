import React from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Avatar } from '../components/ui/Controls';
import { useAppTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useAccountData } from '../context/AccountDataContext';
import { FONTS, METRICS, TYPOGRAPHY } from '../theme/tokens';
import type { RootStackParamList } from '../types';
import { useCarLayout } from './carLayout';

const APP_VERSION = Constants.expoConfig?.version ?? '3.0.0';

export const CarSettingsScreen: React.FC = () => {
  const { colors, isDark, setThemeMode } = useAppTheme();
  const { user, logout, serverUrl } = useAuth();
  const { defaultVehicle } = useAccountData();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const layout = useCarLayout();

  const confirmLogout = () =>
    Alert.alert('Đăng xuất màn hình ô tô?', 'Bạn sẽ cần quét lại mã QR từ điện thoại để kết nối lại.', [
      { text: 'Ở lại', style: 'cancel' },
      { text: 'Đăng xuất', style: 'destructive', onPress: () => { void logout(); } },
    ]);

  const shortcuts: Array<{
    title: string;
    sub: string;
    icon: React.ComponentProps<typeof Ionicons>['name'];
    tone: string;
    bg: string;
    onPress: () => void;
  }> = [
    {
      title: 'Thông tin cá nhân',
      sub: user?.email || 'Xem & cập nhật hồ sơ',
      icon: 'person',
      tone: colors.blue,
      bg: colors.blueBg,
      onPress: () => navigation.navigate('PersonalInfo'),
    },
    {
      title: 'Quản lý xe',
      sub: defaultVehicle ? `${defaultVehicle.name} · ${defaultVehicle.plate}` : 'Thêm hoặc đổi xe mặc định',
      icon: 'car-sport',
      tone: colors.greenText,
      bg: colors.greenBg,
      onPress: () => navigation.navigate('VehicleManagement'),
    },
    {
      title: 'Liên hệ khẩn cấp',
      sub: 'Người thân nhận vị trí khi SOS',
      icon: 'people',
      tone: colors.sos,
      bg: colors.sosBg,
      onPress: () => navigation.navigate('EmergencyContacts'),
    },
    {
      title: 'Địa điểm đã lưu',
      sub: 'Nhà, cơ quan, nơi hay đến',
      icon: 'bookmark',
      tone: colors.amberText,
      bg: colors.amberBg,
      onPress: () => navigation.navigate('SavedPlaces'),
    },
    {
      title: 'Lịch sử cứu hộ',
      sub: 'Các yêu cầu và hóa đơn trước đây',
      icon: 'time',
      tone: colors.blue,
      bg: colors.blueBg,
      onPress: () => navigation.navigate('ActivityHistory'),
    },
    {
      title: 'Trung tâm trợ giúp',
      sub: 'Hướng dẫn sử dụng & hỗ trợ 24/7',
      icon: 'help-circle',
      tone: colors.textSecondary,
      bg: colors.bgSubtle,
      onPress: () => navigation.navigate('HelpCenter'),
    },
  ];

  return (
    <View style={[styles.root, { gap: layout.colGap }]}>
      {/* Left column: Account, Car Device status, Theme & Logout */}
      <ScrollView style={[styles.leftCol, { flex: layout.leftFlex }]} contentContainerStyle={[styles.colContent, layout.tablet && { gap: 16 }]} showsVerticalScrollIndicator={false}>
        <View style={[styles.profileCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <Avatar name={user?.name} url={user?.avatarUrl} size={56} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={[styles.name, { color: colors.textPrimary }]}>
              {user?.name || 'Tài khoản ResQ'}
            </Text>
            <Text numberOfLines={1} style={[styles.meta, { color: colors.textSecondary }]}>
              {user?.email}
            </Text>
          </View>
        </View>

        <View style={[styles.deviceCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="car-sport" size={20} color={colors.blue} />
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>
                {layout.tablet ? 'Chế độ Ô tô · iPad / Tablet' : 'Chế độ Ô tô · Điện thoại ngang'}
              </Text>
            </View>
            <View style={[styles.badge, { backgroundColor: colors.greenBg }]}>
              <Text style={[styles.badgeText, { color: colors.greenText }]}>Đã liên kết</Text>
            </View>
          </View>
          <Text numberOfLines={1} style={[styles.meta, { color: colors.textSecondary }]}>
            Phiên bản: {APP_VERSION} · Máy chủ: {serverUrl}
          </Text>
        </View>

        <View style={[styles.deviceCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <View style={styles.rowBetween}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Ionicons name={isDark ? 'moon' : 'sunny'} size={20} color={colors.amber} />
              <Text style={[styles.cardTitle, { color: colors.textPrimary }]}>Giao diện tối (Ban đêm)</Text>
            </View>
            <Switch
              value={isDark}
              onValueChange={(v) => setThemeMode(v ? 'dark' : 'light')}
              trackColor={{ false: colors.borderSubtle, true: colors.blue }}
            />
          </View>
        </View>

        <Pressable
          onPress={confirmLogout}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.logoutBtn,
            { backgroundColor: colors.sosBg, borderColor: colors.sos },
            pressed && { opacity: 0.85 },
          ]}
        >
          <Ionicons name="log-out-outline" size={22} color={colors.sos} />
          <Text style={[styles.logoutText, { color: colors.sos }]}>Đăng xuất thiết bị ô tô</Text>
        </Pressable>
      </ScrollView>

      {/* Right column: Account & vehicle shortcuts */}
      <ScrollView style={styles.rightCol} contentContainerStyle={styles.gridContent} showsVerticalScrollIndicator={false}>
        <Text style={[styles.heading, { color: colors.textPrimary }]}>Quản lý & Tiện ích</Text>
        <View style={styles.grid}>
          {shortcuts.map((item) => (
            <Pressable
              key={item.title}
              onPress={item.onPress}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.tile,
                { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                pressed && { opacity: 0.85 },
              ]}
            >
              <View style={[styles.tileIcon, { backgroundColor: item.bg }]}>
                <Ionicons name={item.icon} size={22} color={item.tone} />
              </View>
              <Text numberOfLines={1} style={[styles.tileTitle, { color: colors.textPrimary }]}>{item.title}</Text>
              <Text numberOfLines={2} style={[styles.tileSub, { color: colors.textSecondary }]}>{item.sub}</Text>
            </Pressable>
          ))}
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
  gridContent: {
    gap: 12,
    paddingBottom: 8,
  },
  heading: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xl,
  },
  profileCard: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  name: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.lg,
  },
  meta: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    marginTop: 2,
  },
  deviceCard: {
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  cardTitle: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.base,
  },
  badge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: METRICS.radiusPill,
  },
  badgeText: {
    fontFamily: FONTS.bold,
    fontSize: 11,
  },
  logoutBtn: {
    minHeight: 56,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  logoutText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  tile: {
    width: '48%',
    minHeight: 104,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  tileIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
  },
  tileSub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    lineHeight: 16,
  },
});
