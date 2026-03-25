import { readFile, access, readdir } from "node:fs/promises";
import { constants as fsConstants } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, "..", "data");
const liveDbPath = path.join(dataDir, "live-db.json");
const cache = new Map();
let railwayDataPromise;

function json(statusCode, body) {
  return {
    statusCode,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": process.env.ALLOWED_ORIGIN || "*",
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS"
    },
    body: JSON.stringify(body)
  };
}

function getCache(key) {
  const item = cache.get(key);
  if (!item) {
    return null;
  }
  if (item.expiresAt < Date.now()) {
    cache.delete(key);
    return null;
  }
  return item.value;
}

function setCache(key, value, ttlMs = 10 * 60 * 1000) {
  cache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs
  });
}

function parseCsvLine(line) {
  const values = [];
  let current = "";
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (char === '"') {
      if (inQuotes && line[index + 1] === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === "," && !inQuotes) {
      values.push(current);
      current = "";
      continue;
    }

    current += char;
  }

  values.push(current);
  return values.map((value) => value.trim());
}

function includesQuery(text, query) {
  return String(text || "").toLowerCase().includes(query);
}

function toMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatDuration(value) {
  if (value <= 1) return "1 min";
  if (value < 60) return `${value} min`;
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  return minutes ? `${hours} hr ${minutes} min` : `${hours} hr`;
}

function minutesUntil(targetMinutes, nowMinutes) {
  if (targetMinutes >= nowMinutes) {
    return targetMinutes - nowMinutes;
  }
  return 1440 - nowMinutes + targetMinutes;
}

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "User-Agent": "RailiiWayIndia/1.0 (AWS Lambda)",
      Accept: "application/json",
      ...(options.headers ?? {})
    }
  });

  if (!response.ok) {
    throw new Error(`Upstream request failed with ${response.status}`);
  }

  return response.json();
}

async function loadLiveDb() {
  const cacheKey = "live-db";
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const raw = await readFile(liveDbPath, "utf8");
  const parsed = JSON.parse(raw);
  setCache(cacheKey, parsed, 30 * 1000);
  return parsed;
}

async function loadOptionalKaggleDelayData() {
  const cacheKey = "kaggle-delay-data";
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let kaggleDelayPath;
  try {
    const files = await readdir(dataDir);
    const matchedFile = files.find((file) =>
      file.toLowerCase().includes("railway_delay") && file.toLowerCase().endsWith(".csv")
    );
    if (!matchedFile) {
      setCache(cacheKey, [], 30 * 1000);
      return [];
    }
    kaggleDelayPath = path.join(dataDir, matchedFile);
    await access(kaggleDelayPath, fsConstants.F_OK);
  } catch {
    setCache(cacheKey, [], 30 * 1000);
    return [];
  }

  const raw = await readFile(kaggleDelayPath, "utf8");
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) {
    setCache(cacheKey, [], 30 * 1000);
    return [];
  }

  const headers = parseCsvLine(lines[0]).map((header) => header.toLowerCase());
  const rows = lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const record = {};
    headers.forEach((header, index) => {
      record[header] = values[index] ?? "";
    });
    return record;
  });

  setCache(cacheKey, rows, 30 * 1000);
  return rows;
}

function parseDelayToMinutes(value) {
  if (!value) return Number.NaN;
  if (/^\d+:\d{2}:\d{2}$/.test(value)) {
    const [hours, minutes, seconds] = value.split(":").map(Number);
    return hours * 60 + minutes + (seconds >= 30 ? 1 : 0);
  }
  const directNumber = Number(value);
  return Number.isNaN(directNumber) ? Number.NaN : directNumber;
}

function getField(record, names) {
  for (const name of names) {
    if (record[name] != null && record[name] !== "") {
      return record[name];
    }
  }
  return "";
}

function buildKaggleDelayInsight(crossing, observations, records) {
  if (!records.length) return null;

  const city = crossing.city.toLowerCase();
  const observedTrainNumbers = new Set(observations.map((item) => item.trainNumber));
  const matched = records.filter((record) => {
    const source = getField(record, ["source"]).toLowerCase();
    const destination = getField(record, ["destination", "destitnation"]).toLowerCase();
    const trainName = getField(record, ["train_name", "train name"]).toLowerCase();
    const trainNo = getField(record, ["train_no", "train no"]);
    return (
      source.includes(city) ||
      destination.includes(city) ||
      trainName.includes(city) ||
      observedTrainNumbers.has(trainNo)
    );
  });

  const workingSet = matched.length ? matched : records;
  const delays = workingSet
    .map((record) => parseDelayToMinutes(getField(record, ["dealy_min", "delay", "delay_minutes"])))
    .filter((value) => !Number.isNaN(value));

  if (!delays.length) return null;

  const averageDelay = Math.round(delays.reduce((sum, value) => sum + value, 0) / delays.length);
  return matched.length
    ? {
        count: matched.length,
        averageDelayMinutes: averageDelay,
        message: `Matched ${matched.length} Kaggle delay records near ${crossing.city}. Average recorded delay is about ${averageDelay} min.`
      }
    : {
        count: 0,
        averageDelayMinutes: averageDelay,
        message: `Kaggle delay file loaded. Overall sample delay average is about ${averageDelay} min.`
      };
}

function buildHistoryEstimate(crossing, observations) {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  const sorted = [...observations].sort(
    (left, right) => toMinutes(left.gateClosedAt) - toMinutes(right.gateClosedAt)
  );

  const activeObservation = sorted.find((item) => {
    const closeAt = toMinutes(item.gateClosedAt);
    const openAt = toMinutes(item.gateOpenedAt);
    return nowMinutes >= closeAt && nowMinutes < openAt;
  });

  const nextObservation =
    sorted.find((item) => nowMinutes < toMinutes(item.gateClosedAt)) ?? sorted[0] ?? null;

  const schedules = sorted.map((item) => ({
    start: item.gateClosedAt,
    end: item.gateOpenedAt,
    label: `${item.trainNumber} from ${item.stationName}`
  }));

  const averageLead =
    observations.reduce(
      (sum, item) => sum + (toMinutes(item.gateClosedAt) - toMinutes(item.stationSeenAt)),
      0
    ) / Math.max(1, observations.length);

  if (activeObservation) {
    const remaining = Math.max(1, toMinutes(activeObservation.gateOpenedAt) - nowMinutes);
    return {
      status: "closed",
      nextChange: `${activeObservation.gateOpenedAt} today`,
      schedules,
      historyEstimate: {
        badge: "CLOSED",
        headline: "Closed right now",
        message: `Opens in ${formatDuration(remaining)}`,
        basedOnCount: observations.length,
        averageLeadMinutes: Math.round(averageLead),
        confidence: observations.length >= 4 ? "medium" : "low"
      }
    };
  }

  if (nextObservation) {
    const untilClose = minutesUntil(toMinutes(nextObservation.gateClosedAt), nowMinutes);
    const closedFor = minutesUntil(
      toMinutes(nextObservation.gateOpenedAt),
      toMinutes(nextObservation.gateClosedAt)
    );

    return {
      status: "open",
      nextChange: `${nextObservation.gateClosedAt} today`,
      schedules,
      historyEstimate: {
        badge: "OPEN",
        headline: "Open right now",
        message: `Closes in ${formatDuration(untilClose)} for ${formatDuration(closedFor)}`,
        basedOnCount: observations.length,
        averageLeadMinutes: Math.round(averageLead),
        confidence: observations.length >= 4 ? "medium" : "low",
        typicalTrain: nextObservation.trainNumber,
        seenAtStation: nextObservation.stationName
      }
    };
  }

  return {
    status: crossing.status,
    nextChange: "No past timing found",
    schedules: [],
    historyEstimate: {
      badge: "UNKNOWN",
      headline: "No timing history",
      message: "Past gate records are not available yet.",
      basedOnCount: 0,
      averageLeadMinutes: 0,
      confidence: "low"
    }
  };
}

async function loadRailwayData() {
  if (railwayDataPromise) return railwayDataPromise;

  railwayDataPromise = (async () => {
    const [stationsGeoJson, trainsGeoJson] = await Promise.all([
      fetchJson("https://raw.githubusercontent.com/datameet/railways/master/stations.json"),
      fetchJson("https://raw.githubusercontent.com/datameet/railways/master/trains.json")
    ]);

    const stations = (stationsGeoJson.features ?? []).map((feature) => ({
      code: feature.properties?.code || "",
      name: feature.properties?.name || "",
      state: feature.properties?.state || "",
      zone: feature.properties?.zone || "",
      address: feature.properties?.address || "",
      lat: feature.geometry?.coordinates?.[1] ?? null,
      lon: feature.geometry?.coordinates?.[0] ?? null
    }));

    const stationByCode = new Map(stations.map((station) => [station.code, station]));
    const trains = (trainsGeoJson.features ?? []).map((feature) => {
      const props = feature.properties ?? {};
      const fromStation = stationByCode.get(props.from_station_code) ?? null;
      const toStation = stationByCode.get(props.to_station_code) ?? null;

      return {
        number: props.number || "",
        name: props.name || "",
        fromStationCode: props.from_station_code || "",
        fromStationName: props.from_station_name || "",
        toStationCode: props.to_station_code || "",
        toStationName: props.to_station_name || "",
        fromLat: fromStation?.lat ?? null,
        fromLon: fromStation?.lon ?? null,
        toLat: toStation?.lat ?? null,
        toLon: toStation?.lon ?? null
      };
    });

    return { stations, trains };
  })().catch((error) => {
    railwayDataPromise = null;
    throw error;
  });

  return railwayDataPromise;
}

async function handleLiveCrossings() {
  const db = await loadLiveDb();
  const kaggleRows = await loadOptionalKaggleDelayData();
  const items = db.crossings.map((crossing) => {
    const observations = db.observations.filter((item) => item.crossingId === crossing.id);
    const estimate = buildHistoryEstimate(crossing, observations);
    return {
      ...crossing,
      ...estimate,
      kaggleInsight: buildKaggleDelayInsight(crossing, observations, kaggleRows),
      note:
        observations.length > 0
          ? `${crossing.note} Based on ${observations.length} past gate records.`
          : crossing.note
    };
  });

  return json(200, { items });
}

async function handleCrossingStatus(queryStringParameters) {
  const crossingId = queryStringParameters?.crossingId;
  if (!crossingId) return json(400, { message: "crossingId is required" });

  const db = await loadLiveDb();
  const kaggleRows = await loadOptionalKaggleDelayData();
  const crossing = db.crossings.find((item) => item.id === crossingId);
  if (!crossing) return json(404, { message: "Crossing not found" });

  const observations = db.observations.filter((item) => item.crossingId === crossingId);
  const estimate = buildHistoryEstimate(crossing, observations);
  return json(200, {
    item: {
      ...crossing,
      ...estimate,
      kaggleInsight: buildKaggleDelayInsight(crossing, observations, kaggleRows),
      note:
        observations.length > 0
          ? `${crossing.note} Usually closes about ${Math.round(estimate.historyEstimate.averageLeadMinutes)} min after the train is seen at ${observations[0].stationName}.`
          : crossing.note
    }
  });
}

async function handleCrossingHistory(queryStringParameters) {
  const crossingId = queryStringParameters?.crossingId;
  if (!crossingId) return json(400, { message: "crossingId is required" });

  const db = await loadLiveDb();
  const items = db.observations
    .filter((item) => item.crossingId === crossingId)
    .map((item) => ({
      ...item,
      leadMinutes: toMinutes(item.gateClosedAt) - toMinutes(item.stationSeenAt),
      closedDurationMinutes: toMinutes(item.gateOpenedAt) - toMinutes(item.gateClosedAt)
    }));

  return json(200, { items });
}

async function handleSuggest(queryStringParameters) {
  const query = (queryStringParameters?.q || "").trim().toLowerCase();
  if (query.length < 2) return json(200, { stations: [], trains: [] });

  const cacheKey = `suggest:${query}`;
  const cached = getCache(cacheKey);
  if (cached) return json(200, cached);

  const railwayData = await loadRailwayData();
  const stations = railwayData.stations
    .filter((station) =>
      includesQuery([station.name, station.code, station.state, station.address].join(" "), query)
    )
    .slice(0, 6)
    .map((station) => ({
      type: "station",
      code: station.code,
      name: station.name,
      state: station.state,
      zone: station.zone,
      lat: station.lat,
      lon: station.lon
    }));

  const trains = railwayData.trains
    .filter((train) =>
      includesQuery(
        [
          train.number,
          train.name,
          train.fromStationName,
          train.toStationName,
          train.fromStationCode,
          train.toStationCode
        ].join(" "),
        query
      )
    )
    .slice(0, 6);

  const payload = { stations, trains };
  setCache(cacheKey, payload, 60 * 60 * 1000);
  return json(200, payload);
}

async function handleGeocode(queryStringParameters) {
  const query = (queryStringParameters?.q || "").trim();
  if (!query) return json(400, { message: "q is required" });

  const cacheKey = `geocode:${query.toLowerCase()}`;
  const cached = getCache(cacheKey);
  if (cached) return json(200, cached);

  const geocodeUrl =
    "https://nominatim.openstreetmap.org/search" +
    `?format=jsonv2&addressdetails=1&countrycodes=in&limit=5&q=${encodeURIComponent(query)}`;
  const data = await fetchJson(geocodeUrl);
  const payload = {
    items: data.map((item) => ({
      lat: item.lat,
      lon: item.lon,
      displayName: item.display_name,
      state: item.address?.state || item.address?.region || "Unknown state"
    }))
  };
  setCache(cacheKey, payload);
  return json(200, payload);
}

async function handleCrossingsNear(queryStringParameters) {
  const lat = Number(queryStringParameters?.lat);
  const lon = Number(queryStringParameters?.lon);
  const radius = Number(queryStringParameters?.radius || "5000");
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return json(400, { message: "lat and lon are required" });
  }

  const cacheKey = `crossings:${lat.toFixed(3)}:${lon.toFixed(3)}:${radius}`;
  const cached = getCache(cacheKey);
  if (cached) return json(200, cached);

  const query = `
[out:json][timeout:25];
(
  node(around:${radius},${lat},${lon})["railway"="level_crossing"];
  node(around:${radius},${lat},${lon})["crossing"="railway"];
);
out body;
  `.trim();

  const data = await fetchJson("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded; charset=utf-8"
    },
    body: `data=${encodeURIComponent(query)}`
  });

  const deduped = [];
  const seen = new Set();
  for (const item of data.elements ?? []) {
    const dedupeKey = `${Number(item.lat).toFixed(4)}:${Number(item.lon).toFixed(4)}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    deduped.push(item);
  }

  const payload = {
    items: deduped.map((item) => ({
      id: item.id,
      lat: item.lat,
      lon: item.lon,
      name: item.tags?.name || item.tags?.ref || null,
      ref: item.tags?.ref || null,
      roadName: item.tags?.["addr:street"] || item.tags?.name || "Unnamed road",
      state: item.tags?.["addr:state"] || null
    }))
  };

  setCache(cacheKey, payload);
  return json(200, payload);
}

export async function handler(event) {
  if (event.requestContext?.http?.method === "OPTIONS") {
    return json(200, { ok: true });
  }

  const pathName = event.rawPath || event.path || "/";
  const queryStringParameters = event.queryStringParameters || {};

  try {
    if (pathName.endsWith("/api/live-crossings")) {
      return await handleLiveCrossings();
    }
    if (pathName.endsWith("/api/crossing-status")) {
      return await handleCrossingStatus(queryStringParameters);
    }
    if (pathName.endsWith("/api/crossing-history")) {
      return await handleCrossingHistory(queryStringParameters);
    }
    if (pathName.endsWith("/api/suggest")) {
      return await handleSuggest(queryStringParameters);
    }
    if (pathName.endsWith("/api/geocode")) {
      return await handleGeocode(queryStringParameters);
    }
    if (pathName.endsWith("/api/crossings-near")) {
      return await handleCrossingsNear(queryStringParameters);
    }

    return json(404, { message: "Not Found" });
  } catch (error) {
    return json(500, {
      message: "Server error",
      detail: error.message
    });
  }
}
