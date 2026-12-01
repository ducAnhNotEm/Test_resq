// NewsCard.tsx: Card tin tức ô tô dạng ảnh full-bleed + gradient overlay cho NewsCarousel.
import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { FONTS, SHADOWS } from '../../theme/tokens';
import { useAppTheme } from '../../context/ThemeContext';
import type { NewsArticle } from '../../features/news/newsTypes';
import { formatNewsTime, newsCategoryLabel } from '../../features/news/newsLogic';

interface NewsCardProps {
  article: NewsArticle;
  width: number;
  height?: number;
  onPress: (article: NewsArticle) => void;
}

export const NewsCard: React.FC<NewsCardProps> = ({
  article,
  width,
  height = 206,
  onPress,
}) => {
  const { colors } = useAppTheme();
  const [imgFailed, setImgFailed] = useState(false);
  const hasImage = !!article.imageUrl && !imgFailed;
  const timeText = formatNewsTime(article.publishedAt);
  const catText = newsCategoryLabel(article.category);

  const handlePress = () => {
    Haptics.selectionAsync().catch(() => {});
    onPress(article);
  };

  return (
    <Pressable
      onPress={handlePress}
      accessibilityRole="button"
      accessibilityLabel={`${article.title}. ${article.sourceName}${timeText ? `, ${timeText}` : ''}`}
      style={({ pressed }) => [
        styles.card,
        {
          width,
          height,
          backgroundColor: colors.bgCard,
          borderColor: colors.borderSubtle,
        },
        pressed && styles.pressed,
      ]}
    >
      {hasImage ? (
        <Image
          source={{ uri: article.imageUrl }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <View style={[StyleSheet.absoluteFill, styles.placeholder]}>
          <Ionicons name="car-sport" size={44} color="rgba(148, 163, 184, 0.35)" />
        </View>
      )}

      <LinearGradient
        colors={['transparent', 'rgba(8, 14, 30, 0.45)', 'rgba(8, 14, 30, 0.94)']}
        locations={[0.18, 0.54, 1]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.topRow}>
        <View style={styles.catBadge}>
          <Text style={styles.catText}>{catText}</Text>
        </View>
      </View>

      <View style={styles.bottomContent}>
        <Text style={styles.title} numberOfLines={2}>
          {article.title}
        </Text>
        <View style={styles.metaRow}>
          <Text style={styles.sourceText} numberOfLines={1}>
            {article.sourceName}
          </Text>
          {timeText ? (
            <>
              <View style={styles.metaDot} />
              <Text style={styles.timeText} numberOfLines={1}>
                {timeText}
              </Text>
            </>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
    justifyContent: 'space-between',
    ...SHADOWS.card,
  },
  pressed: {
    transform: [{ scale: 0.985 }],
    opacity: 0.95,
  },
  placeholder: {
    backgroundColor: '#0F172A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  topRow: {
    paddingHorizontal: 14,
    paddingTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
  },
  catBadge: {
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  catText: {
    fontFamily: FONTS.semiBold,
    fontSize: 11,
    color: '#F8FAFC',
  },
  bottomContent: {
    paddingHorizontal: 14,
    paddingBottom: 14,
    gap: 6,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: 16,
    lineHeight: 22,
    color: '#FFFFFF',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  sourceText: {
    fontFamily: FONTS.semiBold,
    fontSize: 12,
    color: '#93C5FD',
  },
  metaDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
    backgroundColor: 'rgba(226, 232, 240, 0.55)',
  },
  timeText: {
    fontFamily: FONTS.regular,
    fontSize: 12,
    color: 'rgba(226, 232, 240, 0.85)',
  },
});
