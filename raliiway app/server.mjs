import { createServer } from "node:http";
import { readFile, access, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { constants as fsConstants } from "node:fs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.join(__dirname, "frontend");
const liveDbPath = path.join(__dirname, "backend", "data", "live-db.json");
const backendDataDir = path.join(__dirname, "backend", "data");
const port = Number(process.env.PORT || 4173);
const userAgent = "RailiiWayIndia/1.0 (local development app)";
const cache = new Map();
let railwayDataPromise;

const contentTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon"
};

function safeResolve(urlPath) {
  const cleanPath = urlPath === "/" ? "/index.html" : urlPath;
  const resolvedPath = path.normalize(path.join(frontendDir, cleanPath));
  if (!resolvedPath.startsWith(frontendDir)) {
    return null;
  }
  return resolvedPath;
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

async function fetchJson(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      "User-Agent": userAgent,
      Accept: "application/json",
      ...(options.headers ?? {})
    }
  });

  if (!response.ok) {
    throw new Error(`Upstream request failed with ${response.status}`);
  }

  return response.json();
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

function formatTime(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${pad(hours)}:${pad(minutes)}`;
}

function formatDuration(value) {
  if (value <= 1) {
    return "1 min";
  }
  if (value < 60) {
    return `${value} min`;
  }
  const hours = Math.floor(value / 60);
  const minutes = value % 60;
  if (!minutes) {
    return `${hours} hr`;
  }
  return `${hours} hr ${minutes} min`;
}

function minutesUntil(targetMinutes, nowMinutes) {
  if (targetMinutes >= nowMinutes) {
    return targetMinutes - nowMinutes;
  }
  return 1440 - nowMinutes + targetMinutes;
}

async function loadLiveDb() {
  const cacheKey = "live-db";
  const cached = getCache(cacheKey);
  if (cached) {
    return cached;
  }

  const raw = await readFile(liveDbPath, "utf8");
  const parsed = JSON.parse(raw);
  setCache(cacheKey, parsed, 30 * 1000);
  return parsed;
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

async function loadOptionalKaggleDelayData() {
  const cacheKey = "kaggle-delay-data";
  const cached = getCache(cacheKey);
  if (cached) {
    return cached;
  }

  let kaggleDelayPath;
  try {
    const files = await readdir(backendDataDir);
    const matchedFile = files.find((file) =>
      file.toLowerCase().includes("railway_delay") && file.toLowerCase().endsWith(".csv")
    );
    if (!matchedFile) {
      const empty = [];
      setCache(cacheKey, empty, 30 * 1000);
      return empty;
    }
    kaggleDelayPath = path.join(backendDataDir, matchedFile);
    await access(kaggleDelayPath, fsConstants.F_OK);
  } catch {
    const empty = [];
    setCache(cacheKey, empty, 30 * 1000);
    return empty;
  }

  const raw = await readFile(kaggleDelayPath, "utf8");
  const lines = raw.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) {
    const empty = [];
    setCache(cacheKey, empty, 30 * 1000);
    return empty;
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

function getField(record, names) {
  for (const name of names) {
    if (record[name] != null && record[name] !== "") {
      return record[name];
    }
  }
  return "";
}

function parseDelayToMinutes(value) {
  if (!value) {
    return Number.NaN;
  }

  if (/^\d+:\d{2}:\d{2}$/.test(value)) {
    const [hours, minutes, seconds] = value.split(":").map(Number);
    return hours * 60 + minutes + (seconds >= 30 ? 1 : 0);
  }

  const directNumber = Number(value);
  if (!Number.isNaN(directNumber)) {
    return directNumber;
  }

  return Number.NaN;
}

function buildKaggleDelayInsight(crossing, observations, records) {
  if (!records.length) {
    return null;
  }

  const city = crossing.city.toLowerCase();
  const observedTrainNumbers = new Set(observations.map((item) => item.trainNumber));
  const matched = records.filter((record) => {
    const source = getField(record, ["source", "source station", "source_station", "from_station"]).toLowerCase();
    const destination = getField(record, ["destination", "destination station", "destination_station", "to_station", "destitnation"]).toLowerCase();
    const trainName = getField(record, ["train name", "train_name"]).toLowerCase();
    const trainNo = getField(record, ["train no", "train_no", "train number", "train_number"]);
    return (
      source.includes(city) ||
      destination.includes(city) ||
      trainName.includes(city) ||
      observedTrainNumbers.has(trainNo)
    );
  });

  if (!matched.length) {
    const allDelays = records
      .map((record) => parseDelayToMinutes(getField(record, ["dealy_min", "delay", "delay (in minutes)", "delay_minutes"])))
      .filter((value) => !Number.isNaN(value));

    if (!allDelays.length) {
      return null;
    }

    const overallAverage = Math.round(allDelays.reduce((sum, value) => sum + value, 0) / allDelays.length);
    return {
      count: 0,
      averageDelayMinutes: overallAverage,
      message: `Kaggle delay file loaded. Overall sample delay average is about ${overallAverage} min.`
    };
  }

  const delays = matched
    .map((record) =>
      parseDelayToMinutes(getField(record, ["dealy_min", "delay", "delay (in minutes)", "delay_minutes"]))
    )
    .filter((value) => !Number.isNaN(value));

  if (!delays.length) {
    return {
      count: matched.length,
      averageDelayMinutes: null,
      message: `Matched ${matched.length} old delay records for routes near ${crossing.city}.`
    };
  }

  const averageDelay = Math.round(delays.reduce((sum, value) => sum + value, 0) / delays.length);
  return {
    count: matched.length,
    averageDelayMinutes: averageDelay,
    message: `Matched ${matched.length} Kaggle delay records near ${crossing.city}. Average recorded delay is about ${averageDelay} min.`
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
  if (railwayDataPromise) {
    return railwayDataPromise;
  }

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
        type: props.type || "",
        zone: props.zone || "",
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

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === "/api/live-crossings") {
      const db = await loadLiveDb();
      const kaggleRows = await loadOptionalKaggleDelayData();
      const items = db.crossings.map((crossing) => {
        const observations = db.observations.filter((item) => item.crossingId === crossing.id);
        const estimate = buildHistoryEstimate(crossing, observations);
        const kaggleInsight = buildKaggleDelayInsight(crossing, observations, kaggleRows);
        return {
          ...crossing,
          ...estimate,
          kaggleInsight,
          note:
            observations.length > 0
              ? `${crossing.note} Based on ${observations.length} past gate records.`
              : crossing.note
        };
      });

      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ items }));
      return;
    }

    if (url.pathname === "/api/crossing-status") {
      const crossingId = url.searchParams.get("crossingId");
      if (!crossingId) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ message: "crossingId is required" }));
        return;
      }

      const db = await loadLiveDb();
      const kaggleRows = await loadOptionalKaggleDelayData();
      const crossing = db.crossings.find((item) => item.id === crossingId);
      if (!crossing) {
        res.writeHead(404, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ message: "Crossing not found" }));
        return;
      }

      const observations = db.observations.filter((item) => item.crossingId === crossingId);
      const estimate = buildHistoryEstimate(crossing, observations);
      const kaggleInsight = buildKaggleDelayInsight(crossing, observations, kaggleRows);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          item: {
            ...crossing,
            ...estimate,
            kaggleInsight,
            note:
              observations.length > 0
                ? `${crossing.note} Usually closes about ${Math.round(estimate.historyEstimate.averageLeadMinutes)} min after the train is seen at ${observations[0].stationName}.`
                : crossing.note
          }
        })
      );
      return;
    }

    if (url.pathname === "/api/crossing-history") {
      const crossingId = url.searchParams.get("crossingId");
      if (!crossingId) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ message: "crossingId is required" }));
        return;
      }

      const db = await loadLiveDb();
      const observations = db.observations
        .filter((item) => item.crossingId === crossingId)
        .map((item) => ({
          ...item,
          leadMinutes: toMinutes(item.gateClosedAt) - toMinutes(item.stationSeenAt),
          closedDurationMinutes: toMinutes(item.gateOpenedAt) - toMinutes(item.gateClosedAt)
        }));

      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ items: observations }));
      return;
    }

    if (url.pathname === "/api/suggest") {
      const query = (url.searchParams.get("q") || "").trim().toLowerCase();
      if (query.length < 2) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ stations: [], trains: [] }));
        return;
      }

      const cacheKey = `suggest:${query}`;
      const cached = getCache(cacheKey);
      if (cached) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(cached));
        return;
      }

      const railwayData = await loadRailwayData();

      const stations = railwayData.stations
        .filter((station) =>
          includesQuery(
            [station.name, station.code, station.state, station.address].join(" "),
            query
          )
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
        .slice(0, 6)
        .map((train) => ({
          type: "train",
          number: train.number,
          name: train.name,
          fromStationCode: train.fromStationCode,
          fromStationName: train.fromStationName,
          toStationCode: train.toStationCode,
          toStationName: train.toStationName,
          fromLat: train.fromLat,
          fromLon: train.fromLon,
          toLat: train.toLat,
          toLon: train.toLon
        }));

      const payload = { stations, trains };
      setCache(cacheKey, payload, 60 * 60 * 1000);
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(payload));
      return;
    }

    if (url.pathname === "/api/geocode") {
      const query = (url.searchParams.get("q") || "").trim();
      if (!query) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ message: "q is required" }));
        return;
      }

      const cacheKey = `geocode:${query.toLowerCase()}`;
      const cached = getCache(cacheKey);
      if (cached) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(cached));
        return;
      }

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
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(payload));
      return;
    }

    if (url.pathname === "/api/crossings-near") {
      const lat = Number(url.searchParams.get("lat"));
      const lon = Number(url.searchParams.get("lon"));
      const radius = Number(url.searchParams.get("radius") || "5000");

      if (Number.isNaN(lat) || Number.isNaN(lon)) {
        res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ message: "lat and lon are required" }));
        return;
      }

      const cacheKey = `crossings:${lat.toFixed(3)}:${lon.toFixed(3)}:${radius}`;
      const cached = getCache(cacheKey);
      if (cached) {
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify(cached));
        return;
      }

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
        const latKey = Number(item.lat).toFixed(4);
        const lonKey = Number(item.lon).toFixed(4);
        const dedupeKey = `${latKey}:${lonKey}`;
        if (seen.has(dedupeKey)) {
          continue;
        }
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
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify(payload));
      return;
    }

    const filePath = safeResolve(url.pathname);

    if (!filePath) {
      res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Forbidden");
      return;
    }

    const data = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": contentTypes[extension] || "application/octet-stream"
    });
    res.end(data);
  } catch (error) {
    if (error.code === "ENOENT") {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not Found");
      return;
    }

    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Server error");
  }
});

server.listen(port, () => {
  console.log(`RailiiWay India running at http://localhost:${port}`);
});
