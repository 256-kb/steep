/* src/shop.js — Banque de points persistante, boutique de skins (skis & tenue) et améliorations */
const AlpineShop = (() => {
  const STORAGE_KEY = 'poudreuse.save.v1';

  const SKI_SKINS = [
    { id: 'alpin',   name: 'Alpin',    price: 0,    color: [0.88, 0.34, 0.20], spec: 0.65, hex: '#e05733' },
    { id: 'glacier', name: 'Glacier',  price: 300,  color: [0.22, 0.68, 0.94], spec: 0.78, hex: '#38adf0' },
    { id: 'carbone', name: 'Carbone',  price: 700,  color: [0.13, 0.15, 0.19], spec: 0.88, hex: '#212630' },
    { id: 'sapin',   name: 'Sapin',    price: 1100, color: [0.16, 0.66, 0.42], spec: 0.72, hex: '#29a86b' },
    { id: 'or',      name: 'Or Alpin', price: 2000, color: [0.94, 0.76, 0.24], spec: 0.95, hex: '#f0c23d' },
    { id: 'aurore',  name: 'Aurore',   price: 3500, color: [0.76, 0.28, 0.88], spec: 0.95, hex: '#c247e0' }
  ];

  const CHAR_SKINS = [
    { id: 'terracotta', name: 'Terracotta', price: 0,    jacket: [0.84, 0.34, 0.22], pants: [0.14, 0.17, 0.22], helmet: [0.92, 0.94, 0.97], goggles: [0.16, 0.24, 0.32], hex: '#d65738' },
    { id: 'alpiniste',  name: 'Alpiniste',  price: 400,  jacket: [0.18, 0.42, 0.78], pants: [0.20, 0.23, 0.28], helmet: [0.94, 0.96, 0.99], goggles: [0.12, 0.28, 0.42], hex: '#2e6bc7' },
    { id: 'fantome',    name: 'Fantôme',    price: 800,  jacket: [0.92, 0.95, 0.98], pants: [0.76, 0.80, 0.86], helmet: [0.14, 0.16, 0.20], goggles: [0.22, 0.30, 0.42], hex: '#eaf2fa' },
    { id: 'nocturne',   name: 'Nocturne',   price: 1400, jacket: [0.14, 0.15, 0.19], pants: [0.10, 0.11, 0.14], helmet: [0.22, 0.24, 0.29], goggles: [0.88, 0.46, 0.16], hex: '#242630' },
    { id: 'soleil',     name: 'Soleil',     price: 2200, jacket: [0.94, 0.68, 0.14], pants: [0.13, 0.18, 0.27], helmet: [0.95, 0.96, 0.98], goggles: [0.18, 0.22, 0.28], hex: '#f0ad24' },
    { id: 'prestige',   name: 'Prestige',   price: 4000, jacket: [0.64, 0.14, 0.22], pants: [0.12, 0.13, 0.16], helmet: [0.93, 0.77, 0.28], goggles: [0.16, 0.16, 0.20], hex: '#a32438' }
  ];

  const UPGRADES = [
    { id: 'speed', name: 'Vitesse',       desc: '+6% vitesse max & schuss',       costs: [250, 550, 950, 1500, 2400] },
    { id: 'jump',  name: 'Saut',          desc: '+10% hauteur de saut',           costs: [250, 550, 950, 1500, 2400] },
    { id: 'air',   name: 'Vol & Figures', desc: 'Plané plus long & rotations +',  costs: [300, 600, 1050, 1650, 2600] },
    { id: 'carve', name: 'Glisse',        desc: 'Meilleure accroche & poudreuse', costs: [250, 500, 900, 1450, 2300] }
  ];

  const DEFAULT_SAVE = () => ({
    bank: 0,
    ski: 'alpin',
    char: 'terracotta',
    ownedSkis: ['alpin'],
    ownedChars: ['terracotta'],
    upg: { speed: 0, jump: 0, air: 0, carve: 0 }
  });

  function load() {
    const base = DEFAULT_SAVE();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const d = JSON.parse(raw);
      if (typeof d.bank === 'number' && d.bank >= 0) base.bank = Math.floor(d.bank);
      if (Array.isArray(d.ownedSkis)) base.ownedSkis = [...new Set(['alpin', ...d.ownedSkis])];
      if (Array.isArray(d.ownedChars)) base.ownedChars = [...new Set(['terracotta', ...d.ownedChars])];
      if (typeof d.ski === 'string' && base.ownedSkis.includes(d.ski)) base.ski = d.ski;
      if (typeof d.char === 'string' && base.ownedChars.includes(d.char)) base.char = d.char;
      if (d.upg && typeof d.upg === 'object') {
        for (const u of UPGRADES) {
          const v = Number(d.upg[u.id]);
          if (Number.isFinite(v)) base.upg[u.id] = Math.max(0, Math.min(u.costs.length, Math.floor(v)));
        }
      }
    } catch (_) {}
    return base;
  }

  let save = load();

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (_) {}
  }

  function addPoints(pts) {
    const n = Math.max(0, Math.round(pts));
    if (!n) return save.bank;
    save.bank += n;
    persist();
    return save.bank;
  }

  function getSkiSkin(id) { return SKI_SKINS.find(s => s.id === id) || SKI_SKINS[0]; }
  function getCharSkin(id) { return CHAR_SKINS.find(s => s.id === id) || CHAR_SKINS[0]; }

  function getTotalLevel(upg = save.upg) {
    return (upg.speed || 0) + (upg.jump || 0) + (upg.air || 0) + (upg.carve || 0);
  }

  function buyOrEquipSki(id) {
    const item = getSkiSkin(id);
    if (save.ownedSkis.includes(item.id)) {
      save.ski = item.id;
      persist();
      return { ok: true, bought: false };
    }
    if (save.bank < item.price) return { ok: false };
    save.bank -= item.price;
    save.ownedSkis.push(item.id);
    save.ski = item.id;
    persist();
    return { ok: true, bought: true };
  }

  function buyOrEquipChar(id) {
    const item = getCharSkin(id);
    if (save.ownedChars.includes(item.id)) {
      save.char = item.id;
      persist();
      return { ok: true, bought: false };
    }
    if (save.bank < item.price) return { ok: false };
    save.bank -= item.price;
    save.ownedChars.push(item.id);
    save.char = item.id;
    persist();
    return { ok: true, bought: true };
  }

  function buyUpgrade(id) {
    const u = UPGRADES.find(x => x.id === id);
    if (!u) return { ok: false };
    const lvl = save.upg[id] || 0;
    if (lvl >= u.costs.length) return { ok: false };
    const cost = u.costs[lvl];
    if (save.bank < cost) return { ok: false };
    save.bank -= cost;
    save.upg[id] = lvl + 1;
    persist();
    return { ok: true, lvl: lvl + 1 };
  }

  function getStats() {
    const u = save.upg;
    return {
      speedMult: 1 + u.speed * 0.06,
      tuckMult:  1 + u.speed * 0.08,
      jumpMult:  1 + u.jump  * 0.10,
      airGrav:   1 - u.air   * 0.05,
      airRot:    1 + u.air   * 0.10,
      carveMult: 1 + u.carve * 0.08,
      dragMult:  1 - u.carve * 0.06
    };
  }

  function getAppearance(charId = save.char, skiId = save.ski, level = getTotalLevel()) {
    return { char: getCharSkin(charId), ski: getSkiSkin(skiId), level: Math.max(0, Math.min(20, level | 0)) };
  }

  return {
    SKI_SKINS, CHAR_SKINS, UPGRADES,
    getSave: () => save,
    addPoints,
    getTotalLevel,
    buyOrEquipSki,
    buyOrEquipChar,
    buyUpgrade,
    getStats,
    getAppearance
  };
})();
