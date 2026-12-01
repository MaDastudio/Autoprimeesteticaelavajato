export const STORAGE_KEYS = {
  SERVICES: 'autoprime_services_v4',
  VEHICLES: 'autoprime_vehicles_v4',
  ORDERS: 'autoprime_orders_v4',
  CONFIG: 'autoprime_config_v4',
  STAFF: 'autoprime_staff_v4',
  AUDIT: 'autoprime_audit_v4',
  SESSION: 'autoprime_session_v4',
  CLOUD: 'autoprime_cloud_v4'
};

export const DEFAULT_SERVICES = [
  { id: 'lav-simples', name: 'Lavagem Técnica Externa', desc: 'Pré-lavagem com snow foam, limpeza de rodas, caixas de roda e secagem com microfibra.', price: 70, duration: 45 },
  { id: 'lav-completa', name: 'Lavagem Detalhada Completa', desc: 'Lavagem externa técnica + aspiração interna completa, limpeza de painel e condicionamento de pneus.', price: 120, duration: 90 },
  { id: 'higienizacao', name: 'Higienização Interna Profunda', desc: 'Extração de sujeira em bancos, teto, carpetes, dutos de ar e eliminação de odores.', price: 260, duration: 180 },
  { id: 'polimento', name: 'Polimento Comercial & Proteção', desc: 'Remoção de micro-riscos superficiais, brilho intenso e aplicação de selante sintético.', price: 420, duration: 240 },
  { id: 'vitrificacao', name: 'Vitrificação Cerâmica de Pintura', desc: 'Proteção cerâmica de alta durabilidade contra raios UV, seiva e agentes químicos.', price: 850, duration: 360 }
];

export const DEFAULT_VEHICLES = [
  { id: 'carro', name: 'Carro', desc: 'Hatch, sedã ou cupê compacto/médio', priceFactor: 1.0, timeFactor: 1.0 },
  { id: 'moto', name: 'Moto', desc: 'Street, trail, custom ou esportiva', priceFactor: 0.65, timeFactor: 0.65 },
  { id: 'suv', name: 'SUV', desc: 'Utilitário esportivo compacto ou grande', priceFactor: 1.25, timeFactor: 1.2 },
  { id: 'camionete', name: 'Camionete', desc: 'Picape média ou grande com caçamba', priceFactor: 1.4, timeFactor: 1.35 },
  { id: 'caminhao', name: 'Caminhão', desc: 'VUC, toco, truck ou cavalo mecânico', priceFactor: 2.2, timeFactor: 2.0 }
];

export const DEFAULT_CONFIG = {
  companyWhatsapp: '5521999999999',
  pixKey: 'financeiro@autoprime.com.br',
  links: {
    carro: 'https://link.mercadopago.com.br/',
    moto: 'https://link.mercadopago.com.br/',
    suv: 'https://link.mercadopago.com.br/',
    camionete: 'https://link.mercadopago.com.br/',
    caminhao: 'https://link.mercadopago.com.br/'
  }
};

export const DEFAULT_STAFF = [
  {
    id: 'op-master',
    name: 'Coordenação Geral',
    username: 'admin',
    password: 'admin123',
    role: 'Acesso Total',
    permissions: ['ordens', 'pagamentos', 'links', 'precos', 'equipe', 'nuvem', 'auditoria', 'senha']
  }
];

export const TAB_LABELS = {
  ordens: 'Ordens & Serviços',
  pagamentos: 'Confirmação de Pagamentos',
  links: 'Links de Pagamento & WhatsApp',
  precos: 'Tabela de Preços & Tempos',
  equipe: 'Equipe & Cartão de Acesso',
  nuvem: 'Sincronização Nuvem',
  auditoria: 'Registro de Acessos',
  senha: 'Trocar Senha'
};

export function loadData(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

export function saveData(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignora falhas de quota em ambientes restritos
  }
}

export function formatCurrency(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatDuration(mins) {
  const m = Math.round(mins);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}min` : `${h}h`;
}

export function generateOsPassword() {
  const num = Math.floor(1000 + Math.random() * 9000);
  return `AP${num}`;
}

export function openWhatsApp(phone, text) {
  const clean = String(phone || '').replace(/\D/g, '');
  const number = clean.startsWith('55') ? clean : `55${clean}`;
  window.open(`https://wa.me/${number}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
}
