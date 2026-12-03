import React, { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { QBinMascotSvg } from '../components/ResQBrandSvg';
import { useAppTheme } from '../context/ThemeContext';
import { useAuth } from '../context/AuthContext';
import { useAccountData } from '../context/AccountDataContext';
import { useLocation } from '../features/location/LocationProvider';
import { detectLocalPlaceIntent, qbinGreeting, qbinReply } from '../features/qbin/qbinReplies';
import { CATEGORY_LABEL, placesApi, qbinApi } from '../services/api';
import { FONTS, METRICS, TYPOGRAPHY } from '../theme/tokens';
import type { ChatMessage, ChatPlaceSuggestion, RootStackParamList } from '../types';
import { useCarLayout } from './carLayout';

const SUGGESTIONS = [
  'Tìm cây xăng gần đây',
  'Tìm trạm sạc gần đây',
  'Đề không nổ',
  'Lốp bị xịt',
  'Đèn báo đỏ',
  'Lịch bảo dưỡng',
];

export const CarQBinScreen: React.FC = () => {
  const { colors } = useAppTheme();
  const { user } = useAuth();
  const { defaultVehicle } = useAccountData();
  const loc = useLocation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const layout = useCarLayout();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    const d = new Date();
    return [
      {
        id: 'hello',
        sender: 'ai',
        text: qbinGreeting(user?.name, defaultVehicle),
        time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`,
      },
    ];
  });
  const [input, setInput] = useState('');
  const [typing, setTyping] = useState(false);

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
    const timeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    const historyPayload = messages.slice(-6).map((m) => ({ sender: m.sender, text: m.text }));

    setMessages((prev) => [...prev, { id: String(Date.now()), sender: 'user', text: trimmed, time: timeStr }]);
    setInput('');
    setTyping(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    const userLocation = loc.fix ? { lat: loc.fix.pos[1], lng: loc.fix.pos[0] } : null;
    let reply = '';
    let suggestedPlaces: ChatPlaceSuggestion[] | undefined;

    try {
      const res = await qbinApi.chat(
        trimmed,
        historyPayload,
        defaultVehicle ? { name: defaultVehicle.name, plate: defaultVehicle.plate } : null,
        userLocation,
      );
      reply = res.reply;
      if (res.places?.length) suggestedPlaces = res.places;
    } catch {
      const localIntent = detectLocalPlaceIntent(trimmed);
      if (localIntent && userLocation) {
        try {
          const nearby = await placesApi.nearby({
            lat: userLocation.lat,
            lng: userLocation.lng,
            category: localIntent,
            radiusM: 10_000,
            limit: 4,
          });
          if (nearby.items.length > 0) {
            suggestedPlaces = nearby.items;
            const label = CATEGORY_LABEL[localIntent].toLowerCase();
            reply = `Tìm thấy ${nearby.items.length} ${label} gần vị trí của bạn:`;
          }
        } catch {
          // fallback below
        }
      }
      if (!reply) reply = qbinReply(trimmed);
    }

    const doneAt = new Date();
    setMessages((prev) => [
      ...prev,
      {
        id: String(doneAt.getTime() + 1),
        sender: 'ai',
        text: reply,
        time: `${String(doneAt.getHours()).padStart(2, '0')}:${String(doneAt.getMinutes()).padStart(2, '0')}`,
        places: suggestedPlaces,
      },
    ]);
    setTyping(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
  };

  return (
    <View style={[styles.root, { gap: layout.colGap }]}>
      {/* Left column: Q-Bin identity & large quick prompts */}
      <View
        style={[
          styles.leftCol,
          layout.tablet && { flex: 0.34, maxWidth: 380 },
          { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
        ]}
      >
        <View style={styles.mascotRow}>
          <QBinMascotSvg size={42} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.textPrimary }]}>Trợ lý Q-Bin</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>Chạm nhanh câu hỏi khi lái xe</Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.suggestionsList} showsVerticalScrollIndicator={false}>
          {SUGGESTIONS.map((s) => (
            <Pressable
              key={s}
              onPress={() => void sendMessage(s)}
              disabled={typing}
              style={({ pressed }) => [
                styles.suggestionBtn,
                { backgroundColor: colors.bgSubtle, borderColor: colors.borderSubtle },
                pressed && { opacity: 0.8 },
              ]}
            >
              <Ionicons name="chatbubble-ellipses-outline" size={16} color={colors.blue} />
              <Text style={[styles.suggestionText, { color: colors.textPrimary }]} numberOfLines={1}>
                {s}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Right column: Conversation + input */}
      <View style={[styles.rightCol, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
        <ScrollView
          ref={scrollRef}
          style={styles.chatScroll}
          contentContainerStyle={styles.chatContent}
          showsVerticalScrollIndicator={false}
        >
          {messages.map((m) => {
            const isUser = m.sender === 'user';
            return (
              <View key={m.id} style={[styles.msgWrap, isUser ? styles.msgUser : styles.msgAi]}>
                <View
                  style={[
                    styles.bubble,
                    {
                      backgroundColor: isUser ? colors.blue : colors.bgSubtle,
                    },
                  ]}
                >
                  <Text style={[styles.msgText, { color: isUser ? '#FFFFFF' : colors.textPrimary }]}>
                    {m.text}
                  </Text>
                  <Text style={[styles.msgTime, { color: isUser ? 'rgba(255,255,255,0.75)' : colors.textSecondary }]}>
                    {m.time}
                  </Text>
                </View>

                {m.places?.length ? (
                  <View style={styles.placesWrap}>
                    {m.places.slice(0, 3).map((p) => (
                      <Pressable
                        key={p.id}
                        onPress={() => openDirections(p)}
                        style={[styles.placeRow, { backgroundColor: colors.bgSurface, borderColor: colors.borderSubtle }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text numberOfLines={1} style={[styles.placeName, { color: colors.textPrimary }]}>{p.name}</Text>
                          <Text numberOfLines={1} style={[styles.placeAddr, { color: colors.textSecondary }]}>{p.address}</Text>
                        </View>
                        <View style={[styles.goPill, { backgroundColor: colors.blue }]}>
                          <Ionicons name="navigate" size={14} color="#FFFFFF" />
                          <Text style={styles.goText}>Đi</Text>
                        </View>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            );
          })}
          {typing ? (
            <Text style={[styles.typingText, { color: colors.textSecondary }]}>Q-Bin đang trả lời…</Text>
          ) : null}
        </ScrollView>

        <View style={[styles.inputBar, { borderTopColor: colors.borderSubtle }]}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Hỏi Q-Bin về xe, cứu hộ, trạm xăng…"
            placeholderTextColor={colors.textSecondary}
            style={[styles.input, { color: colors.textPrimary, backgroundColor: colors.bgSubtle }]}
            onSubmitEditing={() => void sendMessage(input)}
            returnKeyType="send"
          />
          <Pressable
            onPress={() => void sendMessage(input)}
            disabled={!input.trim() || typing}
            style={[
              styles.sendBtn,
              { backgroundColor: input.trim() && !typing ? colors.blue : colors.bgSubtle },
            ]}
          >
            <Ionicons name="send" size={18} color={input.trim() && !typing ? '#FFFFFF' : colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    flexDirection: 'row',
    gap: 14,
  },
  leftCol: {
    flex: 0.36,
    minWidth: 210,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  mascotRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  title: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.lg,
  },
  sub: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  suggestionsList: {
    gap: 8,
  },
  suggestionBtn: {
    minHeight: 48,
    borderRadius: METRICS.radiusSm,
    borderWidth: 1,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  suggestionText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
  },
  rightCol: {
    flex: 0.64,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    overflow: 'hidden',
  },
  chatScroll: {
    flex: 1,
  },
  chatContent: {
    padding: 14,
    gap: 10,
  },
  msgWrap: {
    maxWidth: '85%',
    gap: 6,
  },
  msgUser: {
    alignSelf: 'flex-end',
  },
  msgAi: {
    alignSelf: 'flex-start',
  },
  bubble: {
    borderRadius: METRICS.radiusBtn,
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 4,
  },
  msgText: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
    lineHeight: 20,
  },
  msgTime: {
    fontFamily: FONTS.regular,
    fontSize: 10,
    alignSelf: 'flex-end',
  },
  placesWrap: {
    gap: 6,
  },
  placeRow: {
    minHeight: 52,
    borderRadius: METRICS.radiusSm,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  placeName: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  placeAddr: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
  },
  goPill: {
    minHeight: 34,
    paddingHorizontal: 10,
    borderRadius: METRICS.radiusPill,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  goText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xs,
    color: '#FFFFFF',
  },
  typingText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.xs,
    fontStyle: 'italic',
  },
  inputBar: {
    borderTopWidth: 1,
    padding: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 46,
    borderRadius: METRICS.radiusBtn,
    paddingHorizontal: 14,
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
  },
  sendBtn: {
    width: 46,
    height: 46,
    borderRadius: METRICS.radiusBtn,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
