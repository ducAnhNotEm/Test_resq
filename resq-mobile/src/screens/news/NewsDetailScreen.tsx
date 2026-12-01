// NewsDetailScreen.tsx: Đọc bài báo gốc qua WebView trong app kèm nút mở bằng trình duyệt ngoài.
import React, { useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { WebView } from 'react-native-webview';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, TYPOGRAPHY } from '../../theme/tokens';
import type { RootStackParamList } from '../../types';

export const NewsDetailScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RootStackParamList, 'NewsDetail'>>();
  const { url, sourceName } = route.params;
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);

  const openExternal = () => {
    Linking.openURL(url).catch(() => {});
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSurface }]}>
      <ScreenHeader
        title={sourceName || 'Chi tiết tin tức'}
        brandLogo={false}
        onBack={() => navigation.goBack()}
        right={
          <Pressable
            onPress={openExternal}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Mở bằng trình duyệt"
            style={styles.extBtn}
          >
            <Ionicons name="open-outline" size={20} color={colors.textPrimary} />
          </Pressable>
        }
      />

      {loadFailed ? (
        <View style={styles.errorBox}>
          <Ionicons name="globe-outline" size={38} color={colors.textSecondary} />
          <Text style={[styles.errorTitle, { color: colors.textPrimary }]}>
            Không tải được trang bài viết
          </Text>
          <Text style={[styles.errorSub, { color: colors.textSecondary }]}>
            Bạn có thể mở bài viết trực tiếp bằng trình duyệt trên điện thoại.
          </Text>
          <Pressable
            onPress={openExternal}
            style={[styles.openBtn, { backgroundColor: colors.blue }]}
          >
            <Text style={styles.openBtnText}>Mở bằng trình duyệt</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.webWrap}>
          <WebView
            source={{ uri: url }}
            onLoadStart={() => setLoading(true)}
            onLoadEnd={() => setLoading(false)}
            onError={() => {
              setLoading(false);
              setLoadFailed(true);
            }}
            startInLoadingState={false}
          />
          {loading ? (
            <View style={[styles.loadingOverlay, { backgroundColor: colors.bgSurface }]}>
              <ActivityIndicator size="large" color={colors.blue} />
              <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
                Đang tải bài viết từ {sourceName}…
              </Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  extBtn: { padding: 6 },
  webWrap: { flex: 1 },
  loadingOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
  },
  errorBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    gap: 10,
  },
  errorTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
  },
  errorSub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    textAlign: 'center',
  },
  openBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
  },
  openBtnText: {
    fontFamily: FONTS.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
});
