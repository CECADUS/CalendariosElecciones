import {
  academicCalendars,
  getCalendarDays,
  CALCULATION_MODES,
  CALENDAR_TYPES,
  MAX_VOTING_DATES,
  calculateSchedule,
  formatDateDayMonth,
  formatDateInput,
  formatDateLong,
  isBusinessDay,
  isoDate,
  parseDateInput,
  parseExcludedDates,
  suggestNextVotingDate,
  suggestAcademicYear,
} from "./calculator.js";
import { downloadFilledPdf } from "./pdf-generator.js";

const form = document.querySelector("[data-calendar-form]");
const typeInput = document.querySelector("#calendar-type");
const typeSelector = document.querySelector("[data-type-selector]");
const academicYearInput = document.querySelector("#academic-year");
const calendarSource = document.querySelector("[data-calendar-source]");
const sourceBanner = document.querySelector("[data-source-banner]");
const calculationModeInput = document.querySelector("#calculation-mode");
const modeSelector = document.querySelector("[data-mode-selector]");
const convocationInput = document.querySelector("#convocation-date");
const convocationNative = document.querySelector('[data-native-picker="convocation"]');
const errorBox = document.querySelector("[data-errors]");
const assumptionsBox = document.querySelector("[data-assumptions]");
const outputBody = document.querySelector("[data-output-body]");
const outputPlaceholder = document.querySelector("[data-output-placeholder]");
const emptyState = document.querySelector("[data-empty-state]");
const processPreview = document.querySelector("[data-process-preview]");
const emptyCalculateButton = document.querySelector("[data-empty-calculate]");
const resultsShell = document.querySelector("[data-results-shell]");
const summaryStrip = document.querySelector("[data-summary-strip]");
const viewTabs = document.querySelector("[data-view-tabs]");
const copyScheduleButton = document.querySelector("[data-copy-schedule]");
const copyLabel = document.querySelector("[data-copy-label]");
const downloadMirrorButton = document.querySelector("[data-download-mirror]");
const calculateButton = document.querySelector("[data-calculate]");
const downloadButton = document.querySelector("[data-download]");
const downloadLabel = document.querySelector("[data-download-label]");
const statusPill = document.querySelector("[data-status-pill]");
const votingList = document.querySelector("[data-voting-list]");
const votingCountBadge = document.querySelector("[data-voting-count]");
const excludedList = document.querySelector("[data-excluded-list]");
const addVotingButton = document.querySelector("[data-add-voting]");
const addSingleButton = document.querySelector("[data-add-single]");
const addRangeButton = document.querySelector("[data-add-range]");
const votingHelp = document.querySelector("[data-voting-help]");

const CALENDAR_ICON_SVG = `
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
    <line x1="16" y1="2" x2="16" y2="6"></line>
    <line x1="8" y1="2" x2="8" y2="6"></line>
    <line x1="3" y1="10" x2="21" y2="10"></line>
  </svg>
`;

const REMOVE_ICON_SVG = `
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <line x1="18" y1="6" x2="6" y2="18"></line>
    <line x1="6" y1="6" x2="18" y2="18"></line>
  </svg>
`;

const PROCESS_PREVIEWS = {
  group: [
    { step: "01", title: "Convocatoria", desc: "Publicación oficial del calendario del proceso." },
    { step: "02", title: "Censo electoral", desc: "Exposición provisional, reclamaciones y censo definitivo." },
    { step: "03", title: "Unidad de acto", desc: "Hasta 5 jornadas de votación en una sola plantilla PDF." },
    { step: "04", title: "Resultados", desc: "3 días hábiles de reclamación por votación y proclamación." },
  ],
  course: [
    { step: "01", title: "Convocatoria", desc: "Publicación del calendario adaptado al centro." },
    { step: "02", title: "Unidad de acto", desc: "De 1 a 5 jornadas lectivas con candidaturas y votación." },
    { step: "03", title: "Resultados", desc: "Reclamaciones de resultados provisionales y proclamación." },
  ],
  department: [
    { step: "01", title: "Convocatoria y censo", desc: "Publicación, exposición y resolución de censos." },
    { step: "02", title: "Candidaturas", desc: "Presentación, reclamaciones y proclamación definitiva." },
    { step: "03", title: "Campaña y voto anticipado", desc: "Campaña (3 hábiles a 15 naturales) y voto anticipado." },
    { step: "04", title: "Votación y cierre", desc: "Mesa, interventores, jornada única y proclamación." },
  ],
};

const PHASE_TONES = {
  Preparación: "slate",
  Censo: "slate",
  Candidaturas: "gold",
  Campaña: "gold",
  "Preparación de votación": "slate",
  "Unidad de acto": "crimson",
  Votación: "crimson",
  Resultados: "emerald",
};

const SPANISH_WEEKDAYS = ["L", "M", "X", "J", "V", "S", "D"];

let currentSchedule = null;
let currentCalendarDayMap = new Map();
let hasCalculated = false;
let activeView = "timeline";
let votingEntries = [];
let excludedEntries = [];
let votingCounter = 0;
let excludedCounter = 0;

function capitalizeFirst(text) {
  const value = String(text ?? "");
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : "";
}

function nextBusinessDay(fromDate) {
  const candidate = new Date(fromDate.getFullYear(), fromDate.getMonth(), fromDate.getDate(), 12, 0, 0, 0);
  while (candidate.getDay() === 0 || candidate.getDay() === 6) {
    candidate.setDate(candidate.getDate() + 1);
  }
  return candidate;
}

function formatMaskedDate(rawValue) {
  const digits = String(rawValue).replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) {
    return digits;
  }
  if (digits.length <= 4) {
    return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  }
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function toIso(value) {
  const parsed = parseDateInput(value);
  return parsed ? isoDate(parsed) : "";
}

function syncTextAndNative(textInput, nativeInput, force = false) {
  textInput.value = formatMaskedDate(textInput.value);
  const iso = toIso(textInput.value);
  if (iso) {
    nativeInput.value = iso;
  } else if (force) {
    nativeInput.value = "";
  }
}

function openPicker(nativeInput) {
  if (typeof nativeInput.showPicker === "function") {
    nativeInput.showPicker();
    return;
  }
  nativeInput.click();
}

function resolveButtonTarget(target) {
  if (target instanceof HTMLButtonElement) {
    return target;
  }
  return target?.closest?.("button") ?? null;
}

function createVotingEntry(value = "") {
  votingCounter += 1;
  return {
    id: String(votingCounter),
    value,
  };
}

function createExcludedEntry(kind, start = "", end = "") {
  excludedCounter += 1;
  return {
    id: String(excludedCounter),
    kind,
    start,
    end,
  };
}

function isDepartmentType() {
  return typeInput.value === "department";
}

function getVotingLimit() {
  return isDepartmentType() ? 1 : MAX_VOTING_DATES;
}

function syncTypeSelectorVisuals() {
  if (typeof typeSelector?.querySelectorAll !== "function") {
    return;
  }
  for (const button of typeSelector.querySelectorAll("[data-type-option]")) {
    const selected = button.dataset.typeOption === typeInput.value;
    button.dataset.selected = selected ? "true" : "false";
    button.setAttribute("aria-checked", selected ? "true" : "false");
  }
}

function syncModeSelectorVisuals() {
  if (typeof modeSelector?.querySelectorAll !== "function") {
    return;
  }
  for (const button of modeSelector.querySelectorAll("[data-mode-option]")) {
    const selected = button.dataset.modeOption === calculationModeInput.value;
    button.dataset.selected = selected ? "true" : "false";
    button.setAttribute("aria-checked", selected ? "true" : "false");
  }
}

function renderProcessPreview() {
  if (!processPreview) {
    return;
  }
  const steps = PROCESS_PREVIEWS[typeInput.value] ?? PROCESS_PREVIEWS.group;
  const label = CALENDAR_TYPES[typeInput.value]?.label ?? "Proceso electoral";
  processPreview.innerHTML = `
    <p class="preview-caption">Fases del calendario · ${label}</p>
    <div class="preview-steps">
      ${steps.map((item) => `
        <div class="preview-step">
          <span class="preview-step-num">${item.step}</span>
          <strong>${item.title}</strong>
          <span>${item.desc}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function syncVotingHelp() {
  if (!votingHelp) {
    return;
  }

  if (isDepartmentType()) {
    votingHelp.textContent = "Este calendario usa una única jornada de votación.";
    return;
  }

  votingHelp.textContent = "Puedes introducir entre 1 y 5 jornadas de votación. Se rellenarán juntas en una sola casilla del PDF o en la plantilla ampliada cuando haya varias fechas.";
}

function syncDepartmentFields() {
  syncTypeSelectorVisuals();
  syncModeSelectorVisuals();
  syncVotingHelp();
  syncVotingLimit();
}

function setStatus(text, state) {
  statusPill.textContent = text;
  statusPill.dataset.state = state;
}

function showOutputPlaceholder(text) {
  outputBody.hidden = true;
  outputBody.innerHTML = "";
  if (resultsShell) {
    resultsShell.hidden = true;
  }
  if (emptyState) {
    emptyState.hidden = false;
  }
  outputPlaceholder.hidden = false;
  outputPlaceholder.textContent = text;
  renderProcessPreview();
}

function clearMessages() {
  errorBox.hidden = true;
  errorBox.innerHTML = "";
  assumptionsBox.hidden = true;
  assumptionsBox.innerHTML = "";
}

function invalidateComputedState() {
  const dirty = hasCalculated || !errorBox.hidden || !assumptionsBox.hidden || !outputBody.hidden;
  hasCalculated = false;
  currentSchedule = null;
  currentCalendarDayMap = new Map();
  clearMessages();
  syncDepartmentFields();
  showOutputPlaceholder(
    dirty
      ? "Has cambiado los datos. Pulsa Calcular para obtener un nuevo calendario."
      : "Completa los datos y pulsa Calcular.",
  );
  setStatus(dirty ? "Pendiente de recalcular" : "Sin calcular", dirty ? "dirty" : "idle");
  downloadButton.disabled = true;
}

function syncVotingLimit() {
  const limit = getVotingLimit();
  const limitReached = votingEntries.length >= limit;
  addVotingButton.disabled = limitReached;
  addVotingButton.textContent = limitReached
    ? `Máximo ${limit} votación${limit === 1 ? "" : "es"}`
    : "Añadir fecha de votación";
  if (votingCountBadge) {
    votingCountBadge.textContent = `${votingEntries.length} / ${limit}`;
  }
}

function renderVotingEntries() {
  syncVotingLimit();

  if (votingEntries.length === 0) {
    votingList.innerHTML = `
      <div class="empty-builder">
        No hay fechas de votación añadidas. Pulsa el botón para incorporar al menos una.
      </div>
    `;
    return;
  }

  votingList.innerHTML = votingEntries.map((entry, index) => `
    <div class="entry-row" data-voting-row="${entry.id}">
      <div class="entry-row-top">
        <span class="entry-tag">
          <span class="entry-index">${index + 1}</span>
          <span>Jornada de votación ${index + 1}</span>
        </span>
        <button type="button" class="remove-chip" data-remove-voting="${entry.id}">
          ${REMOVE_ICON_SVG}
          <span>Eliminar</span>
        </button>
      </div>
      <div class="mini-date-control">
        <div class="date-control compact">
          <input type="text" value="${entry.value}" data-voting-id="${entry.id}" placeholder="dd/mm/aaaa" inputmode="numeric" autocomplete="off">
          <button type="button" class="picker-trigger compact" data-voting-open-picker="${entry.id}" aria-label="Abrir calendario para jornada ${index + 1}" title="Abrir calendario">
            ${CALENDAR_ICON_SVG}
          </button>
          <input type="date" class="native-picker" data-voting-native="${entry.id}" tabindex="-1" aria-hidden="true" value="${toIso(entry.value)}">
        </div>
      </div>
    </div>
  `).join("");
}

function renderExcludedEntries() {
  if (excludedEntries.length === 0) {
    excludedList.innerHTML = `
      <div class="empty-builder">
        No hay días inhábiles adicionales marcados. Puedes añadir fechas sueltas o rangos completos.
      </div>
    `;
    return;
  }

  excludedList.innerHTML = excludedEntries.map((entry) => {
    const label = entry.kind === "single" ? "Fecha adicional" : "Rango inhábil";
    const endField = entry.kind === "range"
      ? `
        <div class="mini-date-control">
          <label>Hasta</label>
          <div class="date-control compact">
            <input type="text" value="${entry.end}" data-entry-id="${entry.id}" data-entry-field="end" placeholder="dd/mm/aaaa" inputmode="numeric" autocomplete="off">
            <button type="button" class="picker-trigger compact" data-entry-open-picker="${entry.id}:end" aria-label="Abrir calendario de fecha final" title="Abrir calendario">
              ${CALENDAR_ICON_SVG}
            </button>
            <input type="date" class="native-picker" data-entry-native="${entry.id}:end" tabindex="-1" aria-hidden="true" value="${toIso(entry.end)}">
          </div>
        </div>
      `
      : "";

    return `
      <div class="entry-row" data-entry-row="${entry.id}">
        <div class="entry-row-top">
          <span class="entry-tag">${label}</span>
          <button type="button" class="remove-chip" data-remove-entry="${entry.id}">
            ${REMOVE_ICON_SVG}
            <span>Eliminar</span>
          </button>
        </div>
        <div class="range-fields ${entry.kind === "range" ? "double" : "single"}">
          <div class="mini-date-control">
            <label>${entry.kind === "range" ? "Desde" : "Fecha"}</label>
            <div class="date-control compact">
              <input type="text" value="${entry.start}" data-entry-id="${entry.id}" data-entry-field="start" placeholder="dd/mm/aaaa" inputmode="numeric" autocomplete="off">
              <button type="button" class="picker-trigger compact" data-entry-open-picker="${entry.id}:start" aria-label="Abrir calendario de fecha" title="Abrir calendario">
                ${CALENDAR_ICON_SVG}
              </button>
              <input type="date" class="native-picker" data-entry-native="${entry.id}:start" tabindex="-1" aria-hidden="true" value="${toIso(entry.start)}">
            </div>
          </div>
          ${endField}
        </div>
      </div>
    `;
  }).join("");
}

function buildExcludedDatesInput() {
  return excludedEntries.map((entry) => ({
    kind: entry.kind,
    start: entry.start,
    end: entry.end,
  }));
}

function showAcademicCalendar() {
  const convocation = parseDateInput(convocationInput.value);
  const year = convocation ? suggestAcademicYear(convocation) : "";
  academicYearInput.value = year;
  const calendar = academicCalendars[year];
  calendarSource.href = calendar?.source ?? "https://www.us.es/calendario-academico";
  calendarSource.textContent = calendar ? `Calendario general de grado US · ${year}` : year
    ? `Calendario oficial pendiente para ${year}` : "Calendarios académicos de la US";
  if (sourceBanner) {
    sourceBanner.dataset.sourceState = calendar ? "ok" : year ? "pending" : "neutral";
  }
  const disabled = Boolean(year && !calendar);
  calculateButton.disabled = disabled;
  if (emptyCalculateButton) {
    emptyCalculateButton.disabled = disabled;
  }
}

function getSuggestedVotingValue(entries = votingEntries) {
  const suggestion = suggestNextVotingDate({
    type: typeInput.value,
    convocationDate: convocationInput.value,
    electionDatesInput: entries.map((entry) => entry.value),
    calculationMode: calculationModeInput.value,
    excludedDatesInput: buildExcludedDatesInput(),
  });

  return suggestion ? formatDateInput(suggestion) : "";
}

function normalizeVotingEntriesForCurrentType({ enforceBusinessDays = true, forceFirstSuggested = false } = {}) {
  let changed = false;
  const limit = getVotingLimit();

  if (votingEntries.length > limit) {
    votingEntries = votingEntries.slice(0, limit);
    changed = true;
  }

  if (votingEntries.length === 0) {
    votingEntries = [createVotingEntry(getSuggestedVotingValue([]))];
    return true;
  }

  const disabledDates = getCalendarDays(buildExcludedDatesInput()).electoral;
  const normalizedEntries = [];

  for (const [index, entry] of votingEntries.entries()) {
    const suggestedValue = getSuggestedVotingValue(normalizedEntries);
    const suggestedDate = parseDateInput(suggestedValue);
    const currentDate = parseDateInput(entry.value);
    const needsBusinessDayFix = enforceBusinessDays && currentDate && !isBusinessDay(currentDate, disabledDates);
    const needsMinimumFix = suggestedDate && (!currentDate || currentDate < suggestedDate);
    const needsModeRealign = forceFirstSuggested && index === 0 && !!suggestedDate;
    const nextValue = needsBusinessDayFix || needsMinimumFix || needsModeRealign ? suggestedValue : entry.value;

    if (nextValue !== entry.value) {
      changed = true;
    }

    normalizedEntries.push({ ...entry, value: nextValue });
  }

  votingEntries = normalizedEntries;

  return changed;
}

function seedFormValues() {
  let baseDate = nextBusinessDay(new Date());
  const { electoral } = getCalendarDays();
  while (academicCalendars[suggestAcademicYear(baseDate)] && !isBusinessDay(baseDate, electoral)) {
    baseDate.setDate(baseDate.getDate() + 1);
  }

  votingCounter = 0;
  excludedCounter = 0;
  typeInput.value = "group";
  calculationModeInput.value = "minimum";
  convocationInput.value = formatDateInput(baseDate);
  convocationNative.value = toIso(convocationInput.value);
  showAcademicCalendar();
  excludedEntries = [];
  const firstVotingValue = getSuggestedVotingValue([]);
  votingEntries = [createVotingEntry(firstVotingValue)];
  syncDepartmentFields();
  renderVotingEntries();
  renderExcludedEntries();
}

function renderErrors(schedule) {
  errorBox.innerHTML = "";

  if (!schedule || schedule.valid) {
    errorBox.hidden = true;
    return;
  }

  const list = document.createElement("ul");
  for (const error of schedule.errors ?? ["No se ha podido calcular el calendario."]) {
    const item = document.createElement("li");
    item.textContent = error;
    list.appendChild(item);
  }

  errorBox.appendChild(list);
  errorBox.hidden = false;
}

function renderAssumptions(schedule) {
  assumptionsBox.innerHTML = "";

  if (!schedule?.valid) {
    assumptionsBox.hidden = true;
    return;
  }

  const title = document.createElement("div");
  title.className = "note-title";
  title.textContent = "Criterios aplicados al cómputo";

  const list = document.createElement("ul");
  for (const assumption of schedule.assumptions) {
    const item = document.createElement("li");
    item.textContent = assumption;
    list.appendChild(item);
  }

  assumptionsBox.appendChild(title);
  assumptionsBox.appendChild(list);
  assumptionsBox.hidden = false;
}

function groupEvents(events) {
  const grouped = [];
  for (const event of events) {
    const last = grouped.at(-1);
    if (last && last.category === event.category) {
      last.events.push(event);
      continue;
    }
    grouped.push({ category: event.category, events: [event] });
  }
  return grouped;
}

function renderSingleDateToken(date, meta) {
  return `
    <div class="date-token">
      <span class="date-token-value">${formatDateInput(date)}</span>
      <span class="date-token-meta">${meta}</span>
    </div>
  `;
}

function renderSegmentedBlocks(segments, webValue) {
  return `
    <div class="segments-block">
      <span class="segment-tag">Tramos efectivos (interrumpido por periodo no lectivo)</span>
      <div class="segment-list">
        ${segments.map(({ start, end }, index) => `
          <div class="segment-pill">
            <strong>Tramo ${index + 1}</strong>
            <span>${formatDateInput(start)} – ${formatDateInput(end)}</span>
          </div>
        `).join("")}
      </div>
      ${webValue ? `<p class="event-date-caption">${webValue}</p>` : ""}
    </div>
  `;
}

function renderLinkedRangeEntries(event) {
  return `
    <div class="summary-chip">${event.webValue}</div>
    <div class="multi-date-grid">
      ${event.entries.map((entry) => `
        <div class="date-pill">
          <strong>${entry.segments
            ? entry.segments.map(({ start, end }) => `${formatDateInput(start)} – ${formatDateInput(end)}`).join(" · ")
            : `${formatDateInput(entry.startDate)} – ${formatDateInput(entry.endDate)}`}</strong>
          <span class="date-pill-meta">${entry.referenceLabel}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function renderLinkedSingleEntries(event) {
  return `
    <div class="summary-chip">${event.webValue}</div>
    <div class="multi-date-grid">
      ${event.entries.map((entry) => `
        <div class="date-pill">
          <strong>${formatDateInput(entry.date)}</strong>
          <span class="date-pill-meta">${entry.referenceLabel}</span>
        </div>
      `).join("")}
    </div>
  `;
}

function renderCensusClaimDate(event) {
  const marker = event.footnote
    ? '<sup><a href="#census-claim-footnote" aria-label="Ver nota sobre el plazo de reclamaciones">*</a></sup>'
    : "";
  return `<span class="table-date">${event.webValue}${marker}</span>`;
}

function renderEventDate(event) {
  if (event.id === "census_claim_period") return renderCensusClaimDate(event);
  if (event.segments) {
    return renderSegmentedBlocks(event.segments, event.webValue);
  }

  if (event.id === "unitary_act" && Array.isArray(event.dates) && event.dates.length > 1) {
    return `
      <div class="summary-chip">${event.webValue}</div>
      <div class="multi-date-grid">
        ${event.dates.map((date) => `
          <div class="date-pill">
            <strong>${formatDateInput(date)}</strong>
            <span class="date-pill-meta">${formatDateLong(date)}</span>
          </div>
        `).join("")}
      </div>
    `;
  }

  if (event.kind === "multi-range") {
    return renderLinkedRangeEntries(event);
  }

  if (event.kind === "multi-single") {
    return renderLinkedSingleEntries(event);
  }

  if (event.kind === "range" && !event.collapsed) {
    return `
      <div class="date-range-visual">
        ${renderSingleDateToken(event.startDate, "Inicio")}
        <span class="range-separator">al</span>
        ${renderSingleDateToken(event.endDate, "Fin")}
      </div>
      <p class="event-date-caption">${event.webValue}</p>
    `;
  }

  return renderSingleDateToken(event.startDate, formatDateLong(event.startDate));
}

function renderSummaryStrip(schedule) {
  if (!summaryStrip) {
    return;
  }

  const convocationEvent = schedule.events.find((event) => event.id === "convocation");
  const votingEvent = schedule.events.find((event) => event.id === "unitary_act" || event.id === "voting_and_scrutiny");
  const finalEvent = schedule.events.find((event) => event.id === "final_proclamation" || event.id === "final_elected_proclamation");

  const votingDatesList = votingEvent?.dates ?? (votingEvent ? [votingEvent.startDate] : []);
  const votingHeadline = votingDatesList.length > 1
    ? `${votingDatesList.length} jornadas`
    : votingDatesList[0] ? formatDateInput(votingDatesList[0]) : "—";
  const votingMeta = votingDatesList.length > 1
    ? votingDatesList.map((date) => formatDateDayMonth(date)).join(" · ")
    : votingDatesList[0] ? formatDateLong(votingDatesList[0]) : "";

  const finalDatesList = finalEvent?.entries ? finalEvent.entries.map((entry) => entry.date) : (finalEvent ? [finalEvent.startDate] : []);
  const finalLastDate = finalDatesList.at(-1);
  const finalHeadline = finalDatesList.length > 1
    ? `${finalDatesList.length} proclamaciones`
    : finalLastDate ? formatDateInput(finalLastDate) : "—";
  const finalMeta = finalDatesList.length > 1 && finalLastDate
    ? `Cierre el ${formatDateInput(finalLastDate)}`
    : finalLastDate ? formatDateLong(finalLastDate) : "";

  const modeLabel = CALCULATION_MODES[schedule.calculationMode]?.label ?? schedule.calculationMode;

  summaryStrip.innerHTML = `
    <article class="summary-card">
      <span class="summary-label">Convocatoria</span>
      <strong class="summary-value">${convocationEvent ? formatDateInput(convocationEvent.startDate) : "—"}</strong>
      <span class="summary-meta">${convocationEvent ? formatDateLong(convocationEvent.startDate) : ""}</span>
    </article>
    <article class="summary-card" data-tone="crimson">
      <span class="summary-label">Votación</span>
      <strong class="summary-value">${votingHeadline}</strong>
      <span class="summary-meta">${votingMeta}</span>
    </article>
    <article class="summary-card" data-tone="emerald">
      <span class="summary-label">Proclamación definitiva</span>
      <strong class="summary-value">${finalHeadline}</strong>
      <span class="summary-meta">${finalMeta}</span>
    </article>
    <article class="summary-card" data-tone="gold">
      <span class="summary-label">Alcance del proceso</span>
      <strong class="summary-value">${schedule.events.length} trámites</strong>
      <span class="summary-meta">${modeLabel} · <span class="nowrap">${schedule.academicYear}</span></span>
    </article>
  `;
}

function renderTimelineHtml(schedule) {
  return `
    <div class="timeline-view" data-view-panel="timeline">
      ${groupEvents(schedule.events).map((group, groupIndex) => {
        const tone = PHASE_TONES[group.category] ?? "slate";
        return `
          <section class="phase-section" data-phase-tone="${tone}">
            <div class="phase-heading">
              <span class="phase-badge">${String(groupIndex + 1).padStart(2, "0")} · ${group.category}</span>
              <span class="phase-rule" aria-hidden="true"></span>
            </div>
            <div class="phase-grid">
              ${group.events.map((event) => `
                <article class="event-card ${event.id === "unitary_act" || event.id === "voting_and_scrutiny" ? "event-card-hero" : ""}">
                  <div class="event-card-top">
                    <div class="event-copy">
                      <h3>${event.label}</h3>
                      <p class="event-reference">${event.reference}</p>
                    </div>
                    <div class="event-date-shell">
                      ${renderEventDate(event)}
                    </div>
                  </div>
                  ${event.id === "unitary_act"
                    ? `<ol class="unitary-list">${event.items.map((item, idx) => `<li><span class="unitary-step-num">${String(idx + 1).padStart(2, "0")}</span><span>${item}</span></li>`).join("")}</ol>`
                    : ""}
                </article>
              `).join("")}
            </div>
          </section>
        `;
      }).join("")}
    </div>
  `;
}

function addDayAnnotation(map, key, annotation) {
  const entry = map.get(key) ?? { kinds: [], notes: [] };
  entry.kinds.push(annotation.kind);
  if (!entry.notes.includes(annotation.note)) {
    entry.notes.push(annotation.note);
  }
  map.set(key, entry);
}

function buildCalendarDayMap(schedule) {
  const map = new Map();
  const excludedManual = parseExcludedDates(buildExcludedDatesInput()).set;
  const days = getCalendarDays(buildExcludedDatesInput());

  const startDate = schedule.events[0]?.startDate ?? new Date();
  const endDate = schedule.events.reduce(
    (latest, event) => (event.endDate && event.endDate > latest ? event.endDate : latest),
    startDate,
  );

  const rangeStart = new Date(startDate.getFullYear(), startDate.getMonth(), 1, 12, 0, 0, 0);
  const rangeEnd = new Date(endDate.getFullYear(), endDate.getMonth() + 1, 0, 12, 0, 0, 0);
  const rangeStartKey = isoDate(rangeStart);
  const rangeEndKey = isoDate(rangeEnd);

  for (const yearData of Object.values(academicCalendars)) {
    for (const holidayKey of yearData.holidays ?? []) {
      if (holidayKey >= rangeStartKey && holidayKey <= rangeEndKey) {
        addDayAnnotation(map, holidayKey, { kind: "non-business", note: "Festivo oficial (calendario US)" });
      }
    }
    for (const [vacStart, vacEnd] of yearData.vacations ?? []) {
      const start = parseDateInput(vacStart);
      const end = parseDateInput(vacEnd);
      if (!start || !end) continue;
      const endKey = isoDate(end);
      for (let d = new Date(start); isoDate(d) <= endKey; d.setDate(d.getDate() + 1)) {
        const key = isoDate(d);
        if (key >= rangeStartKey && key <= rangeEndKey) {
          addDayAnnotation(map, key, { kind: "non-business", note: "Vacaciones académicas (calendario US)" });
        }
      }
    }
    for (const [exStart, exEnd] of yearData.exams ?? []) {
      const start = parseDateInput(exStart);
      const end = parseDateInput(exEnd);
      if (!start || !end) continue;
      const endKey = isoDate(end);
      for (let d = new Date(start); isoDate(d) <= endKey; d.setDate(d.getDate() + 1)) {
        const key = isoDate(d);
        if (key >= rangeStartKey && key <= rangeEndKey) {
          addDayAnnotation(map, key, { kind: "exam", note: "Periodo general de exámenes (US)" });
        }
      }
    }
  }

  for (const manualKey of excludedManual) {
    addDayAnnotation(map, manualKey, { kind: "non-business", note: "Día inhábil adicional marcado manualmente" });
  }

  for (const event of schedule.events) {
    if (event.id === "convocation") {
      addDayAnnotation(map, isoDate(event.startDate), { kind: "convocation", note: event.label });
      continue;
    }

    if (event.id === "unitary_act" || event.id === "voting_and_scrutiny") {
      const dates = event.dates ?? [event.startDate];
      for (const date of dates) {
        addDayAnnotation(map, isoDate(date), {
          kind: "voting",
          note: event.id === "unitary_act" ? "Jornada de votación (Unidad de acto)" : event.label,
        });
      }
      continue;
    }

    if (event.id === "final_proclamation" || event.id === "final_elected_proclamation") {
      const entries = event.entries ?? [{ date: event.startDate, referenceLabel: "" }];
      for (const entry of entries) {
        const suffix = entry.referenceLabel ? ` ${entry.referenceLabel}` : "";
        addDayAnnotation(map, isoDate(entry.date), { kind: "final", note: `${event.label}${suffix}` });
      }
      continue;
    }

    if (event.kind === "single") {
      addDayAnnotation(map, isoDate(event.startDate), { kind: "milestone", note: event.label });
      continue;
    }

    const rangesToMark = event.entries
      ? event.entries.flatMap((entry) => entry.segments
        ? entry.segments.map((seg) => ({ ...seg, suffix: ` ${entry.referenceLabel}` }))
        : [{ start: entry.startDate, end: entry.endDate, suffix: ` ${entry.referenceLabel}` }])
      : event.segments
        ? event.segments.map((seg) => ({ ...seg, suffix: "" }))
        : [{ start: event.startDate, end: event.endDate, suffix: "" }];

    for (const stretch of rangesToMark) {
      const stretchEndKey = isoDate(stretch.end);
      for (let d = new Date(stretch.start); isoDate(d) <= stretchEndKey; d.setDate(d.getDate() + 1)) {
        if (isBusinessDay(d, days.electoral) || (event.id === "census_publication_period" && isBusinessDay(d, days.administrative))) {
          addDayAnnotation(map, isoDate(d), { kind: "period", note: `${event.label}${stretch.suffix}` });
        }
      }
    }
  }

  return map;
}

function pickPrimaryDayKind(date, annotation) {
  const kinds = annotation?.kinds ?? [];
  if (kinds.includes("voting")) return "voting";
  if (kinds.includes("final")) return "final";
  if (kinds.includes("convocation")) return "convocation";
  if (kinds.includes("milestone")) return "milestone";
  if (kinds.includes("period")) return "period";
  if (kinds.includes("non-business")) return "non-business";
  if (kinds.includes("exam")) return "exam";
  if (date.getDay() === 0 || date.getDay() === 6) return "weekend";
  return "regular";
}

function buildDayInspectorContent(dateKey) {
  const date = parseDateInput(dateKey);
  if (!date) {
    return `<div class="day-inspector-head"><strong>Selecciona un día del calendario</strong></div>`;
  }
  const annotation = currentCalendarDayMap.get(dateKey);
  const notes = annotation?.notes ?? [];
  const kind = pickPrimaryDayKind(date, annotation);
  const badgeMap = {
    voting: "Jornada de votación",
    final: "Proclamación definitiva",
    convocation: "Convocatoria",
    milestone: "Hito del proceso",
    period: "Plazo abierto",
    exam: "Exámenes US",
    "non-business": "Día inhábil",
    weekend: "Fin de semana",
    regular: "Día hábil lectivo",
  };

  return `
    <div class="day-inspector-head">
      <strong>${capitalizeFirst(formatDateLong(date))}</strong>
      <span class="day-inspector-badge">${badgeMap[kind] ?? "Día"}</span>
    </div>
    ${notes.length > 0
      ? `<ul>${notes.map((note) => `<li>${note}</li>`).join("")}</ul>`
      : `<p class="event-reference">Sin trámites programados ni incidencias lectivas para esta fecha.</p>`}
  `;
}

function renderCalendarViewHtml(schedule) {
  currentCalendarDayMap = buildCalendarDayMap(schedule);

  const firstDate = schedule.events[0]?.startDate ?? new Date();
  const lastDate = schedule.events.reduce(
    (latest, event) => (event.endDate && event.endDate > latest ? event.endDate : latest),
    firstDate,
  );

  const votingEvent = schedule.events.find((event) => event.id === "unitary_act" || event.id === "voting_and_scrutiny");
  const initialSelectedKey = isoDate(votingEvent?.dates?.[0] ?? votingEvent?.startDate ?? firstDate);

  const months = [];
  const cursor = new Date(firstDate.getFullYear(), firstDate.getMonth(), 1, 12, 0, 0, 0);
  const endCursor = new Date(lastDate.getFullYear(), lastDate.getMonth(), 1, 12, 0, 0, 0);

  while (cursor <= endCursor) {
    months.push({ year: cursor.getFullYear(), month: cursor.getMonth() });
    cursor.setMonth(cursor.getMonth() + 1);
  }

  const monthFormatter = new Intl.DateTimeFormat("es-ES", { month: "long", year: "numeric" });

  const monthsHtml = months.map(({ year, month }) => {
    const firstOfMonth = new Date(year, month, 1, 12, 0, 0, 0);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const leadingBlanks = (firstOfMonth.getDay() + 6) % 7;
    const cells = [];

    for (let i = 0; i < leadingBlanks; i += 1) {
      cells.push(`<span class="day-cell" data-outside="true"></span>`);
    }

    for (let dayNum = 1; dayNum <= daysInMonth; dayNum += 1) {
      const cellDate = new Date(year, month, dayNum, 12, 0, 0, 0);
      const key = isoDate(cellDate);
      const annotation = currentCalendarDayMap.get(key);
      const kind = pickPrimaryDayKind(cellDate, annotation);
      const hasNotes = Boolean(annotation?.notes?.length);
      const isSelected = key === initialSelectedKey;

      cells.push(`
        <button
          type="button"
          class="day-cell"
          data-calendar-day="${key}"
          data-day-kind="${kind}"
          data-selected-day="${isSelected ? "true" : "false"}"
          title="${formatDateInput(cellDate)}"
        >
          <span>${dayNum}</span>
          ${hasNotes && (kind === "period" || kind === "milestone") ? `<span class="day-dot" aria-hidden="true"></span>` : ""}
        </button>
      `);
    }

    return `
      <article class="month-card">
        <h3 class="month-title">${capitalizeFirst(monthFormatter.format(firstOfMonth))}</h3>
        <div class="weekdays-row" aria-hidden="true">
          ${SPANISH_WEEKDAYS.map((day) => `<span>${day}</span>`).join("")}
        </div>
        <div class="days-grid">
          ${cells.join("")}
        </div>
      </article>
    `;
  }).join("");

  return `
    <div class="calendar-view-wrap" data-view-panel="calendar">
      <div class="calendar-legend" aria-label="Leyenda del calendario mensual">
        <span class="legend-item"><span class="legend-swatch convocation"></span>Convocatoria</span>
        <span class="legend-item"><span class="legend-swatch period"></span>Plazos activos</span>
        <span class="legend-item"><span class="legend-swatch voting"></span>Votación</span>
        <span class="legend-item"><span class="legend-swatch final"></span>Proclamación definitiva</span>
        <span class="legend-item"><span class="legend-swatch exam"></span>Exámenes US</span>
        <span class="legend-item"><span class="legend-swatch non-business"></span>Inhábil / Fin de semana</span>
      </div>
      <div class="months-grid">
        ${monthsHtml}
      </div>
      <div class="day-inspector" data-day-inspector>
        ${buildDayInspectorContent(initialSelectedKey)}
      </div>
    </div>
  `;
}

function formatTableDateHtml(event) {
  if (event.id === "census_claim_period") return renderCensusClaimDate(event);
  if (event.segments) {
    return `<div class="table-date-list">${event.segments.map(({ start, end }) =>
      `<span class="table-date">${formatDateInput(start)} – ${formatDateInput(end)}</span>`,
    ).join("")}</div>`;
  }

  if (event.id === "unitary_act" && Array.isArray(event.dates) && event.dates.length > 1) {
    return `<div class="table-date-list">${event.dates.map((date) =>
      `<span class="table-date">${formatDateInput(date)}</span>`,
    ).join("")}</div>`;
  }

  if (event.kind === "multi-range") {
    return `<div class="table-date-list">${event.entries.map((entry) =>
      `<div><span class="table-date">${entry.segments
        ? entry.segments.map(({ start, end }) => `${formatDateInput(start)} – ${formatDateInput(end)}`).join(" / ")
        : `${formatDateInput(entry.startDate)} – ${formatDateInput(entry.endDate)}`}</span> <small>${entry.referenceLabel}</small></div>`,
    ).join("")}</div>`;
  }

  if (event.kind === "multi-single") {
    return `<div class="table-date-list">${event.entries.map((entry) =>
      `<div><span class="table-date">${formatDateInput(entry.date)}</span> <small>${entry.referenceLabel}</small></div>`,
    ).join("")}</div>`;
  }

  if (event.kind === "range" && !event.collapsed) {
    return `<span class="table-date">${formatDateInput(event.startDate)} – ${formatDateInput(event.endDate)}</span>`;
  }

  return `<span class="table-date">${formatDateInput(event.startDate)}</span>`;
}

function renderTableViewHtml(schedule) {
  return `
    <div class="schedule-table-wrap" data-view-panel="table">
      <table class="schedule-table">
        <thead>
          <tr>
            <th>#</th>
            <th>Fase</th>
            <th>Trámite</th>
            <th>Fecha / Plazo</th>
            <th>Observación</th>
          </tr>
        </thead>
        <tbody>
          ${schedule.events.map((event, index) => `
            <tr class="${event.id === "unitary_act" || event.id === "voting_and_scrutiny" ? "table-row-hero" : ""}">
              <td class="table-order">${String(index + 1).padStart(2, "0")}</td>
              <td><span class="table-phase">${event.category}</span></td>
              <td class="table-title">${event.label}</td>
              <td>${formatTableDateHtml(event)}</td>
              <td>${event.reference}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    </div>
  `;
}

function setActiveView(viewName) {
  activeView = viewName;
  outputBody.dataset.activeView = viewName;
  if (typeof viewTabs?.querySelectorAll !== "function") {
    return;
  }
  for (const tab of viewTabs.querySelectorAll("[data-view-tab]")) {
    const active = tab.dataset.viewTab === viewName;
    tab.dataset.active = active ? "true" : "false";
    tab.setAttribute("aria-selected", active ? "true" : "false");
  }
}

function renderEvents(schedule) {
  renderSummaryStrip(schedule);
  const footnote = schedule.events.find((event) => event.footnote)?.footnote;
  outputBody.innerHTML = [
    renderTimelineHtml(schedule),
    renderCalendarViewHtml(schedule),
    renderTableViewHtml(schedule),
    footnote ? `<p class="schedule-footnote" id="census-claim-footnote" role="doc-footnote">* ${footnote}</p>` : "",
  ].join("");

  if (emptyState) {
    emptyState.hidden = true;
  }
  if (resultsShell) {
    resultsShell.hidden = false;
  }
  outputPlaceholder.hidden = true;
  outputBody.hidden = false;
  setActiveView(activeView);
}

function buildSchedulePlainText(schedule) {
  const lines = [
    `${CALENDAR_TYPES[schedule.type].label} · Curso ${schedule.academicYear} (${CALCULATION_MODES[schedule.calculationMode]?.label ?? schedule.calculationMode})`,
    "",
  ];
  const footnotes = [];
  for (const [index, event] of schedule.events.entries()) {
    let dateText = event.webValue;
    if (event.id === "census_claim_period") {
      if (event.footnote) {
        dateText += "*";
        footnotes.push(`* ${event.footnote}`);
      }
    } else if (event.kind === "single" || event.collapsed) {
      dateText = `${formatDateInput(event.startDate)} (${formatDateLong(event.startDate)})`;
    } else if (event.kind === "range") {
      dateText = `${formatDateInput(event.startDate)} al ${formatDateInput(event.endDate)}`;
    } else if (event.id === "unitary_act" && Array.isArray(event.dates)) {
      dateText = event.dates.map((d) => formatDateInput(d)).join(", ");
    } else if (event.entries) {
      dateText = event.entries.map((entry) =>
        `${entry.date ? formatDateInput(entry.date) : `${formatDateInput(entry.startDate)}-${formatDateInput(entry.endDate)}`} ${entry.referenceLabel}`,
      ).join("; ");
    }
    if (event.segments) {
      dateText = event.segments.map(({ start, end }) => `${formatDateInput(start)}-${formatDateInput(end)}`).join(" / ");
    }
    lines.push(`${index + 1}. ${event.label}: ${dateText}`);
  }
  if (footnotes.length) lines.push("", ...footnotes);
  return lines.join("\n");
}

function collectFormState() {
  return {
    type: typeInput.value,
    convocationDate: convocationInput.value,
    electionDatesInput: votingEntries.map((entry) => entry.value),
    calculationMode: calculationModeInput.value,
    excludedDatesInput: buildExcludedDatesInput(),
  };
}

function performCalculation() {
  const schedule = calculateSchedule(collectFormState());
  hasCalculated = true;
  currentSchedule = schedule.valid ? schedule : null;

  renderErrors(schedule);
  renderAssumptions(schedule);

  if (!schedule.valid) {
    showOutputPlaceholder("Corrige los datos y pulsa Calcular de nuevo.");
    setStatus("Revisar datos", "error");
    downloadButton.disabled = true;
    return;
  }

  renderEvents(schedule);
  setStatus(`${CALENDAR_TYPES[schedule.type].label} · ${schedule.academicYear}`, "success");
  downloadButton.disabled = false;
}

function refreshMinimumVotingDate() {
  showAcademicCalendar();
  if (calculationModeInput.value !== "minimum" || !parseDateInput(convocationInput.value)) {
    return;
  }

  if (normalizeVotingEntriesForCurrentType({ forceFirstSuggested: true })) {
    renderVotingEntries();
  }
}

function bindStaticDateControl(textInput, nativeInput, pickerButtonSelector, onDateChange) {
  const pickerButton = document.querySelector(pickerButtonSelector);

  textInput.addEventListener("input", () => {
    textInput.value = formatMaskedDate(textInput.value);
    showAcademicCalendar();
    invalidateComputedState();
  });

  textInput.addEventListener("blur", () => {
    syncTextAndNative(textInput, nativeInput, true);
    invalidateComputedState();
  });

  // Only a committed change refreshes the suggestion; focusing and blurring the
  // same date must preserve any voting date the user has chosen manually.
  textInput.addEventListener("change", () => {
    syncTextAndNative(textInput, nativeInput, true);
    onDateChange();
    invalidateComputedState();
  });

  nativeInput.addEventListener("change", () => {
    const parsed = parseDateInput(nativeInput.value);
    textInput.value = parsed ? formatDateInput(parsed) : "";
    onDateChange();
    invalidateComputedState();
  });

  pickerButton.addEventListener("click", () => openPicker(nativeInput));
}

bindStaticDateControl(convocationInput, convocationNative, '[data-picker-button="convocation"]', refreshMinimumVotingDate);

if (typeSelector) {
  typeSelector.addEventListener("click", (event) => {
    const button = resolveButtonTarget(event.target);
    const nextType = button?.dataset?.typeOption;
    if (!nextType || nextType === typeInput.value) {
      return;
    }
    typeInput.value = nextType;
    if (typeof Event === "function") {
      typeInput.dispatchEvent(new Event("change"));
    }
  });
}

if (modeSelector) {
  modeSelector.addEventListener("click", (event) => {
    const button = resolveButtonTarget(event.target);
    const nextMode = button?.dataset?.modeOption;
    if (!nextMode || nextMode === calculationModeInput.value) {
      return;
    }
    calculationModeInput.value = nextMode;
    if (typeof Event === "function") {
      calculationModeInput.dispatchEvent(new Event("change"));
    }
  });
}

if (viewTabs) {
  viewTabs.addEventListener("click", (event) => {
    const button = resolveButtonTarget(event.target);
    const viewName = button?.dataset?.viewTab;
    if (!viewName) {
      return;
    }
    setActiveView(viewName);
  });
}

outputBody.addEventListener("click", (event) => {
  const button = resolveButtonTarget(event.target);
  const dayKey = button?.dataset?.calendarDay;
  if (!dayKey) {
    return;
  }

  if (typeof outputBody.querySelectorAll === "function") {
    for (const cell of outputBody.querySelectorAll("[data-calendar-day]")) {
      cell.dataset.selectedDay = cell.dataset.calendarDay === dayKey ? "true" : "false";
    }
  }
  const inspector = outputBody.querySelector("[data-day-inspector]");
  if (inspector) {
    inspector.innerHTML = buildDayInspectorContent(dayKey);
  }
});

if (copyScheduleButton) {
  copyScheduleButton.addEventListener("click", async () => {
    if (!currentSchedule?.valid || typeof navigator === "undefined" || !navigator.clipboard?.writeText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(buildSchedulePlainText(currentSchedule));
      if (copyLabel) {
        copyLabel.textContent = "¡Copiado!";
        setTimeout(() => {
          copyLabel.textContent = "Copiar fechas";
        }, 1800);
      }
    } catch (error) {
      console.error(error);
    }
  });
}

if (downloadMirrorButton) {
  downloadMirrorButton.addEventListener("click", () => {
    downloadButton.click();
  });
}

if (emptyCalculateButton) {
  emptyCalculateButton.addEventListener("click", performCalculation);
}

addVotingButton.addEventListener("click", () => {
  if (votingEntries.length >= getVotingLimit()) {
    return;
  }

  votingEntries.push(createVotingEntry(getSuggestedVotingValue()));
  renderVotingEntries();
  invalidateComputedState();
});

addSingleButton.addEventListener("click", () => {
  excludedEntries.push(createExcludedEntry("single"));
  if (normalizeVotingEntriesForCurrentType()) {
    renderVotingEntries();
  }
  renderExcludedEntries();
  invalidateComputedState();
});

addRangeButton.addEventListener("click", () => {
  excludedEntries.push(createExcludedEntry("range"));
  if (normalizeVotingEntriesForCurrentType()) {
    renderVotingEntries();
  }
  renderExcludedEntries();
  invalidateComputedState();
});

votingList.addEventListener("input", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.votingId) {
    return;
  }

  input.value = formatMaskedDate(input.value);
  const entry = votingEntries.find((item) => item.id === input.dataset.votingId);
  if (entry) {
    entry.value = input.value;
  }
  invalidateComputedState();
});

votingList.addEventListener("blur", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.votingId) {
    return;
  }

  const nativeInput = votingList.querySelector(`[data-voting-native="${input.dataset.votingId}"]`);
  if (nativeInput instanceof HTMLInputElement) {
    syncTextAndNative(input, nativeInput, true);
  }
  const entry = votingEntries.find((item) => item.id === input.dataset.votingId);
  if (entry) {
    entry.value = input.value;
  }
  invalidateComputedState();
}, true);

votingList.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.votingNative) {
    return;
  }

  const entry = votingEntries.find((item) => item.id === input.dataset.votingNative);
  const textInput = votingList.querySelector(`[data-voting-id="${input.dataset.votingNative}"]`);
  const parsed = parseDateInput(input.value);

  if (entry && textInput instanceof HTMLInputElement) {
    entry.value = parsed ? formatDateInput(parsed) : "";
    textInput.value = entry.value;
  }
  invalidateComputedState();
});

votingList.addEventListener("click", (event) => {
  const button = resolveButtonTarget(event.target);
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }

  if (button.dataset.removeVoting) {
    votingEntries = votingEntries.filter((entry) => entry.id !== button.dataset.removeVoting);
    renderVotingEntries();
    invalidateComputedState();
    return;
  }

  if (button.dataset.votingOpenPicker) {
    const nativeInput = votingList.querySelector(`[data-voting-native="${button.dataset.votingOpenPicker}"]`);
    if (nativeInput instanceof HTMLInputElement) {
      openPicker(nativeInput);
    }
  }
});

excludedList.addEventListener("input", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.entryId || !input.dataset.entryField) {
    return;
  }

  input.value = formatMaskedDate(input.value);
  const entry = excludedEntries.find((item) => item.id === input.dataset.entryId);
  if (entry) {
    entry[input.dataset.entryField] = input.value;
  }
  invalidateComputedState();
});

excludedList.addEventListener("blur", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.entryId || !input.dataset.entryField) {
    return;
  }

  const nativeInput = excludedList.querySelector(`[data-entry-native="${input.dataset.entryId}:${input.dataset.entryField}"]`);
  if (nativeInput instanceof HTMLInputElement) {
    syncTextAndNative(input, nativeInput, true);
  }
  const entry = excludedEntries.find((item) => item.id === input.dataset.entryId);
  if (entry) {
    entry[input.dataset.entryField] = input.value;
  }
  if (normalizeVotingEntriesForCurrentType()) {
    renderVotingEntries();
  }
  invalidateComputedState();
}, true);

excludedList.addEventListener("change", (event) => {
  const input = event.target;
  if (!(input instanceof HTMLInputElement) || !input.dataset.entryNative) {
    return;
  }

  const [entryId, field] = input.dataset.entryNative.split(":");
  const entry = excludedEntries.find((item) => item.id === entryId);
  const textInput = excludedList.querySelector(`[data-entry-id="${entryId}"][data-entry-field="${field}"]`);
  const parsed = parseDateInput(input.value);

  if (entry && textInput instanceof HTMLInputElement) {
    entry[field] = parsed ? formatDateInput(parsed) : "";
    textInput.value = entry[field];
  }
  if (normalizeVotingEntriesForCurrentType()) {
    renderVotingEntries();
  }
  invalidateComputedState();
});

excludedList.addEventListener("click", (event) => {
  const button = resolveButtonTarget(event.target);
  if (!(button instanceof HTMLButtonElement)) {
    return;
  }

  if (button.dataset.removeEntry) {
    excludedEntries = excludedEntries.filter((entry) => entry.id !== button.dataset.removeEntry);
    if (normalizeVotingEntriesForCurrentType()) {
      renderVotingEntries();
    }
    renderExcludedEntries();
    invalidateComputedState();
    return;
  }

  if (button.dataset.entryOpenPicker) {
    const nativeInput = excludedList.querySelector(`[data-entry-native="${button.dataset.entryOpenPicker}"]`);
    if (nativeInput instanceof HTMLInputElement) {
      openPicker(nativeInput);
    }
  }
});

typeInput.addEventListener("change", () => {
  if (normalizeVotingEntriesForCurrentType({ forceFirstSuggested: calculationModeInput.value === "minimum" })) {
    renderVotingEntries();
  }
  syncDepartmentFields();
  invalidateComputedState();
});
calculationModeInput.addEventListener("change", () => {
  if (normalizeVotingEntriesForCurrentType({ forceFirstSuggested: true })) {
    renderVotingEntries();
  }
  invalidateComputedState();
});
calculateButton.addEventListener("click", performCalculation);

downloadButton.addEventListener("click", async () => {
  if (!currentSchedule?.valid) {
    return;
  }

  const labelTarget = downloadLabel ?? downloadButton;
  const initialText = labelTarget.textContent;
  downloadButton.disabled = true;
  labelTarget.textContent = "Preparando PDF...";

  try {
    await downloadFilledPdf(currentSchedule);
  } catch (error) {
    errorBox.hidden = false;
    errorBox.innerHTML = "<ul><li>No se ha podido generar el PDF. Abre la herramienta por HTTP o HTTPS para que el navegador pueda cargar la plantilla y la tipografía.</li></ul>";
    console.error(error);
  } finally {
    downloadButton.disabled = !currentSchedule?.valid;
    labelTarget.textContent = initialText;
  }
});

form.addEventListener("reset", () => {
  requestAnimationFrame(() => {
    seedFormValues();
    invalidateComputedState();
  });
});

seedFormValues();
syncDepartmentFields();
invalidateComputedState();
