import { useCallback, useEffect, useRef, useState } from 'react';
import { PermissionsAndroid, Platform } from 'react-native';
import LauncherCore from '../../modules/launcher-core';
import { getPreference, setPreference } from '../db/launcherDb';

export interface WeatherLocation {
  latitude: number;
  longitude: number;
  cityLabel: string;
}

export interface WeatherSnapshot {
  temperatureC: number;
  highC: number | null;
  lowC: number | null;
  weatherCode: number;
  cityLabel: string;
  fetchedAt: number;
}

export interface GeocodingCityResult {
  id: number;
  name: string;
  country?: string;
  admin1?: string;
  latitude: number;
  longitude: number;
}

const PREF_WEATHER_ENABLED = 'phase3_weather_enabled_v1';
const PREF_WEATHER_LOCATION = 'phase3_weather_location_v1';
const PREF_WEATHER_CACHE = 'phase3_weather_cache_v1';
const WEATHER_TTL_MS = 60 * 60 * 1000;

export function useWeatherGlance() {
  const [weatherEnabled, setWeatherEnabled] = useState(true);
  const [location, setLocation] = useState<WeatherLocation | null>(null);
  const [weather, setWeather] = useState<WeatherSnapshot | null>(null);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const weatherRef = useRef<WeatherSnapshot | null>(null);

  const fetchOpenMeteo = useCallback(
    async (loc: WeatherLocation, force = false): Promise<WeatherSnapshot | null> => {
      const cached = weatherRef.current;
      if (!force && cached && Date.now() - cached.fetchedAt < WEATHER_TTL_MS) {
        return cached;
      }
      setIsRefreshing(true);
      try {
        const url =
          `https://api.open-meteo.com/v1/forecast` +
          `?latitude=${encodeURIComponent(loc.latitude)}` +
          `&longitude=${encodeURIComponent(loc.longitude)}` +
          `&current=temperature_2m,weather_code` +
          `&daily=temperature_2m_max,temperature_2m_min` +
          `&timezone=auto`;

        const response = await fetch(url);
        if (!response.ok) return null;
        const json = (await response.json()) as {
          current?: { temperature_2m?: number; weather_code?: number };
          daily?: {
            temperature_2m_max?: number[];
            temperature_2m_min?: number[];
          };
        };

        const temp = json.current?.temperature_2m;
        const code = json.current?.weather_code;
        if (typeof temp !== 'number' || typeof code !== 'number') return null;

        const snapshot: WeatherSnapshot = {
          temperatureC: Math.round(temp),
          highC:
            typeof json.daily?.temperature_2m_max?.[0] === 'number'
              ? Math.round(json.daily.temperature_2m_max[0])
              : null,
          lowC:
            typeof json.daily?.temperature_2m_min?.[0] === 'number'
              ? Math.round(json.daily.temperature_2m_min[0])
              : null,
          weatherCode: code,
          cityLabel: loc.cityLabel,
          fetchedAt: Date.now(),
        };

        weatherRef.current = snapshot;
        setWeather(snapshot);
        await setPreference(PREF_WEATHER_CACHE, JSON.stringify(snapshot));
        return snapshot;
      } catch {
        return null;
      } finally {
        setIsRefreshing(false);
      }
    },
    []
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const [enabledPref, locPref, cachePref] = await Promise.all([
        getPreference(PREF_WEATHER_ENABLED),
        getPreference(PREF_WEATHER_LOCATION),
        getPreference(PREF_WEATHER_CACHE),
      ]);
      if (cancelled) return;

      const isEnabled = enabledPref !== '0';
      setWeatherEnabled(isEnabled);

      let parsedLoc: WeatherLocation | null = null;
      if (locPref) {
        try {
          parsedLoc = JSON.parse(locPref) as WeatherLocation;
          setLocation(parsedLoc);
        } catch {
          parsedLoc = null;
        }
      }

      let parsedCache: WeatherSnapshot | null = null;
      if (cachePref) {
        try {
          parsedCache = JSON.parse(cachePref) as WeatherSnapshot;
          weatherRef.current = parsedCache;
          setWeather(parsedCache);
        } catch {
          parsedCache = null;
        }
      }

      if (
        isEnabled &&
        parsedLoc &&
        (!parsedCache || Date.now() - parsedCache.fetchedAt >= WEATHER_TTL_MS)
      ) {
        await fetchOpenMeteo(parsedLoc, true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [fetchOpenMeteo]);

  useEffect(() => {
    if (!weatherEnabled || !location) return;
    const timer = setInterval(() => {
      void fetchOpenMeteo(location, false);
    }, WEATHER_TTL_MS);
    return () => clearInterval(timer);
  }, [fetchOpenMeteo, location, weatherEnabled]);

  const toggleWeatherEnabled = useCallback(() => {
    setWeatherEnabled((prev) => {
      const next = !prev;
      void setPreference(PREF_WEATHER_ENABLED, next ? '1' : '0');
      return next;
    });
  }, []);

  const setWeatherLocation = useCallback(
    async (nextLoc: WeatherLocation) => {
      setLocation(nextLoc);
      await setPreference(PREF_WEATHER_LOCATION, JSON.stringify(nextLoc));
      await fetchOpenMeteo(nextLoc, true);
    },
    [fetchOpenMeteo]
  );

  const searchCities = useCallback(
    async (query: string): Promise<GeocodingCityResult[]> => {
      const trimmed = query.trim();
      if (trimmed.length < 2) return [];
      try {
        const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          trimmed
        )}&count=5&language=en&format=json`;
        const res = await fetch(url);
        if (!res.ok) return [];
        const json = (await res.json()) as {
          results?: GeocodingCityResult[];
        };
        return json.results ?? [];
      } catch {
        return [];
      }
    },
    []
  );

  const useCoarseDeviceLocation = useCallback(async (): Promise<boolean> => {
    if (Platform.OS !== 'android' || !LauncherCore) return false;
    try {
      const res = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION
      );
      if (res !== PermissionsAndroid.RESULTS.GRANTED) return false;
      const coords = await LauncherCore.getCoarseLocation();
      if (!coords) return false;
      await setWeatherLocation({
        latitude: coords.latitude,
        longitude: coords.longitude,
        cityLabel: 'Current Location',
      });
      return true;
    } catch {
      return false;
    }
  }, [setWeatherLocation]);

  const refreshWeather = useCallback(async () => {
    if (!location) return;
    await fetchOpenMeteo(location, true);
  }, [fetchOpenMeteo, location]);

  return {
    weatherEnabled,
    weatherLocation: location,
    weather,
    isRefreshingWeather: isRefreshing,
    toggleWeatherEnabled,
    setWeatherLocation,
    searchCities,
    useCoarseDeviceLocation,
    refreshWeather,
  };
}
