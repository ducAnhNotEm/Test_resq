// NewsScreen.tsx: Màn hình "Xem tất cả" tin tức ô tô với phân trang infinite scroll, pull-to-refresh và lọc category.
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RouteProp, useNavigation, useRoute } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import * as Haptics from 'expo-haptics';
import { ScreenHeader } from '../../components/ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../../theme/tokens';
import type { RootStackParamList } from '../../types';
import type { NewsArticle } from '../../features/news/newsTypes';
import { formatNewsTime, newsCategoryLabel } from '../../features/news/newsLogic';
import { newsService } from '../../services/newsService';

const PAGE_LIMIT = 12;

const CATEGORIES: Array<{ id: 'all' | 'automotive' | 'popular' | 'entertainment'; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'automotive', label: 'Ô tô' },
  { id: 'popular', label: 'Xem nhiều' },
  { id: 'entertainment', label: 'Giải trí' },
];

const HEADER_TITLES: Record<string, string> = {
  all: 'Tin tức tổng hợp',
  automotive: 'Tin tức ô tô',
  popular: 'Tin xem nhiều',
  entertainment: 'Giải trí',
};

const NewsRowCard: React.FC<{
  article: NewsArticle;
  onPress: (article: NewsArticle) => void;
}> = ({ article, onPress }) => {
  const { colors } = useAppTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const timeText = formatNewsTime(article.publishedAt);
  const catText = newsCategoryLabel(article.category);

  return (
    <Pressable
      onPress={() => {
        Haptics.selectionAsync().catch(() => {});
        onPress(article);
      }}
      accessibilityRole="button"
      accessibilityLabel={`${article.title}. ${article.sourceName}`}
      style={({ pressed }) => [
        styles.rowCard,
        { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
        pressed && { opacity: 0.92, transform: [{ scale: 0.99 }] },
      ]}
    >
      <View style={[styles.thumbBox, { backgroundColor: colors.bgSubtle }]}>
        {article.imageUrl && !imgFailed ? (
          <Image
            source={{ uri: article.imageUrl }}
            style={styles.thumbImg}
            resizeMode="cover"
            onError={() => setImgFailed(true)}
          />
        ) : (
          <Ionicons name="car-sport" size={26} color={colors.textSecondary} />
        )}
      </View>

      <View style={styles.rowBody}>
        <View style={styles.rowTopMeta}>
          <View style={[styles.catChip, { backgroundColor: colors.blueBg }]}>
            <Text style={[styles.catChipText, { color: colors.blue }]}>{catText}</Text>
          </View>
          {timeText ? (
            <Text style={[styles.rowTime, { color: colors.textSecondary }]} numberOfLines={1}>
              {timeText}
            </Text>
          ) : null}
        </View>

        <Text style={[styles.rowTitle, { color: colors.textPrimary }]} numberOfLines={2}>
          {article.title}
        </Text>

        {article.summary ? (
          <Text style={[styles.rowSummary, { color: colors.textSecondary }]} numberOfLines={2}>
            {article.summary}
          </Text>
        ) : null}

        <View style={styles.rowFooter}>
          <Text style={[styles.rowSource, { color: colors.textSecondary }]} numberOfLines={1}>
            {article.sourceName}
          </Text>
          <Ionicons name="open-outline" size={13} color={colors.textSecondary} />
        </View>
      </View>
    </Pressable>
  );
};

export const NewsScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<RouteProp<RootStackParamList, 'News'>>();
  const initialCategory = route.params?.category ?? 'all';
  const [category, setCategory] = useState<string>(initialCategory);
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadPage = useCallback(
    async (targetPage: number, mode: 'initial' | 'refresh' | 'more') => {
      if (mode === 'initial') setLoading(true);
      if (mode === 'refresh') setRefreshing(true);
      if (mode === 'more') setLoadingMore(true);
      if (mode !== 'more') setError(null);

      try {
        const res = await newsService.getNews({
          page: targetPage,
          limit: PAGE_LIMIT,
          category,
          sort: 'newest',
        });
        setPage(res.pagination.page);
        setTotalPages(res.pagination.totalPages);
        setArticles(prev => {
          if (targetPage === 1) return res.data;
          const seen = new Set(prev.map(a => a.id));
          const merged = [...prev];
          for (const item of res.data) {
            if (!seen.has(item.id)) merged.push(item);
          }
          return merged;
        });
      } catch (err) {
        setError((err as Error)?.message || 'Không thể tải danh sách tin tức');
      } finally {
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      }
    },
    [category],
  );

  useEffect(() => {
    void loadPage(1, 'initial');
  }, [loadPage]);

  const handleLoadMore = () => {
    if (loading || refreshing || loadingMore) return;
    if (page >= totalPages) return;
    void loadPage(page + 1, 'more');
  };

  const openArticle = (article: NewsArticle) => {
    navigation.navigate('NewsDetail', {
      url: article.link,
      title: article.title,
      sourceName: article.sourceName,
    });
  };

  const headerTitle = HEADER_TITLES[category] ?? route.params?.title ?? 'Tin tức';

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSurface }]}>
      <ScreenHeader title={headerTitle} brandLogo={false} onBack={() => navigation.goBack()} />

      {/* Bộ lọc danh mục */}
      <View style={styles.filterBar}>
        {CATEGORIES.map(c => {
          const active = c.id === category;
          return (
            <Pressable
              key={c.id}
              onPress={() => setCategory(c.id)}
              accessibilityRole="button"
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? colors.blue : colors.bgCard,
                  borderColor: active ? colors.blue : colors.borderSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  { color: active ? '#FFFFFF' : colors.textPrimary },
                ]}
              >
                {c.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {loading && articles.length === 0 ? (
        <View style={styles.skeletonList}>
          {[0, 1, 2, 3].map(idx => (
            <View
              key={idx}
              style={[styles.skeletonRow, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}
            >
              <View style={[styles.skeletonThumb, { backgroundColor: colors.bgSubtle }]} />
              <View style={styles.skeletonLines}>
                <View style={[styles.skeletonLineShort, { backgroundColor: colors.bgSubtle }]} />
                <View style={[styles.skeletonLineLong, { backgroundColor: colors.bgSubtle }]} />
                <View style={[styles.skeletonLineMid, { backgroundColor: colors.bgSubtle }]} />
              </View>
            </View>
          ))}
        </View>
      ) : (
        <FlatList
          data={articles}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          ItemSeparatorComponent={() => <View style={{ height: 12 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void loadPage(1, 'refresh')}
              tintColor={colors.blue}
            />
          }
          onEndReached={handleLoadMore}
          onEndReachedThreshold={0.35}
          ListEmptyComponent={
            <View style={[styles.emptyBox, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
              <Ionicons
                name={error ? 'cloud-offline-outline' : 'newspaper-outline'}
                size={34}
                color={colors.textSecondary}
              />
              <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                {error ? 'Không tải được tin tức' : 'Chưa có bài viết nào'}
              </Text>
              <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
                {error || 'Vui lòng kéo xuống để thử làm mới sau ít phút.'}
              </Text>
              <Pressable
                onPress={() => void loadPage(1, 'initial')}
                style={[styles.retryBtn, { backgroundColor: colors.blueBg }]}
              >
                <Ionicons name="refresh" size={16} color={colors.blue} />
                <Text style={[styles.retryText, { color: colors.blue }]}>Thử tải lại</Text>
              </Pressable>
            </View>
          }
          ListFooterComponent={
            loadingMore ? (
              <View style={styles.footerLoader}>
                <ActivityIndicator size="small" color={colors.blue} />
                <Text style={[styles.footerText, { color: colors.textSecondary }]}>Đang tải thêm…</Text>
              </View>
            ) : undefined
          }
          renderItem={({ item }) => <NewsRowCard article={item} onPress={openArticle} />}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  filterBar: {
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 18,
    paddingTop: 4,
    paddingBottom: 10,
  },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: {
    fontFamily: FONTS.semiBold,
    fontSize: 13,
  },
  listContent: {
    paddingHorizontal: 18,
    paddingBottom: 32,
    flexGrow: 1,
  },
  rowCard: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    ...SHADOWS.card,
  },
  thumbBox: {
    width: 106,
    height: 92,
    borderRadius: 12,
    borderCurve: 'continuous',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbImg: {
    width: '100%',
    height: '100%',
  },
  rowBody: {
    flex: 1,
    justifyContent: 'space-between',
    gap: 4,
  },
  rowTopMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  catChip: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 999,
  },
  catChipText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
  },
  rowTime: {
    fontFamily: FONTS.regular,
    fontSize: 11,
  },
  rowTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    lineHeight: 20,
  },
  rowSummary: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    lineHeight: 16,
  },
  rowFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  rowSource: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
  },
  skeletonList: {
    paddingHorizontal: 18,
    gap: 12,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: 12,
    padding: 12,
    borderRadius: METRICS.radiusCard,
    borderWidth: 1,
  },
  skeletonThumb: {
    width: 106,
    height: 92,
    borderRadius: 12,
  },
  skeletonLines: {
    flex: 1,
    gap: 8,
    justifyContent: 'center',
  },
  skeletonLineShort: {
    width: '35%',
    height: 12,
    borderRadius: 6,
  },
  skeletonLineLong: {
    width: '92%',
    height: 15,
    borderRadius: 6,
  },
  skeletonLineMid: {
    width: '72%',
    height: 14,
    borderRadius: 6,
  },
  emptyBox: {
    marginTop: 24,
    borderRadius: METRICS.radiusCard,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 8,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
    marginTop: 4,
  },
  emptySub: {
    fontFamily: FONTS.regular,
    fontSize: 13,
    textAlign: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    marginTop: 8,
  },
  retryText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  footerLoader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
  },
  footerText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
  },
});
