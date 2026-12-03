import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Ionicons } from '@expo/vector-icons';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../context/ThemeContext';
import { parseQrPayload } from '../../features/qr/QrCodeSvg';
import { ApiError, authApi } from '../../services/api';
import { FONTS, METRICS, TYPOGRAPHY } from '../../theme/tokens';
import { RootStackParamList } from '../../types';

type Props = NativeStackScreenProps<RootStackParamList, 'QrScanner'>;

export const QrScannerScreen: React.FC<Props> = ({ navigation }) => {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const [permission, requestPermission] = useCameraPermissions();

  const [manualMode, setManualMode] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);
  const scanLockedRef = useRef(false);

  const submitQrId = useCallback(
    async (qrId: string) => {
      setSubmitting(true);
      setStatusError(null);
      try {
        await authApi.confirmQrSession(qrId);
        Alert.alert(
          'Liên kết thành công',
          'Màn hình ô tô đã được đăng nhập bằng tài khoản ResQ của bạn.',
          [{ text: 'Xong', onPress: () => navigation.goBack() }],
        );
      } catch (e) {
        const err = e as ApiError;
        const message = err?.message || 'Không thể xác nhận mã QR. Mã có thể đã hết hạn hoặc đã được sử dụng.';
        setStatusError(message);
        scanLockedRef.current = false;
      } finally {
        setSubmitting(false);
      }
    },
    [navigation],
  );

  const promptConfirmQr = useCallback(
    (rawValue: string) => {
      const qrId = parseQrPayload(rawValue);
      if (!qrId) {
        setStatusError('Mã QR không hợp lệ. Hãy quét mã hiển thị trên màn hình ô tô ResQ.');
        scanLockedRef.current = false;
        return;
      }

      setStatusError(null);
      Alert.alert(
        'Xác nhận đăng nhập trên màn hình ô tô?',
        'Tài khoản ResQ của bạn sẽ được cấp quyền đăng nhập trên màn hình giải trí ô tô.',
        [
          {
            text: 'Hủy',
            style: 'cancel',
            onPress: () => {
              scanLockedRef.current = false;
            },
          },
          {
            text: 'Xác nhận',
            onPress: () => {
              void submitQrId(qrId);
            },
          },
        ],
        {
          cancelable: true,
          onDismiss: () => {
            scanLockedRef.current = false;
          },
        },
      );
    },
    [submitQrId],
  );

  const handleBarcodeScanned = useCallback(
    ({ data }: { data: string }) => {
      if (scanLockedRef.current || submitting) return;
      scanLockedRef.current = true;
      promptConfirmQr(data);
    },
    [promptConfirmQr, submitting],
  );

  const handleManualSubmit = () => {
    if (submitting) return;
    promptConfirmQr(manualInput);
  };

  const renderCameraArea = () => {
    if (!permission) {
      return (
        <View style={[styles.cameraFallback, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <ActivityIndicator size="large" color={colors.blue} />
          <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
            Đang kiểm tra quyền camera…
          </Text>
        </View>
      );
    }

    if (!permission.granted) {
      return (
        <View style={[styles.cameraFallback, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
          <Ionicons name="camera-outline" size={44} color={colors.textSecondary} />
          <Text style={[styles.fallbackTitle, { color: colors.textPrimary }]}>
            Cần quyền truy cập camera
          </Text>
          <Text style={[styles.fallbackText, { color: colors.textSecondary }]}>
            Cho phép ResQ dùng camera để quét mã QR trên màn hình ô tô, hoặc dùng chế độ nhập mã thủ công bên dưới.
          </Text>
          <Pressable
            onPress={() => void requestPermission()}
            accessibilityRole="button"
            style={({ pressed }) => [styles.primaryBtn, { backgroundColor: colors.blue }, pressed && styles.pressed]}
          >
            <Text style={styles.primaryBtnText}>Cấp quyền camera</Text>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.cameraWrapper}>
        <CameraView
          style={styles.camera}
          facing="back"
          barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
          onBarcodeScanned={submitting ? undefined : handleBarcodeScanned}
        />
        <View style={styles.reticleOverlay} pointerEvents="none">
          <View style={styles.reticleBox} />
          <Text style={styles.reticleHint}>Đưa mã QR trên màn hình ô tô vào khung</Text>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={[styles.root, { backgroundColor: colors.bgSurface }]}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View
        style={[
          styles.header,
          { paddingTop: Math.max(insets.top + 8, 16), borderBottomColor: colors.borderSubtle },
        ]}
      >
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Quay lại"
          hitSlop={8}
          style={[styles.backBtn, { backgroundColor: colors.bgSubtle }]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.textPrimary }]} accessibilityRole="header">
          Liên kết màn hình ô tô
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: Math.max(insets.bottom + 24, 32) }]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!manualMode ? renderCameraArea() : null}

        {statusError ? (
          <View style={[styles.errorBox, { backgroundColor: colors.sosBg, borderColor: colors.sos }]}>
            <Ionicons name="alert-circle" size={20} color={colors.sos} />
            <Text style={[styles.errorText, { color: colors.sos }]} selectable>
              {statusError}
            </Text>
          </View>
        ) : null}

        {submitting ? (
          <View style={[styles.submittingBox, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
            <ActivityIndicator size="small" color={colors.blue} />
            <Text style={[styles.submittingText, { color: colors.textPrimary }]}>
              Đang xác nhận đăng nhập với máy chủ…
            </Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => {
            setManualMode(prev => !prev);
            setStatusError(null);
            scanLockedRef.current = false;
          }}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.modeToggleBtn,
            { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle },
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={manualMode ? 'qr-code-outline' : 'keypad-outline'}
            size={20}
            color={colors.blue}
          />
          <Text style={[styles.modeToggleText, { color: colors.textPrimary }]}>
            {manualMode ? 'Quay lại quét bằng camera' : 'Nhập / dán mã QR thủ công'}
          </Text>
        </Pressable>

        {manualMode ? (
          <View style={[styles.manualCard, { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle }]}>
            <Text style={[styles.manualLabel, { color: colors.textPrimary }]}>
              Dán liên kết hoặc mã QR từ màn hình ô tô
            </Text>
            <TextInput
              value={manualInput}
              onChangeText={setManualInput}
              placeholder="resq://qr-login?qrId=..."
              placeholderTextColor={colors.textSecondary}
              autoCapitalize="none"
              autoCorrect={false}
              style={[
                styles.manualInput,
                {
                  backgroundColor: colors.bgSubtle,
                  borderColor: colors.borderSubtle,
                  color: colors.textPrimary,
                },
              ]}
            />
            <Pressable
              onPress={handleManualSubmit}
              disabled={!manualInput.trim() || submitting}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.primaryBtn,
                { backgroundColor: colors.sos },
                (!manualInput.trim() || submitting) && styles.disabledBtn,
                pressed && styles.pressed,
              ]}
            >
              <Text style={styles.primaryBtnText}>Xác nhận liên kết</Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.lg,
  },
  headerSpacer: { width: 40 },
  content: {
    padding: 18,
    gap: 16,
  },
  cameraWrapper: {
    height: 360,
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: '#000000',
  },
  camera: {
    flex: 1,
  },
  reticleOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.25)',
  },
  reticleBox: {
    width: 210,
    height: 210,
    borderRadius: 20,
    borderWidth: 2.5,
    borderColor: '#FFFFFF',
    backgroundColor: 'transparent',
  },
  reticleHint: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
    color: '#FFFFFF',
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: METRICS.radiusPill,
    overflow: 'hidden',
  },
  cameraFallback: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 12,
    minHeight: 260,
    justifyContent: 'center',
  },
  fallbackTitle: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.base,
    textAlign: 'center',
  },
  fallbackText: {
    fontFamily: FONTS.regular,
    fontSize: TYPOGRAPHY.sm,
    textAlign: 'center',
    lineHeight: 20,
  },
  errorBox: {
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  errorText: {
    flex: 1,
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
  },
  submittingBox: {
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  submittingText: {
    fontFamily: FONTS.medium,
    fontSize: TYPOGRAPHY.sm,
  },
  modeToggleBtn: {
    minHeight: METRICS.touchMin,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  modeToggleText: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  manualCard: {
    borderRadius: METRICS.radiusCard,
    borderCurve: 'continuous',
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  manualLabel: {
    fontFamily: FONTS.semiBold,
    fontSize: TYPOGRAPHY.sm,
  },
  manualInput: {
    minHeight: METRICS.touchMin,
    borderRadius: METRICS.radiusSm,
    borderCurve: 'continuous',
    borderWidth: 1,
    paddingHorizontal: 14,
    fontFamily: FONTS.monoMedium,
    fontSize: TYPOGRAPHY.sm,
  },
  primaryBtn: {
    minHeight: METRICS.touchMin,
    borderRadius: METRICS.radiusBtn,
    borderCurve: 'continuous',
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: {
    fontFamily: FONTS.bold,
    fontSize: TYPOGRAPHY.sm,
    color: '#FFFFFF',
  },
  disabledBtn: {
    opacity: 0.5,
  },
  pressed: {
    opacity: 0.85,
  },
});
