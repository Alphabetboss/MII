/* Ingenious Irrigation · Astra UI (Sketch Pro)
   - One JS file shared across pages.
   - Safe to load even when some elements do not exist.
*/

const $ = (id) => document.getElementById(id);

async function httpJson(url, options = {}) {
  const resp = await fetch(url, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    signal: options.signal || (typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(15000) : undefined),
  });
  const ct = resp.headers.get('content-type') || '';
  const body = ct.includes('application/json') ? await resp.json() : await resp.text();
  if (!resp.ok) throw new Error(typeof body === 'string' ? body : (body.error || JSON.stringify(body)));
  return body;
}

function showToast(message, isError = false) {
  const el = $('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('show');
  el.classList.toggle('error', Boolean(isError));
  window.clearTimeout(showToast._t);
  showToast._t = window.setTimeout(() => el.classList.remove('show'), 3200);
}

function zoneIds(schedule) {
  return Object.keys(schedule?.zones || {}).sort((a, b) => Number(a) - Number(b));
}

function prettyFrequency(cfg) {
  const frequency = cfg?.frequency || 'daily';
  if (frequency === 'daily') return 'Daily';
  if (frequency === 'every_x_days') return `Every ${cfg?.every_x_days || 2} days`;
  if (frequency === 'days_of_week') {
    const days = (cfg?.days_of_week || []).map(i => ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i]).filter(Boolean).join(', ');
    return days || 'Selected days';
  }
  return String(frequency).replaceAll('_', ' ');
}

function setConnection(ok) {
  const pill = $('connectionPill');
  if (!pill) return;
  pill.textContent = ok ? 'Connected' : 'Offline';
  pill.classList.toggle('soft', ok);
  pill.classList.toggle('offline', !ok);
  for (const id of ['startZoneBtn','stopZoneBtn','sendBtn','greetingBtn','saveZoneScheduleBtn','astraZoneControlToggle','saveAiSettingsBtn','saveSprinklerSettingsBtn','applySimulationBtn']) { if ($(id)) $(id).disabled = !ok; }
}

// ---------------- Clock (client-side) ----------------
function startClock() {
  const timeEl = $('clockTime');
  const dateEl = $('clockDate');
  if (!timeEl || !dateEl) return;

  const tick = () => {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    timeEl.textContent = `${hh}:${mm}`;
    dateEl.textContent = now.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  };
  tick();
  window.setInterval(tick, 15000);
}

// ---------------- Voice (laptop) ----------------
const voiceState = {
  micActive: false,
  convoActive: false,
  micSupported: false,
  recognition: null,
  wakeWord: 'Astra',
  astraName: 'Astra',
  preferBrowserTts: false,
  allowBrowserFallback: false,
  serverTtsAvailable: false,
  preferredVoiceHint: '',
  macVoices: [],
  engine: '',
  choice: 'auto',
};

function setupSpeechControls(onCommandText) {
  const micBtn = $('micToggleBtn');
  const convoBtn = $('convoToggleBtn');
  const label = $('micStatusLabel');
  if (!micBtn && !convoBtn) return;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    voiceState.micSupported = false;
    if (micBtn) micBtn.disabled = true;
    if (convoBtn) convoBtn.disabled = true;
    if (label) label.textContent = 'Voice input isn’t supported in this browser.';
    return;
  }

  voiceState.micSupported = true;
  const rec = new SpeechRecognition();
  rec.continuous = true;
  rec.interimResults = false;
  rec.lang = 'en-US';

  const wakeWordLower = () => String(voiceState.wakeWord || 'Astra').toLowerCase();

  const setUi = () => {
    if (micBtn) {
      micBtn.classList.toggle('active', voiceState.micActive);
      micBtn.textContent = voiceState.micActive ? 'Listening' : 'Mic';
      micBtn.setAttribute('aria-pressed', String(voiceState.micActive));
    }
    if (convoBtn) {
      convoBtn.classList.toggle('active', voiceState.convoActive);
      convoBtn.textContent = voiceState.convoActive ? 'Talking' : 'Convo';
      convoBtn.setAttribute('aria-pressed', String(voiceState.convoActive));
    }
    if (!label) return;
    if (voiceState.convoActive) {
      label.textContent = `Conversation mode: just talk — ${voiceState.astraName} will reply.`;
    } else if (voiceState.micActive) {
      label.textContent = `Listening… say “${voiceState.wakeWord} …”`;
    } else {
      label.textContent = `Say “${voiceState.wakeWord}” before a voice command.`;
    }
  };

  const safeStart = () => {
    try { rec.start(); } catch (_) {}
  };
  const safeStop = () => {
    try { rec.stop(); } catch (_) {}
  };

  rec.onresult = (event) => {
    const last = event.results[event.results.length - 1];
    const text = String(last[0]?.transcript || '').trim();
    if (!text) return;

    // Convo mode: treat every final utterance as a message.
    if (voiceState.convoActive) {
      onCommandText(text);
      return;
    }

    // Wake-word mode: require the wake word somewhere in the phrase.
    const lower = text.toLowerCase();
    const wake = wakeWordLower();
    const idx = lower.indexOf(wake);
    if (idx === -1) {
      if (label) label.textContent = `Say “${voiceState.wakeWord}” before a voice command.`;
      return;
    }
    const command = text.slice(idx + wake.length).replace(/^[:\s,.-]+/, '').trim();
    if (!command) {
      if (label) label.textContent = `Listening… say a command after “${voiceState.wakeWord}”.`;
      return;
    }
    onCommandText(`${voiceState.wakeWord}, ${command}`);
  };

  rec.onend = () => {
    // Chrome/Safari can end sessions on pauses. If a mode is active, restart.
    if (voiceState.micActive || voiceState.convoActive) safeStart();
  };

  rec.onerror = () => {
    // Don’t spam; just show a small prompt.
    if (label) label.textContent = 'Mic paused. Click Mic/Convo again.';
    voiceState.micActive = false;
    voiceState.convoActive = false;
    setUi();
  };

  voiceState.recognition = rec;

  micBtn?.addEventListener('click', () => {
    voiceState.micActive = !voiceState.micActive;
    if (voiceState.micActive) voiceState.convoActive = false;
    setUi();
    if (voiceState.micActive) safeStart();
    else safeStop();
  });

  convoBtn?.addEventListener('click', () => {
    voiceState.convoActive = !voiceState.convoActive;
    if (voiceState.convoActive) voiceState.micActive = false;
    setUi();
    if (voiceState.convoActive) safeStart();
    else safeStop();
  });

  setUi();
}

const FAVORITE_VOICES = /samantha|victoria|zira|ava|allison|serena|jenny|aria|hazel|susan|zoe|karen|moira|tessa|flo|sandy|shelley|female|woman/i;
function browserVoiceOptions() {
  return (window.speechSynthesis?.getVoices?.() || []).filter(v => /^en[-_]/i.test(v.lang) && FAVORITE_VOICES.test(v.name));
}
function speakBrowser(text, selectedUri = '') {
  const synth = window.speechSynthesis;
  if (!synth || !window.SpeechSynthesisUtterance) return false;
  const utter = new SpeechSynthesisUtterance(text);
  const voices = browserVoiceOptions();
  const hint = String(voiceState.preferredVoiceHint || 'Samantha').toLowerCase();
  const preferred = voices.find(v => v.voiceURI === selectedUri)
    || voices.find(v => v.name.toLowerCase().includes(hint))
    || voices.find(v => /samantha|ava|allison|serena|jenny|aria/i.test(v.name))
    || voices[0];
  if (!preferred) return false;
  utter.voice = preferred;
  utter.lang = preferred.lang;
  utter.rate = 0.95;
  utter.pitch = 1.0;
  utter.onerror = () => showToast('Voice playback failed. Try another voice.', true);
  synth.cancel();
  synth.speak(utter);
  return true;
}
function setupVoicePicker() {
  const select = $('astraVoiceSelect');
  const label = $('voiceEngineLabel');
  const preview = $('previewVoiceBtn');
  if (!select || !preview) return;
  try { voiceState.choice = localStorage.getItem('mii-astra-voice') || 'auto'; } catch (_) {}
  const populate = () => {
    select.replaceChildren();
    const option = (value, name) => { const el = document.createElement('option'); el.value = value; el.textContent = name; select.append(el); };
    option('auto', voiceState.engine === 'macos_say' ? 'Automatic · Mac (Samantha preferred)' : 'Automatic');
    if (voiceState.serverTtsAvailable) for (const name of voiceState.macVoices) option(`mac:${name}`, `Mac · ${name}`);
    if (voiceState.allowBrowserFallback) for (const voice of browserVoiceOptions()) option(`browser:${voice.voiceURI}`, `Browser · ${voice.name}`);
    if ([...select.options].some(o => o.value === voiceState.choice)) select.value = voiceState.choice;
    else { select.value = 'auto'; voiceState.choice = 'auto'; }
    if (label) label.textContent = voiceState.engine === 'macos_say' && voiceState.serverTtsAvailable
      ? 'Mac voices are generated locally. Install enhanced voices in macOS for more natural speech.'
      : 'Available voices depend on your device. Select one and listen.';
  };
  select.addEventListener('change', () => { voiceState.choice = select.value; try {localStorage.setItem('mii-astra-voice', select.value);} catch (_) {} });
  preview.addEventListener('click', async () => { preview.disabled = true; try { await speakOut('Hi, I’m Astra, your intelligent irrigation assistant. I’m ready whenever you are.', 'voice_preview'); } finally {preview.disabled=false;} });
  window.speechSynthesis?.addEventListener?.('voiceschanged', populate);
  populate();
}
function setupPortraitPicker() {
  const portrait = $('astraPortrait'), file = $('portraitFile'), change = $('changePortraitBtn'), reset = $('resetPortraitBtn');
  if (!portrait || !file || !change || !reset) return;
  const defaultSrc = portrait.getAttribute('src');
  const key = 'mii-astra-portrait';
  const apply = (source, custom) => { portrait.src = source; portrait.dataset.default = String(!custom); reset.hidden = !custom; };
  try { const saved = localStorage.getItem(key); if (saved && /^data:image\/(png|jpeg|webp);base64,/.test(saved)) apply(saved, true); } catch (_) {}
  change.addEventListener('click', () => file.click());
  reset.addEventListener('click', () => { try {localStorage.removeItem(key);} catch (_) {} apply(defaultSrc, false); });
  file.addEventListener('change', () => {
    const selected = file.files?.[0]; file.value = '';
    if (!selected) return;
    if (!['image/png','image/jpeg','image/webp'].includes(selected.type) || selected.size > 3 * 1024 * 1024) {showToast('Choose a PNG, JPEG or WebP image smaller than 3 MB.', true); return;}
    const reader = new FileReader();
    reader.onload = () => { const source = String(reader.result); const img = new Image(); img.onload = () => { apply(source, true); try { localStorage.setItem(key, source); showToast('Astra portrait saved on this browser.'); } catch (_) {showToast('Portrait is displayed, but browser storage is full.',true);} }; img.onerror = () => showToast('Unable to open this image.',true); img.src = source; };
    reader.onerror = () => showToast('Unable to read this image.',true);
    reader.readAsDataURL(selected);
  });
}

function playServerAudio(audioUrl) {
  if (!audioUrl) return;
  const player = $('astraVoiceAudio');
  const audio = player || new Audio();
  audio.src = audioUrl + (audioUrl.includes('?') ? '&' : '?') + 't=' + Date.now();
  if (player) player.hidden = false;
  audio.play().catch(() => { if (player) showToast('Press Play below the voice selector to listen.'); });
}

async function speakOut(text, context = 'general') {
  const line = String(text || '').trim();
  if (!line) return;

  const selected = voiceState.choice || 'auto';
  if (selected.startsWith('browser:') && voiceState.allowBrowserFallback) {
    if (!speakBrowser(line, selected.slice(8))) showToast('No matching feminine English browser voice is available.', true);
    return;
  }
  // Prefer native Mac/server TTS when available.
  if (voiceState.serverTtsAvailable) {
    try {
      const result = await httpJson('/api/astra/speak', { method: 'POST', body: JSON.stringify({ text: line, context, voice_name: selected.startsWith('mac:') ? selected.slice(4) : '' }), signal: typeof AbortSignal.timeout === 'function' ? AbortSignal.timeout(35000) : undefined });
      if (result.audio_url) playServerAudio(result.audio_url);
      return;
    } catch (err) {
      // On Pi we avoid browser fallback; surface an on-screen hint instead.
      const label = document.getElementById('micStatusLabel');
      if (label) label.textContent = 'Native voice unavailable — trying a browser voice if allowed.';
      showToast(`Native speech: ${err.message}`, true);
      if (!voiceState.allowBrowserFallback) return;
    }
  }
  if (voiceState.preferBrowserTts) { if (!speakBrowser(line)) showToast('No matching feminine English browser voice is available.', true); } else showToast('Voice playback is unavailable on this station.', true);
}

// ---------------- Dashboard rendering ----------------

const dash = {
  selectedZone: '1',
  schedule: { zones: {} },
  settings: null,
  system: null,
  telemetry: null,
  decisions: [],
  simulation: null,
};

function ensureSelectedZone() {
  const zones = zoneIds(dash.schedule);
  if (!zones.length) {
    dash.selectedZone = '1';
    return;
  }
  if (!zones.includes(dash.selectedZone)) dash.selectedZone = zones[0];
}

function currentZoneConfig() {
  return dash.schedule?.zones?.[dash.selectedZone] || {
    minutes: 10,
    enabled: true,
    start_time: '05:00',
    frequency: 'daily',
    every_x_days: 2,
    days_of_week: [],
  };
}

function gradeForTelemetry(telemetry) {
  // Simple & stable grading for the UI: keep it understandable.
  if (telemetry?.soil_moisture_pct == null || !Number.isFinite(Number(telemetry.soil_moisture_pct))) return '—';
  const soil = Number(telemetry.soil_moisture_pct);
  if (soil >= 35 && soil <= 62) return 'A';
  if ((soil >= 28 && soil < 35) || (soil > 62 && soil <= 70)) return 'B';
  if ((soil >= 22 && soil < 28) || (soil > 70 && soil <= 78)) return 'C';
  if ((soil >= 16 && soil < 22) || (soil > 78 && soil <= 86)) return 'D';
  return 'F';
}

function renderZoneSelectors() {
  const chipRow = $('autoZoneChips');
  const manualSelect = $('manualZoneSelect');
  const sprinklerDefaultZone = $('sprinklerDefaultZone');
  if (!chipRow && !manualSelect && !sprinklerDefaultZone) return;

  ensureSelectedZone();
  const zones = zoneIds(dash.schedule);

  if (chipRow) chipRow.innerHTML = '';
  if (manualSelect) manualSelect.innerHTML = '';
  if (sprinklerDefaultZone) sprinklerDefaultZone.innerHTML = '';

  zones.forEach((z) => {
    if (chipRow) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `zone-chip${z === dash.selectedZone ? ' active' : ''}`;
      b.textContent = `Zone ${z}`;
      b.setAttribute('aria-pressed', String(z === dash.selectedZone));
      b.addEventListener('click', () => {
        dash.selectedZone = z;
        renderZoneSelectors();
        renderAutoCard();
        populateZoneEditor();
        renderZoneHistory();
      });
      chipRow.appendChild(b);
    }

    const opt = document.createElement('option');
    opt.value = z;
    opt.textContent = `Zone ${z}`;
    if (manualSelect) manualSelect.appendChild(opt.cloneNode(true));

    if (sprinklerDefaultZone) {
      const o2 = opt.cloneNode(true);
      if (Number(dash.settings?.sprinkler?.default_zone || 1) === Number(z)) o2.selected = true;
      sprinklerDefaultZone.appendChild(o2);
    }
  });

  if (manualSelect) manualSelect.value = dash.selectedZone;
}

function renderAutoCard() {
  const cfg = currentZoneConfig();
  const tele = dash.telemetry?.telemetry || {};
  const health = dash.telemetry?.health || {};

  const gradeEl = $('healthGrade');
  const startEl = $('autoStartTime');
  const daysEl = $('autoDays');
  const minEl = $('autoMinutes');
  const sumEl = $('healthSummary');
  const noteEl = $('healthNote');
  const astraToggleEl = $('astraZoneControlToggle');

  const grade = gradeForTelemetry(tele);
  if (gradeEl) gradeEl.textContent = grade;
  if (startEl) startEl.textContent = cfg.start_time || '--:--';
  if (daysEl) daysEl.textContent = prettyFrequency(cfg);
  if (minEl) minEl.textContent = `${cfg.minutes ?? 10} min`;
  if (sumEl) sumEl.textContent = health.summary || (grade === '—' ? 'No sensor reading' : 'Indicative moisture assessment');
  if ($('waterDetectionSummary')) $('waterDetectionSummary').textContent = `Water pattern: ${dash.telemetry?.water_detection?.summary || 'not checked'}`;
  if (astraToggleEl) astraToggleEl.checked = Boolean(cfg.astra_control_enabled ?? true);
  if (noteEl) {
    const soil = tele.soil_moisture_pct != null ? `Soil moisture is ${Number(tele.soil_moisture_pct).toFixed(0)}%.` : 'Collecting new soil read…';
    noteEl.textContent = health.remedy || soil;
  }
}

function renderManualStatus() {
  const el = $('manualStatus');
  if (!el) return;
  const controller = dash.system?.controller || {};
  if (controller.watering) el.textContent = `Watering Zone ${controller.active_zone} now.`;
  else el.textContent = dash.system ? 'All zones are idle.' : 'Controller unavailable.';
  el.classList.toggle('active', Boolean(controller.watering));
  renderMetrics();
}

function appendMessage(who, text) {
  const history = $('messageHistory');
  const output = $('messageOutput');
  if (output && who === 'Astra') output.textContent = text;
  if (!history) return;
  const row = document.createElement('div');
  row.className = 'msg-row';
  row.innerHTML = `<span class="msg-who">${who}</span><span class="msg-text">${escapeHtml(text)}</span>`;
  history.prepend(row);
  while (history.children.length > 30) history.lastElementChild.remove();
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

async function sendChat(message) {
  const text = String(message || '').trim();
  if (!text) return;
  appendMessage('You', text);
  try {
    const res = await httpJson('/astra/chat', { method: 'POST', body: JSON.stringify({ message: text }) });
    const reply = res.reply || '…';
    appendMessage('Astra', reply);
    await speakOut(reply, 'chat_reply');
  } catch (err) {
    showToast(`Chat error: ${err.message}`, true);
  }
}

function metricValue(value, suffix) {
  return value != null && Number.isFinite(Number(value)) ? `${Number(value).toFixed(0)}${suffix}` : '—';
}
function renderMetrics() {
  const tele = dash.telemetry?.telemetry || {};
  const ctl = dash.system?.controller;
  const simulated = dash.simulation?.active || tele.mock || ctl?.backend === 'mock' || dash.system?.simulation?.camera_enabled || dash.system?.simulation?.field_io_enabled;
  for (const [id, value] of Object.entries({metricSoil: metricValue(tele.soil_moisture_pct,'%'), metricPressure: metricValue(tele.pressure_psi,' PSI'), metricTemp: metricValue(tele.temperature_c,'°C'), metricWatering: !ctl ? '—' : ctl.watering ? `Zone ${ctl.active_zone}` : 'Idle', metricWateringDetail: !ctl ? 'Controller unavailable' : ctl.watering ? `Until ${ctl.ends_at ? new Date(ctl.ends_at).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}) : 'timer ends'}` : 'No active zone'})) {
    if ($(id)) $(id).textContent = value;
  }
  if ($('modeLabel')) $('modeLabel').textContent = !ctl ? 'Offline' : simulated ? 'Simulation / mock inputs' : 'Field controller';
  if ($('modeDescription')) $('modeDescription').textContent = !ctl ? 'No current controller status.' : `${simulated ? 'Synthetic or mixed test data; not field measurements.' : 'Check calibration and source availability before relying on measurements.'} Autonomy: ${dash.system?.service?.running ? 'running' : 'paused'}.`;
  $('modeBanner')?.classList.toggle('simulated', Boolean(simulated));
}
function zonePoints(zone) {
  return dash.decisions.filter(d => String(d.zone) === String(zone) && d.decision?.score != null && Number.isFinite(Number(d.decision.score))).map(d => ({ ts: d.ts, score: Math.max(0, Math.min(10, Number(d.decision.score))), minutes: d.decision.adjusted_minutes, advisory: d.decision.advisory, simulation: d.simulation }));
}
function renderZoneHistory() {
  const grid = $('zoneHistoryGrid');
  if (!grid) return;
  grid.replaceChildren();
  const zones = zoneIds(dash.schedule);
  if (!zones.length) { grid.textContent = 'No zones available.'; return; }
  zones.forEach(z => {
    const points = zonePoints(z).slice(-14);
    const latest = points.at(-1);
    const card = document.createElement('div');
    card.className = 'history-card';
    const title = document.createElement('div'); title.className = 'history-head';
    const name = document.createElement('strong'); name.textContent = `Zone ${z}`; title.append(name);
    const count = document.createElement('small'); count.textContent = `${points.length} recent decisions`; title.append(count); card.append(title);
    const note = document.createElement('p'); note.className = 'muted';
    if (!latest) { note.textContent = 'No recorded decisions yet.'; card.append(note); grid.append(card); return; }
    const metrics = document.createElement('div'); metrics.className = 'history-metrics';
    for (const [label, value] of [['Hydration score', `${latest.score.toFixed(1)} / 10`], ['Recommended runtime', latest.minutes == null ? '—' : `${latest.minutes} min`]]) { const item = document.createElement('div'); const l = document.createElement('span'); l.textContent = label; const v = document.createElement('strong'); v.textContent = value; item.append(l,v); metrics.append(item); }
    card.append(metrics);
    const bars = document.createElement('div'); bars.className = 'mini-trend'; bars.setAttribute('aria-hidden','true');
    for (const p of points) { const bar = document.createElement('span'); bar.style.height = `${Math.max(6,p.score*10)}%`; bars.append(bar); }
    card.append(bars); note.textContent = `${latest.advisory || 'Recorded decision'} · ${latest.simulation === true ? 'Simulation' : latest.simulation === false ? 'Field-mode' : 'Source not recorded'}`; card.append(note); grid.append(card);
  });
}

// ---------------- Settings pages ----------------

function populateSettingsForms(settings, schedule) {
  // Sprinkler
  const spr = settings?.sprinkler || {};
  if ($('sprinklerDefaultMinutes')) $('sprinklerDefaultMinutes').value = spr.default_minutes ?? 10;
  if ($('sprinklerStartTime')) $('sprinklerStartTime').value = spr.start_time ?? '05:30';
  if ($('sprinklerSoakGuard')) $('sprinklerSoakGuard').checked = Boolean(spr.soak_guard_enabled);
  if ($('sprinklerSeasonalBlend')) $('sprinklerSeasonalBlend').checked = Boolean(spr.seasonal_blend_enabled);
  if ($('sprinklerQuietHours')) $('sprinklerQuietHours').checked = Boolean(spr.quiet_hours_enabled);
  if ($('sprinklerQuietStart')) $('sprinklerQuietStart').value = spr.quiet_hours_start ?? '22:00';
  if ($('sprinklerQuietEnd')) $('sprinklerQuietEnd').value = spr.quiet_hours_end ?? '06:00';

  // AI
  const ai = settings?.ai || {};
  if ($('aiAstraEnabled')) $('aiAstraEnabled').checked = ai.astra_enabled !== false;
  if ($('aiWaterDetection')) $('aiWaterDetection').checked = ai.water_detection_enabled !== false;
  if ($('aiPeopleAvoidance')) $('aiPeopleAvoidance').checked = Boolean(ai.people_avoidance_enabled);
  if ($('aiAnimalDeterrent')) $('aiAnimalDeterrent').checked = Boolean(ai.animal_deterrent_enabled);
  if ($('aiAnimalStart')) $('aiAnimalStart').value = ai.animal_deterrent_start ?? '21:00';
  if ($('aiAnimalEnd')) $('aiAnimalEnd').value = ai.animal_deterrent_end ?? '05:00';
  if ($('aiAnimalDistance')) $('aiAnimalDistance').value = ai.animal_deterrent_distance_ft ?? 18;
  if ($('aiIntelligentOverride')) $('aiIntelligentOverride').checked = Boolean(ai.intelligent_override_enabled);
  if ($('aiOverrideLimit')) $('aiOverrideLimit').value = ai.intelligent_override_limit_pct ?? 12;

  // Fill zone dropdowns
  const zd = $('sprinklerDefaultZone');
  if (zd) {
    zd.innerHTML = '';
    zoneIds(schedule).forEach((z) => {
      const opt = document.createElement('option');
      opt.value = z;
      opt.textContent = `Zone ${z}`;
      if (Number(spr.default_zone || 1) === Number(z)) opt.selected = true;
      zd.appendChild(opt);
    });
  }
}

async function saveSprinklerSettings() {
  const payload = {
    default_zone: Number($('sprinklerDefaultZone')?.value || 1),
    default_minutes: Number($('sprinklerDefaultMinutes')?.value || 10),
    start_time: String($('sprinklerStartTime')?.value || '05:30'),
  };
  const res = await httpJson('/api/settings/sprinkler', { method: 'POST', body: JSON.stringify(payload) });
  showToast('Sprinkler settings saved.');
  return res;
}

async function saveAiSettings() {
  const payload = {
    astra_enabled: Boolean($('aiAstraEnabled')?.checked),
    water_detection_enabled: Boolean($('aiWaterDetection')?.checked),
    people_avoidance_enabled: Boolean($('aiPeopleAvoidance')?.checked),
    intelligent_override_enabled: Boolean($('aiIntelligentOverride')?.checked),
    intelligent_override_limit_pct: Number($('aiOverrideLimit')?.value || 12),
  };
  const res = await httpJson('/api/settings/ai', { method: 'POST', body: JSON.stringify(payload) });
  showToast('AI settings saved.');
  return res;
}

async function saveAstraZoneControl(zone, enabled) {
  const payload = { astra_control_enabled: Boolean(enabled) };
  const res = await httpJson('/api/schedule/update', { method: 'POST', body: JSON.stringify({ zone: Number(zone), ...payload }) });
  dash.schedule.zones[String(zone)] = res.config;
  renderAutoCard();
  renderZoneHistory();
  showToast(`Astra ${enabled ? 'enabled' : 'disabled'} for Zone ${zone}. Manual watering stays available.`);
  return res;
}

// ---------------- Details page ----------------

function renderDetailsCharts(schedule) {
  const grid = $('detailZoneGrid');
  if (!grid) return;
  grid.replaceChildren();
  const zones = zoneIds(schedule);
  if (!zones.length) { grid.textContent = 'No configured zones available.'; return; }
  zones.forEach(z => {
    const wrap = document.createElement('article'); wrap.className = 'detail-zone-card';
    const title = document.createElement('div'); title.className = 'detail-zone-head';
    const heading = document.createElement('strong'); heading.textContent = `Zone ${z}`;
    const caption = document.createElement('small'); caption.textContent = 'Hydration score (0–10)'; title.append(heading,caption); wrap.append(title);
    const points = zonePoints(z).slice(-20);
    const note = document.createElement('p'); note.className = 'muted';
    if (!points.length) { note.textContent = 'No recorded schedule decisions yet.'; wrap.append(note); grid.append(wrap); return; }
    const chart = document.createElement('canvas'); chart.width = 500; chart.height = 180;
    chart.setAttribute('role','img'); chart.setAttribute('aria-label', `Recorded hydration scores: ${points.map(p => p.score.toFixed(1)).join(', ')}`);
    wrap.append(chart); grid.append(wrap);
    const ctx = chart.getContext('2d');
    const left=34, right=478, top=14, bottom=153;
    ctx.font='13px system-ui'; ctx.fillStyle='#a6bac1'; ctx.strokeStyle='#38515d';
    for (const v of [0,5,10]) { const y=bottom-(v/10)*(bottom-top); ctx.fillText(String(v),4,y+4); ctx.beginPath(); ctx.moveTo(left,y); ctx.lineTo(right,y); ctx.stroke(); }
    const xy = (p,i) => [points.length === 1 ? (left+right)/2 : left + i*(right-left)/(points.length-1), bottom-p.score*(bottom-top)/10];
    ctx.strokeStyle='#72dfb4'; ctx.lineWidth=2.5; ctx.beginPath(); points.forEach((p,i) => { const [x,y]=xy(p,i); if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y); }); ctx.stroke();
    ctx.fillStyle='#72dfb4'; points.forEach((p,i) => { const [x,y]=xy(p,i); ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.fill(); });
    const last=points.at(-1); note.textContent=`${points.length} logged decisions · Latest: ${last.score.toFixed(1)}/10 · ${last.simulation === true ? 'Simulation' : last.simulation === false ? 'Field-mode' : 'Source not recorded'}`; wrap.append(note);
  });
}

function renderList(containerId, items, formatter) {
  const el = $(containerId);
  if (!el) return;
  el.innerHTML = '';
  if (!items?.length) {
    el.innerHTML = '<p class="muted">No entries yet.</p>';
    return;
  }
  items.slice(0, 40).forEach((it) => {
    const row = document.createElement('div');
    row.className = 'detail-item';
    row.innerHTML = formatter(it);
    el.appendChild(row);
  });
}

function populateZoneEditor() {
  if (!$('zoneStartInput')) return;
  const cfg=currentZoneConfig();
  $('zoneStartInput').value=cfg.start_time || '05:00';
  $('zoneMinutesInput').value=cfg.minutes ?? 10;
  $('zoneFrequencyInput').value=cfg.frequency || 'daily';
  $('zoneIntervalInput').value=cfg.every_x_days ?? 2;
  $('zoneScheduleEnabled').checked=cfg.enabled !== false;
  document.querySelectorAll('[data-day]').forEach(el => { el.checked=(cfg.days_of_week || []).includes(Number(el.dataset.day)); });
}
async function saveZoneSchedule() {
  const minutes=Number($('zoneMinutesInput').value), interval=Number($('zoneIntervalInput').value);
  const frequency=$('zoneFrequencyInput').value;
  const days=[...document.querySelectorAll('[data-day]:checked')].map(e=>Number(e.dataset.day));
  if (!Number.isInteger(minutes)||minutes<0||minutes>240||!$('zoneStartInput').value||!Number.isInteger(interval)||interval<1||interval>365||frequency==='days_of_week'&&!days.length) { showToast('Check time, duration, interval and selected days.',true); return; }
  try { const zone=dash.selectedZone; const result=await httpJson('/api/schedule/update',{method:'POST',body:JSON.stringify({zone:Number(zone),minutes,start_time:$('zoneStartInput').value, frequency,every_x_days:interval,days_of_week:days,enabled:$('zoneScheduleEnabled').checked})}); dash.schedule.zones[zone]=result.config; renderAutoCard(); populateZoneEditor(); showToast('Schedule saved.'); } catch(err) {showToast(`Schedule save failed: ${err.message}`,true);}
}

// ---------------- Boot ----------------

async function boot() {
  startClock();

  // Always try to load these
  try {
    const [schedule, settings, status, profile] = await Promise.all([
      httpJson('/api/schedule'),
      httpJson('/api/settings').then(r => r.settings),
      httpJson('/api/system/status'),
      httpJson('/api/astra/profile').catch(() => null),
    ]);
    dash.schedule = schedule;
    dash.settings = settings;
    dash.system = status;
    dash.selectedZone = String(settings?.sprinkler?.default_zone || zoneIds(schedule)[0] || '1');
    if ($('manualMinutesInput')) $('manualMinutesInput').value = settings?.sprinkler?.default_minutes ?? 10;

    // Voice config for wake-word + TTS routing
    const v = status?.voice || {};
    voiceState.wakeWord = (profile?.wake_phrase || v.wake_phrase || voiceState.wakeWord);
    voiceState.astraName = (profile?.name || voiceState.astraName);
    voiceState.serverTtsAvailable = Boolean(v.available);
    // Pi-first: if local/server voice is available, prefer it and avoid browser fallback.
    voiceState.allowBrowserFallback = Boolean(v.browser_tts_allowed);
    voiceState.preferBrowserTts = voiceState.allowBrowserFallback;
    voiceState.preferredVoiceHint = v.preferred_voice || '';
    voiceState.macVoices = Array.isArray(v.macos_voices) ? v.macos_voices : [];
    voiceState.engine = v.engine || '';

    setConnection(true);
  } catch (err) {
    setConnection(false);
    showToast(`Offline: ${err.message}`, true);
  }

  // Telemetry (optional)
  try {
    if ($('zoneHistoryGrid')) dash.telemetry = await httpJson('/api/telemetry');
  } catch (_) {
    dash.telemetry = null;
  }

  // Populate page elements if they exist
  renderZoneSelectors();
  renderAutoCard();
  renderManualStatus();
  renderZoneHistory();
  populateSettingsForms(dash.settings, dash.schedule);
  populateZoneEditor();
  renderMetrics();
  renderDetailsCharts(dash.schedule);

  // Update any voice copy in the UI.
  const input = $('chatInput');
  if (input) input.placeholder = `Type a question, or say: ‘${voiceState.wakeWord}, water Zone 1 for 10 minutes.’`;

  // Details lists
  try {
    const [decisions, incidents] = await Promise.all([
      httpJson('/api/decisions?limit=40'),
      httpJson('/api/incidents?limit=40'),
    ]);
    dash.decisions = Array.isArray(decisions) ? decisions : [];
    renderZoneHistory();
    renderDetailsCharts(dash.schedule);
    renderList('decisionList', [...dash.decisions].reverse(), (d) => {
      const ts = escapeHtml(d.ts || d.timestamp || '');
      const msg = escapeHtml(d.decision?.advisory ? `Zone ${d.zone}: ${d.decision.advisory} (${d.decision.adjusted_minutes} min, score ${d.decision.score}/10)` : d.summary || d.message || JSON.stringify(d));
      return `<strong>${ts}</strong><span>${msg}</span>`;
    });
    renderList('incidentList', Array.isArray(incidents) ? [...incidents].reverse() : [], (d) => {
      const ts = escapeHtml(d.ts || d.timestamp || '');
      const msg = escapeHtml(d.summary || d.message || JSON.stringify(d));
      return `<strong>${ts}</strong><span>${msg}</span>`;
    });
  } catch (_) {
    for (const id of ['decisionList', 'incidentList', 'detailZoneGrid', 'zoneHistoryGrid']) { if ($(id)) $(id).textContent = 'Logs unavailable. Refresh to retry.'; }
  }

  // Wire buttons
  $('refreshBtn')?.addEventListener('click', () => window.location.reload());
  $('analyzeBtn')?.addEventListener('click', async () => {
    try {
      dash.telemetry = await httpJson('/api/telemetry');
      renderAutoCard();
      renderZoneHistory();
      renderMetrics();
      showToast('Updated yard read.');
    } catch (err) {
      showToast(`Could not update: ${err.message}`, true);
    }
  });

  $('astraZoneControlToggle')?.addEventListener('change', async (e) => {
    try {
      await saveAstraZoneControl(dash.selectedZone, Boolean(e.target.checked));
    } catch (err) {
      e.target.checked = !e.target.checked;
      showToast(`Could not update Astra control: ${err.message}`, true);
    }
  });

  $('manualZoneSelect')?.addEventListener('change', (e) => {
    dash.selectedZone = String(e.target.value);
    renderZoneSelectors();
    renderAutoCard();
    populateZoneEditor();
  });

  $('startZoneBtn')?.addEventListener('click', async () => {
    const zone = Number($('manualZoneSelect')?.value || 1);
    const minutes = Number($('manualMinutesInput')?.value || 10);
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) { showToast('Enter 1–240 whole minutes.', true); return; }
    try {
      const res = await httpJson(`/api/zone/${zone}/run`, { method: 'POST', body: JSON.stringify({ minutes }) });
      showToast(res.ok ? `Started Zone ${zone}.` : 'Could not start zone.', !res.ok);
      dash.system = await httpJson('/api/system/status');
      renderManualStatus();
    } catch (err) {
      showToast(`Start failed: ${err.message}`, true);
    }
  });

  $('stopZoneBtn')?.addEventListener('click', async () => {
    const zone = Number(dash.system?.controller?.active_zone || $('manualZoneSelect')?.value || 1);
    try {
      const res = await httpJson(`/api/zone/${zone}/stop`, { method: 'POST', body: JSON.stringify({}) });
      showToast(res.ok ? `Stopped Zone ${zone}.` : 'Could not stop zone.', !res.ok);
      dash.system = await httpJson('/api/system/status');
      renderManualStatus();
    } catch (err) {
      showToast(`Stop failed: ${err.message}`, true);
    }
  });

  $('chatForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('chatInput');
    const msg = input?.value || '';
    if (input) input.value = '';
    sendChat(msg);
  });

  $('greetingBtn')?.addEventListener('click', () => {
    sendChat(`${voiceState.wakeWord}, status report`);
  });

  $('saveSprinklerSettingsBtn')?.addEventListener('click', async () => {
    try { await saveSprinklerSettings(); }
    catch (err) { showToast(`Save failed: ${err.message}`, true); }
  });

  $('saveAiSettingsBtn')?.addEventListener('click', async () => {
    try { await saveAiSettings(); }
    catch (err) { showToast(`Save failed: ${err.message}`, true); }
  });

  $('saveZoneScheduleBtn')?.addEventListener('click', saveZoneSchedule);
  $('applySimulationBtn')?.addEventListener('click', async () => {
    try { const res = await httpJson('/api/simulation', {method:'POST',body:JSON.stringify({scenario:$('simScenario').value,people_present:$('simPeople').checked})}); dash.telemetry = res.analysis; renderAutoCard(); renderMetrics(); showToast('Simulation updated.'); }
    catch(err) {showToast(`Simulation failed: ${err.message}`,true);}
  });
  if ($('simulationCard')) {
    try { dash.simulation = await httpJson('/api/simulation'); $('simulationCard').hidden = !dash.simulation.active; $('simScenario').value = dash.simulation.profile.scenario; $('simPeople').checked = Boolean(dash.simulation.profile.people_present); renderMetrics(); } catch (_) {}
  }
  // Refresh controller state without repeatedly triggering fresh camera analyses.
  if ($('manualStatus')) {
    let pending = false;
    window.setInterval(async () => {
      if (pending) return;
      pending = true;
      try { dash.system = await httpJson('/api/system/status'); if (!zoneIds(dash.schedule).length) { dash.schedule = await httpJson('/api/schedule'); renderZoneSelectors(); populateZoneEditor(); } if (dash.system?.telemetry?.telemetry) dash.telemetry = dash.system.telemetry; setConnection(true); renderManualStatus(); renderAutoCard(); }
      catch (_) { dash.system = null; dash.telemetry = null; setConnection(false); renderManualStatus(); renderAutoCard(); }
      finally { pending = false; }
    }, 8000);
  }
  setupVoicePicker();
  setupPortraitPicker();
  // Voice controls (wake-word + conversation mode)
  setupSpeechControls((text) => sendChat(text));
}

boot();
