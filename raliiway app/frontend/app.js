import { crossings as seedCrossings } from "./data/crossings.js";

const apiBase = (window.RAILIIWAY_CONFIG?.apiBase || "").replace(/\/$/, "");

function apiUrl(path) {
  if (!apiBase) {
    return path;
  }
  return `${apiBase}${path}`;
}

async function apiFetch(path, options) {
  return fetch(apiUrl(path), options);
}

function pad(value) {
  return String(value).padStart(2, "0");
}

function formatSimpleTime(totalMinutes) {
  const normalized = ((totalMinutes % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;
  return `${pad(hours)}:${pad(minutes)}`;
}

function buildFallbackCrossings() {
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  return structuredClone(seedCrossings).map((crossing) => {
    if (crossing.id !== "gj-bardoli-mandvi") {
      return crossing;
    }

    return {
      ...crossing,
      sourceType: "fallback-demo",
      note: "Fallback mode: this screen is using local sample data until the live API responds.",
      schedules: [
        {
          start: formatSimpleTime(nowMinutes + 5),
          end: formatSimpleTime(nowMinutes + 13),
          label: "Upcoming train"
        },
        {
          start: formatSimpleTime(nowMinutes + 90),
          end: formatSimpleTime(nowMinutes + 102),
          label: "Later train"
        },
        {
          start: formatSimpleTime(nowMinutes + 210),
          end: formatSimpleTime(nowMinutes + 224),
          label: "Evening train"
        }
      ]
    };
  });
}

const state = {
  crossings: buildFallbackCrossings(),
  selectedId: "gj-bardoli-mandvi",
  search: "",
  selectedPlace: "Bardoli",
  stateFilter: "all",
  statusFilter: "all",
  sourceFilter: "all",
  onlineStatus: "Connecting to live API...",
  suggestions: {
    stations: [],
    trains: [],
    crossings: []
  },
  selectedTrain: null,
  suggestionRequestId: 0,
  liveApiConnected: false
};

const elements = {
  currentTime: document.querySelector("#current-time"),
  selectedPlace: document.querySelector("#selected-place"),
  onlineStatus: document.querySelector("#online-status"),
  searchInput: document.querySelector("#search-input"),
  suggestionList: document.querySelector("#suggestion-list"),
  trainHelper: document.querySelector("#train-helper"),
  trainHelperName: document.querySelector("#train-helper-name"),
  trainHelperRoute: document.querySelector("#train-helper-route"),
  useTrainFromButton: document.querySelector("#use-train-from-btn"),
  useTrainToButton: document.querySelector("#use-train-to-btn"),
  loadOnlineButton: document.querySelector("#load-online-btn"),
  resetButton: document.querySelector("#reset-btn"),
  stateFilter: document.querySelector("#state-filter"),
  statusFilter: document.querySelector("#status-filter"),
  sourceFilter: document.querySelector("#source-filter"),
  resultsTitle: document.querySelector("#results-title"),
  resultsCount: document.querySelector("#results-count"),
  crossingList: document.querySelector("#crossing-list"),
  detailName: document.querySelector("#detail-name"),
  detailRoute: document.querySelector("#detail-route"),
  detailStatus: document.querySelector("#detail-status"),
  detailSource: document.querySelector("#detail-source"),
  detailNextChange: document.querySelector("#detail-next-change"),
  detailNote: document.querySelector("#detail-note"),
  detailSchedule: document.querySelector("#detail-schedule"),
  estimateMeta: document.querySelector("#estimate-meta"),
  statusHero: document.querySelector("#status-hero"),
  statusHeadline: document.querySelector("#status-headline"),
  statusMessage: document.querySelector("#status-message"),
  adminCrossing: document.querySelector("#admin-crossing"),
  adminStatus: document.querySelector("#admin-status"),
  adminSource: document.querySelector("#admin-source"),
  adminNote: document.querySelector("#admin-note"),
  applyUpdateButton: document.querySelector("#apply-update-btn")
};

let suggestionTimer;

function toMinutes(value) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function formatClock(date = new Date()) {
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  });
}

function formatMinutes(value) {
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

function getScheduleInfo(crossing) {
  const schedule = [...(crossing.schedules ?? [])].sort(
    (left, right) => toMinutes(left.start) - toMinutes(right.start)
  );
  const now = new Date();
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  const activeWindow = schedule.find((item) => {
    const start = toMinutes(item.start);
    const end = toMinutes(item.end);
    return nowMinutes >= start && nowMinutes < end;
  });

  const nextWindow =
    schedule.find((item) => nowMinutes < toMinutes(item.start)) ?? schedule[0] ?? null;

  return {
    nowMinutes,
    schedule,
    activeWindow,
    nextWindow
  };
}

function getEffectiveCrossing(crossing) {
  const scheduleInfo = getScheduleInfo(crossing);
  return {
    ...crossing,
    scheduleInfo,
    nextChange:
      crossing.nextChange ??
      (scheduleInfo.nextWindow ? `${scheduleInfo.nextWindow.start} today` : "No timing available")
  };
}

function getFriendlyStatus(crossing) {
  if (crossing.historyEstimate) {
    return {
      tone: crossing.historyEstimate.badge.toLowerCase(),
      badge: crossing.historyEstimate.badge,
      headline: crossing.historyEstimate.headline,
      message: crossing.historyEstimate.message
    };
  }

  const info = crossing.scheduleInfo;
  const nowMinutes = info.nowMinutes;

  if (crossing.status === "unknown") {
    return {
      tone: "unknown",
      badge: "UNKNOWN",
      headline: "Live status not available",
      message: "Location found. Please confirm gate status locally."
    };
  }

  if (crossing.status === "closed" && info.activeWindow) {
    const endMinutes = toMinutes(info.activeWindow.end);
    const remaining = Math.max(1, endMinutes - nowMinutes);
    return {
      tone: "closed",
      badge: "CLOSED",
      headline: "Closed right now",
      message: `Opens in ${formatMinutes(remaining)}`
    };
  }

  if (info.nextWindow) {
    const startMinutes = toMinutes(info.nextWindow.start);
    const endMinutes = toMinutes(info.nextWindow.end);
    const untilClose = minutesUntil(startMinutes, nowMinutes);
    const closedFor = minutesUntil(endMinutes, startMinutes);

    return {
      tone: "open",
      badge: "OPEN",
      headline: "Open right now",
      message: `Closes in ${formatMinutes(untilClose)} for ${formatMinutes(closedFor)}`
    };
  }

  return {
    tone: "open",
    badge: "OPEN",
    headline: "Open right now",
    message: "No more closure timing is listed for today."
  };
}

function getFilteredCrossings() {
  return state.crossings
    .map(getEffectiveCrossing)
    .filter((crossing) => {
      const term = state.search.trim().toLowerCase();
      const haystack = [
        crossing.name,
        crossing.city,
        crossing.state,
        crossing.route,
        crossing.zone
      ]
        .join(" ")
        .toLowerCase();

      const matchesSearch = !term || haystack.includes(term);
      const matchesState =
        state.stateFilter === "all" || crossing.state === state.stateFilter;
      const matchesStatus =
        state.statusFilter === "all" || crossing.status === state.statusFilter;
      const matchesSource =
        state.sourceFilter === "all" || crossing.sourceType === state.sourceFilter;

      return matchesSearch && matchesState && matchesStatus && matchesSource;
    });
}

function fillStateFilter() {
  const states = [...new Set(state.crossings.map((item) => item.state))].sort();
  elements.stateFilter.innerHTML =
    '<option value="all">All states</option>' +
    states.map((item) => `<option value="${item}">${item}</option>`).join("");
}

function fillAdminCrossings() {
  const previousValue = elements.adminCrossing.value;
  elements.adminCrossing.innerHTML = state.crossings
    .map((crossing) => `<option value="${crossing.id}">${crossing.name}</option>`)
    .join("");

  if (previousValue && state.crossings.some((crossing) => crossing.id === previousValue)) {
    elements.adminCrossing.value = previousValue;
  }
}

function renderTopBar(filtered) {
  elements.currentTime.textContent = formatClock();
  elements.selectedPlace.textContent = state.selectedPlace;
  elements.onlineStatus.textContent = state.onlineStatus;
  elements.resultsTitle.textContent = state.selectedPlace
    ? `${state.selectedPlace} and nearby crossings`
    : "Easy pick list";
  elements.resultsCount.textContent = `${filtered.length} crossings`;
}

function renderCrossingList(filtered) {
  if (!filtered.length) {
    elements.crossingList.innerHTML =
      '<div class="note-box"><p>No crossing found. Try Bardoli, Surat, a station code, or a train number.</p></div>';
    return;
  }

  elements.crossingList.innerHTML = filtered
    .map((crossing) => {
      const friendly = getFriendlyStatus(crossing);
      return `
        <article class="crossing-card ${crossing.id === state.selectedId ? "active" : ""}" data-id="${crossing.id}">
          <div class="card-top">
            <h3>${crossing.name}</h3>
            <span class="status-badge ${friendly.tone}">${friendly.badge}</span>
          </div>
          <p class="crossing-meta">${crossing.city}, ${crossing.state}</p>
          <p class="crossing-note">${friendly.headline}. ${friendly.message}</p>
        </article>
      `;
    })
    .join("");

  document.querySelectorAll(".crossing-card").forEach((card) => {
    card.addEventListener("click", () => {
      state.selectedId = card.dataset.id;
      state.selectedTrain = null;
      render();
      loadCrossingStatus(state.selectedId);
    });
  });
}

function renderMainStatus(filtered) {
  const selected = filtered.find((item) => item.id === state.selectedId) ?? filtered[0] ?? null;

  if (!selected) {
    return;
  }

  state.selectedId = selected.id;
  const friendly = getFriendlyStatus(selected);
  elements.detailName.textContent = selected.name;
  elements.detailRoute.textContent = `${selected.route} - ${selected.city}, ${selected.state}`;
  elements.detailStatus.textContent = friendly.badge;
  elements.detailStatus.className = `status-badge ${friendly.tone}`;
  elements.statusHero.className = `status-hero ${friendly.tone}`;
  elements.statusHeadline.textContent = friendly.headline;
  elements.statusMessage.textContent = friendly.message;
  elements.detailSource.textContent = selected.sourceType;
  elements.detailNextChange.textContent = selected.nextChange;
  elements.detailNote.textContent = selected.note;
  elements.estimateMeta.textContent = selected.historyEstimate
    ? `${selected.kaggleInsight ? `${selected.kaggleInsight.message} ` : ""}Based on ${selected.historyEstimate.basedOnCount} gate records. Typical gate close starts about ${selected.historyEstimate.averageLeadMinutes} min after the train is seen at station.`
    : "Showing current app data.";

  elements.detailSchedule.innerHTML = selected.scheduleInfo.schedule.length
    ? selected.scheduleInfo.schedule
        .map((item) => {
          const startMinutes = toMinutes(item.start);
          const endMinutes = toMinutes(item.end);
          const duration = minutesUntil(endMinutes, startMinutes);
          return `
            <div class="schedule-row">
              <strong class="schedule-time">${item.start} to ${item.end}</strong>
              <p>${item.label}</p>
              <p>Gate may stay closed for about ${formatMinutes(duration)}</p>
            </div>
          `;
        })
        .join("")
    : '<div class="note-box"><p>No timing list is available for this crossing yet.</p></div>';
}

function renderTrainHelper() {
  if (!state.selectedTrain) {
    elements.trainHelper.classList.add("hidden");
    return;
  }

  elements.trainHelper.classList.remove("hidden");
  elements.trainHelperName.textContent =
    `${state.selectedTrain.number} - ${state.selectedTrain.name}`;
  elements.trainHelperRoute.textContent =
    `${state.selectedTrain.fromStationName} to ${state.selectedTrain.toStationName}`;
}

function buildSuggestionButton(group, index, title, subtitle) {
  return `
    <button class="suggestion-item" data-group="${group}" data-index="${index}">
      <strong>${title}</strong>
      <span>${subtitle}</span>
    </button>
  `;
}

function renderSuggestions() {
  const hasStations = state.suggestions.stations.length > 0;
  const hasTrains = state.suggestions.trains.length > 0;
  const hasCrossings = state.suggestions.crossings.length > 0;

  if (!hasStations && !hasTrains && !hasCrossings) {
    elements.suggestionList.classList.add("hidden");
    elements.suggestionList.innerHTML = "";
    return;
  }

  const parts = [];

  if (hasCrossings) {
    parts.push('<div class="suggestion-group-title">Saved crossings</div>');
    parts.push(
      ...state.suggestions.crossings.map((item, index) =>
        buildSuggestionButton("crossings", index, item.name, `${item.city}, ${item.state}`)
      )
    );
  }

  if (hasStations) {
    parts.push('<div class="suggestion-group-title">Stations</div>');
    parts.push(
      ...state.suggestions.stations.map((item, index) =>
        buildSuggestionButton(
          "stations",
          index,
          `${item.name} (${item.code})`,
          `${item.state} - ${item.zone}`
        )
      )
    );
  }

  if (hasTrains) {
    parts.push('<div class="suggestion-group-title">Trains</div>');
    parts.push(
      ...state.suggestions.trains.map((item, index) =>
        buildSuggestionButton(
          "trains",
          index,
          `${item.number} - ${item.name}`,
          `${item.fromStationName} to ${item.toStationName}`
        )
      )
    );
  }

  elements.suggestionList.classList.remove("hidden");
  elements.suggestionList.innerHTML = parts.join("");
  elements.suggestionList.querySelectorAll(".suggestion-item").forEach((button) => {
    button.addEventListener("click", () => {
      handleSuggestionSelect(button.dataset.group, Number(button.dataset.index));
    });
  });
}

function mergeCrossingItem(item) {
  const index = state.crossings.findIndex((crossing) => crossing.id === item.id);
  if (index >= 0) {
    state.crossings[index] = { ...state.crossings[index], ...item };
  } else {
    state.crossings.push(item);
  }
}

async function loadInitialCrossings() {
  try {
    const response = await apiFetch("/api/live-crossings");
    if (!response.ok) {
      throw new Error("Live crossing API failed");
    }

    const data = await response.json();
    state.crossings = data.items ?? state.crossings;
    state.selectedId = state.crossings[0]?.id ?? state.selectedId;
    state.selectedPlace =
      state.crossings.find((item) => item.id === state.selectedId)?.city ?? "Bardoli";
    state.liveApiConnected = true;
    state.onlineStatus = "Live API connected. Predictions now use past crossing records.";
    fillStateFilter();
    render();
    loadCrossingStatus(state.selectedId);
  } catch (error) {
    state.liveApiConnected = false;
    state.onlineStatus = `Live API not available. Using fallback data. ${error.message}.`;
    render();
  }
}

async function loadCrossingStatus(crossingId) {
  const crossing = state.crossings.find((item) => item.id === crossingId);
  if (!crossing || crossing.sourceType === "osm") {
    return;
  }

  try {
    const response = await apiFetch(
      `/api/crossing-status?crossingId=${encodeURIComponent(crossingId)}`
    );
    if (!response.ok) {
      throw new Error("Status API failed");
    }

    const data = await response.json();
    if (data.item) {
      mergeCrossingItem(data.item);
      render();
    }
  } catch {
    // Keep last known status if refresh fails.
  }
}

async function loadCrossingsNearCoordinates(label, lat, lon, stateName = "Unknown state") {
  const response = await apiFetch(
    `/api/crossings-near?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&radius=5000`
  );
  if (!response.ok) {
    throw new Error("Crossing lookup failed");
  }

  const crossingData = await response.json();
  const onlineCrossings = (crossingData.items ?? []).map((item, index) => ({
    id: `osm-${item.id}-${index}`,
    name: item.name || item.ref || `Nearby crossing ${index + 1}`,
    city: label,
    state: item.state || stateName || "Unknown state",
    zone: "OpenStreetMap",
    route: item.roadName || "Mapped crossing road",
    sourceType: "osm",
    status: "unknown",
    nextChange: "No live status API",
    note: "This crossing location is real, but live gate status is not available from public data.",
    schedules: []
  }));

  state.crossings = [
    ...state.crossings.filter((item) => item.sourceType !== "osm"),
    ...onlineCrossings
  ];
  state.selectedId = onlineCrossings[0]?.id ?? state.selectedId;
  state.selectedPlace = label;
  state.search = "";
  state.suggestions = { stations: [], trains: [], crossings: [] };
  elements.searchInput.value = label;
  state.onlineStatus = onlineCrossings.length
    ? `Found ${onlineCrossings.length} mapped crossings near ${label}.`
    : `No mapped crossings found near ${label}.`;
}

async function handleSuggestionSelect(group, index) {
  if (group === "crossings") {
    const crossing = state.suggestions.crossings[index];
    if (!crossing) {
      return;
    }

    state.selectedId = crossing.id;
    state.selectedPlace = crossing.city;
    state.selectedTrain = null;
    state.search = "";
    state.suggestions = { stations: [], trains: [], crossings: [] };
    elements.searchInput.value = crossing.name;
    state.onlineStatus = `${crossing.name} selected.`;
    render();
    loadCrossingStatus(crossing.id);
    return;
  }

  if (group === "stations") {
    const station = state.suggestions.stations[index];
    if (!station) {
      return;
    }

    try {
      state.onlineStatus = `Loading crossings near ${station.name}...`;
      state.selectedTrain = null;
      render();
      await loadCrossingsNearCoordinates(station.name, station.lat, station.lon, station.state);
      render();
    } catch (error) {
      state.onlineStatus = `Could not load station result. ${error.message}.`;
      render();
    }
    return;
  }

  if (group === "trains") {
    const train = state.suggestions.trains[index];
    if (!train) {
      return;
    }

    state.selectedTrain = train;
    state.suggestions = { stations: [], trains: [], crossings: [] };
    state.search = "";
    elements.searchInput.value = `${train.number} ${train.name}`;
    state.onlineStatus = "Train selected. Tap departure station or arrival station below.";
    render();
  }
}

async function useSelectedTrainStation(kind) {
  if (!state.selectedTrain) {
    return;
  }

  const isFrom = kind === "from";
  const label = isFrom ? state.selectedTrain.fromStationName : state.selectedTrain.toStationName;
  const lat = isFrom ? state.selectedTrain.fromLat : state.selectedTrain.toLat;
  const lon = isFrom ? state.selectedTrain.fromLon : state.selectedTrain.toLon;

  if (lat == null || lon == null) {
    state.onlineStatus = `Coordinates not found for ${label}.`;
    render();
    return;
  }

  try {
    state.onlineStatus = `Loading crossings near ${label}...`;
    render();
    await loadCrossingsNearCoordinates(label, lat, lon);
    render();
  } catch (error) {
    state.onlineStatus = `Could not load ${label}. ${error.message}.`;
    render();
  }
}

async function loadOnlineCrossings() {
  const query = elements.searchInput.value.trim();
  if (!query) {
    state.onlineStatus = "Please type a place, station, or train first.";
    render();
    return;
  }

  if (state.selectedTrain) {
    state.onlineStatus = "Train selected. Please tap departure station or arrival station.";
    render();
    return;
  }

  state.onlineStatus = `Searching for ${query}...`;
  render();

  try {
    const geocodeResponse = await apiFetch(`/api/geocode?q=${encodeURIComponent(query)}`);
    if (!geocodeResponse.ok) {
      throw new Error("Place search failed");
    }

    const geocodeData = await geocodeResponse.json();
    const place = geocodeData.items?.[0];
    if (!place) {
      state.onlineStatus = `Could not find ${query}. Try another place or station name.`;
      render();
      return;
    }

    await loadCrossingsNearCoordinates(query, place.lat, place.lon, place.state);
    render();
  } catch (error) {
    state.onlineStatus = `Could not load online data. ${error.message}.`;
    render();
  }
}

function resetFilters() {
  state.search = "";
  state.selectedPlace = "Bardoli";
  state.stateFilter = "all";
  state.statusFilter = "all";
  state.sourceFilter = "all";
  state.selectedId = "gj-bardoli-mandvi";
  state.selectedTrain = null;
  state.suggestions = { stations: [], trains: [], crossings: [] };
  state.crossings = buildFallbackCrossings();
  state.onlineStatus = "Reloading live API data...";
  elements.searchInput.value = "";
  elements.stateFilter.value = "all";
  elements.statusFilter.value = "all";
  elements.sourceFilter.value = "all";
  render();
  loadInitialCrossings();
}

function applyAdminUpdate() {
  const crossing = state.crossings.find((item) => item.id === elements.adminCrossing.value);
  if (!crossing) {
    return;
  }

  crossing.status = elements.adminStatus.value;
  crossing.sourceType = elements.adminSource.value;
  if (elements.adminNote.value.trim()) {
    crossing.note = elements.adminNote.value.trim();
  }
  state.selectedId = crossing.id;
  state.selectedTrain = null;
  state.onlineStatus = `${crossing.name} updated to ${crossing.status}.`;
  render();
}

async function requestSuggestions(query) {
  const trimmed = query.trim();
  if (trimmed.length < 2) {
    state.suggestions = { stations: [], trains: [], crossings: [] };
    renderSuggestions();
    return;
  }

  const requestId = ++state.suggestionRequestId;
  const localCrossings = state.crossings
    .filter((item) =>
      [item.name, item.city, item.route, item.state]
        .join(" ")
        .toLowerCase()
        .includes(trimmed.toLowerCase())
    )
    .slice(0, 4);

  try {
    const response = await apiFetch(`/api/suggest?q=${encodeURIComponent(trimmed)}`);
    if (!response.ok) {
      throw new Error("Suggestion lookup failed");
    }

    const data = await response.json();
    if (requestId !== state.suggestionRequestId) {
      return;
    }

    state.suggestions = {
      crossings: localCrossings,
      stations: data.stations ?? [],
      trains: data.trains ?? []
    };
    renderSuggestions();
  } catch {
    if (requestId !== state.suggestionRequestId) {
      return;
    }

    state.suggestions = {
      crossings: localCrossings,
      stations: [],
      trains: []
    };
    renderSuggestions();
  }
}

function attachEvents() {
  elements.searchInput.addEventListener("input", (event) => {
    state.search = event.target.value;
    state.selectedTrain = null;
    render();

    window.clearTimeout(suggestionTimer);
    suggestionTimer = window.setTimeout(() => {
      requestSuggestions(event.target.value);
    }, 220);
  });

  elements.stateFilter.addEventListener("change", (event) => {
    state.stateFilter = event.target.value;
    render();
  });

  elements.statusFilter.addEventListener("change", (event) => {
    state.statusFilter = event.target.value;
    render();
  });

  elements.sourceFilter.addEventListener("change", (event) => {
    state.sourceFilter = event.target.value;
    render();
  });

  elements.adminCrossing.addEventListener("change", (event) => {
    state.selectedId = event.target.value;
    render();
    loadCrossingStatus(state.selectedId);
  });

  elements.useTrainFromButton.addEventListener("click", () => {
    useSelectedTrainStation("from");
  });

  elements.useTrainToButton.addEventListener("click", () => {
    useSelectedTrainStation("to");
  });

  elements.loadOnlineButton.addEventListener("click", loadOnlineCrossings);
  elements.resetButton.addEventListener("click", resetFilters);
  elements.applyUpdateButton.addEventListener("click", applyAdminUpdate);
}

function render() {
  fillAdminCrossings();
  const filtered = getFilteredCrossings();
  renderTopBar(filtered);
  renderCrossingList(filtered);
  renderMainStatus(filtered);
  renderTrainHelper();
  renderSuggestions();
}

function init() {
  fillStateFilter();
  fillAdminCrossings();
  attachEvents();
  render();
  loadInitialCrossings();
  window.setInterval(() => {
    render();
    if (state.selectedId) {
      loadCrossingStatus(state.selectedId);
    }
  }, 60_000);
}

init();
