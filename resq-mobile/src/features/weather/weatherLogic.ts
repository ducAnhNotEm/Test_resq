// weatherLogic.ts: Kiểu dữ liệu thời tiết, ánh xạ WMO weather_code sang tiếng Việt và Ionicons.

export interface WeatherData {
  temperature: number;
  apparentTemperature: number;
  humidity: number;
  precipitationProbability: number;
  windSpeed: number;
  weatherCode: number;
  isDay: boolean;
  fetchedAt: number;
}

export type WeatherIconName =
  | 'sunny'
  | 'moon'
  | 'partly-sunny'
  | 'cloudy-night'
  | 'cloudy'
  | 'rainy'
  | 'thunderstorm'
  | 'snow';

export interface WeatherVisual {
  label: string;
  icon: WeatherIconName;
  tint: string;
}

/** Ánh xạ mã WMO weather_code của Open-Meteo sang mô tả tiếng Việt và icon Ionicons. */
export function mapWeatherCode(code: number, isDay = true): WeatherVisual {
  if (code === 0) {
    return isDay
      ? { label: 'Trời nắng', icon: 'sunny', tint: '#F59E0B' }
      : { label: 'Trời quang', icon: 'moon', tint: '#60A5FA' };
  }
  if (code === 1 || code === 2) {
    return isDay
      ? { label: 'Ít mây', icon: 'partly-sunny', tint: '#F59E0B' }
      : { label: 'Ít mây', icon: 'cloudy-night', tint: '#93C5FD' };
  }
  if (code === 3) {
    return { label: 'Nhiều mây', icon: 'cloudy', tint: '#94A3B8' };
  }
  if (code === 45 || code === 48) {
    return { label: 'Có sương mù', icon: 'cloudy', tint: '#94A3B8' };
  }
  if (code >= 51 && code <= 57) {
    return { label: 'Mưa phùn', icon: 'rainy', tint: '#38BDF8' };
  }
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: 'Có mưa', icon: 'rainy', tint: '#3B82F6' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { label: 'Mưa tuyết', icon: 'snow', tint: '#93C5FD' };
  }
  if (code >= 95) {
    return { label: 'Có dông', icon: 'thunderstorm', tint: '#8B5CF6' };
  }
  return { label: 'Có mây', icon: 'cloudy', tint: '#94A3B8' };
}

/** Tạo khóa cache theo tọa độ làm tròn ~1.1km để tránh gọi API lặp lại khi di chuyển rất ít. */
export function weatherCacheKey(lat: number, lng: number): string {
  return `${lat.toFixed(2)},${lng.toFixed(2)}`;
}
