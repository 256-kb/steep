/* src/shop.js — Banque de points persistante, boutique de vrais skins 3D (skis & personnages) et améliorations */
const AlpineShop = (() => {
  const STORAGE_KEY = 'poudreuse.save.v1';

  const SKI_SKINS = [
    { id: 'alpin',   name: 'Alpin',          tag: 'Freeride classique',      price: 0,     shape: 'classic', color: [0.88, 0.34, 0.20], accent: [0.16, 0.19, 0.24], spec: 0.65, hex: '#e05733' },
    { id: 'powder',  name: 'Fat Powder',     tag: 'Twin-tip larges',         price: 2500,  shape: 'fat',     color: [0.20, 0.66, 0.94], accent: [0.94, 0.97, 1.00], spec: 0.76, hex: '#33a8f0' },
    { id: 'carbone', name: 'Carbone Race',   tag: 'Lames profilées',         price: 6500,  shape: 'race',    color: [0.12, 0.14, 0.18], accent: [0.90, 0.26, 0.20], spec: 0.92, hex: '#1f242e' },
    { id: 'bois',    name: 'Bois Artisanal', tag: 'Noyer & embouts laiton',  price: 14000, shape: 'classic', color: [0.54, 0.33, 0.17], accent: [0.88, 0.72, 0.34], spec: 0.62, hex: '#8a542b' },
    { id: 'or',      name: 'Or Ailé',        tag: 'Ailerons dorés',          price: 30000, shape: 'winged',  color: [0.94, 0.76, 0.24], accent: [0.14, 0.16, 0.22], spec: 0.98, hex: '#f0c23d' },
    { id: 'aurore',  name: 'Aurore Plasma',  tag: 'Double pointe & rails',   price: 60000, shape: 'plasma',  color: [0.74, 0.24, 0.92], accent: [0.22, 0.94, 0.96], spec: 1.00, hex: '#bd3deb' }
  ];

  const CHAR_SKINS = [
    { id: 'terracotta', name: 'Alpiniste',       tag: 'Tenue classique',      price: 0,     model: 'classic',   jacket: [0.84, 0.34, 0.22], pants: [0.14, 0.17, 0.22], helmet: [0.92, 0.94, 0.97], goggles: [0.16, 0.24, 0.32], hex: '#d65738' },
    { id: 'sherpa',     name: 'Explorateur',     tag: 'Bonnet & sac bivouac', price: 3500,  model: 'sherpa',    jacket: [0.18, 0.44, 0.32], pants: [0.26, 0.22, 0.18], helmet: [0.86, 0.32, 0.20], goggles: [0.20, 0.24, 0.28], hex: '#2e7052' },
    { id: 'pilote',     name: 'Pilote',          tag: 'Visière & ailerons',   price: 9500,  model: 'pilote',    jacket: [0.16, 0.20, 0.27], pants: [0.11, 0.13, 0.17], helmet: [0.14, 0.16, 0.20], goggles: [0.95, 0.50, 0.14], hex: '#293345' },
    { id: 'samourai',   name: 'Ronin',           tag: 'Kabuto & 2 katanas',   price: 22000, model: 'samourai',  jacket: [0.62, 0.13, 0.17], pants: [0.11, 0.12, 0.15], helmet: [0.12, 0.13, 0.16], goggles: [0.92, 0.74, 0.22], hex: '#9e212b' },
    { id: 'astronaute', name: 'Cosmonaute',      tag: 'Scaphandre & jetpack', price: 45000, model: 'astronaut', jacket: [0.93, 0.95, 0.98], pants: [0.86, 0.89, 0.94], helmet: [0.95, 0.97, 1.00], goggles: [0.96, 0.74, 0.20], hex: '#edf2fa' },
    { id: 'roi',        name: 'Roi des Sommets', tag: 'Couronne & cape',      price: 90000, model: 'king',      jacket: [0.15, 0.18, 0.32], pants: [0.11, 0.12, 0.18], helmet: [0.16, 0.19, 0.30], goggles: [0.96, 0.80, 0.28], hex: '#262e52' }
  ];

  const BOARD_SKINS = [
    { id: 'sb_freeride', name: 'Freeride',        tag: 'Twin-tip polyvalente',    price: 0,     shape: 'twin',    color: [0.16, 0.21, 0.28], accent: [0.90, 0.36, 0.20], spec: 0.68, hex: '#e65c33' },
    { id: 'sb_powder',   name: 'Swallowtail',     tag: 'Queue fendue poudreuse',  price: 2500,  shape: 'swallow', color: [0.18, 0.62, 0.92], accent: [0.95, 0.98, 1.00], spec: 0.78, hex: '#2e9eeb' },
    { id: 'sb_carve',    name: 'Carbone Carve',   tag: 'Planche alpine effilée',  price: 6500,  shape: 'carve',   color: [0.11, 0.13, 0.17], accent: [0.92, 0.24, 0.20], spec: 0.94, hex: '#1c212b' },
    { id: 'sb_bois',     name: 'Splitboard Bois', tag: 'Noyer & fixations laiton', price: 14000, shape: 'twin',    color: [0.56, 0.35, 0.18], accent: [0.90, 0.74, 0.34], spec: 0.64, hex: '#8f592e' },
    { id: 'sb_or',       name: 'Or Ailé',         tag: 'Ailerons & coques or',    price: 30000, shape: 'winged',  color: [0.95, 0.77, 0.24], accent: [0.14, 0.16, 0.22], spec: 0.98, hex: '#f2c43d' },
    { id: 'sb_plasma',   name: 'Néon Plasma',     tag: 'Double rail énergétique', price: 60000, shape: 'plasma',  color: [0.72, 0.22, 0.94], accent: [0.18, 0.95, 0.96], spec: 1.00, hex: '#b838f0' }
  ];

  // Migration douce si le joueur avait déjà acheté un ancien skin
  const SKI_ALIAS = { glacier: 'powder', sapin: 'bois' };
  const CHAR_ALIAS = { alpiniste: 'sherpa', fantome: 'astronaute', nocturne: 'pilote', soleil: 'samourai', prestige: 'roi' };

  const UPGRADES = [
    { id: 'speed', name: 'Vitesse',       desc: '+6% vitesse max & schuss',       costs: [1200, 3000, 7500, 16000, 35000] },
    { id: 'jump',  name: 'Saut',          desc: '+10% hauteur de saut',           costs: [1200, 3000, 7500, 16000, 35000] },
    { id: 'air',   name: 'Vol & Figures', desc: 'Plané plus long & rotations +',  costs: [1400, 3500, 8500, 18000, 38000] },
    { id: 'carve', name: 'Glisse',        desc: 'Meilleure accroche & poudreuse', costs: [1200, 2800, 7000, 15000, 32000] }
  ];

  const RANKS = [
    { min: 1,  name: 'Débutant' },
    { min: 3,  name: 'Flocon' },
    { min: 6,  name: 'Piste Bleue' },
    { min: 10, name: 'Piste Rouge' },
    { min: 15, name: 'Piste Noire' },
    { min: 21, name: 'Freerider' },
    { min: 30, name: 'Guide Alpin' },
    { min: 45, name: 'Légende' }
  ];

  const DEFAULT_SAVE = () => ({
    bank: 0,
    xp: 0,
    gear: 'ski',
    ski: 'alpin',
    board: 'sb_freeride',
    char: 'terracotta',
    ownedSkis: ['alpin'],
    ownedBoards: ['sb_freeride'],
    ownedChars: ['terracotta'],
    upg: { speed: 0, jump: 0, air: 0, carve: 0 }
  });

  function mapId(id, alias) { return alias[id] || id; }

  function xpForLevelStep(lvl) {
    const n = Math.max(0, (lvl | 0) - 1);
    return Math.round(450 + n * 280 + n * n * 45);
  }

  function load() {
    const base = DEFAULT_SAVE();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const d = JSON.parse(raw);
      if (typeof d.bank === 'number' && d.bank >= 0) base.bank = Math.floor(d.bank);
      if (d.gear === 'board' || d.gear === 'ski') base.gear = d.gear;
      if (Array.isArray(d.ownedSkis)) base.ownedSkis = [...new Set(['alpin', ...d.ownedSkis.map(x => mapId(x, SKI_ALIAS))])];
      if (Array.isArray(d.ownedBoards)) base.ownedBoards = [...new Set(['sb_freeride', ...d.ownedBoards])];
      if (Array.isArray(d.ownedChars)) base.ownedChars = [...new Set(['terracotta', ...d.ownedChars.map(x => mapId(x, CHAR_ALIAS))])];
      const sk = typeof d.ski === 'string' ? mapId(d.ski, SKI_ALIAS) : 'alpin';
      if (base.ownedSkis.includes(sk)) base.ski = sk;
      const bd = typeof d.board === 'string' ? d.board : 'sb_freeride';
      if (base.ownedBoards.includes(bd)) base.board = bd;
      const ch = typeof d.char === 'string' ? mapId(d.char, CHAR_ALIAS) : 'terracotta';
      if (base.ownedChars.includes(ch)) base.char = ch;
      if (d.upg && typeof d.upg === 'object') {
        for (const u of UPGRADES) {
          const v = Number(d.upg[u.id]);
          if (Number.isFinite(v)) base.upg[u.id] = Math.max(0, Math.min(u.costs.length, Math.floor(v)));
        }
      }
      if (typeof d.xp === 'number' && d.xp >= 0) {
        base.xp = Math.floor(d.xp);
      } else {
        let legacyXp = base.bank;
        for (const id of base.ownedSkis) legacyXp += getSkiSkin(id).price;
        for (const id of base.ownedBoards) legacyXp += getBoardSkin(id).price;
        for (const id of base.ownedChars) legacyXp += getCharSkin(id).price;
        for (const u of UPGRADES) {
          for (let i = 0; i < (base.upg[u.id] || 0); i++) legacyXp += u.costs[i] || 0;
        }
        base.xp = Math.floor(legacyXp);
      }
    } catch (_) {}
    return base;
  }

  let save = load();

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (_) {}
  }

  function getLevelInfo(totalXp = save.xp) {
    const cleanXp = Math.max(0, Math.floor(totalXp || 0));
    let rem = cleanXp;
    let level = 1;
    let step = xpForLevelStep(level);
    while (rem >= step && level < 999) {
      rem -= step;
      level++;
      step = xpForLevelStep(level);
    }
    let rank = RANKS[0].name;
    for (let i = 0; i < RANKS.length; i++) {
      if (level >= RANKS[i].min) rank = RANKS[i].name;
    }
    return {
      level,
      rank,
      xp: cleanXp,
      curXp: rem,
      nextXp: step,
      progress: step > 0 ? Math.min(1, rem / step) : 1
    };
  }

  function addPoints(pts) {
    const n = Math.max(0, Math.round(pts));
    if (!n) return save.bank;
    save.bank += n;
    persist();
    return save.bank;
  }

  function addXp(amount) {
    const n = Math.max(0, Math.round(amount));
    if (!n) {
      const info = getLevelInfo(save.xp);
      return { leveledUp: false, oldLevel: info.level, level: info.level, rank: info.rank, bonusPts: 0, info };
    }
    const before = getLevelInfo(save.xp);
    save.xp += n;
    const after = getLevelInfo(save.xp);
    let bonusPts = 0;
    if (after.level > before.level) {
      for (let l = before.level + 1; l <= after.level; l++) bonusPts += 200 * l;
      save.bank += bonusPts;
    }
    persist();
    return {
      leveledUp: after.level > before.level,
      oldLevel: before.level,
      level: after.level,
      rank: after.rank,
      bonusPts,
      info: after
    };
  }

  function getSkiSkin(id) { return SKI_SKINS.find(s => s.id === mapId(id, SKI_ALIAS)) || SKI_SKINS[0]; }
  function getBoardSkin(id) { return BOARD_SKINS.find(s => s.id === id) || BOARD_SKINS[0]; }
  function getCharSkin(id) { return CHAR_SKINS.find(s => s.id === mapId(id, CHAR_ALIAS)) || CHAR_SKINS[0]; }

  function getTotalLevel(upg = save.upg) {
    return (upg.speed || 0) + (upg.jump || 0) + (upg.air || 0) + (upg.carve || 0);
  }

  function setGear(g) {
    save.gear = g === 'board' ? 'board' : 'ski';
    persist();
    return save.gear;
  }

  function buyOrEquipSki(id) {
    const item = getSkiSkin(id);
    if (save.ownedSkis.includes(item.id)) {
      save.ski = item.id;
      save.gear = 'ski';
      persist();
      return { ok: true, bought: false };
    }
    if (save.bank < item.price) return { ok: false };
    save.bank -= item.price;
    save.ownedSkis.push(item.id);
    save.ski = item.id;
    save.gear = 'ski';
    persist();
    return { ok: true, bought: true };
  }

  function buyOrEquipBoard(id) {
    const item = getBoardSkin(id);
    if (save.ownedBoards.includes(item.id)) {
      save.board = item.id;
      save.gear = 'board';
      persist();
      return { ok: true, bought: false };
    }
    if (save.bank < item.price) return { ok: false };
    save.bank -= item.price;
    save.ownedBoards.push(item.id);
    save.board = item.id;
    save.gear = 'board';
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

  function getAppearance(charId = save.char, skiId = save.ski, level = getTotalLevel(), gear = save.gear, boardId = save.board) {
    return {
      char: getCharSkin(charId),
      ski: getSkiSkin(skiId),
      board: getBoardSkin(boardId),
      gear: gear === 'board' ? 'board' : 'ski',
      level: Math.max(0, Math.min(20, level | 0))
    };
  }

  return {
    SKI_SKINS, BOARD_SKINS, CHAR_SKINS, UPGRADES, RANKS,
    getSave: () => save,
    addPoints,
    addXp,
    getLevelInfo,
    getTotalLevel,
    setGear,
    buyOrEquipSki,
    buyOrEquipBoard,
    buyOrEquipChar,
    buyUpgrade,
    getStats,
    getAppearance
  };
})();
