// The real sky over a city you name: where it is from Photon (OpenStreetMap data), its weather from MET Norway.
// Only the city's name, then its coordinates, are sent, and only if you turn this on. A port of Memory
// Forest's weather.py (MIT, Barak Levy).
const PHOTON = 'https://photon.komoot.io/api/', FORECAST = 'https://api.met.no/weatherapi/locationforecast/2.0/compact'
const AGENT = 'Cosmo/1.0 (study tracker, runs on its user\'s own computer)'
const TOWNS = ['city', 'town', 'village', 'hamlet', 'municipality'], REGIONS = ['state', 'province', 'county', 'region', 'country']
const HOUR = 3_600_000, STALE = 6 * HOUR, KEEP = 24, RETRY = [1, 2, 5, 10].map(m => m * 60_000)
export const NOT_FOUND = 'city not found'

export function skyOf(symbol) {
  const s = symbol.split('_')[0]
  if (s.includes('thunder')) return 'storm'
  if (s.includes('snow')) return 'snow'
  if (/rain|sleet|drizzle/.test(s)) return 'rain'
  if (s === 'fog') return 'fog'
  return s === 'clearsky' || s === 'fair' ? 'clear' : 'cloudy'
}

export function readForecast(body) {
  const hours = {}
  for (const { time, data } of body.properties.timeseries) {
    const next = data.next_1_hours ?? data.next_6_hours ?? {}, now = data.instant.details
    hours[Date.parse(time)] = { symbol: next.summary?.symbol_code ?? 'cloudy', temp: now.air_temperature ?? null, wind: Math.round((now.wind_speed ?? 0) * 36) / 10, rain: data.next_1_hours?.details?.precipitation_amount ?? null }
  }
  return hours
}

/** Sunrise and sunset, from the usual sunrise equation. */
export function sunTimes(lat, lon, now) {
  const rad = Math.PI / 180, sin = x => Math.sin(x * rad), cos = x => Math.cos(x * rad)
  const n = Math.floor((now + lon / 15 * HOUR) / 86_400_000) - 10957, j = n - lon / 360, m = ((357.5291 + 0.98560028 * j) % 360 + 360) % 360
  const ecl = (m + 1.9148 * sin(m) + 0.02 * sin(2 * m) + 0.0003 * sin(3 * m) + 180 + 102.9372) % 360, transit = 2451545 + j + 0.0053 * sin(m) - 0.0069 * sin(2 * ecl)
  const sinD = sin(ecl) * sin(23.4397), cosW = (sin(-0.833) - sin(lat) * sinD) / (cos(lat) * Math.cos(Math.asin(sinD)))
  if (cosW < -1 || cosW > 1) return { sunrise: null, sunset: null, polar: cosW < -1 ? 'day' : 'night' }
  const half = Math.acos(cosW) / rad / 360, ms = jd => Math.round((jd - 2440587.5) * 86_400_000)
  return { sunrise: ms(transit - half), sunset: ms(transit + half), polar: null }
}

export function weatherAt({ hours, place }, now) {
  const at = Math.floor(now / HOUR) * HOUR, times = Object.keys(hours).map(Number).sort((a, b) => a - b), hour = hours[times.findLast(t => t <= at) ?? times[0]]
  if (!hour) return null
  const sun = sunTimes(place.lat, place.lon, now), day = sun.polar ? sun.polar === 'day' : now >= sun.sunrise && now < sun.sunset
  let weather = skyOf(hour.symbol)
  const windy = hour.wind >= 39 && weather !== 'fog', rained = [1, 2].reduce((n, k) => n + (hours[at - k * HOUR]?.rain ?? 0), 0) > 0.1
  if ((weather === 'clear' || weather === 'cloudy') && day && rained) weather = 'after_rain'
  return { weather, temp: hour.temp, windy, ...sun }
}

async function get(fetch, url, headers = {}) {
  const r = await fetch(url, { headers: { 'user-agent': AGENT, ...headers }, signal: AbortSignal.timeout(20_000) })
  if (r.status === 304) return { status: 304, headers: r.headers }
  if (!r.ok) throw new Error(`${new URL(url).hostname} answered ${r.status}`)
  return { status: r.status, headers: r.headers, body: await r.json() }
}

export async function findCity(city, fetch) {
  const { body } = await get(fetch, `${PHOTON}?${new URLSearchParams({ limit: 6, lang: 'en', osm_tag: 'place', q: city })}`)
  const found = (body.features ?? []).filter(f => [...TOWNS, ...REGIONS].includes(f.properties?.osm_value))
  if (!found.length) throw new Error(NOT_FOUND)
  // "Delhi" is a state first: the town of the same name in it is what is meant.
  const best = REGIONS.includes(found[0].properties.osm_value) ? found.find(f => TOWNS.includes(f.properties.osm_value) && f.properties.name === found[0].properties.name && f.properties.countrycode === found[0].properties.countrycode) ?? found[0] : found[0]
  const [lon, lat] = best.geometry.coordinates
  return { name: best.properties.name ?? city, country: best.properties.country ?? '', lat, lon }
}

/** Keeps the last forecast in the data file and fetches the next when it runs out, never holding a page up. */
export function createWeather(store, { fetch = globalThis.fetch } = {}) {
  let busy = null
  const saved = city => { const s = store.read('weather'); return s?.city === city.toLowerCase() ? s : null }

  async function refresh(city) {
    const prev = saved(city), now = store.now()
    try {
      const place = prev?.place ?? await findCity(city, fetch)
      const url = `${FORECAST}?${new URLSearchParams({ lat: place.lat.toFixed(4), lon: place.lon.toFixed(4) })}` // MET asks for no more than four decimals
      const r = await get(fetch, url, prev?.modified && prev.hours ? { 'if-modified-since': prev.modified } : {})
      const hours = Object.fromEntries(Object.entries({ ...prev?.hours, ...(r.body && readForecast(r.body)) }).filter(([t]) => Math.abs(t - now) <= KEEP * HOUR))
      store.write('weather', { city: city.toLowerCase(), place, hours, fetched: now, expires: Date.parse(r.headers.get('expires') ?? '') || now + 30 * 60_000, modified: r.headers.get('last-modified') ?? prev?.modified ?? null })
    } catch (e) {
      const why = e.message === NOT_FOUND ? NOT_FOUND : e.name === 'TimeoutError' || e.message === 'fetch failed' ? 'the weather service could not be reached' : /answered \d+$/.test(e.message) ? e.message : 'the weather service gave an answer Cosmo doesn’t understand'
      store.write('weather', { ...(prev ?? { city: city.toLowerCase() }), failed: now, fails: (prev?.fails ?? 0) + 1, error: why })
    }
  }

  function due(city) {
    const s = saved(city), now = store.now()
    if (!s) return true
    if (s.failed) return s.error !== NOT_FOUND && now - s.failed >= RETRY[Math.min(s.fails, RETRY.length) - 1]
    return now >= s.expires
  }

  return {
    /** The weather now, if known; a refresh starts by itself when it is due. */
    now(cfg) {
      const city = cfg.city.trim()
      if (!city || cfg.weather !== 'auto') return {}
      if (!busy && due(city)) busy = refresh(city).finally(() => { busy = null })
      const s = saved(city), fresh = s?.hours && store.now() - s.fetched <= STALE
      return { real: fresh ? weatherAt(s, store.now()) : null, place: s?.place ?? null, error: !fresh && s?.error ? s.error : '', busy: Boolean(busy) }
    },
    settled: () => busy ?? Promise.resolve(),
  }
}
