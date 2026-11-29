// src/components/ContextFilterPanel.jsx

import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import { useMap, useMapEvents } from "react-leaflet";

import { CONTEXT_LAYERS } from "../config/contextStyles";
import { routeWeatherAlerts, summarizeWeather } from "./map/weatherAlerts";
import "./ContextFilterPanel.css";


/**
 * ContextFilterPanel
 * ------------------------------------
 * Floating panel to choose which urban context layers are shown.
 * Shows, for each layer, its sticker, label, and number of features
 * found along the current route candidates.
 *
 * Also shows the weather of the selected route during its trip and
 * its weather alerts, with a switch for the weather alert badges on the map.
 */
export default function ContextFilterPanel({
  features,
  visibleLayers,
  onVisibleLayersChange,
  routes,
  contextDescription,
  selectedRouteId,
  showWeatherAlerts = true,
  onShowWeatherAlertsChange
}) {
  const [expanded, setExpanded] = useState(true);
  const panelRef = useRef(null);

  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());

  useMapEvents({
    zoomend: () => setZoom(map.getZoom())
  });

  useEffect(() => {
    if (panelRef.current) {
      L.DomEvent.disableClickPropagation(panelRef.current);
      L.DomEvent.disableScrollPropagation(panelRef.current);
    }
  }, []);

  const allVisible = CONTEXT_LAYERS.every((layer) => visibleLayers[layer.key]);

  const toggleLayer = (key) => {
    onVisibleLayersChange({
      ...visibleLayers,
      [key]: !visibleLayers[key]
    });
  };

  const setAll = (value) => {
    onVisibleLayersChange(
      Object.fromEntries(CONTEXT_LAYERS.map((layer) => [layer.key, value]))
    );
  };

  const hasFeatures = CONTEXT_LAYERS.some(
    (layer) => (features?.[layer.key]?.length ?? 0) > 0
  );

  return (
    <div
      ref={panelRef}
      className={`context-panel ${expanded ? "expanded" : "collapsed"}`}
    >
      <div className="context-panel-header">
        <span>Map Context</span>
        <button
          className="context-panel-toggle"
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? "−" : "+"}
        </button>
      </div>

      {expanded && (
        <div className="context-panel-body">

          <WeatherSection
            routes={routes}
            contextDescription={contextDescription}
            selectedRouteId={selectedRouteId}
          />

          <div className="context-panel-section-title">Map layers</div>

          <label className="context-panel-row">
            <span
              className="context-panel-sticker"
              style={{ "--sticker-color": "#dc2626" }}
            >
              ⚠️
            </span>

            <span className="context-panel-label">Weather alerts</span>

            <span className="context-panel-count">
              {countRoutesWithAlerts(routes, contextDescription)}
            </span>

            <input
              type="checkbox"
              className="context-panel-switch"
              checked={showWeatherAlerts}
              onChange={() => onShowWeatherAlertsChange?.(!showWeatherAlerts)}
            />
          </label>

          {CONTEXT_LAYERS.map((layer) => {
            const count = features?.[layer.key]?.length ?? 0;
            const checked = Boolean(visibleLayers[layer.key]);
            const hiddenByZoom = checked && zoom < layer.minZoom && count > 0;

            return (
              <label
                key={layer.key}
                className={[
                  "context-panel-row",
                  checked ? "" : "is-off",
                  count === 0 ? "is-empty" : ""
                ].join(" ")}
              >
                <span
                  className="context-panel-sticker"
                  style={{ "--sticker-color": layer.color }}
                >
                  {layer.sticker}
                </span>

                <span className="context-panel-label">
                  {layer.label}
                  {hiddenByZoom && (
                    <span className="context-panel-hint">Zoom in to see</span>
                  )}
                </span>

                <span className="context-panel-count">{count}</span>

                <input
                  type="checkbox"
                  className="context-panel-switch"
                  checked={checked}
                  onChange={() => toggleLayer(layer.key)}
                />
              </label>
            );
          })}

          {!hasFeatures && (
            <div className="context-panel-empty">
              Calculate a route to see its context.
            </div>
          )}

          <button
            className="context-panel-all"
            onClick={() => setAll(!allVisible)}
          >
            {allVisible ? "Hide all" : "Show all"}
          </button>
        </div>
      )}
    </div>
  );
}


// ===============================
// Weather section
// ===============================

function WeatherSection({ routes, contextDescription, selectedRouteId }) {
  const items = routes?.items ?? [];

  if (items.length === 0) {
    return null;
  }

  const index = Math.max(
    0,
    items.findIndex((route) => route.id === (selectedRouteId ?? items[0].id))
  );
  const route = items[index];

  const routeContext = (contextDescription?.items ?? []).find(
    (context) => context.route_id === route.id
  );

  const observations = routeContext?.weather?.observations ?? [];
  const summary = summarizeWeather(observations);
  const alerts = routeWeatherAlerts(routeContext);

  return (
    <div className="weather-section">
      <div className="context-panel-section-title">
        Weather · Route {index + 1}
        {summary?.from && (
          <span className="weather-section-time">
            {formatTimeWindow(summary.from, summary.to)}
          </span>
        )}
      </div>

      {summary ? (
        <div className="weather-grid">
          <WeatherMetric
            icon="🌡️"
            label="Temp."
            value={formatRange(summary.temperatureMin, summary.temperatureMax, "°C")}
          />
          <WeatherMetric
            icon="💧"
            label="Rain"
            value={formatValue(summary.precipitationTotal, 1, "mm")}
          />
          <WeatherMetric
            icon="💨"
            label="Wind"
            value={
              summary.windMax === null
                ? "–"
                : `${Math.round(summary.windMax * 3.6)} km/h`
            }
          />
          <WeatherMetric
            icon="☀️"
            label="UV"
            value={formatValue(summary.uvMax, 1, "")}
          />
        </div>
      ) : (
        <div className="context-panel-empty">No weather data for this trip.</div>
      )}

      {summary && (
        <div className="weather-alerts">
          {alerts.length > 0 ? (
            alerts.map((alert) => (
              <div
                key={alert.key}
                className={`weather-alert-item level-${alert.level}`}
                style={{ "--alert-color": alert.color }}
              >
                <span className="weather-alert-item-emoji">{alert.emoji}</span>
                <span className="weather-alert-item-text">
                  <span className="weather-alert-item-label">{alert.label}</span>
                  {alert.detail && (
                    <span className="weather-alert-item-detail">{alert.detail}</span>
                  )}
                </span>
              </div>
            ))
          ) : (
            <div className="weather-alert-none">✓ No weather alerts</div>
          )}
        </div>
      )}
    </div>
  );
}

function WeatherMetric({ icon, label, value }) {
  return (
    <div className="weather-metric">
      <span className="weather-metric-icon">{icon}</span>
      <span className="weather-metric-text">
        <span className="weather-metric-value">{value}</span>
        <span className="weather-metric-label">{label}</span>
      </span>
    </div>
  );
}

function countRoutesWithAlerts(routes, contextDescription) {
  const routeIds = new Set((routes?.items ?? []).map((route) => route.id));

  return (contextDescription?.items ?? []).filter(
    (context) => routeIds.has(context.route_id) && routeWeatherAlerts(context).length > 0
  ).length;
}

function formatValue(value, decimals, unit) {
  if (value === null || value === undefined || !Number.isFinite(value)) return "–";
  return `${value.toFixed(decimals)}${unit ? ` ${unit}` : ""}`;
}

function formatRange(min, max, unit) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return "–";
  if (Math.round(min) === Math.round(max)) return `${Math.round(min)} ${unit}`;
  return `${Math.round(min)}–${Math.round(max)} ${unit}`;
}

function formatTimeWindow(from, to) {
  const format = (date) =>
    date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

  if (!to || from.getTime() === to.getTime()) return format(from);
  return `${format(from)}–${format(to)}`;
}