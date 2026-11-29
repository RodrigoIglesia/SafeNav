// src/config/weatherAlerts.js

/**
 * Weather alert rules for pedestrians.
 *
 * Rules are evaluated on each WeatherObservation of a route's
 * WeatherContext (observations overlapping the trip time window).
 *
 * - test(observation):  true when the observation triggers the alert
 * - level:              "high" | "moderate" | "info"
 * - suppressedBy:       alert keys that make this alert redundant
 *                       (e.g. "Icy surfaces" replaces "Frost risk")
 * - detail(matching):   short text with the triggering values
 *
 * Units (SafeNav WeatherObservation):
 *   temperature °C, precipitation mm/h, wind_speed m/s, uv_index index
 *
 * TODO: Move alert evaluation to the backend (GE/CA) once the scoring
 *       model is defined, and use WeatherContext.alert_level from there.
 */

const num = (value) => (Number.isFinite(value) ? value : null);

const minOf = (observations, field) =>
  Math.min(...observations.map((o) => num(o[field])).filter((v) => v !== null));

const maxOf = (observations, field) =>
  Math.max(...observations.map((o) => num(o[field])).filter((v) => v !== null));

export const ALERT_LEVELS = {
  high: { rank: 3, label: "High", color: "#dc2626" },
  moderate: { rank: 2, label: "Moderate", color: "#f59e0b" },
  info: { rank: 1, label: "Info", color: "#3b82f6" }
};

export const WEATHER_ALERT_RULES = [
  // ---------- Ice / cold ----------
  {
    key: "ice",
    label: "Icy surfaces",
    emoji: "🧊",
    level: "high",
    test: (o) => num(o.temperature) !== null && o.temperature <= 1 &&
                 num(o.precipitation) !== null && o.precipitation > 0,
    detail: (obs) =>
      `${minOf(obs, "temperature").toFixed(1)} °C with ${maxOf(obs, "precipitation").toFixed(1)} mm/h`
  },
  {
    key: "frost",
    label: "Frost risk",
    emoji: "❄️",
    level: "moderate",
    suppressedBy: ["ice"],
    test: (o) => num(o.temperature) !== null && o.temperature <= 0,
    detail: (obs) => `Down to ${minOf(obs, "temperature").toFixed(1)} °C`
  },
  {
    key: "cold",
    label: "Severe cold",
    emoji: "🥶",
    level: "moderate",
    test: (o) => num(o.temperature) !== null && o.temperature <= -5,
    detail: (obs) => `Down to ${minOf(obs, "temperature").toFixed(1)} °C`
  },

  // ---------- Rain ----------
  {
    key: "heavy_rain",
    label: "Heavy rain",
    emoji: "🌧️",
    level: "high",
    test: (o) => num(o.precipitation) !== null && o.precipitation >= 4,
    detail: (obs) => `Up to ${maxOf(obs, "precipitation").toFixed(1)} mm/h`
  },
  {
    key: "rain",
    label: "Rain · slippery surfaces",
    emoji: "☔",
    level: "moderate",
    suppressedBy: ["heavy_rain", "ice"],
    test: (o) => num(o.precipitation) !== null && o.precipitation >= 0.5,
    detail: (obs) => `Up to ${maxOf(obs, "precipitation").toFixed(1)} mm/h`
  },

  // ---------- Wind ----------
  {
    key: "storm_wind",
    label: "Strong wind",
    emoji: "💨",
    level: "high",
    test: (o) => num(o.wind_speed) !== null && o.wind_speed >= 13.9,   // ≥ 50 km/h
    detail: (obs) => `Up to ${Math.round(maxOf(obs, "wind_speed") * 3.6)} km/h`
  },
  {
    key: "wind",
    label: "Windy",
    emoji: "🍃",
    level: "moderate",
    suppressedBy: ["storm_wind"],
    test: (o) => num(o.wind_speed) !== null && o.wind_speed >= 10.8,   // ≥ 39 km/h
    detail: (obs) => `Up to ${Math.round(maxOf(obs, "wind_speed") * 3.6)} km/h`
  },

  // ---------- Heat ----------
  {
    key: "extreme_heat",
    label: "Extreme heat",
    emoji: "🥵",
    level: "high",
    test: (o) => num(o.temperature) !== null && o.temperature >= 35,
    detail: (obs) => `Up to ${maxOf(obs, "temperature").toFixed(1)} °C`
  },
  {
    key: "heat",
    label: "Heat",
    emoji: "🌡️",
    level: "moderate",
    suppressedBy: ["extreme_heat"],
    test: (o) => num(o.temperature) !== null && o.temperature >= 30,
    detail: (obs) => `Up to ${maxOf(obs, "temperature").toFixed(1)} °C`
  },

  // ---------- UV ----------
  {
    key: "uv_very_high",
    label: "Very high UV",
    emoji: "☀️",
    level: "high",
    test: (o) => num(o.uv_index) !== null && o.uv_index >= 8,
    detail: (obs) => `UV index ${maxOf(obs, "uv_index").toFixed(1)}`
  },
  {
    key: "uv_high",
    label: "High UV",
    emoji: "🕶️",
    level: "moderate",
    suppressedBy: ["uv_very_high"],
    test: (o) => num(o.uv_index) !== null && o.uv_index >= 6,
    detail: (obs) => `UV index ${maxOf(obs, "uv_index").toFixed(1)}`
  }
];