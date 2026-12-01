import React, { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ScreenHeader } from '../../components/ScreenHeader';
import { QBinMascotSvg } from '../../components/ResQBrandSvg';
import { useAppTheme } from '../../context/ThemeContext';
import { useAuth } from '../../context/AuthContext';
import { useAccountData } from '../../context/AccountDataContext';
import { useLocation } from '../../features/location/LocationProvider';
import { detectLocalPlaceIntent, qbinGreeting, qbinReply } from '../../features/qbin/qbinReplies';
import { CATEGORY_LABEL, placesApi, qbinApi } from '../../services/api';
import { FONTS, METRICS, SHADOWS, TYPOGRAPHY } from '../../theme/tokens';
import { ChatMessage, ChatPlaceIntent, ChatPlaceSuggestion, RootStackParamList } from '../../types';

type Props = NativeStackScreenProps<RootStackParamList, 'QBinAssistant'>;
const SUGGESTIONS = [
  'Tìm cây xăng gần đây',
  'Tìm trạm sạc gần đây',
  'Đề không nổ',
  'Lốp bị xịt',
  'Đèn báo đỏ',
  'Lịch bảo dưỡng',
];

function formatDist(distanceM: number): string {
  if (distanceM < 1000) return `${Math.max(10, Math.round(distanceM / 10) * 10)} m`;
  return `${(distanceM / 1000).toFixed(1).replace('.', ',')} km`;
}

function catIcon(cat: ChatPlaceSuggestion['category']): React.ComponentProps<typeof Ionicons>['name'] {
  if (cat === 'fuel') return 'flame';
  if (cat === 'charging') return 'flash';
  if (cat === 'parking') return 'car';
  return 'construct';
}

function catTint(cat: ChatPlaceSuggestion['category']): string {
  if (cat === 'fuel') return '#F59E0B';
  if (cat === 'charging') return '#10B981';
  if (cat === 'parking') return '#6366F1';
  return '#2563EB';
}

export const QBinAssistantScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const { user } = useAuth();
  const { defaultVehicle } = useAccountData();
  const loc = useLocation();
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const d = new Date();
    return [{
      id: 'hello',
      sender: 'ai',
      text: qbinGreeting(user?.name, defaultVehicle),
      time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
    }];
  });
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);

  const openReMapsCategory = (category: ChatPlaceSuggestion['category'], radiusM = 10_000, selectPlaceId?: string) => {
    navigation.navigate('MainTabs', {
      screen: 'ReMapsTab',
      params: { category, radiusM, selectPlaceId },
    });
  };

  const openDirections = (place: ChatPlaceSuggestion) => {
    navigation.navigate('ReMapsNavigation', {
      destinationName: place.name,
      destCoords: place.pos,
    });
  };

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || typing) return;
    const now = new Date();
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(
      now.getMinutes()
    ).padStart(2, '0')}`;

    const historyPayload = messages.slice(-6).map(m => ({ sender: m.sender, text: m.text }));
    setMessages((prev) => [
      ...prev,
      { id: String(Date.now()), sender: 'user', text: trimmed, time: timeStr },
    ]);
    setInput('');
    setTyping(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    const userLocation = loc.fix ? { lat: loc.fix.pos[1], lng: loc.fix.pos[0] } : null;
    let reply = '';
    let suggestedPlaces: ChatPlaceSuggestion[] | undefined;
    let placeIntent: ChatPlaceIntent | undefined;

    try {
      const res = await qbinApi.chat(
        trimmed,
        historyPayload,
        defaultVehicle ? { name: defaultVehicle.name, plate: defaultVehicle.plate } : null,
        userLocation,
      );
      reply = res.reply;
      if (res.places?.length) {
        suggestedPlaces = res.places;
      }
      if (res.placeIntent) {
        placeIntent = res.placeIntent;
      }
      if (res.sources?.length) {
        const grouped = new Map<string, number[]>();
        for (const s of res.sources.slice(0, 4)) {
          const pages = grouped.get(s.title) ?? [];
          if (!pages.includes(s.pageNumber)) pages.push(s.pageNumber);
          grouped.set(s.title, pages);
        }
        const refLine = Array.from(grouped.entries())
          .slice(0, 2)
          .map(([title, pages]) => `${title} (tr. ${pages.sort((a, b) => a - b).join(', ')})`)
          .join('; ');
        reply = `${reply}\n\nNguồn tham khảo: ${refLine}`;
      }
    } catch {
      const localIntent = detectLocalPlaceIntent(trimmed);
      if (localIntent) {
        if (userLocation) {
          try {
            const nearby = await placesApi.nearby({
              lat: userLocation.lat,
              lng: userLocation.lng,
              category: localIntent,
              radiusM: 10_000,
              limit: 5,
            });
            if (nearby.items.length > 0) {
              suggestedPlaces = nearby.items;
              placeIntent = { category: localIntent, radiusM: nearby.searchedRadiusM, mode: nearby.mode, needsLocation: false };
              const label = CATEGORY_LABEL[localIntent].toLowerCase();
              reply = nearby.mode === 'far'
                ? `Trong bán kính 10 km chưa có ${label} trong dữ liệu ResQ. Dưới đây là ${nearby.items.length} ${label} gần nhất:`
                : `Mình tìm thấy ${nearby.items.length} ${label} gần vị trí của bạn (trong 10 km):`;
            }
          } catch {
            // Chuyển sang reply từ khóa
          }
        } else {
          placeIntent = { category: localIntent, radiusM: 10_000, needsLocation: true };
        }
      }
      if (!reply) {
        reply = qbinReply(trimmed);
      }
    }

    const doneAt = new Date();
    const doneTime = `${String(doneAt.getHours()).padStart(2, '0')}:${String(doneAt.getMinutes()).padStart(2, '0')}`;
    setTyping(false);
    setMessages((prev) => [
      ...prev,
      {
        id: String(Date.now() + 1),
        sender: 'ai',
        text: reply,
        time: doneTime,
        places: suggestedPlaces,
        placeIntent,
      },
    ]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.bgSurface }]}>
      <ScreenHeader title="Trợ lý Q-Bin" onBack={() => navigation.goBack()} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.chatList}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {messages.map((m) =>
            m.sender === 'ai' ? (
              <View key={m.id} style={styles.aiGroup}>
                <View style={styles.aiRow}>
                  <QBinMascotSvg size={40} />
                  <View
                    style={[
                      styles.aiBubble,
                      { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                    ]}
                  >
                    <Text selectable style={[styles.msgText, { color: colors.textPrimary }]}>{m.text}</Text>
                    <Text style={[styles.timeText, { color: colors.textSecondary }]}>{m.time}</Text>
                  </View>
                </View>

                {m.placeIntent?.needsLocation ? (
                  <View style={styles.placesWrap}>
                    <View style={styles.inlineActions}>
                      <Pressable
                        onPress={() => {
                          if (loc.status === 'denied') loc.openSettings();
                          else loc.request();
                        }}
                        accessibilityRole="button"
                        style={[styles.inlineBtn, { backgroundColor: colors.blue }]}
                      >
                        <Ionicons name="locate" size={16} color="#FFFFFF" />
                        <Text style={styles.inlineBtnText}>
                          {loc.status === 'denied' ? 'Mở Cài đặt vị trí' : 'Bật vị trí GPS'}
                        </Text>
                      </Pressable>
                      <Pressable
                        onPress={() => openReMapsCategory(m.placeIntent!.category, m.placeIntent!.radiusM)}
                        accessibilityRole="button"
                        style={[styles.inlineBtn, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle, borderWidth: 1 }]}
                      >
                        <Ionicons name="map-outline" size={16} color={colors.blue} />
                        <Text style={[styles.inlineBtnText, { color: colors.blue }]}>Mở ReMaps</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : null}

                {m.places?.length ? (
                  <View style={styles.placesWrap}>
                    {m.places.map((p, idx) => {
                      const tint = catTint(p.category);
                      const isOpen = p.open?.state === 'open' || p.open?.state === 'closing-soon';
                      const openColor = isOpen ? colors.greenText : p.open?.state === 'closed' ? colors.sos : colors.textSecondary;
                      const openText =
                        p.open?.state === 'open'
                          ? 'Đang mở'
                          : p.open?.state === 'closing-soon'
                            ? 'Sắp đóng'
                            : p.open?.state === 'closed'
                              ? 'Đóng cửa'
                              : '';

                      return (
                        <View
                          key={p.id}
                          style={[
                            styles.placeCard,
                            { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                          ]}
                        >
                          <View style={styles.placeHead}>
                            <View style={[styles.placeIcon, { backgroundColor: `${tint}1F` }]}>
                              <Ionicons name={catIcon(p.category)} size={16} color={tint} />
                            </View>
                            <View style={{ flex: 1 }}>
                              <Text numberOfLines={1} style={[styles.placeName, { color: colors.textPrimary }]}>
                                {idx + 1}. {p.name}
                              </Text>
                              <View style={styles.placeMetaRow}>
                                <Text style={[styles.placeDist, { color: colors.blue }]}>
                                  {formatDist(p.distanceM)}
                                </Text>
                                <Text style={[styles.placeMetaDot, { color: colors.textSecondary }]}>·</Text>
                                <Text style={[styles.placeEta, { color: colors.textSecondary }]}>
                                  ~{p.etaMin} phút
                                </Text>
                                {openText ? (
                                  <>
                                    <Text style={[styles.placeMetaDot, { color: colors.textSecondary }]}>·</Text>
                                    <Text style={[styles.placeOpen, { color: openColor }]}>{openText}</Text>
                                  </>
                                ) : null}
                              </View>
                            </View>
                          </View>

                          {p.address ? (
                            <Text numberOfLines={2} style={[styles.placeAddr, { color: colors.textSecondary }]}>
                              {p.address}
                            </Text>
                          ) : null}

                          <View style={styles.placeBtns}>
                            <Pressable
                              onPress={() => openDirections(p)}
                              accessibilityRole="button"
                              accessibilityLabel={`Chỉ đường tới ${p.name}`}
                              style={({ pressed }) => [
                                styles.placeDirBtn,
                                { backgroundColor: colors.blue },
                                pressed && { opacity: 0.9 },
                              ]}
                            >
                              <Ionicons name="navigate" size={14} color="#FFFFFF" />
                              <Text style={styles.placeDirText}>Chỉ đường</Text>
                            </Pressable>

                            <Pressable
                              onPress={() => openReMapsCategory(p.category, 10_000, p.id)}
                              accessibilityRole="button"
                              accessibilityLabel={`Xem ${p.name} trên ReMaps`}
                              style={({ pressed }) => [
                                styles.placeMapBtn,
                                { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle },
                                pressed && { opacity: 0.9 },
                              ]}
                            >
                              <Ionicons name="map-outline" size={14} color={colors.textPrimary} />
                              <Text style={[styles.placeMapText, { color: colors.textPrimary }]}>Xem ReMaps</Text>
                            </Pressable>
                          </View>
                        </View>
                      );
                    })}

                    <Pressable
                      onPress={() => openReMapsCategory(m.places![0].category, 10_000)}
                      accessibilityRole="button"
                      style={[styles.viewAllMapBtn, { backgroundColor: colors.blueBg }]}
                    >
                      <Ionicons name="map" size={15} color={colors.blue} />
                      <Text style={[styles.viewAllMapText, { color: colors.blue }]}>
                        Xem tất cả {CATEGORY_LABEL[m.places[0].category].toLowerCase()} gần đây trên ReMaps
                      </Text>
                      <Ionicons name="chevron-forward" size={14} color={colors.blue} />
                    </Pressable>
                  </View>
                ) : null}
              </View>
            ) : (
              <View key={m.id} style={styles.userRow}>
                <View style={[styles.userBubble, { backgroundColor: colors.blue }]}>
                  <Text style={styles.userMsgText}>{m.text}</Text>
                  <Text style={styles.userTime}>{m.time}</Text>
                </View>
              </View>
            )
          )}

          {typing && (
            <View style={styles.aiRow}>
              <QBinMascotSvg size={40} />
              <View
                style={[
                  styles.aiBubble,
                  { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={[styles.msgText, { color: colors.textSecondary }]}>
                  Q-Bin đang nhập...
                </Text>
              </View>
            </View>
          )}
        </ScrollView>

        <View
          style={[
            styles.composer,
            {
              backgroundColor: colors.bgSurface,
              borderTopColor: colors.borderSubtle,
              paddingBottom: Math.max(insets.bottom + 10, 14),
            },
          ]}
        >
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {SUGGESTIONS.map((s) => (
              <Pressable
                key={s}
                onPress={() => sendMessage(s)}
                style={[
                  styles.sugChip,
                  { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
                ]}
              >
                <Text style={[styles.sugText, { color: colors.blue }]}>{s}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <View style={styles.inputRow}>
            <TextInput
              value={input}
              onChangeText={setInput}
              placeholder="Hỏi sự cố xe, tìm cây xăng, trạm sạc…"
              placeholderTextColor={colors.textSecondary}
              onSubmitEditing={() => sendMessage(input)}
              returnKeyType="send"
              style={[
                styles.inputBox,
                {
                  backgroundColor: colors.bgCard,
                  borderColor: colors.borderSubtle,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Pressable
              onPress={() => sendMessage(input)}
              style={[styles.sendBtn, { backgroundColor: colors.sos }]}
            >
              <Ionicons name="send" size={20} color="#FFFFFF" />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  chatList: { padding: 18, gap: 14 },
  aiGroup: { gap: 8 },
  aiRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  aiBubble: {
    maxWidth: '80%',
    borderRadius: METRICS.radiusCard,
    borderTopLeftRadius: 6,
    borderWidth: 1,
    padding: 14,
    gap: 6,
    ...SHADOWS.card,
  },
  userRow: { flexDirection: 'row', justifyContent: 'flex-end' },
  userBubble: {
    maxWidth: '80%',
    borderRadius: METRICS.radiusCard,
    borderTopRightRadius: 6,
    padding: 14,
    gap: 6,
  },
  msgText: { fontFamily: FONTS.regular, fontSize: TYPOGRAPHY.sm, lineHeight: 20 },
  timeText: { fontFamily: FONTS.regular, fontSize: TYPOGRAPHY.xs },
  userMsgText: { fontFamily: FONTS.regular, fontSize: TYPOGRAPHY.sm, color: '#FFFFFF', lineHeight: 20 },
  userTime: { fontFamily: FONTS.regular, fontSize: TYPOGRAPHY.xs, color: '#DBEAFE', textAlign: 'right' },

  placesWrap: { paddingLeft: 50, gap: 8 },
  inlineActions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  inlineBtnText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 12 },

  placeCard: {
    borderRadius: 14,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 12,
    gap: 8,
    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.05)',
  },
  placeHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  placeIcon: {
    width: 32,
    height: 32,
    borderRadius: 10,
    borderCurve: 'continuous',
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeName: { fontFamily: FONTS.bold, fontSize: 14 },
  placeMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  placeDist: { fontFamily: FONTS.bold, fontSize: 12, fontVariant: ['tabular-nums'] },
  placeMetaDot: { fontSize: 12 },
  placeEta: { fontFamily: FONTS.medium, fontSize: 12, fontVariant: ['tabular-nums'] },
  placeOpen: { fontFamily: FONTS.bold, fontSize: 11 },
  placeAddr: { fontFamily: FONTS.regular, fontSize: 12, lineHeight: 16 },
  placeBtns: { flexDirection: 'row', gap: 8, marginTop: 2 },
  placeDirBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
  },
  placeDirText: { color: '#FFFFFF', fontFamily: FONTS.bold, fontSize: 12 },
  placeMapBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 8,
    borderRadius: 10,
    borderCurve: 'continuous',
    borderWidth: 1,
  },
  placeMapText: { fontFamily: FONTS.bold, fontSize: 12 },
  viewAllMapBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderCurve: 'continuous',
  },
  viewAllMapText: { fontFamily: FONTS.bold, fontSize: 12, flexShrink: 1 },

  composer: {
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 10,
  },
  sugChip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: METRICS.radiusPill,
    borderWidth: 1,
    justifyContent: 'center',
  },
  sugText: { fontFamily: FONTS.bold, fontSize: TYPOGRAPHY.xs },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  inputBox: {
    flex: 1,
    minHeight: METRICS.touchMin,
    borderRadius: METRICS.radiusBtn,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
  },
  sendBtn: {
    width: METRICS.touchMin,
    height: METRICS.touchMin,
    borderRadius: METRICS.radiusBtn,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
