// Thời tiết cho Trang chủ: dữ liệu miễn phí của Open-Meteo (open-meteo.com, giấy phép CC BY 4.0, không cần khóa API).
// Vị trí do người dùng tự chọn (mặc định Hà Nội); app không dò vị trí hay IP.
// Máy gọi thẳng Open-Meteo với tọa độ của thành phố đã chọn; khi tìm thành phố, chỉ gửi chữ người dùng gõ.
import { lang } from './i18n';

export interface City { name: string; lat: number; lon: number; region?: string }
export interface Weather {
  at: number; city: City;
  temp: number; feels: number; humidity: number; wind: number; code: number; day: boolean;
  daily: { date: string; code: number; max: number; min: number; rain: number | null }[];
}

/** Thành phố có sẵn để chọn nhanh (tọa độ trung tâm) */
export const CITIES: City[] = [
  ['Hà Nội', 21.0285, 105.8542], ['TP. Hồ Chí Minh', 10.7769, 106.7009], ['Hải Phòng', 20.8449, 106.6881], ['Đà Nẵng', 16.0544, 108.2022],
  ['Cần Thơ', 10.0452, 105.7469], ['Huế', 16.4637, 107.5909], ['Nha Trang', 12.2388, 109.1967], ['Đà Lạt', 11.9404, 108.4583],
  ['Vũng Tàu', 10.346, 107.0843], ['Quy Nhơn', 13.782, 109.2197], ['Vinh', 18.6796, 105.6813], ['Thanh Hóa', 19.8067, 105.7852],
  ['Hạ Long', 20.9599, 107.0425], ['Bắc Ninh', 21.1861, 106.0763], ['Thái Nguyên', 21.5942, 105.8482], ['Ninh Bình', 20.2506, 105.9745],
  ['Nam Định', 20.42, 106.1683], ['Lào Cai', 22.4856, 103.9707], ['Sa Pa', 22.3364, 103.8438], ['Điện Biên Phủ', 21.386, 103.023],
  ['Buôn Ma Thuột', 12.6667, 108.05], ['Pleiku', 13.9833, 108.0], ['Phan Thiết', 10.928, 108.102], ['Biên Hòa', 10.9574, 106.8427],
  ['Thủ Dầu Một', 10.9804, 106.6519], ['Long Xuyên', 10.3864, 105.4351], ['Rạch Giá', 10.0125, 105.0809], ['Cà Mau', 9.1769, 105.15],
  ['Phú Quốc', 10.227, 103.9637], ['Hội An', 15.8801, 108.338],
].map(([name, lat, lon]) => ({ name: name as string, lat: lat as number, lon: lon as number }));

const CITY_KEY = 'gl.weather.city', CACHE_KEY = 'gl.weather.cache', OFF_KEY = 'gl.weather.off';
const TTL = 30 * 60 * 1000;

export function getCity(): City {
  try { const c = JSON.parse(localStorage.getItem(CITY_KEY) || 'null'); if (c && Number.isFinite(c.lat) && Number.isFinite(c.lon) && c.name) return c; } catch { /* mặc định */ }
  return CITIES[0];
}
export function setCity(c: City) { localStorage.setItem(CITY_KEY, JSON.stringify(c)); localStorage.removeItem(CACHE_KEY); }
/** Người dùng có thể tắt khung thời tiết (không gửi yêu cầu nào tới Open-Meteo) */
export const weatherOff = () => localStorage.getItem(OFF_KEY) === '1';
export const setWeatherOff = (off: boolean) => { if (off) localStorage.setItem(OFF_KEY, '1'); else localStorage.removeItem(OFF_KEY); };

export function cachedWeather(): Weather | null {
  try {
    const w = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null') as Weather | null;
    const c = getCity();
    return w && w.city.lat === c.lat && w.city.lon === c.lon ? w : null;
  } catch { return null; }
}

export async function fetchWeather(force = false): Promise<Weather> {
  const c = getCity();
  const old = cachedWeather();
  if (!force && old && Date.now() - old.at < TTL) return old;
  const q = new URLSearchParams({
    latitude: String(c.lat), longitude: String(c.lon), timezone: 'auto', forecast_days: '5', wind_speed_unit: 'kmh',
    current: 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
  });
  const r = await fetch(`https://api.open-meteo.com/v1/forecast?${q}`, { cache: 'no-store', signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  const cur = j.current, d = j.daily;
  const w: Weather = {
    at: Date.now(), city: c,
    temp: cur.temperature_2m, feels: cur.apparent_temperature, humidity: cur.relative_humidity_2m, wind: cur.wind_speed_10m,
    code: cur.weather_code, day: cur.is_day === 1,
    daily: (d.time as string[]).map((date, i) => ({ date, code: d.weather_code[i], max: d.temperature_2m_max[i], min: d.temperature_2m_min[i], rain: d.precipitation_probability_max?.[i] ?? null })),
  };
  localStorage.setItem(CACHE_KEY, JSON.stringify(w));
  return w;
}

/** Tìm thành phố theo tên (Open-Meteo Geocoding). Chỉ gửi chữ người dùng gõ. */
export async function searchCity(name: string): Promise<City[]> {
  const q = new URLSearchParams({ name: name.trim(), count: '8', language: lang, format: 'json' });
  const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${q}`, { signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json() as { results?: { name: string; latitude: number; longitude: number; admin1?: string; country?: string }[] };
  return (j.results || []).map((x) => ({ name: x.name, lat: Math.round(x.latitude * 1e4) / 1e4, lon: Math.round(x.longitude * 1e4) / 1e4, region: [x.admin1, x.country].filter(Boolean).join(', ') }));
}

/** Nhóm biểu tượng và tên của mã thời tiết WMO */
export type Sky = 'clear' | 'partly' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';
export function skyOf(code: number): Sky {
  if (code <= 1) return 'clear';
  if (code === 2) return 'partly';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 57) return 'drizzle';
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'storm';
  return 'cloudy';
}
const NAMES: Record<number, [string, string]> = {
  0: ['Trời quang', 'Clear sky'], 1: ['Nắng nhẹ', 'Mainly clear'], 2: ['Có mây', 'Partly cloudy'], 3: ['Nhiều mây', 'Overcast'],
  45: ['Sương mù', 'Fog'], 48: ['Sương muối', 'Rime fog'], 51: ['Mưa phùn nhẹ', 'Light drizzle'], 53: ['Mưa phùn', 'Drizzle'], 55: ['Mưa phùn dày', 'Dense drizzle'],
  56: ['Mưa phùn lạnh', 'Freezing drizzle'], 57: ['Mưa phùn lạnh', 'Freezing drizzle'], 61: ['Mưa nhỏ', 'Light rain'], 63: ['Mưa vừa', 'Rain'], 65: ['Mưa to', 'Heavy rain'],
  66: ['Mưa lạnh', 'Freezing rain'], 67: ['Mưa lạnh', 'Freezing rain'], 71: ['Tuyết nhẹ', 'Light snow'], 73: ['Tuyết', 'Snow'], 75: ['Tuyết dày', 'Heavy snow'], 77: ['Hạt tuyết', 'Snow grains'],
  80: ['Mưa rào nhẹ', 'Light showers'], 81: ['Mưa rào', 'Showers'], 82: ['Mưa rào mạnh', 'Violent showers'], 85: ['Mưa tuyết', 'Snow showers'], 86: ['Mưa tuyết', 'Snow showers'],
  95: ['Dông', 'Thunderstorm'], 96: ['Dông, mưa đá', 'Thunderstorm, hail'], 99: ['Dông, mưa đá', 'Thunderstorm, hail'],
};
export const skyName = (code: number) => (NAMES[code] ?? NAMES[skyOf(code) === 'rain' ? 63 : 3])[lang === 'vi' ? 0 : 1];
