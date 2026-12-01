import {
  STORAGE_KEYS,
  DEFAULT_SERVICES,
  DEFAULT_VEHICLES,
  DEFAULT_CONFIG,
  DEFAULT_STAFF,
  TAB_LABELS,
  loadData,
  saveData,
  formatCurrency,
  formatDuration,
  generateOsPassword,
  openWhatsApp
} from './dados.js';
import {
  connectCloudSync,
  disconnectCloudSync,
  pushLocalStateToCloud,
  pullCloudStateOnce,
  getCloudStatus
} from './nuvem.js';

let services = loadData(STORAGE_KEYS.SERVICES, DEFAULT_SERVICES);
let vehicles = loadData(STORAGE_KEYS.VEHICLES, DEFAULT_VEHICLES);
let orders = loadData(STORAGE_KEYS.ORDERS, []);
let config = loadData(STORAGE_KEYS.CONFIG, DEFAULT_CONFIG);
let staffList = loadData(STORAGE_KEYS.STAFF, DEFAULT_STAFF);
let auditLogs = loadData(STORAGE_KEYS.AUDIT, []);
let currentSession = loadData(STORAGE_KEYS.SESSION, null);
let cloudConfig = loadData(STORAGE_KEYS.CLOUD, {
  enabled: false,
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
  workspaceId: 'autoprime_unidade_01'
});

const bookingState = {
  selectedServiceIds: [],
  vehicleCounts: { carro: 0, moto: 0, suv: 0, camionete: 0, caminhao: 0 },
  paymentMethod: 'pix',
  draft: null,
  lastConfirmedOrderId: null
};

let pendingAdminTab = null;
let activeAdminTab = 'ordens';

function showToast(msg) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function getSelectedVehiclesExpanded() {
  const list = [];
  vehicles.forEach(v => {
    const count = bookingState.vehicleCounts[v.id] || 0;
    for (let i = 0; i < count; i++) {
      list.push({ ...v, instanceIndex: i + 1 });
    }
  });
  return list;
}

function calculateTotals() {
  const selectedSvcs = services.filter(s => bookingState.selectedServiceIds.includes(s.id));
  const basePrice = selectedSvcs.reduce((acc, s) => acc + Number(s.price), 0);
  const baseDuration = selectedSvcs.reduce((acc, s) => acc + Number(s.duration), 0);
  const expandedVehicles = getSelectedVehiclesExpanded();

  let totalPrice = 0;
  let totalDuration = 0;
  expandedVehicles.forEach(v => {
    totalPrice += basePrice * Number(v.priceFactor);
    totalDuration += baseDuration * Number(v.timeFactor);
  });

  return {
    selectedSvcs,
    expandedVehicles,
    basePrice,
    baseDuration,
    totalPrice: Math.round(totalPrice * 100) / 100,
    totalDuration: Math.round(totalDuration)
  };
}

function refreshCloudBadges() {
  const connected = getCloudStatus();
  const badge = document.getElementById('cloud-status-badge');
  const tabStatus = document.getElementById('cloud-tab-status');
  if (badge) {
    badge.textContent = connected ? `Nuvem Conectada (${cloudConfig.workspaceId || 'Padrão'})` : 'Modo Local';
    badge.className = connected
      ? 'text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
      : 'text-[11px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300 border border-white/10';
  }
  if (tabStatus) {
    tabStatus.textContent = connected ? 'Conectado em Tempo Real' : 'Desconectado (Local)';
    tabStatus.className = connected
      ? 'text-xs px-2.5 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300'
      : 'text-xs px-2.5 py-1 rounded-md bg-base border border-white/10 text-slate-300';
  }
}

function applyRemoteSnapshot(remoteData) {
  if (!remoteData || typeof remoteData !== 'object') return;
  if (Array.isArray(remoteData.services)) {
    services = remoteData.services;
    saveData(STORAGE_KEYS.SERVICES, services);
  }
  if (Array.isArray(remoteData.vehicles)) {
    vehicles = remoteData.vehicles;
    saveData(STORAGE_KEYS.VEHICLES, vehicles);
  }
  if (Array.isArray(remoteData.orders)) {
    orders = remoteData.orders;
    saveData(STORAGE_KEYS.ORDERS, orders);
  }
  if (remoteData.config && typeof remoteData.config === 'object') {
    config = { ...DEFAULT_CONFIG, ...remoteData.config };
    saveData(STORAGE_KEYS.CONFIG, config);
  }
  if (Array.isArray(remoteData.staffList) && remoteData.staffList.length) {
    staffList = remoteData.staffList;
    saveData(STORAGE_KEYS.STAFF, staffList);
  }
  if (Array.isArray(remoteData.auditLogs)) {
    auditLogs = remoteData.auditLogs;
    saveData(STORAGE_KEYS.AUDIT, auditLogs);
  }

  const activeView = [...document.querySelectorAll('.page-view')].find(v => !v.classList.contains('hidden'))?.id;
  if (activeView === 'view-servicos') renderServices();
  if (activeView === 'view-veiculos') renderVehicles();
  if (activeView === 'view-pagamento') renderPaymentPage();
  if (activeView === 'view-confirmacao') renderConfirmationPage();
  if (activeView === 'view-admin' && currentSession) {
    if (activeAdminTab === 'ordens') renderAdminOrders();
    if (activeAdminTab === 'pagamentos') renderAdminPayments();
    if (activeAdminTab === 'links') renderAdminLinks();
    if (activeAdminTab === 'precos') renderAdminPrices();
    if (activeAdminTab === 'equipe') renderAdminStaff();
    if (activeAdminTab === 'auditoria') renderAdminAudit();
  }
}

async function syncToCloudIfEnabled() {
  if (!cloudConfig.enabled) return;
  try {
    await pushLocalStateToCloud(cloudConfig, {
      services,
      vehicles,
      orders,
      config,
      staffList,
      auditLogs
    });
  } catch (err) {
    console.warn('Falha ao sincronizar na nuvem:', err);
  }
}

function navigateTo(route) {
  const clean = (route || 'servicos').replace('#', '');
  const valid = ['servicos', 'veiculos', 'agendamento', 'pagamento', 'confirmacao', 'admin'];
  const target = valid.includes(clean) ? clean : 'servicos';

  document.querySelectorAll('.page-view').forEach(sec => sec.classList.add('hidden'));
  const activeSec = document.getElementById(`view-${target}`);
  if (activeSec) activeSec.classList.remove('hidden');

  document.getElementById('client-menu-dropdown').classList.add('hidden');
  if (window.location.hash !== `#${target}`) {
    history.replaceState(null, '', `#${target}`);
  }

  if (target === 'servicos') renderServices();
  if (target === 'veiculos') renderVehicles();
  if (target === 'agendamento') renderBookingPage();
  if (target === 'pagamento') renderPaymentPage();
  if (target === 'confirmacao') renderConfirmationPage();
  if (target === 'admin') renderAdminView();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Etapa 01: Serviços como botões selecionáveis
function renderServices() {
  const grid = document.getElementById('services-grid');
  grid.innerHTML = services.map(svc => {
    const checked = bookingState.selectedServiceIds.includes(svc.id);
    return `
      <button type="button" data-toggle-service="${svc.id}" class="selectable-btn w-full text-left rounded-xl p-4 border flex flex-col justify-between gap-3 ${checked ? 'is-selected bg-gold/10 border-gold' : 'bg-surface border-white/10'}">
        <div class="flex items-start justify-between gap-3 w-full">
          <div>
            <h3 class="text-sm font-semibold text-white">${svc.name}</h3>
            <p class="text-xs text-slate-400 mt-1 leading-relaxed">${svc.desc}</p>
          </div>
          <span class="check-badge mt-0.5">✓</span>
        </div>
        <div class="pt-2.5 border-t border-white/10 flex items-center justify-between text-xs w-full">
          <span class="text-slate-400">Duração base: <strong class="text-slate-200">${formatDuration(svc.duration)}</strong></span>
          <span class="text-sm font-bold text-gold">${formatCurrency(svc.price)}</span>
        </div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll('[data-toggle-service]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-toggle-service');
      if (bookingState.selectedServiceIds.includes(id)) {
        bookingState.selectedServiceIds = bookingState.selectedServiceIds.filter(x => x !== id);
      } else {
        bookingState.selectedServiceIds.push(id);
      }
      renderServices();
    });
  });

  const { selectedSvcs, baseDuration } = calculateTotals();
  document.getElementById('count-selected-services').textContent = selectedSvcs.length;
  document.getElementById('services-base-duration').textContent = formatDuration(baseDuration);
}

// Etapa 02: Veículos (múltiplos veículos)
function renderVehicles() {
  const grid = document.getElementById('vehicles-grid');
  grid.innerHTML = vehicles.map(v => {
    const qty = bookingState.vehicleCounts[v.id] || 0;
    return `
      <div class="rounded-xl p-4 border transition-all ${qty > 0 ? 'bg-gold/10 border-gold' : 'bg-surface border-white/10'} flex flex-col justify-between gap-4">
        <div>
          <h3 class="text-sm font-semibold text-white">${v.name}</h3>
          <p class="text-xs text-slate-400 mt-1">${v.desc}</p>
        </div>
        <div class="flex items-center justify-between pt-2.5 border-t border-white/10">
          <span class="text-xs text-slate-400">Quantidade</span>
          <div class="flex items-center gap-2">
            <button type="button" data-veh-dec="${v.id}" class="w-8 h-8 rounded-md bg-surfaceLight border border-white/15 text-white font-bold text-sm hover:border-gold cursor-pointer">-</button>
            <span class="w-6 text-center text-sm font-bold text-white">${qty}</span>
            <button type="button" data-veh-inc="${v.id}" class="w-8 h-8 rounded-md bg-gold text-base font-bold text-sm hover:bg-goldHover cursor-pointer">+</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  grid.querySelectorAll('[data-veh-inc]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-veh-inc');
      bookingState.vehicleCounts[id] = (bookingState.vehicleCounts[id] || 0) + 1;
      renderVehicles();
    });
  });

  grid.querySelectorAll('[data-veh-dec]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-veh-dec');
      if ((bookingState.vehicleCounts[id] || 0) > 0) {
        bookingState.vehicleCounts[id] -= 1;
        renderVehicles();
      }
    });
  });

  const { expandedVehicles, totalDuration, totalPrice } = calculateTotals();
  document.getElementById('count-selected-vehicles').textContent = expandedVehicles.length;
  document.getElementById('vehicles-total-duration').textContent = formatDuration(totalDuration);
  document.getElementById('vehicles-total-price').textContent = formatCurrency(totalPrice);
}

// Etapa 03: Cadastro & Horário
function renderBookingPage() {
  const { selectedSvcs, expandedVehicles, totalDuration, totalPrice } = calculateTotals();
  const platesContainer = document.getElementById('vehicle-plates-container');

  if (!expandedVehicles.length) {
    platesContainer.innerHTML = `<p class="text-xs text-amber-300">Selecione pelo menos um veículo na etapa anterior para informar a placa.</p>`;
  } else {
    platesContainer.innerHTML = expandedVehicles.map((v, idx) => `
      <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center bg-base/70 p-3 rounded-lg border border-white/10">
        <div class="text-xs font-semibold text-white">
          Veículo ${idx + 1}: <span class="text-gold">${v.name}</span>
        </div>
        <div class="sm:col-span-2">
          <input type="text" data-plate-index="${idx}" data-vehicle-type="${v.name}" required maxlength="8" placeholder="Placa (ex.: ABC1D23)" class="input-field uppercase">
        </div>
      </div>
    `).join('');
  }

  const dateInput = document.getElementById('booking-date');
  const today = new Date().toISOString().split('T')[0];
  dateInput.min = today;
  if (!dateInput.value) dateInput.value = today;

  populateTimeSlots();

  const summaryBox = document.getElementById('booking-summary-box');
  summaryBox.innerHTML = `
    <div>
      <span class="text-xs text-slate-400 block">Serviços (${selectedSvcs.length})</span>
      <ul class="mt-1 space-y-1 text-xs text-slate-200">
        ${selectedSvcs.length ? selectedSvcs.map(s => `<li>• ${s.name}</li>`).join('') : '<li class="text-slate-500">Nenhum selecionado</li>'}
      </ul>
    </div>
    <div>
      <span class="text-xs text-slate-400 block">Veículos (${expandedVehicles.length})</span>
      <p class="text-xs text-slate-200 mt-1">${expandedVehicles.length ? expandedVehicles.map(v => v.name).join(', ') : 'Nenhum selecionado'}</p>
    </div>
    <div class="pt-2 border-t border-white/10 flex justify-between text-xs">
      <span class="text-slate-400">Duração estimada</span>
      <strong class="text-white">${formatDuration(totalDuration)}</strong>
    </div>
    <div class="flex justify-between text-sm">
      <span class="text-slate-300">Total</span>
      <strong class="text-gold">${formatCurrency(totalPrice)}</strong>
    </div>
  `;
}

function populateTimeSlots() {
  const select = document.getElementById('booking-time');
  const dateVal = document.getElementById('booking-date').value;
  const { totalDuration } = calculateTotals();
  const slots = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '17:00'];

  const busyIntervals = orders
    .filter(o => o.date === dateVal && o.status !== 'Finalizado')
    .map(o => {
      const [h, m] = o.time.split(':').map(Number);
      const start = h * 60 + m;
      return { start, end: start + (o.totalDuration || 60) };
    });

  select.innerHTML = slots.map(slot => {
    const [h, m] = slot.split(':').map(Number);
    const start = h * 60 + m;
    const end = start + (totalDuration || 60);
    const endH = String(Math.floor(end / 60)).padStart(2, '0');
    const endM = String(end % 60).padStart(2, '0');
    const conflict = busyIntervals.some(b => start < b.end && end > b.start);
    return `<option value="${slot}" ${conflict ? 'disabled' : ''}>${slot} (término estimado ${endH}:${endM})${conflict ? ' — Indisponível' : ''}</option>`;
  }).join('');
}

// Etapa 04: Pagamento
function syncPaymentMethodButtons() {
  document.querySelectorAll('#payment-method-buttons [data-payment-method]').forEach(btn => {
    const active = btn.getAttribute('data-payment-method') === bookingState.paymentMethod;
    btn.classList.toggle('is-selected', active);
  });
  const isPix = bookingState.paymentMethod === 'pix';
  document.getElementById('box-pay-pix').classList.toggle('hidden', !isPix);
  document.getElementById('box-pay-link').classList.toggle('hidden', isPix);
}

function renderPaymentPage() {
  const guard = document.getElementById('payment-empty-guard');
  const content = document.getElementById('payment-content');

  if (!bookingState.draft) {
    guard.classList.remove('hidden');
    content.classList.add('hidden');
    return;
  }

  guard.classList.add('hidden');
  content.classList.remove('hidden');
  syncPaymentMethodButtons();

  const d = bookingState.draft;
  document.getElementById('display-pix-key').textContent = config.pixKey;

  const uniqueTypes = [...new Set(d.vehicles.map(v => v.typeId))];
  const linksList = document.getElementById('payment-links-list');
  linksList.innerHTML = uniqueTypes.map(typeId => {
    const vehObj = vehicles.find(v => v.id === typeId);
    const url = (config.links && config.links[typeId]) || 'https://link.mercadopago.com.br/';
    return `
      <a href="${url}" target="_blank" rel="noopener noreferrer" class="btn-secondary w-full justify-between">
        <span>Abrir Link Bancário (${vehObj ? vehObj.name : typeId})</span>
        <span class="text-gold text-xs">Acessar ↗</span>
      </a>
    `;
  }).join('');

  document.getElementById('payment-summary-box').innerHTML = `
    <div class="text-xs space-y-1.5">
      <div><span class="text-slate-400">Cliente:</span> <strong class="text-white">${d.clientName}</strong></div>
      <div><span class="text-slate-400">WhatsApp:</span> <span class="text-slate-200">${d.clientWhatsapp}</span></div>
      <div><span class="text-slate-400">Veículos/Placas:</span> <span class="text-slate-200">${d.vehicles.map(v => `${v.typeName} (${v.plate})`).join(', ')}</span></div>
      <div><span class="text-slate-400">Data/Hora:</span> <span class="text-slate-200">${d.date} às ${d.time} (estimado)</span></div>
      <div><span class="text-slate-400">Senha da OS:</span> <strong class="text-gold">${d.osPassword}</strong></div>
    </div>
    <div class="pt-2.5 border-t border-white/10 flex justify-between text-sm">
      <span class="text-slate-300">Valor Total</span>
      <strong class="text-gold">${formatCurrency(d.totalPrice)}</strong>
    </div>
  `;
}

// Etapa 05: Confirmação
function renderConfirmationPage() {
  const locked = document.getElementById('confirmation-locked');
  const card = document.getElementById('confirmation-card');
  const order = orders.find(o => o.id === bookingState.lastConfirmedOrderId);

  if (!order) {
    locked.classList.remove('hidden');
    card.classList.add('hidden');
    return;
  }

  locked.classList.add('hidden');
  card.classList.remove('hidden');

  document.getElementById('conf-os-password').textContent = order.osPassword;
  document.getElementById('confirmation-details').innerHTML = `
    <div class="bg-base/70 rounded-lg p-3.5 border border-white/10 space-y-1.5">
      <div class="text-xs text-slate-400">Cliente &amp; Contato</div>
      <div class="font-semibold text-white">${order.clientName}</div>
      <div class="text-xs text-slate-300">WhatsApp: ${order.clientWhatsapp}</div>
      ${order.clientEmail ? `<div class="text-xs text-slate-300">E-mail: ${order.clientEmail}</div>` : ''}
    </div>
    <div class="bg-base/70 rounded-lg p-3.5 border border-white/10 space-y-1.5">
      <div class="text-xs text-slate-400">Agendamento &amp; Status</div>
      <div class="font-semibold text-white">${order.date} às ${order.time} (${formatDuration(order.totalDuration)} estimados)</div>
      <div class="text-xs text-emerald-400 font-medium">Status: ${order.status}</div>
      <div class="text-xs text-slate-300">Pagamento: ${order.paymentMethod === 'pix' ? 'Pix' : 'Cartão via Link'}</div>
    </div>
    <div class="md:col-span-2 bg-base/70 rounded-lg p-3.5 border border-white/10 space-y-1.5">
      <div class="text-xs text-slate-400">Veículos &amp; Serviços</div>
      <div class="text-xs text-slate-200"><strong>Veículos:</strong> ${order.vehicles.map(v => `${v.typeName} — Placa ${v.plate}`).join(' | ')}</div>
      <div class="text-xs text-slate-200"><strong>Serviços:</strong> ${order.services.map(s => s.name).join(', ')}</div>
      <div class="text-xs text-gold font-semibold pt-1">Total: ${formatCurrency(order.totalPrice)}</div>
    </div>
  `;
}

// Área Restrita
function renderAdminView() {
  const loginBox = document.getElementById('admin-login-box');
  const dash = document.getElementById('admin-dashboard');

  if (!currentSession) {
    loginBox.classList.remove('hidden');
    dash.classList.add('hidden');
    return;
  }

  loginBox.classList.add('hidden');
  dash.classList.remove('hidden');
  refreshCloudBadges();

  document.getElementById('admin-current-operator').textContent = currentSession.name;
  document.getElementById('admin-current-role').textContent = currentSession.role;
  switchAdminTab(activeAdminTab, true);
}

function logAudit(topicKey) {
  if (!currentSession) return;
  auditLogs.unshift({
    id: Date.now(),
    operator: currentSession.name,
    username: currentSession.username,
    topic: TAB_LABELS[topicKey] || topicKey,
    timestamp: new Date().toLocaleString('pt-BR')
  });
  if (auditLogs.length > 60) auditLogs.pop();
  saveData(STORAGE_KEYS.AUDIT, auditLogs);
  syncToCloudIfEnabled();
}

function switchAdminTab(tabKey, skipPassword = false) {
  if (!currentSession) return;

  if (!skipPassword) {
    pendingAdminTab = tabKey;
    document.getElementById('topic-auth-target-name').textContent = TAB_LABELS[tabKey] || tabKey;
    document.getElementById('topic-auth-password').value = '';
    document.getElementById('topic-auth-error').classList.add('hidden');
    document.getElementById('topic-auth-modal').classList.remove('hidden');
    document.getElementById('topic-auth-password').focus();
    return;
  }

  activeAdminTab = tabKey;
  document.getElementById('admin-active-tab-label').textContent = TAB_LABELS[tabKey] || tabKey;
  document.querySelectorAll('.admin-subview').forEach(el => el.classList.add('hidden'));
  const sub = document.getElementById(`admin-tab-${tabKey}`);
  if (sub) sub.classList.remove('hidden');

  if (tabKey === 'ordens') renderAdminOrders();
  if (tabKey === 'pagamentos') renderAdminPayments();
  if (tabKey === 'links') renderAdminLinks();
  if (tabKey === 'precos') renderAdminPrices();
  if (tabKey === 'equipe') renderAdminStaff();
  if (tabKey === 'nuvem') renderAdminCloud();
  if (tabKey === 'auditoria') renderAdminAudit();
}

function renderAdminOrders() {
  const q = (document.getElementById('admin-search-os').value || '').toLowerCase().trim();
  const statusFilter = document.getElementById('admin-filter-status').value;
  const list = document.getElementById('admin-orders-list');

  const filtered = orders.filter(o => {
    const matchStatus = statusFilter === 'todos' || o.status === statusFilter;
    const plates = o.vehicles.map(v => v.plate.toLowerCase()).join(' ');
    const matchText = !q || plates.includes(q) || o.osPassword.toLowerCase().includes(q) || o.clientName.toLowerCase().includes(q);
    return matchStatus && matchText;
  });

  if (!filtered.length) {
    list.innerHTML = `<div class="panel rounded-xl p-5 text-xs text-slate-400">Nenhuma ordem de serviço encontrada.</div>`;
    return;
  }

  list.innerHTML = filtered.map(o => `
    <div class="panel rounded-xl p-4 space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span class="text-xs font-bold text-gold">${o.osPassword}</span>
          <span class="text-sm font-semibold text-white ml-2">${o.clientName}</span>
          <span class="text-xs text-slate-400 ml-2">(${o.clientWhatsapp})</span>
        </div>
        <div class="flex items-center gap-2">
          <select data-order-status="${o.id}" class="input-field text-xs py-1 px-2.5 w-auto">
            <option value="Pendente de Pagamento" ${o.status === 'Pendente de Pagamento' ? 'selected' : ''}>Pendente de Pagamento</option>
            <option value="Liberada / Aguardando" ${o.status === 'Liberada / Aguardando' ? 'selected' : ''}>Liberada / Aguardando</option>
            <option value="Em Execução" ${o.status === 'Em Execução' ? 'selected' : ''}>Em Execução</option>
            <option value="Finalizado" ${o.status === 'Finalizado' ? 'selected' : ''}>Finalizado</option>
          </select>
          <button type="button" data-notify-wa="${o.id}" class="btn-secondary text-xs py-1 px-2.5">WhatsApp</button>
        </div>
      </div>
      <div class="text-xs text-slate-300 grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-white/10">
        <div><strong>Veículos:</strong> ${o.vehicles.map(v => `${v.typeName} (${v.plate})`).join(', ')}</div>
        <div><strong>Agendamento:</strong> ${o.date} às ${o.time} (${formatDuration(o.totalDuration)})</div>
        <div class="sm:col-span-2"><strong>O que fazer:</strong> ${o.services.map(s => s.name).join(' + ')}</div>
        ${o.notes ? `<div class="sm:col-span-2 text-amber-200"><strong>Obs.:</strong> ${o.notes}</div>` : ''}
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-order-status]').forEach(sel => {
    sel.addEventListener('change', () => {
      const id = sel.getAttribute('data-order-status');
      const ord = orders.find(x => x.id === id);
      if (!ord) return;
      ord.status = sel.value;
      saveData(STORAGE_KEYS.ORDERS, orders);
      syncToCloudIfEnabled();
      showToast(`Status da OS ${ord.osPassword} atualizado para "${ord.status}".`);
      const msg = `Olá, ${ord.clientName}! Atualização da sua OS *${ord.osPassword}* (${ord.vehicles.map(v => v.plate).join(', ')}): status alterado para *${ord.status}*.`;
      openWhatsApp(ord.clientWhatsapp, msg);
    });
  });

  list.querySelectorAll('[data-notify-wa]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-notify-wa');
      const ord = orders.find(x => x.id === id);
      if (!ord) return;
      const msg = `Olá, ${ord.clientName}! Sobre a sua OS *${ord.osPassword}* (${ord.vehicles.map(v => v.plate).join(', ')}), status atual: *${ord.status}*.`;
      openWhatsApp(ord.clientWhatsapp, msg);
    });
  });
}

function renderAdminPayments() {
  const list = document.getElementById('admin-payments-list');
  if (!orders.length) {
    list.innerHTML = `<div class="panel rounded-xl p-5 text-xs text-slate-400">Nenhum comprovante ou pedido registrado.</div>`;
    return;
  }

  list.innerHTML = orders.map(o => `
    <div class="panel rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div class="space-y-1 text-xs">
        <div><strong class="text-gold">${o.osPassword}</strong> — <strong class="text-white">${o.clientName}</strong> (${formatCurrency(o.totalPrice)})</div>
        <div class="text-slate-400">Método: ${o.paymentMethod === 'pix' ? 'Pix' : 'Link Bancário'} | Ref.: ${o.receiptCode || 'Comprovante enviado'} ${o.receiptFileName ? `(${o.receiptFileName})` : ''}</div>
        <div class="text-slate-300">Situação: <strong>${o.paymentConfirmed ? 'Pagamento Confirmado' : 'Aguardando Validação'}</strong></div>
      </div>
      <div class="flex items-center gap-2">
        ${!o.paymentConfirmed ? `<button type="button" data-approve-pay="${o.id}" class="btn-primary text-xs">Confirmar e Liberar OS</button>` : `<span class="text-xs text-emerald-400 font-semibold">Liberada</span>`}
      </div>
    </div>
  `).join('');

  list.querySelectorAll('[data-approve-pay]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-approve-pay');
      const ord = orders.find(x => x.id === id);
      if (!ord) return;
      ord.paymentConfirmed = true;
      ord.status = 'Liberada / Aguardando';
      saveData(STORAGE_KEYS.ORDERS, orders);
      syncToCloudIfEnabled();
      renderAdminPayments();
      showToast(`Pagamento da OS ${ord.osPassword} confirmado.`);
    });
  });
}

function renderAdminLinks() {
  document.getElementById('cfg-company-wa').value = config.companyWhatsapp || '';
  document.getElementById('cfg-pix-key').value = config.pixKey || '';
  document.getElementById('cfg-link-carro').value = config.links?.carro || '';
  document.getElementById('cfg-link-moto').value = config.links?.moto || '';
  document.getElementById('cfg-link-suv').value = config.links?.suv || '';
  document.getElementById('cfg-link-camionete').value = config.links?.camionete || '';
  document.getElementById('cfg-link-caminhao').value = config.links?.caminhao || '';
}

function renderAdminPrices() {
  const sBox = document.getElementById('admin-services-editor');
  sBox.innerHTML = services.map(s => `
    <div class="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center bg-base/70 p-3 rounded-lg border border-white/10">
      <div class="sm:col-span-2 text-xs font-medium text-white">${s.name}</div>
      <div>
        <label class="text-[11px] text-slate-400 block">Valor (R$)</label>
        <input type="number" step="1" data-edit-svc-price="${s.id}" value="${s.price}" class="input-field text-xs py-1">
      </div>
      <div>
        <label class="text-[11px] text-slate-400 block">Minutos</label>
        <input type="number" step="5" data-edit-svc-dur="${s.id}" value="${s.duration}" class="input-field text-xs py-1">
      </div>
    </div>
  `).join('') + `<div class="pt-2 flex justify-end"><button type="button" id="btn-save-prices" class="btn-primary">Salvar Tabela</button></div>`;

  const vBox = document.getElementById('admin-vehicles-editor');
  vBox.innerHTML = vehicles.map(v => `
    <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-center bg-base/70 p-3 rounded-lg border border-white/10">
      <div class="text-xs font-medium text-white">${v.name}</div>
      <div>
        <label class="text-[11px] text-slate-400 block">Fator de Preço</label>
        <input type="number" step="0.05" data-edit-veh-pf="${v.id}" value="${v.priceFactor}" class="input-field text-xs py-1">
      </div>
      <div>
        <label class="text-[11px] text-slate-400 block">Fator de Tempo</label>
        <input type="number" step="0.05" data-edit-veh-tf="${v.id}" value="${v.timeFactor}" class="input-field text-xs py-1">
      </div>
    </div>
  `).join('');

  document.getElementById('btn-save-prices').addEventListener('click', () => {
    services.forEach(s => {
      const p = document.querySelector(`[data-edit-svc-price="${s.id}"]`);
      const d = document.querySelector(`[data-edit-svc-dur="${s.id}"]`);
      if (p) s.price = Number(p.value) || s.price;
      if (d) s.duration = Number(d.value) || s.duration;
    });
    vehicles.forEach(v => {
      const pf = document.querySelector(`[data-edit-veh-pf="${v.id}"]`);
      const tf = document.querySelector(`[data-edit-veh-tf="${v.id}"]`);
      if (pf) v.priceFactor = Number(pf.value) || v.priceFactor;
      if (tf) v.timeFactor = Number(tf.value) || v.timeFactor;
    });
    saveData(STORAGE_KEYS.SERVICES, services);
    saveData(STORAGE_KEYS.VEHICLES, vehicles);
    syncToCloudIfEnabled();
    showToast('Tabela de preços e tempos atualizada.');
  });
}

function renderAdminStaff() {
  const list = document.getElementById('admin-staff-list');
  list.innerHTML = staffList.map(st => `
    <div class="bg-base/70 border border-white/10 rounded-lg p-3 flex items-center justify-between text-xs">
      <div>
        <strong class="text-white">${st.name}</strong> <span class="text-slate-400">(@${st.username})</span>
        <div class="text-slate-400 mt-0.5">Acessos: ${st.permissions.map(p => TAB_LABELS[p] || p).join(', ')}</div>
      </div>
      ${st.username !== 'admin' ? `<button type="button" data-del-staff="${st.id}" class="text-rose-400 hover:underline">Remover</button>` : '<span class="text-gold">Principal</span>'}
    </div>
  `).join('');

  list.querySelectorAll('[data-del-staff]').forEach(btn => {
    btn.addEventListener('click', () => {
      const id = btn.getAttribute('data-del-staff');
      staffList = staffList.filter(x => x.id !== id);
      saveData(STORAGE_KEYS.STAFF, staffList);
      syncToCloudIfEnabled();
      renderAdminStaff();
      showToast('Operador removido.');
    });
  });
}

function renderAdminCloud() {
  document.getElementById('cloud-api-key').value = cloudConfig.apiKey || '';
  document.getElementById('cloud-auth-domain').value = cloudConfig.authDomain || '';
  document.getElementById('cloud-project-id').value = cloudConfig.projectId || '';
  document.getElementById('cloud-app-id').value = cloudConfig.appId || '';
  document.getElementById('cloud-workspace-id').value = cloudConfig.workspaceId || 'autoprime_unidade_01';
  refreshCloudBadges();
}

function renderAdminAudit() {
  const box = document.getElementById('admin-audit-list');
  if (!auditLogs.length) {
    box.innerHTML = `<p class="text-slate-400">Nenhum acesso registrado ainda.</p>`;
    return;
  }
  box.innerHTML = auditLogs.map(a => `
    <div class="bg-base/70 border border-white/10 rounded-lg px-3 py-2 flex items-center justify-between gap-2">
      <span><strong class="text-white">${a.operator}</strong> (@${a.username}) acessou <strong class="text-gold">${a.topic}</strong></span>
      <span class="text-slate-400 shrink-0">${a.timestamp}</span>
    </div>
  `).join('');
}

document.addEventListener('DOMContentLoaded', () => {
  const menuBtn = document.getElementById('client-menu-btn');
  const menuDrop = document.getElementById('client-menu-dropdown');
  menuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    menuDrop.classList.toggle('hidden');
  });

  const adminMenuBtn = document.getElementById('admin-menu-btn');
  const adminMenuDrop = document.getElementById('admin-menu-dropdown');
  adminMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    adminMenuDrop.classList.toggle('hidden');
  });

  document.addEventListener('click', () => {
    menuDrop.classList.add('hidden');
    adminMenuDrop.classList.add('hidden');
  });

  document.querySelectorAll('[data-route]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      navigateTo(el.getAttribute('data-route'));
    });
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.altKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      navigateTo('admin');
    }
  });

  document.getElementById('btn-to-vehicles').addEventListener('click', () => {
    if (!bookingState.selectedServiceIds.length) {
      showToast('Selecione pelo menos um serviço.');
      return;
    }
    navigateTo('veiculos');
  });

  document.getElementById('btn-to-booking').addEventListener('click', () => {
    if (!getSelectedVehiclesExpanded().length) {
      showToast('Selecione pelo menos um veículo.');
      return;
    }
    navigateTo('agendamento');
  });

  document.getElementById('booking-date').addEventListener('change', populateTimeSlots);

  document.getElementById('booking-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const { selectedSvcs, expandedVehicles, totalDuration, totalPrice } = calculateTotals();
    if (!selectedSvcs.length || !expandedVehicles.length) {
      showToast('Verifique os serviços e veículos selecionados.');
      return;
    }

    const plateInputs = [...document.querySelectorAll('[data-plate-index]')];
    const vehiclesWithPlates = plateInputs.map((inp, idx) => ({
      typeId: expandedVehicles[idx].id,
      typeName: expandedVehicles[idx].name,
      plate: inp.value.trim().toUpperCase()
    }));

    if (vehiclesWithPlates.some(v => !v.plate)) {
      showToast('Informe a placa de todos os veículos.');
      return;
    }

    bookingState.draft = {
      id: `OS-${Date.now()}`,
      osPassword: generateOsPassword(),
      clientName: document.getElementById('client-name').value.trim(),
      clientWhatsapp: document.getElementById('client-whatsapp').value.trim(),
      clientEmail: document.getElementById('client-email').value.trim(),
      notes: document.getElementById('client-notes').value.trim(),
      date: document.getElementById('booking-date').value,
      time: document.getElementById('booking-time').value,
      services: selectedSvcs,
      vehicles: vehiclesWithPlates,
      totalDuration,
      totalPrice
    };

    navigateTo('pagamento');
  });

  // Botões de forma de pagamento
  document.querySelectorAll('#payment-method-buttons [data-payment-method]').forEach(btn => {
    btn.addEventListener('click', () => {
      bookingState.paymentMethod = btn.getAttribute('data-payment-method');
      syncPaymentMethodButtons();
    });
  });

  document.getElementById('btn-copy-pix').addEventListener('click', () => {
    navigator.clipboard?.writeText(config.pixKey);
    showToast('Chave Pix copiada.');
  });

  function finalizeOrderFromPayment(sentViaWhatsapp = false) {
    if (!bookingState.draft) return;
    const method = bookingState.paymentMethod || 'pix';
    const receiptCode = document.getElementById('receipt-code').value.trim();
    const fileInput = document.getElementById('receipt-file');
    const receiptFileName = fileInput.files?.[0]?.name || '';

    const newOrder = {
      ...bookingState.draft,
      paymentMethod: method,
      receiptCode: receiptCode || (sentViaWhatsapp ? 'Enviado via WhatsApp' : 'Comprovante registrado'),
      receiptFileName,
      paymentConfirmed: true,
      status: 'Liberada / Aguardando',
      createdAt: new Date().toISOString()
    };

    orders.unshift(newOrder);
    saveData(STORAGE_KEYS.ORDERS, orders);
    syncToCloudIfEnabled();
    bookingState.lastConfirmedOrderId = newOrder.id;
    bookingState.draft = null;

    const msg = `Olá, AutoPrime! Segue OS *${newOrder.osPassword}*.
Cliente: ${newOrder.clientName}
Veículos: ${newOrder.vehicles.map(v => `${v.typeName} (${v.plate})`).join(', ')}
Serviços: ${newOrder.services.map(s => s.name).join(', ')}
Data/Hora: ${newOrder.date} às ${newOrder.time}
Valor: ${formatCurrency(newOrder.totalPrice)}`;
    openWhatsApp(config.companyWhatsapp, msg);

    navigateTo('confirmacao');
  }

  document.getElementById('btn-confirm-payment').addEventListener('click', () => finalizeOrderFromPayment(false));
  document.getElementById('btn-send-receipt-wa').addEventListener('click', () => finalizeOrderFromPayment(true));

  document.getElementById('btn-conf-whatsapp').addEventListener('click', () => {
    const order = orders.find(o => o.id === bookingState.lastConfirmedOrderId);
    if (!order) return;
    const msg = `Olá, AutoPrime! Confirmação do agendamento:
OS: *${order.osPassword}*
Cliente: ${order.clientName}
Veículos: ${order.vehicles.map(v => `${v.typeName} (${v.plate})`).join(', ')}
Data: ${order.date} às ${order.time}`;
    openWhatsApp(config.companyWhatsapp, msg);
  });

  document.getElementById('btn-new-booking').addEventListener('click', () => {
    bookingState.selectedServiceIds = [];
    bookingState.vehicleCounts = { carro: 0, moto: 0, suv: 0, camionete: 0, caminhao: 0 };
    bookingState.draft = null;
    navigateTo('servicos');
  });

  // Modal Consulta OS
  document.getElementById('open-lookup-modal').addEventListener('click', () => {
    menuDrop.classList.add('hidden');
    document.getElementById('lookup-result').classList.add('hidden');
    document.getElementById('lookup-modal').classList.remove('hidden');
  });
  document.getElementById('close-lookup-modal').addEventListener('click', () => {
    document.getElementById('lookup-modal').classList.add('hidden');
  });
  document.getElementById('lookup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const plate = document.getElementById('lookup-plate').value.trim().toUpperCase();
    const pass = document.getElementById('lookup-password').value.trim().toUpperCase();
    const resBox = document.getElementById('lookup-result');
    const found = orders.find(o => o.osPassword === pass && o.vehicles.some(v => v.plate === plate));

    resBox.classList.remove('hidden');
    if (!found) {
      resBox.innerHTML = `<p class="text-rose-400">Nenhuma OS encontrada com essa placa e senha.</p>`;
      return;
    }
    resBox.innerHTML = `
      <div class="text-white font-semibold">${found.osPassword} — ${found.clientName}</div>
      <div class="text-slate-300">Status: <strong class="text-gold">${found.status}</strong></div>
      <div class="text-slate-300">Data/Hora: ${found.date} às ${found.time} (estimado)</div>
      <div class="text-slate-300">Serviços: ${found.services.map(s => s.name).join(', ')}</div>
    `;
  });

  // Login Área Restrita
  document.getElementById('admin-login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const u = document.getElementById('admin-user-input').value.trim();
    const p = document.getElementById('admin-pass-input').value;
    const staff = staffList.find(s => s.username === u && s.password === p);

    if (!staff) {
      document.getElementById('admin-login-error').classList.remove('hidden');
      return;
    }
    document.getElementById('admin-login-error').classList.add('hidden');
    currentSession = { id: staff.id, name: staff.name, username: staff.username, role: staff.role };
    saveData(STORAGE_KEYS.SESSION, currentSession);
    activeAdminTab = staff.permissions[0] || 'ordens';
    logAudit(activeAdminTab);
    renderAdminView();
  });

  document.getElementById('btn-admin-logout').addEventListener('click', () => {
    currentSession = null;
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    renderAdminView();
  });

  // Troca de tópico no menu restrito com senha obrigatória
  document.querySelectorAll('.admin-tab-option').forEach(btn => {
    btn.addEventListener('click', () => {
      adminMenuDrop.classList.add('hidden');
      const tab = btn.getAttribute('data-admin-tab');
      switchAdminTab(tab, false);
    });
  });

  document.getElementById('topic-auth-cancel').addEventListener('click', () => {
    pendingAdminTab = null;
    document.getElementById('topic-auth-modal').classList.add('hidden');
  });

  document.getElementById('topic-auth-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const typed = document.getElementById('topic-auth-password').value;
    const staff = staffList.find(s => s.id === currentSession?.id);
    const allowed = staff && staff.password === typed && (staff.permissions.includes(pendingAdminTab) || pendingAdminTab === 'senha');

    if (!allowed) {
      document.getElementById('topic-auth-error').classList.remove('hidden');
      return;
    }

    document.getElementById('topic-auth-modal').classList.add('hidden');
    logAudit(pendingAdminTab);
    switchAdminTab(pendingAdminTab, true);
    pendingAdminTab = null;
  });

  document.getElementById('admin-search-os').addEventListener('input', renderAdminOrders);
  document.getElementById('admin-filter-status').addEventListener('change', renderAdminOrders);

  document.getElementById('admin-links-form').addEventListener('submit', (e) => {
    e.preventDefault();
    config = {
      companyWhatsapp: document.getElementById('cfg-company-wa').value.trim(),
      pixKey: document.getElementById('cfg-pix-key').value.trim(),
      links: {
        carro: document.getElementById('cfg-link-carro').value.trim(),
        moto: document.getElementById('cfg-link-moto').value.trim(),
        suv: document.getElementById('cfg-link-suv').value.trim(),
        camionete: document.getElementById('cfg-link-camionete').value.trim(),
        caminhao: document.getElementById('cfg-link-caminhao').value.trim()
      }
    };
    saveData(STORAGE_KEYS.CONFIG, config);
    syncToCloudIfEnabled();
    showToast('Configurações salvas com sucesso.');
  });

  // Botões de permissão no cadastro de operador
  document.querySelectorAll('#staff-permission-buttons .perm-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.classList.toggle('is-selected');
    });
  });

  document.getElementById('admin-new-staff-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('staff-name').value.trim();
    const username = document.getElementById('staff-username').value.trim();
    const password = document.getElementById('staff-password').value;
    const perms = [...document.querySelectorAll('#staff-permission-buttons .perm-btn.is-selected')].map(b => b.getAttribute('data-perm-value'));
    perms.push('senha');

    if (staffList.some(s => s.username === username)) {
      showToast('Este usuário já existe.');
      return;
    }

    staffList.push({
      id: `op-${Date.now()}`,
      name,
      username,
      password,
      role: 'Operador Autorizado',
      permissions: perms
    });
    saveData(STORAGE_KEYS.STAFF, staffList);
    syncToCloudIfEnabled();
    e.target.reset();
    document.querySelectorAll('#staff-permission-buttons .perm-btn').forEach((b, idx) => {
      b.classList.toggle('is-selected', idx === 0);
    });
    renderAdminStaff();
    showToast('Operador cadastrado.');
  });

  // Sincronização em nuvem
  document.getElementById('cloud-config-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const nextCfg = {
      enabled: true,
      apiKey: document.getElementById('cloud-api-key').value.trim(),
      authDomain: document.getElementById('cloud-auth-domain').value.trim(),
      projectId: document.getElementById('cloud-project-id').value.trim(),
      appId: document.getElementById('cloud-app-id').value.trim(),
      workspaceId: (document.getElementById('cloud-workspace-id').value.trim() || 'autoprime_unidade_01')
    };

    if (!nextCfg.apiKey || !nextCfg.projectId || !nextCfg.appId) {
      showToast('Preencha API Key, Project ID e App ID.');
      return;
    }

    cloudConfig = nextCfg;
    saveData(STORAGE_KEYS.CLOUD, cloudConfig);
    try {
      await connectCloudSync(cloudConfig, applyRemoteSnapshot);
      refreshCloudBadges();
      showToast('Sincronização em nuvem ativada.');
    } catch (err) {
      showToast('Não foi possível conectar à nuvem. Verifique as credenciais.');
    }
  });

  document.getElementById('btn-cloud-push').addEventListener('click', async () => {
    if (!cloudConfig.enabled) {
      showToast('Salve e conecte a nuvem primeiro.');
      return;
    }
    try {
      await pushLocalStateToCloud(cloudConfig, { services, vehicles, orders, config, staffList, auditLogs });
      showToast('Dados locais enviados para a nuvem.');
    } catch {
      showToast('Erro ao enviar dados para a nuvem.');
    }
  });

  document.getElementById('btn-cloud-pull').addEventListener('click', async () => {
    if (!cloudConfig.enabled) {
      showToast('Salve e conecte a nuvem primeiro.');
      return;
    }
    try {
      const snap = await pullCloudStateOnce(cloudConfig);
      if (snap) {
        applyRemoteSnapshot(snap);
        showToast('Dados atualizados a partir da nuvem.');
      } else {
        showToast('Nenhum registro encontrado na nuvem ainda.');
      }
    } catch {
      showToast('Erro ao buscar dados da nuvem.');
    }
  });

  document.getElementById('btn-cloud-disconnect').addEventListener('click', () => {
    disconnectCloudSync();
    cloudConfig.enabled = false;
    saveData(STORAGE_KEYS.CLOUD, cloudConfig);
    refreshCloudBadges();
    showToast('Nuvem desconectada. Usando armazenamento local.');
  });

  // Trocar senha
  document.getElementById('admin-change-pass-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const curr = document.getElementById('cp-current').value;
    const next = document.getElementById('cp-new').value;
    const conf = document.getElementById('cp-confirm').value;
    const staff = staffList.find(s => s.id === currentSession?.id);

    if (!staff || staff.password !== curr) {
      showToast('Senha atual incorreta.');
      return;
    }
    if (next !== conf) {
      showToast('A nova senha e a confirmação não coincidem.');
      return;
    }
    staff.password = next;
    saveData(STORAGE_KEYS.STAFF, staffList);
    syncToCloudIfEnabled();
    e.target.reset();
    showToast('Senha atualizada com sucesso.');
  });

  if (cloudConfig.enabled && cloudConfig.apiKey && cloudConfig.projectId && cloudConfig.appId) {
    connectCloudSync(cloudConfig, applyRemoteSnapshot).then(refreshCloudBadges).catch(() => {});
  }

  const initialHash = window.location.hash.replace('#', '');
  navigateTo(initialHash || 'servicos');
});
