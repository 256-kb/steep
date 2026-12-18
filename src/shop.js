/* src/shop.js — Banque de points, 3 caisses façon Counter-Strike, 37 skins 3D par rareté, casier et améliorations */
const AlpineShop = (() => {
  const STORAGE_KEY = 'poudreuse.save.v1';

  const RARITIES = {
    common:    { id: 'common',    name: 'Commun',     color: '#8aa4bf', refund: 450,   order: 0 },
    rare:      { id: 'rare',      name: 'Rare',       color: '#3b82f6', refund: 1200,  order: 1 },
    epic:      { id: 'epic',      name: 'Épique',     color: '#a855f7', refund: 2800,  order: 2 },
    legendary: { id: 'legendary', name: 'Légendaire', color: '#f59e0b', refund: 6000,  order: 3 },
    mythic:    { id: 'mythic',    name: 'Mythique',   color: '#ef4444', refund: 14000, order: 4 },
    secret:    { id: 'secret',    name: 'Secret',     color: '#22d3ee', refund: 35000, order: 5 }
  };

  const CASES = [
    {
      id: 'vallee',
      name: 'Caisse Vallée',
      tag: 'Accessible · Idéale pour démarrer',
      price: 1500,
      accent: '#3b82f6',
      odds: { common: 55, rare: 30, epic: 11, legendary: 3.5, mythic: 0.5, secret: 0 }
    },
    {
      id: 'alpage',
      name: 'Caisse Alpage',
      tag: 'Équilibrée · Bonnes chances Épique+',
      price: 4500,
      accent: '#a855f7',
      odds: { common: 25, rare: 38, epic: 24, legendary: 10, mythic: 3, secret: 0 }
    },
    {
      id: 'sommet',
      name: 'Caisse Sommet',
      tag: 'Prestige · Zéro Commun, 40% Légendaire/Mythique',
      price: 12000,
      accent: '#f59e0b',
      odds: { common: 0, rare: 20, epic: 40, legendary: 28, mythic: 12, secret: 0 }
    },
    {
      id: 'glacier',
      name: 'Caisse Glacier',
      tag: 'Haute altitude · 65% Légendaire+, 0.2% Secret',
      price: 25000,
      accent: '#06b6d4',
      odds: { common: 0, rare: 5, epic: 30, legendary: 45, mythic: 19.8, secret: 0.2 }
    },
    {
      id: 'avalanche',
      name: 'Caisse Avalanche',
      tag: 'Extrême · 100% Légendaire+, 0.8% Secret',
      price: 45000,
      accent: '#ef4444',
      odds: { common: 0, rare: 0, epic: 0, legendary: 62, mythic: 37.2, secret: 0.8 }
    },
    {
      id: 'zenith',
      name: 'Caisse Zénith',
      tag: 'Ultime · 72.5% Mythique, 2.5% Secret',
      price: 85000,
      accent: '#ec4899',
      odds: { common: 0, rare: 0, epic: 0, legendary: 25, mythic: 72.5, secret: 2.5 }
    }
  ];

  // 28 Skis 3D (1 starter + 27 skins à débloquer en caisse)
  const SKI_SKINS = [
    { id: 'alpin',       name: 'Alpin',           tag: 'Freeride classique',      rarity: 'common',    starter: true, shape: 'classic', color: [0.88, 0.34, 0.20], accent: [0.16, 0.19, 0.24], spec: 0.65, hex: '#e05733' },
    { id: 'glacier_c',   name: 'Glacier Mat',     tag: 'Bleu givré classique',    rarity: 'common',    shape: 'classic',   color: [0.58, 0.78, 0.92], accent: [0.16, 0.22, 0.30], spec: 0.64, hex: '#94c7eb' },
    { id: 'sapin_c',     name: 'Forêt Alpine',    tag: 'Vert pin & fixations or', rarity: 'common',    shape: 'classic',   color: [0.16, 0.42, 0.28], accent: [0.86, 0.72, 0.30], spec: 0.62, hex: '#296b47' },
    { id: 'ardoise_c',   name: 'Ardoise',         tag: 'Gris minéral sobre',      rarity: 'common',    shape: 'classic',   color: [0.30, 0.34, 0.40], accent: [0.88, 0.92, 0.96], spec: 0.68, hex: '#4d5766' },
    { id: 'craie_c',     name: 'Craie Polaire',   tag: 'Blanc pur & carres noires',rarity: 'common',   shape: 'classic',   color: [0.92, 0.94, 0.97], accent: [0.14, 0.16, 0.20], spec: 0.66, hex: '#ebf0f7' },
    { id: 'ocre_c',      name: 'Ocre Canyon',     tag: 'Terre cuite & graphite',  rarity: 'common',    shape: 'park',      color: [0.80, 0.46, 0.18], accent: [0.18, 0.20, 0.24], spec: 0.66, hex: '#cc752e' },
    { id: 'powder',      name: 'Fat Powder',      tag: 'Twin-tip larges',         rarity: 'rare',      shape: 'fat',       color: [0.20, 0.66, 0.94], accent: [0.94, 0.97, 1.00], spec: 0.76, hex: '#33a8f0' },
    { id: 'cobalt_r',    name: 'Cobalt Twin',     tag: 'Poudreuse bleu profond',  rarity: 'rare',      shape: 'fat',       color: [0.14, 0.26, 0.72], accent: [0.96, 0.56, 0.18], spec: 0.80, hex: '#2442b8' },
    { id: 'carbone',     name: 'Carbone Race',    tag: 'Lames profilées',         rarity: 'rare',      shape: 'race',      color: [0.12, 0.14, 0.18], accent: [0.90, 0.26, 0.20], spec: 0.92, hex: '#1f242e' },
    { id: 'park_lime',   name: 'Park Acide',      tag: 'Double spatule freestyle',rarity: 'rare',      shape: 'park',      color: [0.52, 0.88, 0.16], accent: [0.12, 0.14, 0.18], spec: 0.78, hex: '#85e029' },
    { id: 'sable_exped', name: 'Dune Expédition', tag: 'Rando alpine renforcée',  rarity: 'rare',      shape: 'exped',     color: [0.76, 0.66, 0.46], accent: [0.20, 0.24, 0.28], spec: 0.70, hex: '#c2a875' },
    { id: 'glace_v',     name: 'Cristal Bleu',    tag: 'Twin-tip bleu arctique',  rarity: 'rare',      shape: 'fat',       color: [0.36, 0.82, 0.96], accent: [0.10, 0.24, 0.42], spec: 0.84, hex: '#5cd1f5' },
    { id: 'bois',        name: 'Bois Artisanal',  tag: 'Noyer & embouts laiton',  rarity: 'epic',      shape: 'exped',     color: [0.54, 0.33, 0.17], accent: [0.88, 0.72, 0.34], spec: 0.66, hex: '#8a542b' },
    { id: 'titane_e',    name: 'Titane F1',       tag: 'Compétition brossée',     rarity: 'epic',      shape: 'carve_pro', color: [0.80, 0.84, 0.90], accent: [0.12, 0.76, 0.88], spec: 0.96, hex: '#ccd6e6' },
    { id: 'emeraude_e',  name: 'Émeraude Ailée',  tag: 'Ailerons vert néon',      rarity: 'epic',      shape: 'winged',    color: [0.12, 0.68, 0.44], accent: [0.94, 0.98, 0.96], spec: 0.90, hex: '#1fad70' },
    { id: 'magenta_p',   name: 'Néon Park',       tag: 'Freestyle rose électrique',rarity: 'epic',     shape: 'park',      color: [0.90, 0.20, 0.58], accent: [0.18, 0.90, 0.94], spec: 0.88, hex: '#e63394' },
    { id: 'bambou_e',    name: 'Bambou Zen',      tag: 'Fibre naturelle & cuivre',rarity: 'epic',      shape: 'exped',     color: [0.72, 0.62, 0.36], accent: [0.84, 0.42, 0.20], spec: 0.72, hex: '#b89e5c' },
    { id: 'chrono_e',    name: 'Chrono GP',       tag: 'Aérodynamique coupe du monde', rarity: 'epic', shape: 'carve_pro', color: [0.14, 0.20, 0.38], accent: [0.98, 0.78, 0.16], spec: 0.94, hex: '#243361' },
    { id: 'lave_e',      name: 'Basalte Magma',   tag: 'Ailerons lave & obsidienne', rarity: 'epic',   shape: 'winged',    color: [0.16, 0.14, 0.16], accent: [0.98, 0.36, 0.12], spec: 0.90, hex: '#292429' },
    { id: 'or',          name: 'Or Ailé',         tag: 'Ailerons dorés',          rarity: 'legendary', shape: 'winged',    color: [0.94, 0.76, 0.24], accent: [0.14, 0.16, 0.22], spec: 0.98, hex: '#f0c23d' },
    { id: 'rubis_l',     name: 'Rubis Solaire',   tag: 'Lames cramoisies & or',   rarity: 'legendary', shape: 'winged',    color: [0.86, 0.12, 0.22], accent: [0.98, 0.82, 0.28], spec: 0.96, hex: '#db1f38' },
    { id: 'chrome_l',    name: 'Mercure Pur',     tag: 'Miroir liquide profilé',  rarity: 'legendary', shape: 'carve_pro', color: [0.88, 0.92, 0.98], accent: [0.12, 0.14, 0.20], spec: 1.00, hex: '#e0ebfa' },
    { id: 'valkyrie_l',  name: 'Valkyrie',        tag: 'Plumes d’argent & azur',  rarity: 'legendary', shape: 'winged',    color: [0.84, 0.90, 0.98], accent: [0.22, 0.72, 0.98], spec: 0.98, hex: '#d6e6fa' },
    { id: 'aurore',      name: 'Aurore Plasma',   tag: 'Double pointe & rails',   rarity: 'mythic',    shape: 'plasma',    color: [0.74, 0.24, 0.92], accent: [0.22, 0.94, 0.96], spec: 1.00, hex: '#bd3deb' },
    { id: 'solaire_m',   name: 'Supernova',       tag: 'Rails feu & noyau or',    rarity: 'mythic',    shape: 'plasma',    color: [0.98, 0.42, 0.12], accent: [1.00, 0.88, 0.28], spec: 1.00, hex: '#fa6b1f' },
    { id: 'prism_s',     name: 'Prisme Éternel',  tag: 'Cristal céleste & rails cyan', rarity: 'secret', shape: 'celestial', color: [0.82, 0.96, 1.00], accent: [0.14, 0.94, 0.98], spec: 1.00, hex: '#22d3ee' },
    { id: 'eclipse_s',   name: 'Éclipse Astrale', tag: 'Néant noir & ailerons prisme', rarity: 'secret', shape: 'celestial', color: [0.08, 0.10, 0.18], accent: [0.22, 0.88, 0.98], spec: 1.00, hex: '#38bdf8' },
    { id: 'seraphin_s',  name: 'Séraphin Divin',  tag: 'Nacre dorée & cœur stellaire', rarity: 'secret', shape: 'celestial', color: [0.98, 0.94, 0.86], accent: [0.40, 0.92, 0.98], spec: 1.00, hex: '#67e8f9' }
  ];

  // 28 Snowboards 3D (1 starter + 27 skins à débloquer en caisse)
  const BOARD_SKINS = [
    { id: 'sb_freeride', name: 'Freeride',        tag: 'Twin-tip polyvalente',     rarity: 'common',    starter: true, shape: 'twin', color: [0.16, 0.21, 0.28], accent: [0.90, 0.36, 0.20], spec: 0.68, hex: '#e65c33' },
    { id: 'sb_neige',    name: 'Poudreuse Mate',  tag: 'Blanc alpin minimaliste',  rarity: 'common',    shape: 'twin',       color: [0.90, 0.93, 0.97], accent: [0.18, 0.24, 0.34], spec: 0.66, hex: '#e5edf7' },
    { id: 'sb_pin',      name: 'Sapin Nordique',  tag: 'Vert forêt & sangles or',  rarity: 'common',    shape: 'twin',       color: [0.14, 0.36, 0.24], accent: [0.88, 0.72, 0.32], spec: 0.65, hex: '#245c3d' },
    { id: 'sb_graphite', name: 'Graphite',        tag: 'Finition mate anthracite', rarity: 'common',    shape: 'twin',       color: [0.24, 0.26, 0.30], accent: [0.36, 0.72, 0.96], spec: 0.70, hex: '#3d424d' },
    { id: 'sb_brique',   name: 'Terracotta Twin', tag: 'Rouge argile & sangles',   rarity: 'common',    shape: 'park',       color: [0.78, 0.30, 0.22], accent: [0.94, 0.88, 0.76], spec: 0.66, hex: '#c74d38' },
    { id: 'sb_marine',   name: 'Océan Profond',   tag: 'Bleu nuit & blanc',        rarity: 'common',    shape: 'twin',       color: [0.12, 0.22, 0.42], accent: [0.88, 0.94, 0.98], spec: 0.68, hex: '#1f386b' },
    { id: 'sb_powder',   name: 'Swallowtail',     tag: 'Queue fendue poudreuse',   rarity: 'rare',      shape: 'swallow',    color: [0.18, 0.62, 0.92], accent: [0.95, 0.98, 1.00], spec: 0.78, hex: '#2e9eeb' },
    { id: 'sb_corail',   name: 'Corail Swallow',  tag: 'Queue fendue corail',      rarity: 'rare',      shape: 'swallow',    color: [0.94, 0.42, 0.32], accent: [0.14, 0.18, 0.26], spec: 0.78, hex: '#f06b52' },
    { id: 'sb_carve',    name: 'Carbone Carve',   tag: 'Planche alpine effilée',   rarity: 'rare',      shape: 'carve',      color: [0.11, 0.13, 0.17], accent: [0.92, 0.24, 0.20], spec: 0.94, hex: '#1c212b' },
    { id: 'sb_park_g',   name: 'Street Rail',     tag: 'Twin freestyle asymétrique',rarity: 'rare',     shape: 'park',       color: [0.92, 0.64, 0.14], accent: [0.14, 0.16, 0.20], spec: 0.78, hex: '#eba324' },
    { id: 'sb_fish',     name: 'Powder Fish',     tag: 'Spade large hors-piste',   rarity: 'rare',      shape: 'pow_fish',   color: [0.14, 0.48, 0.56], accent: [0.96, 0.78, 0.34], spec: 0.80, hex: '#247a8f' },
    { id: 'sb_glacier_r',name: 'Crevasse',        tag: 'Spade bleu glacial',       rarity: 'rare',      shape: 'pow_fish',   color: [0.34, 0.78, 0.94], accent: [0.12, 0.20, 0.36], spec: 0.84, hex: '#57c7f0' },
    { id: 'sb_bois',     name: 'Splitboard Bois', tag: 'Noyer & fixations laiton', rarity: 'epic',      shape: 'pow_fish',   color: [0.56, 0.35, 0.18], accent: [0.90, 0.74, 0.34], spec: 0.68, hex: '#8f592e' },
    { id: 'sb_glace',    name: 'Glace Chromée',   tag: 'Carve miroir argenté',     rarity: 'epic',      shape: 'alpine_pro', color: [0.80, 0.90, 0.98], accent: [0.18, 0.56, 0.96], spec: 0.96, hex: '#cce6fa' },
    { id: 'sb_jade',     name: 'Jade Ailé',       tag: 'Ailerons émeraude',        rarity: 'epic',      shape: 'winged',     color: [0.12, 0.66, 0.48], accent: [0.94, 0.80, 0.28], spec: 0.90, hex: '#1fa87a' },
    { id: 'sb_neon_p',   name: 'Park Ultraviolet',tag: 'Freestyle violet & cyan',  rarity: 'epic',      shape: 'park',       color: [0.46, 0.16, 0.78], accent: [0.20, 0.92, 0.94], spec: 0.88, hex: '#7529c7' },
    { id: 'sb_cedre',    name: 'Cèdre Japonais',  tag: 'Swallowtail bois gravé',   rarity: 'epic',      shape: 'swallow',    color: [0.48, 0.24, 0.14], accent: [0.92, 0.26, 0.22], spec: 0.74, hex: '#7a3d24' },
    { id: 'sb_slalom',   name: 'Slalom Pro',      tag: 'Lame alpine compétition',  rarity: 'epic',      shape: 'alpine_pro', color: [0.88, 0.18, 0.22], accent: [0.96, 0.96, 0.98], spec: 0.94, hex: '#e02e38' },
    { id: 'sb_chrono_e', name: 'Apex Carbone',    tag: 'Carve endurance noir & or',rarity: 'epic',      shape: 'alpine_pro', color: [0.14, 0.16, 0.20], accent: [0.96, 0.78, 0.22], spec: 0.96, hex: '#242933' },
    { id: 'sb_or',       name: 'Or Ailé',         tag: 'Ailerons & coques or',     rarity: 'legendary', shape: 'winged',     color: [0.95, 0.77, 0.24], accent: [0.14, 0.16, 0.22], spec: 0.98, hex: '#f2c43d' },
    { id: 'sb_obsid',    name: 'Obsidienne',      tag: 'Carve noir & reflets rubis',rarity: 'legendary',shape: 'alpine_pro', color: [0.08, 0.09, 0.12], accent: [0.92, 0.16, 0.28], spec: 1.00, hex: '#14171f' },
    { id: 'sb_kintsugi', name: 'Kintsugi',        tag: 'Laque noire & veines or',  rarity: 'legendary', shape: 'pow_fish',   color: [0.12, 0.13, 0.16], accent: [0.96, 0.80, 0.26], spec: 0.96, hex: '#1f2129' },
    { id: 'sb_dragon_l', name: 'Dragon de Jade',  tag: 'Ailerons jade & or impérial', rarity: 'legendary', shape: 'winged',   color: [0.08, 0.56, 0.38], accent: [0.98, 0.82, 0.24], spec: 0.98, hex: '#148f61' },
    { id: 'sb_plasma',   name: 'Néon Plasma',     tag: 'Double rail énergétique',  rarity: 'mythic',    shape: 'plasma',     color: [0.72, 0.22, 0.94], accent: [0.18, 0.95, 0.96], spec: 1.00, hex: '#b838f0' },
    { id: 'sb_photon',   name: 'Photon Émeraude', tag: 'Rails laser vert & titane',rarity: 'mythic',    shape: 'plasma',     color: [0.10, 0.86, 0.56], accent: [0.88, 0.98, 0.28], spec: 1.00, hex: '#1adb8f' },
    { id: 'sb_prisme_s', name: 'Prisme Céleste',  tag: 'Lame cristal & cœur cyan', rarity: 'secret',    shape: 'celestial',  color: [0.84, 0.96, 1.00], accent: [0.14, 0.94, 0.98], spec: 1.00, hex: '#22d3ee' },
    { id: 'sb_void_s',   name: 'Néant Stellaire', tag: 'Carbone astral & prisme',  rarity: 'secret',    shape: 'celestial',  color: [0.08, 0.10, 0.18], accent: [0.04, 0.82, 0.96], spec: 1.00, hex: '#06b6d4' },
    { id: 'sb_oracle_s', name: 'Oracle Doré',     tag: 'Nacre divine & aura cyan', rarity: 'secret',    shape: 'celestial',  color: [0.98, 0.94, 0.84], accent: [0.40, 0.92, 0.98], spec: 1.00, hex: '#67e8f9' }
  ];

  // 30 Tenues / Personnages 3D (1 starter + 29 skins à débloquer en caisse)
  const CHAR_SKINS = [
    { id: 'terracotta',   name: 'Alpiniste',        tag: 'Tenue freeride classique', rarity: 'common',    starter: true, model: 'classic',   jacket: [0.84, 0.34, 0.22], pants: [0.14, 0.17, 0.22], helmet: [0.92, 0.94, 0.97], goggles: [0.16, 0.24, 0.32], hex: '#d65738' },
    { id: 'alpin_bleu',   name: 'Piste Bleue',      tag: 'Veste glacier & noir',     rarity: 'common',    model: 'classic',   jacket: [0.20, 0.50, 0.84], pants: [0.12, 0.15, 0.20], helmet: [0.94, 0.96, 0.99], goggles: [0.14, 0.20, 0.30], hex: '#3380d6' },
    { id: 'alpin_vert',   name: 'Chasseur Alpin',   tag: 'Veste sapin & ardoise',    rarity: 'common',    model: 'classic',   jacket: [0.16, 0.42, 0.28], pants: [0.16, 0.18, 0.20], helmet: [0.22, 0.26, 0.24], goggles: [0.92, 0.62, 0.18], hex: '#296b47' },
    { id: 'alpin_neige',  name: 'Camo Neige',       tag: 'Tenue polaire blanche',    rarity: 'common',    model: 'classic',   jacket: [0.90, 0.93, 0.97], pants: [0.76, 0.80, 0.86], helmet: [0.94, 0.96, 0.99], goggles: [0.18, 0.52, 0.88], hex: '#e5edf7' },
    { id: 'park_orange',  name: 'Freestyler',       tag: 'Anorak ample & casque audio', rarity: 'common', model: 'park',      jacket: [0.94, 0.48, 0.16], pants: [0.18, 0.20, 0.24], helmet: [0.16, 0.18, 0.22], goggles: [0.22, 0.78, 0.92], hex: '#f07a29' },
    { id: 'park_menthe',  name: 'Park Menthe',      tag: 'Hoodie oversize & écharpe',rarity: 'common',    model: 'park',      jacket: [0.24, 0.78, 0.64], pants: [0.15, 0.17, 0.22], helmet: [0.92, 0.94, 0.96], goggles: [0.94, 0.32, 0.48], hex: '#3dc7a3' },
    { id: 'sherpa',       name: 'Explorateur',      tag: 'Bonnet, piolet & sac',     rarity: 'rare',      model: 'sherpa',    jacket: [0.18, 0.44, 0.32], pants: [0.26, 0.22, 0.18], helmet: [0.86, 0.32, 0.20], goggles: [0.20, 0.24, 0.28], hex: '#2e7052' },
    { id: 'guide_glace',  name: 'Guide Glacier',    tag: 'Bonnet bleu & bivouac',    rarity: 'rare',      model: 'sherpa',    jacket: [0.86, 0.56, 0.16], pants: [0.16, 0.20, 0.28], helmet: [0.18, 0.48, 0.82], goggles: [0.14, 0.18, 0.24], hex: '#db8f29' },
    { id: 'pilote',       name: 'Pilote',           tag: 'Visière & jetpack',        rarity: 'rare',      model: 'pilote',    jacket: [0.16, 0.20, 0.27], pants: [0.11, 0.13, 0.17], helmet: [0.14, 0.16, 0.20], goggles: [0.95, 0.50, 0.14], hex: '#293345' },
    { id: 'racer_rouge',  name: 'Coureur Coupe',    tag: 'Combinaison aéro & intégral', rarity: 'rare',   model: 'racing',    jacket: [0.86, 0.14, 0.20], pants: [0.14, 0.15, 0.19], helmet: [0.94, 0.96, 0.98], goggles: [0.14, 0.18, 0.24], hex: '#db2433' },
    { id: 'racer_bleu',   name: 'Flèche Bleue',     tag: 'Combi vitesse & dorsale',  rarity: 'rare',      model: 'racing',    jacket: [0.14, 0.38, 0.84], pants: [0.12, 0.16, 0.26], helmet: [0.14, 0.38, 0.84], goggles: [0.96, 0.72, 0.16], hex: '#2461d6' },
    { id: 'park_violet',  name: 'Street Rider',     tag: 'Hoodie mauve & casque',    rarity: 'rare',      model: 'park',      jacket: [0.48, 0.24, 0.76], pants: [0.13, 0.14, 0.18], helmet: [0.16, 0.16, 0.20], goggles: [0.96, 0.82, 0.24], hex: '#7a3dc2' },
    { id: 'park_rouge',   name: 'Pyro Park',        tag: 'Hoodie braise & casque audio', rarity: 'rare',  model: 'park',      jacket: [0.88, 0.20, 0.20], pants: [0.14, 0.14, 0.18], helmet: [0.14, 0.14, 0.18], goggles: [0.98, 0.66, 0.18], hex: '#e03333' },
    { id: 'pilote_nuit',  name: 'Pilote Furtif',    tag: 'Jetpack noir & cyan',      rarity: 'epic',      model: 'pilote',    jacket: [0.10, 0.12, 0.16], pants: [0.09, 0.10, 0.13], helmet: [0.10, 0.12, 0.16], goggles: [0.18, 0.92, 0.96], hex: '#1a1f29' },
    { id: 'samourai',     name: 'Ronin',            tag: 'Kabuto & 2 katanas',       rarity: 'epic',      model: 'samourai',  jacket: [0.62, 0.13, 0.17], pants: [0.11, 0.12, 0.15], helmet: [0.12, 0.13, 0.16], goggles: [0.92, 0.74, 0.22], hex: '#9e212b' },
    { id: 'shogun_glace', name: 'Ronin de Givre',   tag: 'Armure bleue & katanas',   rarity: 'epic',      model: 'samourai',  jacket: [0.16, 0.36, 0.66], pants: [0.12, 0.16, 0.24], helmet: [0.88, 0.94, 1.00], goggles: [0.22, 0.90, 0.98], hex: '#295ca8' },
    { id: 'viking',       name: 'Vikings des Neiges',tag: 'Casque à cornes & bouclier',rarity: 'epic',     model: 'viking',    jacket: [0.36, 0.24, 0.16], pants: [0.18, 0.15, 0.13], helmet: [0.58, 0.62, 0.68], goggles: [0.84, 0.62, 0.24], hex: '#5c3d29' },
    { id: 'ninja_ombre',  name: 'Shinobi',          tag: 'Cagoule, écharpe & katana',rarity: 'epic',      model: 'ninja',     jacket: [0.11, 0.12, 0.16], pants: [0.09, 0.10, 0.13], helmet: [0.11, 0.12, 0.16], goggles: [0.88, 0.18, 0.24], hex: '#1c1f29' },
    { id: 'ninja_glace',  name: 'Kage Blanc',       tag: 'Shinobi polaire & katana', rarity: 'epic',      model: 'ninja',     jacket: [0.90, 0.94, 0.98], pants: [0.20, 0.24, 0.32], helmet: [0.92, 0.96, 1.00], goggles: [0.20, 0.84, 0.98], hex: '#e6f0fa' },
    { id: 'cyber_cyan',   name: 'Cyber Runner',     tag: 'Visière LED & colonne néon',rarity: 'epic',     model: 'cyber',     jacket: [0.14, 0.18, 0.26], pants: [0.10, 0.12, 0.18], helmet: [0.12, 0.15, 0.22], goggles: [0.16, 0.94, 0.98], hex: '#242e42' },
    { id: 'astronaute',   name: 'Cosmonaute',       tag: 'Scaphandre & jetpack',     rarity: 'legendary', model: 'astronaut', jacket: [0.93, 0.95, 0.98], pants: [0.86, 0.89, 0.94], helmet: [0.95, 0.97, 1.00], goggles: [0.96, 0.74, 0.20], hex: '#edf2fa' },
    { id: 'cosmo_mars',   name: 'Pionnier Mars',    tag: 'Scaphandre cuivre & or',   rarity: 'legendary', model: 'astronaut', jacket: [0.82, 0.36, 0.16], pants: [0.24, 0.22, 0.24], helmet: [0.94, 0.94, 0.96], goggles: [0.98, 0.78, 0.22], hex: '#d15c29' },
    { id: 'viking_or',    name: 'Jarl Boréal',      tag: 'Armure acier & cape loup', rarity: 'legendary', model: 'viking',    jacket: [0.20, 0.28, 0.36], pants: [0.14, 0.16, 0.20], helmet: [0.82, 0.86, 0.92], goggles: [0.96, 0.76, 0.24], hex: '#33475c' },
    { id: 'cyber_plasma', name: 'Synthwave 2099',   tag: 'Armure néon magenta',      rarity: 'legendary', model: 'cyber',     jacket: [0.22, 0.12, 0.34], pants: [0.11, 0.09, 0.16], helmet: [0.16, 0.10, 0.24], goggles: [0.98, 0.24, 0.78], hex: '#381f57' },
    { id: 'cyber_or',     name: 'Deus Ex 2099',     tag: 'Armure cyber or & noir',   rarity: 'legendary', model: 'cyber',     jacket: [0.14, 0.14, 0.16], pants: [0.10, 0.10, 0.12], helmet: [0.16, 0.16, 0.18], goggles: [0.98, 0.80, 0.24], hex: '#242429' },
    { id: 'roi',          name: 'Roi des Sommets',  tag: 'Couronne & cape animée',   rarity: 'mythic',    model: 'king',      jacket: [0.15, 0.18, 0.32], pants: [0.11, 0.12, 0.18], helmet: [0.16, 0.19, 0.30], goggles: [0.96, 0.80, 0.28], hex: '#262e52' },
    { id: 'empereur_or',  name: 'Empereur Solaire', tag: 'Couronne rubis & cape or', rarity: 'mythic',    model: 'king',      jacket: [0.58, 0.12, 0.18], pants: [0.14, 0.10, 0.14], helmet: [0.94, 0.76, 0.22], goggles: [0.98, 0.84, 0.30], hex: '#941f2e' },
    { id: 'archange_s',   name: 'Archange des Cimes',tag: 'Ailes prisme, halo & cape',rarity: 'secret',   model: 'celestial', jacket: [0.90, 0.96, 1.00], pants: [0.76, 0.86, 0.94], helmet: [0.95, 0.98, 1.00], goggles: [0.14, 0.94, 0.98], hex: '#22d3ee' },
    { id: 'ombre_s',      name: 'Spectre du Néant', tag: 'Ailes astrales & cape nuit',rarity: 'secret',   model: 'celestial', jacket: [0.09, 0.11, 0.20], pants: [0.07, 0.08, 0.14], helmet: [0.08, 0.10, 0.18], goggles: [0.22, 0.88, 0.98], hex: '#38bdf8' },
    { id: 'astral_s',     name: 'Gardien Astral',   tag: 'Armure or, halo & ailes',  rarity: 'secret',    model: 'celestial', jacket: [0.96, 0.88, 0.68], pants: [0.18, 0.16, 0.22], helmet: [0.98, 0.92, 0.76], goggles: [0.40, 0.92, 0.98], hex: '#67e8f9' }
  ];

  // Pool global de tous les items droppables en caisse (hors 3 starters offerts)
  const DROP_POOL = [
    ...SKI_SKINS.filter(s => !s.starter).map(s => ({ ...s, kind: 'ski', kindLabel: 'Skis' })),
    ...BOARD_SKINS.filter(s => !s.starter).map(s => ({ ...s, kind: 'board', kindLabel: 'Snowboard' })),
    ...CHAR_SKINS.filter(s => !s.starter).map(s => ({ ...s, kind: 'char', kindLabel: 'Tenue' }))
  ];

  const SKI_ALIAS = { glacier: 'powder', sapin: 'bois' };
  const CHAR_ALIAS = { alpiniste: 'sherpa', fantome: 'astronaute', nocturne: 'pilote', soleil: 'samourai', prestige: 'roi' };

  const UPGRADES = [
    { id: 'speed', name: 'Vitesse',       desc: '+5% vitesse max & +7% schuss par palier',     bonus: (lv) => `+${lv * 5}% vitesse`,           costs: [1200, 3000, 7500, 16000, 35000, 60000, 95000, 145000, 215000, 310000] },
    { id: 'jump',  name: 'Saut',          desc: '+7% détente & hauteur de saut par palier',     bonus: (lv) => `+${lv * 7}% saut`,              costs: [1200, 3000, 7500, 16000, 35000, 60000, 95000, 145000, 215000, 310000] },
    { id: 'air',   name: 'Vol & Figures', desc: 'Plané prolongé & +7,5% rotation aérienne',     bonus: (lv) => `+${Math.round(lv * 7.5)}% rotation`, costs: [1400, 3500, 8500, 18000, 38000, 65000, 102000, 155000, 230000, 330000] },
    { id: 'carve', name: 'Glisse',        desc: '+6% accroche virage & glisse poudreuse',       bonus: (lv) => `+${lv * 6}% glisse`,            costs: [1200, 2800, 7000, 15000, 32000, 55000, 88000, 135000, 200000, 290000] }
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
    totalPts: 0,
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
        base.xp = base.bank;
      }
      if (typeof d.totalPts === 'number' && Number.isFinite(d.totalPts) && d.totalPts >= 0) {
        base.totalPts = Math.floor(d.totalPts);
      } else {
        base.totalPts = Math.max(base.bank, base.xp);
      }
      if (base.totalPts < base.bank) base.totalPts = base.bank;
    } catch (_) {}
    return base;
  }

  let save = load();

  function persist() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(save)); } catch (_) {}
    if (typeof AlpineAccount !== 'undefined') AlpineAccount.touch();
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
      level, rank, xp: cleanXp, curXp: rem, nextXp: step,
      progress: step > 0 ? Math.min(1, rem / step) : 1
    };
  }

  function addPoints(pts) {
    const n = Math.max(0, Math.round(pts));
    if (!n) return save.bank;
    save.bank += n;
    save.totalPts = Math.max(0, save.totalPts || 0) + n;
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
      save.totalPts = Math.max(0, save.totalPts || 0) + bonusPts;
    }
    persist();
    return {
      leveledUp: after.level > before.level,
      oldLevel: before.level, level: after.level, rank: after.rank, bonusPts, info: after
    };
  }

  function getSkiSkin(id) { return SKI_SKINS.find(s => s.id === mapId(id, SKI_ALIAS)) || SKI_SKINS[0]; }
  function getBoardSkin(id) { return BOARD_SKINS.find(s => s.id === id) || BOARD_SKINS[0]; }
  function getCharSkin(id) { return CHAR_SKINS.find(s => s.id === mapId(id, CHAR_ALIAS)) || CHAR_SKINS[0]; }
  function getRarity(id) { return RARITIES[id] || RARITIES.common; }

  function getTotalLevel(upg = save.upg) {
    return (upg.speed || 0) + (upg.jump || 0) + (upg.air || 0) + (upg.carve || 0);
  }

  function rollRarity(odds) {
    const r = Math.random() * 100;
    let acc = 0;
    for (const key of ['secret', 'mythic', 'legendary', 'epic', 'rare', 'common']) {
      acc += (odds[key] || 0);
      if (r < acc) return key;
    }
    return 'common';
  }

  function pickDropItem(odds) {
    const rar = rollRarity(odds);
    const candidates = DROP_POOL.filter(it => it.rarity === rar);
    const pool = candidates.length ? candidates : DROP_POOL;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  function openCase(caseId) {
    const cs = CASES.find(c => c.id === caseId);
    if (!cs) return { ok: false, reason: 'invalid' };
    if (save.bank < cs.price) return { ok: false, reason: 'funds' };
    save.bank -= cs.price;

    const won = pickDropItem(cs.odds);
    const ownedArr = won.kind === 'ski' ? save.ownedSkis : (won.kind === 'board' ? save.ownedBoards : save.ownedChars);
    const isDuplicate = ownedArr.includes(won.id);
    let refund = 0;
    if (isDuplicate) {
      refund = getRarity(won.rarity).refund;
      save.bank += refund;
    } else {
      ownedArr.push(won.id);
    }
    persist();

    // Construire la bande de roulette CS (46 cartes, gagnant à l'index 38)
    const STRIP_LEN = 46;
    const winIndex = 38;
    const strip = new Array(STRIP_LEN);
    for (let i = 0; i < STRIP_LEN; i++) {
      strip[i] = i === winIndex ? won : pickDropItem(cs.odds);
    }
    return { ok: true, caseDef: cs, won, isDuplicate, refund, strip, winIndex };
  }

  function equipItem(kind, id) {
    if (kind === 'ski') {
      const it = getSkiSkin(id);
      if (!save.ownedSkis.includes(it.id)) return { ok: false };
      save.ski = it.id;
      save.gear = 'ski';
      persist();
      return { ok: true };
    }
    if (kind === 'board') {
      const it = getBoardSkin(id);
      if (!save.ownedBoards.includes(it.id)) return { ok: false };
      save.board = it.id;
      save.gear = 'board';
      persist();
      return { ok: true };
    }
    if (kind === 'char') {
      const it = getCharSkin(id);
      if (!save.ownedChars.includes(it.id)) return { ok: false };
      save.char = it.id;
      persist();
      return { ok: true };
    }
    return { ok: false };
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
      speedMult: 1 + u.speed * 0.05,
      tuckMult:  1 + u.speed * 0.07,
      jumpMult:  1 + u.jump  * 0.07,
      airGrav:   Math.max(0.58, 1 - u.air * 0.038),
      airRot:    1 + u.air   * 0.075,
      carveMult: 1 + u.carve * 0.06,
      dragMult:  Math.max(0.38, 1 - u.carve * 0.055)
    };
  }

  function getAppearance(charId = save.char, skiId = save.ski, level = getTotalLevel(), gear = save.gear, boardId = save.board) {
    return {
      char: getCharSkin(charId),
      ski: getSkiSkin(skiId),
      board: getBoardSkin(boardId),
      gear: gear === 'board' ? 'board' : 'ski',
      level: Math.max(0, Math.min(40, level | 0))
    };
  }

  function getSkinItem(kind, id) {
    if (kind === 'ski') return { ...getSkiSkin(id), kind: 'ski', kindLabel: 'Skis' };
    if (kind === 'board') return { ...getBoardSkin(id), kind: 'board', kindLabel: 'Snowboard' };
    if (kind === 'char') return { ...getCharSkin(id), kind: 'char', kindLabel: 'Tenue' };
    return null;
  }

  function adminMutate(fn) {
    if (typeof fn === 'function') fn(save);
    if (!Number.isFinite(save.bank) || save.bank < 0) save.bank = 0;
    save.bank = Math.floor(save.bank);
    if (!Number.isFinite(save.totalPts) || save.totalPts < save.bank) save.totalPts = save.bank;
    save.totalPts = Math.floor(save.totalPts);
    if (!Number.isFinite(save.xp) || save.xp < 0) save.xp = 0;
    save.xp = Math.floor(save.xp);
    persist();
    return save;
  }

  return {
    RARITIES, CASES, DROP_POOL,
    SKI_SKINS, BOARD_SKINS, CHAR_SKINS, UPGRADES, RANKS,
    getSave: () => save,
    adminMutate,
    getRarity,
    getSkinItem,
    addPoints,
    addXp,
    getLevelInfo,
    getTotalLevel,
    getTotalPoints: () => Math.max(save.totalPts || 0, save.bank || 0),
    openCase,
    equipItem,
    buyUpgrade,
    getStats,
    getAppearance
  };
})();
