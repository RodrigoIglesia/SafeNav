// src/components/map/weatherAlerts.js

import { ALERT_LEVELS, WEATHER_ALERT_RULES } from "../../config/weatherAlerts";


/**
 * Evaluates the weather alert rules on a list of observations.
 *
 * Returns alerts sorted by severity:
 * [{ key, label, emoji, level, detail, color }]
 */
export function evaluateWeatherAlerts(observations) {
  const valid = (observations ?? []).filter(Boolean);

  if (valid.length === 0) {
    return [];
  }

  const triggered = [];

  for (const rule of WEATHER_ALERT_RULES) {
    const matching = valid.filter((observation) => {
      try {
        return rule.test(observation);
      } catch {
        return false;
      }
    });

    if (matching.length > 0) {
      triggered.push({ rule, matching });
    }
  }

  const triggeredKeys = new Set(triggered.map(({ rule }) => rule.key));

  return triggered
    .filter(({ rule }) => !(rule.suppressedBy ?? []).some((key) => triggeredKeys.has(key)))
    .map(({ rule, matching }) => ({
      key: rule.key,
      label: rule.label,
      emoji: rule.emoji,
      level: rule.level,
      color: ALERT_LEVELS[rule.level]?.color ?? "#6b7280",
      detail: safeDetail(rule, matching)
    }))
    .sort((a, b) => levelRank(b.level) - levelRank(a.level));
}


/**
 * Alerts of one RouteContext.
 * Includes the backend WeatherContext.alert_level when provided.
 */
export function routeWeatherAlerts(routeContext) {
  const weather = routeContext?.weather;
  const alerts = evaluateWeatherAlerts(weather?.observations);

  const providerLevel = weather?.alert_level;

  if (providerLevel) {
    const level = ALERT_LEVELS[providerLevel] ? providerLevel : "info";

    alerts.unshift({
      key: "provider_alert",
      label: "Weather alert",
      emoji: "⚠️",
      level,
      color: ALERT_LEVELS[level].color,
      detail: String(providerLevel)
    });
  }

  return alerts;
}


/**
 * Highest alert level of a list of alerts, or null.
 */
export function maxAlertLevel(alerts) {
  let best = null;

  for (const alert of alerts ?? []) {
    if (best === null || levelRank(alert.level) > levelRank(best)) {
      best = alert.level;
    }
  }

  return best;
}


/**
 * Summary of the observations of a trip:
 * temperature range, total precipitation, max wind, max UV, time window.
 */
export function summarizeWeather(observations) {
  const valid = (observations ?? []).filter(Boolean);

  if (valid.length === 0) {
    return null;
  }

  const values = (field) =>
    valid.map((o) => o[field]).filter((v) => Number.isFinite(v));

  const temperatures = values("temperature");
  const precipitation = values("precipitation");
  const wind = values("wind_speed");
  const uv = values("uv_index");

  const times = valid
    .map((o) => new Date(o.timestamp))
    .filter((date) => !Number.isNaN(date.getTime()))
    .sort((a, b) => a - b);

  return {
    temperatureMin: temperatures.length ? Math.min(...temperatures) : null,
    temperatureMax: temperatures.length ? Math.max(...temperatures) : null,
    precipitationTotal: precipitation.length ? precipitation.reduce((a, b) => a + b, 0) : null,
    windMax: wind.length ? Math.max(...wind) : null,
    uvMax: uv.length ? Math.max(...uv) : null,
    from: times[0] ?? null,
    to: times[times.length - 1] ?? null
  };
}


/**
 * Point at half the length of a route geometry ([lat, lon]), or null.
 */
export function routeMidpoint(coordinates) {
  const points = (coordinates ?? []).filter(
    (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lon)
  );

  if (points.length === 0) return null;
  if (points.length === 1) return [points[0].lat, points[0].lon];

  const segments = [];
  let total = 0;

  for (let i = 1; i < points.length; i++) {
    const length = haversineMeters(points[i - 1], points[i]);
    segments.push(length);
    total += length;
  }

  const half = total / 2;
  let accumulated = 0;

  for (let i = 0; i < segments.length; i++) {
    if (accumulated + segments[i] >= half && segments[i] > 0) {
      const t = (half - accumulated) / segments[i];
      const a = points[i];
      const b = points[i + 1];

      return [a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t];
    }

    accumulated += segments[i];
  }

  const last = points[points.length - 1];
  return [last.lat, last.lon];
}


// ===============================
// Helpers
// ===============================

function levelRank(level) {
  return ALERT_LEVELS[level]?.rank ?? 0;
}

function safeDetail(rule, matching) {
  try {
    return rule.detail ? rule.detail(matching) : null;
  } catch {
    return null;
  }
}

function haversineMeters(a, b) {
  const R = 6371008.8;
  const toRad = (deg) => (deg * Math.PI) / 180;

  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;

  return 2 * R * Math.asin(Math.sqrt(h));
}