import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { useAuth } from '../../context/AuthContext';
import { ServerSettingsModal } from '../../components/ServerSettingsModal';
import { probeServer } from '../../config';
import { serverHost } from '../../features/server/compat';
import { QrCodeSvg } from '../../features/qr/QrCodeSvg';
import { useCarLayout } from '../../car/carLayout';
import { ApiError, authApi } from '../../services/api';
import { DARK_COLORS, FONTS, METRICS, TYPOGRAPHY } from '../../theme/tokens';
import { RootStackParamList } from '../../types';

type Props = NativeStackScreenProps<RootStackParamList, 'CarQrLogin'>;

type QrScreenState =
  | { phase: 'loading' }
  | { phase: 'pending'; qrId: string; qrPayload: string; expiresAt: number }
  | { phase: 'confirming' }
  | { phase: 'expired'; message: string }
  | { phase: 'error'; message: string };

const POLL_INTERVAL_MS = 2000;

function formatCountdown(msRemaining: number): string {
  const totalSec = Math.max(0, Math.ceil(msRemaining / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

export const CarQrLoginScreen: React.FC<Props> = ({ navigation }) => {
  const { completeQrLogin, setDeviceType, serverUrl } = useAuth();
  const insets = useSafeAreaInsets();
  const { isLandscape, tablet, qrSize } = useCarLayout();

  const [state, setState] = useState<QrScreenState>({ phase: 'loading' });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [serverModalVisible, setServerModalVisible] = useState(false);
  const mountedRef = useRef(true);
  const sessionSeqRef = useRef(0);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const createSession = useCallback(async () => {
    const seq = ++sessionSeqRef.current;
    setState({ phase: 'loading' });
    try {
      const res = await authApi.createQrSession();
      if (!mountedRef.current || seq !== sessionSeqRef.current) return;
      setNowMs(Date.now());
      setState({
        phase: 'pending',
        qrId: res.qrId,
        qrPayload: res.qrPayload || `resq://qr-login?qrId=${encodeURIComponent(res.qrId)}`,
        expiresAt: res.expiresAt,
      });
    } catch (e) {
      if (!mountedRef.current || seq !== sessionSeqRef.current) return;
      const err = e as ApiError;
      if (err?.code === 'timeout' && serverUrl) {
        const probe = await probeServer(serverUrl, 75_000);
        if (!mountedRef.current || seq !== sessionSeqRef.current) return;
        if (probe.ok) {
          try {
            const retryRes = await authApi.createQrSession();
            if (!mountedRef.current || seq !== sessionSeqRef.current) return;
            setNowMs(Date.now());
            setState({
              phase: 'pending',
              qrId: retryRes.qrId,
              qrPayload: retryRes.qrPayload || `resq://qr-login?qrId=${encodeURIComponent(retryRes.qrId)}`,
              expiresAt: retryRes.expiresAt,
            });
            return;
          } catch (retryErr) {
            if (!mountedRef.current || seq !== sessionSeqRef.current) return;
            const re = retryErr as ApiError;
            setState({
              phase: 'error',
              message: re?.message || 'Không thể tạo mã QR. Kiểm tra kết nối máy chủ.',
            });
            return;
          }
        }
      }
      setState({
        phase: 'error',
        message: err?.message || 'Không thể tạo mã QR. Kiểm tra kết nối máy chủ.',
      });
    }
  }, [serverUrl]);

  useEffect(() => {
    void createSession();
  }, [createSession]);

  // Đếm ngược 1 giây khi đang ở trạng thái chờ quét
  const pendingExpiresAt = state.phase === 'pending' ? state.expiresAt : null;
  const pendingQrId = state.phase === 'pending' ? state.qrId : null;

  useEffect(() => {
    if (!pendingExpiresAt) return;
    const timer = setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= pendingExpiresAt) {
        setState({
          phase: 'expired',
          message: 'Mã QR đã hết hạn. Vui lòng tạo mã mới.',
        });
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [pendingExpiresAt]);

  // Hỏi trạng thái tuần tự (chờ request trước xong mới hẹn request kế tiếp → không chồng chéo, không nuốt token 1 lần)
  useEffect(() => {
    if (!pendingQrId) return;
    const seq = sessionSeqRef.current;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const schedule = () => {
      if (!active || !mountedRef.current || seq !== sessionSeqRef.current) return;
      timer = setTimeout(() => { void poll(); }, POLL_INTERVAL_MS);
    };

    const poll = async () => {
      if (!active || !mountedRef.current || seq !== sessionSeqRef.current) return;
      try {
        const res = await authApi.getQrSessionStatus(pendingQrId);
        if (!active || !mountedRef.current || seq !== sessionSeqRef.current) return;

        if (res.status === 'confirmed' && res.token && res.user) {
          active = false;
          setState({ phase: 'confirming' });
          await completeQrLogin(res.token, res.user);
          return;
        }

        if (res.status === 'expired' || res.status === 'consumed') {
          active = false;
          setState({
            phase: 'expired',
            message:
              res.status === 'consumed'
                ? 'Mã QR đã được sử dụng. Vui lòng tạo mã mới.'
                : 'Mã QR đã hết hạn. Vui lòng tạo mã mới.',
          });
          return;
        }
      } catch (e) {
        if (!active || !mountedRef.current || seq !== sessionSeqRef.current) return;
        const err = e as ApiError;
        if (err.status === 404 || err.status === 410) {
          active = false;
          setState({
            phase: 'expired',
            message: err.message || 'Mã QR không còn hiệu lực.',
          });
          return;
        }
      }
      schedule();
    };

    schedule();

    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [pendingQrId, completeQrLogin]);

  const handleSwitchDevice = () => {
    setDeviceType('phone');
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.replace('DeviceSelection');
    }
  };

  const remainingMs = pendingExpiresAt ? Math.max(0, pendingExpiresAt - nowMs) : 0;

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: Math.max(insets.top, 16),
          paddingBottom: Math.max(insets.bottom, 16),
          paddingLeft: Math.max(insets.left, 24),
          paddingRight: Math.max(insets.right, 24),
        },
      ]}
    >
      <StatusBar style="light" />
      <ScrollView
        contentContainerStyle={[styles.scrollContent, isLandscape && styles.scrollLandscape]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.layout, isLandscape && styles.layoutLandscape, tablet && { maxWidth: 1080, width: '100%', alignSelf: 'center', gap: 40 }]}>
          {/* Cột trái: Thông tin kết nối ô tô + hướng dẫn + nút đổi thiết bị */}
          <View style={[styles.infoCol, isLandscape && styles.infoColLandscape]}>
            <View style={styles.brandRow}>
              <View style={styles.carBadge}>
                <Ionicons name="car-sport" size={20} color={DARK_COLORS.sosLight} />
                <Text style={styles.carBadgeText}>RESQ CAR MODE</Text>
              </View>
            </View>

            <Text style={styles.title} accessibilityRole="header">
              Đăng nhập màn hình ô tô
            </Text>
            <Text style={styles.subtitle}>
              Quét mã QR bằng ứng dụng ResQ đã đăng nhập trên điện thoại của bạn. Không cần nhập mật khẩu trên xe.
            </Text>

            <View style={styles.stepsCard}>
              <View style={styles.stepRow}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>1</Text>
                </View>
                <Text style={styles.stepText}>Mở ResQ trên điện thoại → Cài đặt</Text>
              </View>
              <View style={styles.stepRow}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>2</Text>
                </View>
                <Text style={styles.stepText}>Chọn &quot;Liên kết màn hình ô tô (Quét QR)&quot;</Text>
              </View>
              <View style={styles.stepRow}>
                <View style={styles.stepNum}>
                  <Text style={styles.stepNumText}>3</Text>
                </View>
                <Text style={styles.stepText}>Quét mã và xác nhận để đồng bộ tài khoản</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Pressable
                onPress={handleSwitchDevice}
                accessibilityRole="button"
                accessibilityLabel="Đổi thiết bị"
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <Ionicons name="swap-horizontal" size={20} color={DARK_COLORS.textPrimary} />
                <Text style={styles.backBtnText}>Đổi thiết bị</Text>
              </Pressable>
              <Pressable
                onPress={() => setServerModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Đổi máy chủ"
                style={({ pressed }) => [styles.backBtn, pressed && styles.pressed]}
              >
                <Ionicons name="server-outline" size={18} color={DARK_COLORS.textSecondary} />
                <Text style={styles.backBtnText}>Đổi máy chủ</Text>
              </Pressable>
            </View>
            {serverUrl ? (
              <Text numberOfLines={1} style={styles.statusMuted}>
                Máy chủ: {serverHost(serverUrl)}
              </Text>
            ) : null}
          </View>

          {/* Cột phải: Mã QR dùng một lần + bộ đếm ngược + trạng thái */}
          <View style={[styles.qrCol, isLandscape && styles.qrColLandscape]}>
            <View style={styles.qrCard}>
              {state.phase === 'loading' && (
                <View style={[styles.qrPlaceholder, { width: qrSize, height: qrSize }]}>
                  <ActivityIndicator size="large" color={DARK_COLORS.sosLight} />
                  <Text style={styles.placeholderText}>Đang tạo mã QR…</Text>
                </View>
              )}

              {state.phase === 'confirming' && (
                <View style={[styles.qrPlaceholder, { width: qrSize, height: qrSize }]}>
                  <ActivityIndicator size="large" color={DARK_COLORS.greenText} />
                  <Text style={[styles.placeholderText, { color: DARK_COLORS.greenText }]}>
                    Đã xác nhận! Đang vào màn hình ô tô…
                  </Text>
                </View>
              )}

              {state.phase === 'pending' && (
                <View style={styles.qrWhiteBox}>
                  <QrCodeSvg value={state.qrPayload} size={qrSize} />
                </View>
              )}

              {(state.phase === 'expired' || state.phase === 'error') && (
                <View style={[styles.qrPlaceholder, { width: qrSize, height: qrSize }]}>
                  <Ionicons
                    name={state.phase === 'expired' ? 'time-outline' : 'alert-circle-outline'}
                    size={44}
                    color={state.phase === 'expired' ? DARK_COLORS.amberText : DARK_COLORS.sosLight}
                  />
                  <Text style={styles.errorText} selectable>
                    {state.message}
                  </Text>
                  <Pressable
                    onPress={() => void createSession()}
                    accessibilityRole="button"
                    accessibilityLabel="Tạo lại mã QR"
                    style={({ pressed }) => [styles.retryBtn, pressed && styles.pressed]}
                  >
                    <Ionicons name="refresh" size={18} color={DARK_COLORS.white} />
                    <Text style={styles.retryBtnText}>Tạo lại mã QR</Text>
                  </Pressable>
                </View>
              )}

              <View style={styles.statusFooter}>
                {state.phase === 'pending' ? (
                  <>
                    <View style={styles.statusRow}>
                      <View style={styles.pulseDot} />
                      <Text style={styles.statusText}>Chờ quét từ điện thoại đã đăng nhập</Text>
                    </View>
                    <View style={styles.timerPill}>
                      <Ionicons name="hourglass-outline" size={14} color={DARK_COLORS.amberText} />
                      <Text style={styles.timerText}>{formatCountdown(remainingMs)}</Text>
                    </View>
                  </>
                ) : (
                  <Text style={styles.statusMuted}>
                    {state.phase === 'loading'
                      ? 'Đang kết nối máy chủ ResQ…'
                      : state.phase === 'confirming'
                        ? 'Đang đồng bộ phiên đăng nhập…'
                        : 'Mã QR chỉ dùng một lần để bảo mật tài khoản'}
                  </Text>
                )}
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
      <ServerSettingsModal
        visible={serverModalVisible}
        onClose={() => {
          setServerModalVisible(false);
          setDeviceType('car');
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: DARK_COLORS.bgSurface,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  scrollLandscape: {
    paddingVertical: 4,
  },
  layout: {
    flexDirection: 'column',
    gap: 24,
    alignItems: 'center',
  },
  layoutLandscape: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 32,
  },
  infoCol: {
    width: '100%',
    gap: 14,
  },
  infoColLandscape: {
    flex: 1,
    maxWidth: 460,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  carBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: METRICS.radiusPill,
    backgroundColor: DARK_COLORS.sosBg,
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.35)',
  },
  carBadgeText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.xs,
    color: DARK_COLORS.sosLight,
    letterSpacing: 1,
  },
  title: {
    fontFamily: FONTS.extraBold,
    fontSize: 28,
    color: DARK_COLORS.textPrimary,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textSecondary,
    lineHeight: 21,
  },
  stepsCard: {
    backgroundColor: DARK_COLORS.bgCard,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: DARK_COLORS.borderSubtle,
    padding: 16,
    gap: 12,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  stepNum: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: DARK_COLORS.bgSubtle,
    borderWidth: 1,
    borderColor: DARK_COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: {
    fontFamily: FONTS.monoBold,
    fontSize: TYPOGRAPHY.xs,
    color: DARK_COLORS.textPrimary,
  },
  stepText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textPrimary,
  },
  backBtn: {
    alignSelf: 'flex-start',
    minHeight: METRICS.touchMin,
    paddingHorizontal: 20,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    backgroundColor: DARK_COLORS.bgSubtle,
    borderWidth: 1,
    borderColor: DARK_COLORS.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  backBtnText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textPrimary,
  },
  qrCol: {
    width: '100%',
    alignItems: 'center',
  },
  qrColLandscape: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  qrCard: {
    backgroundColor: DARK_COLORS.bgCard,
    borderRadius: METRICS.radiusCard + 4,
    borderCurve: 'continuous',
    borderWidth: 1,
    borderColor: DARK_COLORS.borderSubtle,
    padding: 20,
    alignItems: 'center',
    gap: 16,
    maxWidth: 340,
    width: '100%',
  },
  qrWhiteBox: {
    padding: 12,
    borderRadius: 20,
    borderCurve: 'continuous',
    backgroundColor: '#FFFFFF',
  },
  qrPlaceholder: {
    borderRadius: 18,
    borderCurve: 'continuous',
    backgroundColor: DARK_COLORS.bgSubtle,
    borderWidth: 1,
    borderColor: DARK_COLORS.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
    gap: 12,
  },
  placeholderText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textSecondary,
    textAlign: 'center',
  },
  errorText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textPrimary,
    textAlign: 'center',
    lineHeight: 20,
  },
  retryBtn: {
    minHeight: METRICS.touchMin,
    paddingHorizontal: 20,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    backgroundColor: DARK_COLORS.sos,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  retryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.white,
  },
  statusFooter: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  pulseDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: DARK_COLORS.green,
  },
  statusText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.textPrimary,
    textAlign: 'center',
  },
  statusMuted: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.xs,
    color: DARK_COLORS.textSecondary,
    textAlign: 'center',
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: METRICS.radiusPill,
    backgroundColor: DARK_COLORS.amberBg,
  },
  timerText: {
    fontFamily: FONTS.monoBold,
    fontSize: TYPOGRAPHY.sm,
    color: DARK_COLORS.amberText,
    fontVariant: ['tabular-nums'],
  },
  pressed: {
    opacity: 0.85,
    transform: [{ scale: 0.98 }],
  },
});
