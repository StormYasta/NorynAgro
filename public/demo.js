// Browser-only API for the public demonstration. No server data is accessed.
(() => {
  const enabled = location.hostname.endsWith('.github.io') || /\/public\/(?:[^/]*\.html)?$/.test(location.pathname) || location.protocol === 'file:';
  if (!enabled) return;
  const crypto = { randomUUID: () => globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2) };
function seedReadings(now) {
  const daysAgo = (days, hour = 9) => {
    const d = new Date(now);
    d.setDate(d.getDate() - days);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };

  return [
    { timestamp: daysAgo(6), source: 'manual', type: 'milk', milkLiters: 980, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(5), source: 'manual', type: 'milk', milkLiters: 1015, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(4), source: 'manual', type: 'milk', milkLiters: 1002, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(3), source: 'manual', type: 'milk', milkLiters: 1030, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(2), source: 'manual', type: 'milk', milkLiters: 995, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(1), source: 'manual', type: 'milk', milkLiters: 1000, lactatingCows: 60, notes: 'Dado de exemplo: tanque diário.' },
    { timestamp: daysAgo(0, 13), source: 'estacao-principal', type: 'weather', temperatureC: 31.8, humidityPct: 58, rainMm: 0, windKmh: 8, notes: 'Dado de exemplo: clima externo.' },
    { timestamp: daysAgo(0, 14), source: 'curral-espera', type: 'comfort', temperatureC: 33.1, humidityPct: 64, notes: 'Dado de exemplo: conforto térmico.' },
    { timestamp: daysAgo(0, 8), source: 'piquete-03', type: 'soil', soilMoisturePct: 24, soilTemperatureC: 25.5, depthCm: 20, irrigationMinutes: 0, notes: 'Dado de exemplo: umidade superficial.' },
  ].map(normalizeReading);
}


function normalizeReading(input) {
  const reading = {
    id: input.id || crypto.randomUUID(),
    timestamp: input.timestamp || new Date().toISOString(),
    source: String(input.source || 'manual'),
    type: String(input.type || 'general'),
    notes: input.notes ? String(input.notes) : '',
  };

  const numericFields = [
    'milkLiters', 'lactatingCows', 'temperatureC', 'humidityPct', 'rainMm',
    'windKmh', 'soilMoisturePct', 'soilTemperatureC', 'depthCm',
    'irrigationMinutes', 'batteryPct', 'flowLiters',
  ];

  for (const field of numericFields) {
    if (input[field] !== undefined && input[field] !== null && input[field] !== '') {
      const value = Number(input[field]);
      if (!Number.isNaN(value)) reading[field] = value;
    }
  }

  if (reading.temperatureC !== undefined && reading.humidityPct !== undefined) {
    reading.thi = Number(calculateTHI(reading.temperatureC, reading.humidityPct).toFixed(1));
    reading.thermalStatus = getThermalStatus(reading.thi);
  }

  return reading;
}

function calculateTHI(temperatureC, humidityPct) {
  const temperatureF = temperatureC * 1.8 + 32;
  return temperatureF - (0.55 - 0.0055 * humidityPct) * (temperatureF - 58);
}

function getThermalStatus(thi) {
  if (thi >= 84) return 'emergencia';
  if (thi >= 78) return 'alto';
  if (thi >= 72) return 'moderado';
  if (thi >= 68) return 'atencao';
  return 'normal';
}

function getSummary(readings) {
  const sorted = [...readings].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
  const latestByType = {};
  for (const reading of sorted) {
    if (!latestByType[reading.type]) latestByType[reading.type] = reading;
  }

  const milkReadings = sorted.filter((reading) => reading.type === 'milk' && Number.isFinite(reading.milkLiters));
  const comfortReadings = sorted.filter((reading) => Number.isFinite(reading.thi));
  const soilReadings = sorted.filter((reading) => reading.type === 'soil' && Number.isFinite(reading.soilMoisturePct));
  const lastMilk = milkReadings[0] || null;
  const milk7d = milkReadings.slice(0, 7);
  const avgMilk7d = average(milk7d.map((reading) => reading.milkLiters));
  const avgLitersPerCow7d = average(milk7d.filter((reading) => reading.lactatingCows > 0).map((reading) => reading.milkLiters / reading.lactatingCows));
  const twentyFourHoursAgo = Date.now() - 24 * 60 * 60 * 1000;
  const rain24h = readings.filter((reading) => new Date(reading.timestamp).getTime() >= twentyFourHoursAgo).reduce((total, reading) => total + (reading.rainMm || 0), 0);
  const maxThi24h = Math.max(...comfortReadings.filter((reading) => new Date(reading.timestamp).getTime() >= twentyFourHoursAgo).map((reading) => reading.thi), 0);

  return {
    generatedAt: new Date().toISOString(),
    totals: {
      readings: readings.length,
      rain24h: Number(rain24h.toFixed(1)),
      maxThi24h: Number(maxThi24h.toFixed(1)),
      avgMilk7d: roundOrNull(avgMilk7d),
      avgLitersPerCow7d: roundOrNull(avgLitersPerCow7d),
      lastMilkLiters: lastMilk?.milkLiters ?? null,
      lastLactatingCows: lastMilk?.lactatingCows ?? null,
    },
    latestByType,
    alerts: buildAlerts({ lastMilk, avgMilk7d, avgLitersPerCow7d, maxThi24h, soilReadings, rain24h }),
  };
}

function buildAlerts({ lastMilk, avgMilk7d, avgLitersPerCow7d, maxThi24h, soilReadings, rain24h }) {
  const alerts = [];
  if (maxThi24h >= 78) alerts.push({ severity: 'high', title: 'Estresse térmico alto', message: `THI máximo em 24h: ${maxThi24h.toFixed(1)}. Revisar sombra, ventilação e aspersão.` });
  else if (maxThi24h >= 72) alerts.push({ severity: 'medium', title: 'Atenção ao conforto térmico', message: `THI máximo em 24h: ${maxThi24h.toFixed(1)}.` });

  const latestSoil = soilReadings[0];
  if (latestSoil && latestSoil.soilMoisturePct < 22) alerts.push({ severity: 'medium', title: 'Solo secando', message: `${latestSoil.source}: ${latestSoil.soilMoisturePct}% de umidade. Avaliar irrigação.` });
  if (lastMilk && avgMilk7d && lastMilk.milkLiters < avgMilk7d * 0.95) alerts.push({ severity: 'medium', title: 'Queda de produção', message: `Último tanque ${lastMilk.milkLiters} L, abaixo da média de 7 dias.` });
  if (avgLitersPerCow7d && avgLitersPerCow7d < 18) alerts.push({ severity: 'info', title: 'Meta produtiva inicial', message: `Média atual de ${avgLitersPerCow7d.toFixed(1)} L/vaca/dia. Meta sugerida: 19–20 L.` });
  if (rain24h === 0) alerts.push({ severity: 'info', title: 'Sem chuva registrada', message: 'Sem chuva nas últimas 24h. Cruze com umidade do solo antes de irrigar.' });
  return alerts;
}

function average(values) {
  const valid = values.filter((value) => Number.isFinite(value));
  if (!valid.length) return null;
  return valid.reduce((total, value) => total + value, 0) / valid.length;
}

function roundOrNull(value, decimals = 1) {
  if (!Number.isFinite(value)) return null;
  return Number(value.toFixed(decimals));
}


  const prefix = 'noryn-agro-demo-v1:';
  const memory = {};
  function get(key, fallback) {
    try { const value = localStorage.getItem(prefix + key); if (value !== null) return JSON.parse(value); } catch {}
    return Object.hasOwn(memory,key) ? memory[key] : fallback;
  }
  function set(key,value) {
    memory[key] = value;
    try { localStorage.setItem(prefix + key,JSON.stringify(value)); } catch {}
  }
  let readings = get('readings', seedReadings(new Date()));
  set('readings',readings);
  async function api(path,opt={}) {
    const url = new URL(path,location.origin === 'null' ? 'https://demo.invalid' : location.origin);
    const method = opt.method || 'GET';
    if (url.pathname === '/api/health' && method === 'GET') return {status:'ok',app:'Noryn Agro Demo'};
    if (url.pathname === '/api/summary' && method === 'GET') return getSummary(readings);
    if (url.pathname === '/api/readings' && method === 'GET') {
      const type = url.searchParams.get('type'), limit = Number(url.searchParams.get('limit') || 100);
      return readings.filter(r=>!type || r.type===type).sort((a,b)=>new Date(b.timestamp)-new Date(a.timestamp)).slice(0,Number.isFinite(limit)?limit:100);
    }
    if (url.pathname === '/api/readings' && method === 'POST') {
      const reading=normalizeReading(JSON.parse(opt.body));
      readings.push(reading); set('readings',readings); return reading;
    }
    throw new Error('Rota indisponível na demonstração');
  }
  window.NorynDemo = {api,get,set};
  document.addEventListener('DOMContentLoaded',()=>{
    const header=document.querySelector('.topbar');
    if(header){
      const notice=document.createElement('p');
      notice.className='subtitle';
      notice.textContent='Modo demonstração · Dados simulados e salvos neste navegador.';
      header.insertAdjacentElement('afterend',notice);
    }
    const status=document.querySelector('.hero-summary strong');
    if(status) status.textContent='Demonstração local';
  });
})();
