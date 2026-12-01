// weatherService.ts: Tích hợp Open-Meteo API lấy thời tiết theo GPS hiện tại, có RAM cache 10 phút.
import { weatherCacheKey, type WeatherData } from '../features/weather/weatherLogic';

const OPEN_METEO_ENDPOINT = 'https://api.open-meteo.com/v1/forecast';
const CACHE_TTL_MS = 10 * 60_000; // 10 phút
const TIMEOUT_MS = 8_000;

const cache = new Map<string, WeatherData>();

export const weatherService = {
  getCached(lat: number, lng: number): WeatherData | null {
    const key = weatherCacheKey(lat, lng);
    const hit = cache.get(key);
    if (!hit) return null;
    if (Date.now() - hit.fetchedAt > CACHE_TTL_MS) {
      return null;
    }
    return hit;
  },

  async getCurrentWeather(lat: number, lng: number, forceRefresh = false): Promise<WeatherData> {
    const key = weatherCacheKey(lat, lng);
    if (!forceRefresh) {
      const cached = this.getCached(lat, lng);
      if (cached) return cached;
    }

    const qs = new URLSearchParams({
      latitude: String(lat),
      longitude: String(lng),
      current: [
        'temperature_2m',
        'relative_humidity_2m',
        'apparent_temperature',
        'precipitation_probability',
        'wind_speed_10m',
        'weather_code',
        'is_day',
      ].join(','),
      timezone: 'Asia/Ho_Chi_Minh',
    });

    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), TIMEOUT_MS);

    try {
      const res = await fetch(`${OPEN_METEO_ENDPOINT}?${qs.toString()}`, {
        headers: { Accept: 'application/json' },
        signal: ac.signal,
      });
      if (!res.ok) {
        throw new Error(`Không tải được thời tiết (${res.status})`);
      }
      const json = (await res.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          apparent_temperature?: number;
          precipitation_probability?: number;
          wind_speed_10m?: number;
          weather_code?: number;
          is_day?: number;
        };
      };
      const cur = json?.current;
      if (!cur || typeof cur.temperature_2m !== 'number') {
        throw new Error('Dữ liệu thời tiết không hợp lệ');
      }

      const data: WeatherData = {
        temperature: Math.round(cur.temperature_2m),
        apparentTemperature: Math.round(cur.apparent_temperature ?? cur.temperature_2m),
        humidity: Math.round(cur.relative_humidity_2m ?? 0),
        precipitationProbability: Math.round(cur.precipitation_probability ?? 0),
        windSpeed: Number((cur.wind_speed_10m ?? 0).toFixed(1)),
        weatherCode: Number(cur.weather_code ?? 3),
        isDay: cur.is_day !== 0,
        fetchedAt: Date.now(),
      };
      cache.set(key, data);
      return data;
    } catch (err) {
      if ((err as Error)?.name === 'AbortError') {
        throw new Error('Kết nối thời tiết quá hạn');
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  },
};
