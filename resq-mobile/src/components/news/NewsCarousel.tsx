// NewsCarousel.tsx: Carousel tin tức ô tô trên Trang chủ với autoplay, tạm dừng khi tương tác/background và pagination dots.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AppState,
  AppStateStatus,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../../context/ThemeContext';
import { FONTS, METRICS, TYPOGRAPHY } from '../../theme/tokens';
import type { NewsArticle } from '../../features/news/newsTypes';
import { computePaginationDots } from '../../features/news/newsLogic';
import { NewsCard } from './NewsCard';

const CARD_GAP = 12;
const AUTOPLAY_INTERVAL_MS = 4500;
const CARD_HEIGHT = 206;

interface NewsCarouselProps {
  title?: string;
  subtitle?: string;
  articles: NewsArticle[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onPressSeeAll: () => void;
  onPressArticle: (article: NewsArticle) => void;
}

export const NewsCarousel: React.FC<NewsCarouselProps> = ({
  title = 'Tin tức ô tô',
  subtitle = 'Cập nhật tin tức mới nhất',
  articles,
  loading,
  error,
  onRetry,
  onPressSeeAll,
  onPressArticle,
}) => {
  const { colors } = useAppTheme();
  const { width: windowWidth } = useWindowDimensions();
  // Để lộ một phần card tiếp theo ở cạnh phải (HomeScreen paddingHorizontal = 18)
  const cardWidth = Math.max(250, Math.min(windowWidth - 62, 380));
  const snapInterval = cardWidth + CARD_GAP;

  const listRef = useRef<FlatList<NewsArticle>>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const activeIndexRef = useRef(0);
  const isInteractingRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');

  // Theo dõi trạng thái foreground/background để tạm dừng autoplay
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      setAppActive(nextState === 'active');
    });
    return () => sub.remove();
  }, []);

  // Reset index nếu danh sách thay đổi độ dài
  useEffect(() => {
    if (activeIndexRef.current >= articles.length && articles.length > 0) {
      activeIndexRef.current = 0;
      setActiveIndex(0);
      listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }
  }, [articles.length]);

  // Autoplay mỗi 4.5 giây
  useEffect(() => {
    if (!appActive || articles.length <= 1) return;

    const timer = setInterval(() => {
      if (isInteractingRef.current || articles.length <= 1) return;
      const next = (activeIndexRef.current + 1) % articles.length;
      activeIndexRef.current = next;
      setActiveIndex(next);
      listRef.current?.scrollToIndex({
        index: next,
        animated: true,
        viewPosition: 0,
      });
    }, AUTOPLAY_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [appActive, articles.length]);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const pauseAutoplayTemporarily = useCallback(() => {
    isInteractingRef.current = true;
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
  }, []);

  const scheduleResumeAutoplay = useCallback(() => {
    if (resumeTimerRef.current) clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = setTimeout(() => {
      isInteractingRef.current = false;
    }, 3000);
  }, []);

  const syncIndexFromOffset = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const idx = Math.max(0, Math.min(articles.length - 1, Math.round(x / snapInterval)));
      if (idx !== activeIndexRef.current) {
        activeIndexRef.current = idx;
        setActiveIndex(idx);
      }
    },
    [articles.length, snapInterval],
  );

  const dots = computePaginationDots(articles.length, activeIndex, 6);

  return (
    <View style={styles.container}>
      {/* Header Section */}
      <View style={styles.headerRow}>
        <View style={styles.headerLeft}>
          <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
            {title}
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {subtitle}
          </Text>
        </View>
        <Pressable
          onPress={onPressSeeAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={`Xem tất cả ${title}`}
          style={({ pressed }) => [styles.seeAllBtn, pressed && { opacity: 0.7 }]}
        >
          <Text style={[styles.seeAllText, { color: colors.blue }]}>Xem tất cả</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.blue} />
        </Pressable>
      </View>

      {/* State 1: Loading Skeleton lần đầu */}
      {loading && articles.length === 0 ? (
        <View style={styles.skeletonRow}>
          <View
            style={[
              styles.skeletonCard,
              { width: cardWidth, height: CARD_HEIGHT, backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
            ]}
          >
            <View style={[styles.skeletonBadge, { backgroundColor: colors.bgSubtle }]} />
            <View style={styles.skeletonBottom}>
              <View style={[styles.skeletonLineLg, { backgroundColor: colors.bgSubtle }]} />
              <View style={[styles.skeletonLineMd, { backgroundColor: colors.bgSubtle }]} />
              <View style={[styles.skeletonLineSm, { backgroundColor: colors.bgSubtle }]} />
            </View>
          </View>
          <View
            style={[
              styles.skeletonPeek,
              { height: CARD_HEIGHT, backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
            ]}
          />
        </View>
      ) : articles.length === 0 ? (
        /* State 2: Empty hoặc Error khi chưa có dữ liệu */
        <View style={[styles.emptyCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <Ionicons
            name={error ? 'cloud-offline-outline' : 'newspaper-outline'}
            size={28}
            color={colors.textSecondary}
          />
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
            {error ? 'Chưa tải được tin tức' : 'Chưa có bài viết mới'}
          </Text>
          <Text style={[styles.emptySub, { color: colors.textSecondary }]}>
            {error || 'Các bản tin ô tô mới nhất sẽ sớm được cập nhật tại đây.'}
          </Text>
          <Pressable
            onPress={onRetry}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.retryBtn,
              { backgroundColor: colors.blueBg },
              pressed && { opacity: 0.8 },
            ]}
          >
            <Ionicons name="refresh" size={15} color={colors.blue} />
            <Text style={[styles.retryText, { color: colors.blue }]}>Thử tải lại</Text>
          </Pressable>
        </View>
      ) : (
        /* State 3: Carousel Tin tức */
        <>
          <FlatList
            ref={listRef}
            data={articles}
            keyExtractor={item => item.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            snapToInterval={snapInterval}
            snapToAlignment="start"
            decelerationRate="fast"
            disableIntervalMomentum
            contentContainerStyle={styles.listContent}
            ItemSeparatorComponent={() => <View style={{ width: CARD_GAP }} />}
            getItemLayout={(_, index) => ({
              length: snapInterval,
              offset: snapInterval * index,
              index,
            })}
            onScrollBeginDrag={pauseAutoplayTemporarily}
            onScrollEndDrag={e => {
              syncIndexFromOffset(e);
              scheduleResumeAutoplay();
            }}
            onMomentumScrollEnd={e => {
              syncIndexFromOffset(e);
              scheduleResumeAutoplay();
            }}
            onScrollToIndexFailed={info => {
              listRef.current?.scrollToOffset({
                offset: info.index * snapInterval,
                animated: true,
              });
            }}
            renderItem={({ item }) => (
              <NewsCard
                article={item}
                width={cardWidth}
                height={CARD_HEIGHT}
                onPress={onPressArticle}
              />
            )}
          />

          {/* Pagination Dots */}
          {dots.count > 1 ? (
            <View style={styles.dotsRow} accessibilityElementsHidden>
              {Array.from({ length: dots.count }).map((_, idx) => {
                const isActive = idx === dots.activeDot;
                return (
                  <View
                    key={idx}
                    style={[
                      styles.dot,
                      {
                        width: isActive ? 18 : 6,
                        backgroundColor: isActive ? colors.blue : colors.borderSubtle,
                      },
                    ]}
                  />
                );
              })}
            </View>
          ) : null}
        </>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 10,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 8,
  },
  headerLeft: {
    flex: 1,
    gap: 2,
  },
  title: {
    fontFamily: FONTS.extraBold,
    fontSize: TYPOGRAPHY.base,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: 12,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingVertical: 4,
  },
  seeAllText: {
    fontFamily: FONTS.bold,
    fontSize: 13,
  },
  listContent: {
    paddingRight: 18,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 2,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
  skeletonRow: {
    flexDirection: 'row',
    gap: CARD_GAP,
    overflow: 'hidden',
  },
  skeletonCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  skeletonPeek: {
    width: 60,
    borderRadius: 18,
    borderWidth: 1,
    opacity: 0.65,
  },
  skeletonBadge: {
    width: 64,
    height: 22,
    borderRadius: 999,
  },
  skeletonBottom: {
    gap: 8,
  },
  skeletonLineLg: {
    width: '92%',
    height: 16,
    borderRadius: 6,
  },
  skeletonLineMd: {
    width: '68%',
    height: 16,
    borderRadius: 6,
  },
  skeletonLineSm: {
    width: '40%',
    height: 12,
    borderRadius: 6,
    marginTop: 2,
  },
  emptyCard: {
    borderRadius: METRICS.radiusCard,
    borderWidth: 1,
    padding: 20,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    marginTop: 4,
  },
  emptySub: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    textAlign: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
    marginTop: 6,
  },
  retryText: {
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
});
