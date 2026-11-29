// src/components/map/WeatherAlertLayer.jsx

import L from "leaflet";
import { Marker, Pane, Tooltip } from "react-leaflet";

import { maxAlertLevel, routeMidpoint, routeWeatherAlerts } from "./weatherAlerts";

import "./WeatherAlertLayer.css";


/**
 * WeatherAlertLayer
 * ------------------------------------
 * Shows a weather alert badge at the middle of each route that has
 * weather alerts during its trip (icy surfaces, heavy rain, wind, heat...).
 *
 * - Badge color = highest alert level of the route.
 * - The selected route's badge is in color; other routes' badges are grey.
 * - Clicking a badge selects its route.
 */
export default function WeatherAlertLayer({
  routes,
  contextDescription,
  selectedRouteId,
  onRouteSelect,
  visible = true
}) {
  if (!visible || !routes?.items || !contextDescription?.items) {
    return null;
  }

  const contextByRouteId = new Map(
    contextDescription.items.map((context) => [context.route_id, context])
  );

  const effectiveSelectedId = selectedRouteId ?? routes.items[0]?.id;

  const badges = routes.items
    .map((route, index) => {
      const alerts = routeWeatherAlerts(contextByRouteId.get(route.id));
      const position = routeMidpoint(route.geometry?.coordinates);

      if (alerts.length === 0 || !position) {
        return null;
      }

      return {
        route,
        index,
        alerts,
        position,
        dimmed: route.id !== effectiveSelectedId
      };
    })
    .filter(Boolean)
    // Dimmed badges first, selected route badge on top
    .sort((a, b) => Number(b.dimmed) - Number(a.dimmed));

  return (
    <Pane name="weather-alerts" style={{ zIndex: 560 }}>
      {badges.map(({ route, index, alerts, position, dimmed }) => (
        <Marker
          key={`weather-alert-${route.id}`}
          position={position}
          icon={getAlertBadgeIcon(alerts, dimmed)}
          zIndexOffset={dimmed ? 0 : 1000}
          keyboard={false}
          riseOnHover={true}
          eventHandlers={{
            click: () => onRouteSelect?.(route.id)
          }}
        >
          <Tooltip direction="top" className="weather-alert-tooltip">
            <div className="weather-alert-tooltip-title">
              Route {index + 1} · Weather alerts
            </div>

            {alerts.map((alert) => (
              <div
                key={alert.key}
                className="weather-alert-tooltip-item"
                style={{ "--alert-color": alert.color }}
              >
                <span className="weather-alert-tooltip-emoji">{alert.emoji}</span>
                <span>
                  <strong>{alert.label}</strong>
                  {alert.detail && (
                    <span className="weather-alert-tooltip-detail"> · {alert.detail}</span>
                  )}
                </span>
              </div>
            ))}
          </Tooltip>
        </Marker>
      ))}
    </Pane>
  );
}


// ===============================
// Badge icon
// ===============================

const MAX_EMOJIS = 3;
const iconCache = new Map();

function getAlertBadgeIcon(alerts, dimmed) {
  const level = maxAlertLevel(alerts) ?? "info";
  const emojis = alerts.slice(0, MAX_EMOJIS).map((alert) => alert.emoji);
  const extra = alerts.length - emojis.length;

  const cacheKey = `${level}|${dimmed}|${emojis.join("")}|${extra}`;

  if (iconCache.has(cacheKey)) {
    return iconCache.get(cacheKey);
  }

  const width = 18 + emojis.length * 20 + (extra > 0 ? 18 : 0);
  const height = 30;

  const icon = L.divIcon({
    className: "weather-alert-wrapper",
    html: `
      <div class="weather-alert-badge level-${level}${dimmed ? " is-dimmed" : ""}">
        <span class="weather-alert-sign">!</span>
        ${emojis.map((emoji) => `<span class="weather-alert-emoji">${emoji}</span>`).join("")}
        ${extra > 0 ? `<span class="weather-alert-extra">+${extra}</span>` : ""}
      </div>
    `,
    iconSize: [width, height],
    iconAnchor: [width / 2, height / 2],
    tooltipAnchor: [0, -height / 2]
  });

  iconCache.set(cacheKey, icon);

  return icon;
}