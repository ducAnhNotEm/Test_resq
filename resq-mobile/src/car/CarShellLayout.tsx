import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../context/ThemeContext';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../theme/tokens';
import { useCarLayout } from './carLayout';

export type CarTabKey = 'home' | 'map' | 'qbin' | 'settings';

interface NavItem {
  key: CarTabKey;
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
}

const NAV_ITEMS: NavItem[] = [
  { key: 'home', label: 'Trang chủ', icon: 'home' },
  { key: 'map', label: 'Bản đồ', icon: 'map' },
  { key: 'qbin', label: 'Q-Bin', icon: 'chatbubbles' },
  { key: 'settings', label: 'Cài đặt', icon: 'settings' },
];

interface CarShellLayoutProps {
  activeTab: CarTabKey;
  onSelectTab: (tab: CarTabKey) => void;
  children: React.ReactNode;
}

/**
 * Automotive-grade landscape shell with a left vertical side-rail (>= 56dp touch targets)
 * and safe-area / window-dimension handling.
 */
export const CarShellLayout: React.FC<CarShellLayoutProps> = ({
  activeTab,
  onSelectTab,
  children,
}) => {
  const { colors, openSosModal } = useAppTheme();
  const insets = useSafeAreaInsets();
  const layout = useCarLayout();
  const { compact, tablet, railBaseWidth, navMinHeight, navIconSize, navFontSize, sosMinHeight, contentPaddingH, contentPaddingV } = layout;
  const railWidth = railBaseWidth + Math.max(insets.left, tablet ? 12 : 8);

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSurface }]}>
      <View
        style={[
          styles.rail,
          {
            width: railWidth,
            backgroundColor: colors.bgCard,
            borderRightColor: colors.borderSubtle,
            paddingLeft: Math.max(insets.left, tablet ? 12 : 8),
            paddingRight: tablet ? 12 : 8,
            paddingTop: Math.max(insets.top, tablet ? 14 : 8),
            paddingBottom: Math.max(insets.bottom, tablet ? 14 : 8),
          },
        ]}
      >
        <View style={[styles.brandBadge, compact && { minHeight: 30 }, tablet && { minHeight: 42 }, { backgroundColor: colors.sosBg }]}>
          <Ionicons name="car-sport" size={compact ? 15 : tablet ? 20 : 18} color={colors.sos} />
          <Text style={[styles.brandText, tablet && { fontSize: 13 }, { color: colors.sos }]}>CAR</Text>
        </View>

        <ScrollView
          style={styles.navScroll}
          contentContainerStyle={[styles.navList, { gap: compact ? 4 : tablet ? 10 : 6 }]}
          showsVerticalScrollIndicator={false}
        >
          {NAV_ITEMS.map((item) => {
            const active = item.key === activeTab;
            return (
              <Pressable
                key={item.key}
                onPress={() => onSelectTab(item.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                accessibilityLabel={item.label}
                style={({ pressed }) => [
                  styles.navItem,
                  {
                    minHeight: navMinHeight,
                    paddingVertical: compact ? 3 : tablet ? 8 : 5,
                    backgroundColor: active ? colors.blueBg : 'transparent',
                    borderColor: active ? colors.blue : 'transparent',
                  },
                  pressed && { opacity: 0.8 },
                ]}
              >
                <Ionicons
                  name={item.icon}
                  size={navIconSize}
                  color={active ? colors.blue : colors.textSecondary}
                />
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.85}
                  style={[
                    styles.navLabel,
                    { fontSize: navFontSize, color: active ? colors.blue : colors.textSecondary },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <Pressable
          onPress={openSosModal}
          accessibilityRole="button"
          accessibilityLabel="Mở cứu hộ khẩn cấp SOS"
          style={({ pressed }) => [
            styles.sosBtn,
            { minHeight: sosMinHeight, backgroundColor: colors.sos },
            pressed && { transform: [{ scale: 0.96 }] },
          ]}
        >
          <Ionicons name="warning" size={compact ? 17 : tablet ? 22 : 20} color="#FFFFFF" />
          <Text style={[styles.sosText, tablet && { fontSize: TYPOGRAPHY.sm }]}>SOS</Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.content,
          {
            paddingLeft: contentPaddingH,
            paddingTop: Math.max(insets.top, contentPaddingV),
            paddingBottom: Math.max(insets.bottom, contentPaddingV),
            paddingRight: Math.max(insets.right, contentPaddingH),
          },
        ]}
      >
        {children}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
  },
  rail: {
    paddingRight: 8,
    borderRightWidth: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 6,
  },
  brandBadge: {
    width: '100%',
    minHeight: 34,
    borderRadius: METRICS.radiusSm,
    borderCurve: 'continuous',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  brandText: {
    fontFamily: FONTS.extraBold,
    fontSize: 11,
    letterSpacing: 0.8,
  },
  navScroll: {
    flex: 1,
    width: '100%',
  },
  navList: {
    flexGrow: 1,
    width: '100%',
    justifyContent: 'center',
    gap: 6,
  },
  navItem: {
    width: '100%',
    minHeight: 50,
    borderRadius: METRICS.radiusSm,
    borderCurve: 'continuous',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 4,
    gap: 2,
  },
  navItemCompact: {
    minHeight: 42,
    paddingVertical: 3,
  },
  navLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    textAlign: 'center',
  },
  sosBtn: {
    width: '100%',
    minHeight: 58,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    ...SHADOWS.sos,
  },
  sosText: {
    fontFamily: FONTS.extraBold,
    fontSize: TYPOGRAPHY.xs,
    color: '#FFFFFF',
    letterSpacing: 0.8,
  },
  content: {
    flex: 1,
    paddingLeft: 16,
    minWidth: 0,
  },
});
