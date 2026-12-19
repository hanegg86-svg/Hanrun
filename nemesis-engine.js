// ShadowStrider: Dark Run RPG - Module 7: Nemesis 1KM Rival Racing & Unique Situational Skills
(function () {
  'use strict';

  const App = window.ShadowStriderApp = window.ShadowStriderApp || {};

  const RACE_DISTANCE_KM = 1.0; // Always a full 1.00 km real race to finish

  App.NEMESIS_RANKS = [
    { id: 'stalker', name: 'Shadow Stalker', thName: 'นักสะกดรอยเงา', paceBoostPct: 0.015, bountyMult: 1.0, hpMult: 0.55 },
    { id: 'hunter', name: 'Abyssal Hunter', thName: 'นักล่าอเวจี', paceBoostPct: 0.030, bountyMult: 1.45, hpMult: 0.80 },
    { id: 'warlord', name: 'Dread Warlord', thName: 'ขุนพลทมิฬ', paceBoostPct: 0.045, bountyMult: 2.0, hpMult: 1.10 },
    { id: 'eternal', name: 'Eternal Nemesis', thName: 'คู่ปรับนิรันดร์', paceBoostPct: 0.060, bountyMult: 2.8, hpMult: 1.45 }
  ];

  // 6 Distinct Nemesis Archetypes — each has completely different situational skills!
  App.NEMESIS_ARCHETYPES = [
    {
      id: 'vexor',
      name: 'Vexor',
      title: 'the Blood-Siphon',
      avatar: '🧛',
      element: 'dark',
      weakElement: 'light',
      resistElement: 'dark',
      skills: {
        catchup: {
          id: 'crimson_dash',
          name: 'Crimson Dash (พุ่งโลหิต)',
          icon: '🩸',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'เร่งความเร็ว +22% นาน 14 วิ เพื่อไล่กวด',
          speedBonus: 0.22,
          duration: 14,
          cooldown: 34
        },
        clash: {
          id: 'soul_siphon',
          name: 'Soul Siphon (สูบมานา)',
          icon: '💜',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'โจมตีดูด MP ของคุณ -18 และฟื้นเกราะตัวเอง +15%',
          duration: 6,
          cooldown: 26
        },
        lead: {
          id: 'blood_mist',
          name: 'Blood Mist (หมอกโลหิต)',
          icon: '🌫️',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'ลดดาเมจที่โดนจากระยะไกล 35% นาน 12 วิ',
          dmgReduction: 0.35,
          duration: 12,
          cooldown: 32
        }
      }
    },
    {
      id: 'kaelen',
      name: 'Kaelen',
      title: 'the Tempest Runner',
      avatar: '⚡',
      element: 'lightning',
      weakElement: 'earth',
      resistElement: 'lightning',
      skills: {
        catchup: {
          id: 'volt_surge',
          name: 'Volt Surge (กระชากอัสนี)',
          icon: '⚡',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'ระเบิดความเร็ว +28% นาน 10 วิ ไล่จี้ทันที',
          speedBonus: 0.28,
          duration: 10,
          cooldown: 32
        },
        clash: {
          id: 'static_shock',
          name: 'Static Shock (ช็อตสลายเกจ)',
          icon: '🌩️',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'ฟาดสายฟ้าลดเกจไม้ตาย Shadow Slash ของคุณ -15%',
          duration: 6,
          cooldown: 28
        },
        lead: {
          id: 'tailwind_field',
          name: 'Tailwind Field (สนามลมส่ง)',
          icon: '💨',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'เสริมความเร็วต่อเนื่อง +10% นาน 12 วิ เพื่อหนีห่าง',
          speedBonus: 0.10,
          duration: 12,
          cooldown: 34
        }
      }
    },
    {
      id: 'nyxen',
      name: 'Nyxen',
      title: 'the Frost Phantom',
      avatar: '❄️',
      element: 'ice',
      weakElement: 'fire',
      resistElement: 'ice',
      skills: {
        catchup: {
          id: 'glacial_glide',
          name: 'Glacial Glide (ไถลเหมันต์)',
          icon: '🧊',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'เร่งความเร็ว +18% นาน 18 วิ และกันชะงักชั่วคราว',
          speedBonus: 0.18,
          duration: 18,
          cooldown: 38
        },
        clash: {
          id: 'permafrost_bite',
          name: 'Permafrost Bite (คมเหมันต์)',
          icon: '❄️',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'แช่แข็งขัดจังหวะ Flow State และดูด MP -12',
          duration: 8,
          cooldown: 28
        },
        lead: {
          id: 'ice_barrier',
          name: 'Ice Barrier (กำแพงน้ำแข็ง)',
          icon: '🛡️',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'สร้างเกราะน้ำแข็งลดดาเมจเวท 40% นาน 14 วิ',
          dmgReduction: 0.40,
          duration: 14,
          cooldown: 34
        }
      }
    },
    {
      id: 'draven',
      name: 'Draven',
      title: 'the Hellfire Sprinter',
      avatar: '🔥',
      element: 'fire',
      weakElement: 'ice',
      resistElement: 'fire',
      skills: {
        catchup: {
          id: 'inferno_overdrive',
          name: 'Inferno Overdrive (เผาผลาญนรก)',
          icon: '🔥',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'เร่งฝีเท้าเดือด +25% นาน 12 วิ',
          speedBonus: 0.25,
          duration: 12,
          cooldown: 32
        },
        clash: {
          id: 'scorching_slash',
          name: 'Scorching Slash (ฟันเพลิงเผา)',
          icon: '⚔️',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'ฟันเผาผลาญ ลดดาเมจของคุณ -20% นาน 10 วิ',
          duration: 10,
          cooldown: 26
        },
        lead: {
          id: 'blazing_trail',
          name: 'Blazing Trail (ทางเพลิง)',
          icon: '☄️',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'ทิ้งเปลวเพลิงเผา MP คุณ -10 และเร่งความเร็ว +8% นาน 10 วิ',
          speedBonus: 0.08,
          duration: 10,
          cooldown: 32
        }
      }
    },
    {
      id: 'malrik',
      name: 'Malrik',
      title: 'the Iron Juggernaut',
      avatar: '🗿',
      element: 'earth',
      weakElement: 'lightning',
      resistElement: 'earth',
      skills: {
        catchup: {
          id: 'titan_charge',
          name: 'Titan Charge (พุ่งชนไททัน)',
          icon: '🦏',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'ล้างสถานะชะงักทันที และเร่งความเร็ว +20% นาน 15 วิ',
          speedBonus: 0.20,
          duration: 15,
          cooldown: 36
        },
        clash: {
          id: 'seismic_slam',
          name: 'Seismic Slam (ทุบพสุธา)',
          icon: '💥',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'ทุบพื้นลดเกจไม้ตาย -12% และเพิ่มเกราะลดดาเมจ 40% นาน 10 วิ',
          dmgReduction: 0.40,
          duration: 10,
          cooldown: 28
        },
        lead: {
          id: 'earth_fortress',
          name: 'Earth Fortress (ปราการศิลา)',
          icon: '🪨',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'ฟื้นฟูเกราะ/Stamina ของตัวเอง +25% ทันที',
          duration: 8,
          cooldown: 34
        }
      }
    },
    {
      id: 'sylas',
      name: 'Sylas',
      title: 'the Solar Blade',
      avatar: '✨',
      element: 'light',
      weakElement: 'dark',
      resistElement: 'light',
      skills: {
        catchup: {
          id: 'flash_step',
          name: 'Flash Step (ก้าวพริบตา)',
          icon: '🌟',
          triggerDesc: 'เมื่อตามหลัง > 45 ม.',
          desc: 'พุ่งวาร์ปไปข้างหน้า +22 ม. ทันที และเร่งสปีด +14% นาน 8 วิ',
          instantLeapKm: 0.022,
          speedBonus: 0.14,
          duration: 8,
          cooldown: 35
        },
        clash: {
          id: 'blinding_strike',
          name: 'Blinding Strike (ฟันแสงจ้า)',
          icon: '⚔️',
          triggerDesc: 'เมื่อระยะสูสี (≤ 45 ม.)',
          desc: 'ฟันรบกวนสายตา ลดโอกาสคริติคอลของคุณ -25% นาน 10 วิ',
          duration: 10,
          cooldown: 26
        },
        lead: {
          id: 'radiant_pace',
          name: 'Radiant Pace (จังหวะแสง)',
          icon: '☀️',
          triggerDesc: 'เมื่อนำหน้า > 40 ม.',
          desc: 'เร่งความเร็ว +12% นาน 12 วิ เพื่อปิดฉากเข้าเส้นชัย',
          speedBonus: 0.12,
          duration: 12,
          cooldown: 34
        }
      }
    }
  ];

  App.NEMESIS_TRAITS = {
    elem_ward_earth: { id: 'elem_ward_earth', name: 'เกราะศิลาต้านดิน', icon: '🌍', desc: 'ลดดาเมจเวทดิน 30%', resistElem: 'earth' },
    elem_ward_ice: { id: 'elem_ward_ice', name: 'ม่านต้านเหมันต์', icon: '❄️', desc: 'ลดดาเมจเวทน้ำแข็ง 30%', resistElem: 'ice' },
    elem_ward_fire: { id: 'elem_ward_fire', name: 'เกราะกันเพลิงนรก', icon: '🔥', desc: 'ลดดาเมจเวทไฟ 30%', resistElem: 'fire' },
    elem_ward_lightning: { id: 'elem_ward_lightning', name: 'สายล่อฟ้าอเวจี', icon: '⚡', desc: 'ลดดาเมจเวทสายฟ้า 30%', resistElem: 'lightning' },
    elem_ward_light: { id: 'elem_ward_light', name: 'เงาหักเหแสง', icon: '✨', desc: 'ลดดาเมจเวทแสง 30%', resistElem: 'light' },
    elem_ward_dark: { id: 'elem_ward_dark', name: 'เกราะความมืด', icon: '🌑', desc: 'ลดดาเมจเวทความมืด 30%', resistElem: 'dark' },
    blade_parry: { id: 'blade_parry', name: 'ปัดป้องคมดาบ', icon: '🛡️', desc: 'ลดดาเมจ Shadow Slash 25%' },
    final_kick: { id: 'final_kick', name: 'สปรินต์ช่วงท้าย', icon: '💨', desc: 'เร่งความเร็ว +8% ในช่วง 250 ม. สุดท้าย' },
    quick_recovery: { id: 'quick_recovery', name: 'ฟื้นตัวไว', icon: '⚡', desc: 'คูลดาวน์สกิลคู่ปรับเร็วขึ้น 20%' }
  };

  const ELEMENT_KEYS = ['earth', 'ice', 'fire', 'lightning', 'light', 'dark'];

  // Runtime active 1km race state
  let isRaceActive = false;
  let playerRaceStartKm = 0.0;
  let playerRaceKm = 0.0;
  let nemesisRaceKm = 0.0;
  let nemesisBasePaceDec = 6.5;
  let nemesisMaxHpKm = 0.55;
  let nemesisHpRemainKm = 0.55;
  let guardBreaksCount = 0;
  let staggerSecondsLeft = 0;

  // Active Nemesis skill & player debuffs
  let activeSkill = null; // { slot, id, name, icon, speedBonus, dmgReduction, timeLeft }
  let skillCooldowns = { catchup: 8, clash: 10, lead: 12 };
  let playerDebuffs = { dmgPenaltySec: 0, critPenaltySec: 0 };

  let raceCooldownSec = 0;
  let lastAutoTriggerKm = 0.0;
  let raceSessionMemory = {
    spellHitsByElement: { earth: 0, ice: 0, fire: 0, lightning: 0, light: 0, dark: 0 },
    ultHits: 0,
    flowSeconds: 0
  };

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function getArchetypeById(id) {
    return App.NEMESIS_ARCHETYPES.find(a => a.id === id) || App.NEMESIS_ARCHETYPES[0];
  }

  App.createDefaultNemesis = function (playerLevel = 1, generation = 1, excludeArchetypeId = null) {
    const lv = Math.max(1, playerLevel || 1);
    const pool = excludeArchetypeId
      ? App.NEMESIS_ARCHETYPES.filter(a => a.id !== excludeArchetypeId)
      : App.NEMESIS_ARCHETYPES;
    const arch = pickRandom(pool.length > 0 ? pool : App.NEMESIS_ARCHETYPES);

    const baseExp = Math.floor(850 * Math.pow(1.22, Math.min(35, lv - 1)));
    const baseGold = Math.floor(480 * Math.pow(1.18, Math.min(35, lv - 1)));

    return {
      archetypeId: arch.id,
      name: arch.name,
      title: arch.title,
      avatar: arch.avatar,
      rankIndex: 0,
      level: lv,
      skillLevel: 1,
      wins: 0,
      losses: 0,
      winStreak: 0,
      bountyGold: baseGold,
      bountyExp: baseExp,
      element: arch.element,
      weakElement: arch.weakElement,
      resistElement: arch.resistElement,
      traits: [],
      lastOutcome: null,
      generation
    };
  };

  function formatPaceFromDec(paceDec) {
    if (!paceDec || !isFinite(paceDec) || paceDec <= 0) return `--'--"`;
    const min = Math.floor(paceDec);
    let sec = Math.round((paceDec - min) * 60);
    if (sec === 60) return `${min + 1}'00"`;
    return `${min}'${sec.toString().padStart(2, '0')}"`;
  }

  App.NemesisEngine = {
    ensureNemesisState(gs) {
      if (!gs) return null;
      if (!gs.nemesis || !gs.nemesis.archetypeId) {
        const prevGen = (gs.nemesis && gs.nemesis.generation) || 1;
        gs.nemesis = App.createDefaultNemesis(gs.level || 1, prevGen);
      }
      if (!Array.isArray(gs.nemesis.traits)) gs.nemesis.traits = [];
      if (typeof gs.nemesis.rankIndex !== 'number') gs.nemesis.rankIndex = 0;
      if (typeof gs.nemesis.skillLevel !== 'number') gs.nemesis.skillLevel = 1;
      gs.nemesis.rankIndex = Math.max(0, Math.min(App.NEMESIS_RANKS.length - 1, gs.nemesis.rankIndex));
      gs.nemesis.level = Math.max(gs.nemesis.level || 1, gs.level || 1);
      return gs.nemesis;
    },

    isRaceActive() {
      return isRaceActive;
    },

    getPlayerDebuffs() {
      return {
        dmgMult: playerDebuffs.dmgPenaltySec > 0 ? 0.80 : 1.0,
        critPenalty: playerDebuffs.critPenaltySec > 0 ? 25 : 0
      };
    },

    getRaceSnapshot() {
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);
      return {
        isRaceActive,
        raceTargetKm: RACE_DISTANCE_KM,
        playerRaceKm,
        nemesisRaceKm,
        gapMeters,
        inClashZone: isRaceActive && Math.abs(gapMeters) <= 45,
        staggerSecondsLeft,
        activeSkill,
        nemesisHpRemainKm,
        nemesisMaxHpKm,
        guardBreaksCount,
        nemesis: nem
      };
    },

    resetSessionRace() {
      isRaceActive = false;
      playerRaceKm = 0;
      nemesisRaceKm = 0;
      staggerSecondsLeft = 0;
      guardBreaksCount = 0;
      activeSkill = null;
      playerDebuffs = { dmgPenaltySec: 0, critPenaltySec: 0 };
      raceCooldownSec = 0;
      lastAutoTriggerKm = 0.0;
      const banner = document.getElementById('nemesis-race-banner');
      if (banner) banner.style.display = 'none';
    },

    async computeAdaptivePaceDec() {
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];

      let baselinePace = null;
      if (App.core?.getBaselineRunnerPace) {
        baselinePace = await App.core.getBaselineRunnerPace();
      }
      if (baselinePace === null && App.core?.getRecentRollingPace) {
        baselinePace = App.core.getRecentRollingPace();
      }
      if (baselinePace === null) {
        const runDist = App.core?.getRunDistanceKm ? App.core.getRunDistanceKm() : 0;
        const runSecs = App.core?.getRunSeconds ? App.core.getRunSeconds() : 0;
        if (runDist >= 0.08 && runSecs > 20) {
          baselinePace = (runSecs / 60) / runDist;
        }
      }
      if (baselinePace === null || !isFinite(baselinePace) || baselinePace < 3.5 || baselinePace > 14.0) {
        baselinePace = 6.5;
      }

      const targetPace = baselinePace * (1 - rank.paceBoostPct);
      return Math.max(4.0, Math.min(10.5, targetPace));
    },

    async startRace(manual = false) {
      const gs = App.core?.getGameState();
      const isRunning = App.core?.isRunning ? App.core.isRunning() : false;
      if (!gs) return;

      if (!isRunning) {
        if (manual) App.core.showToast('กรุณากด "เริ่มออกล่า" ก่อนท้าดวลคู่ปรับ Nemesis');
        return;
      }

      if (isRaceActive) {
        if (manual) App.core.showToast('⚔️ กำลังแข่งขันระยะ 1.0 กม. กับคู่ปรับอยู่แล้ว!');
        return;
      }

      const nem = this.ensureNemesisState(gs);
      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];

      nem.level = Math.max(nem.level || 1, gs.level || 1);
      nemesisBasePaceDec = await this.computeAdaptivePaceDec();
      playerRaceStartKm = App.core.getRunDistanceKm ? App.core.getRunDistanceKm() : 0;
      playerRaceKm = 0.0;
      nemesisRaceKm = 0.015; // 15m slight lead at start
      guardBreaksCount = 0;

      const levelHpScale = 1 + ((nem.level - 1) * 0.10);
      nemesisMaxHpKm = parseFloat((rank.hpMult * levelHpScale).toFixed(2));
      nemesisHpRemainKm = nemesisMaxHpKm;
      staggerSecondsLeft = 0;
      activeSkill = null;
      skillCooldowns = { catchup: 6, clash: 8, lead: 10 };
      playerDebuffs = { dmgPenaltySec: 0, critPenaltySec: 0 };

      raceSessionMemory = {
        spellHitsByElement: { earth: 0, ice: 0, fire: 0, lightning: 0, light: 0, dark: 0 },
        ultHits: 0,
        flowSeconds: 0
      };

      isRaceActive = true;
      lastAutoTriggerKm = playerRaceStartKm;

      App.core.triggerHaptic?.('engage');
      App.core.playSfx?.('ultimate');
      const paceStr = formatPaceFromDec(nemesisBasePaceDec);
      App.core.showToast(`🥷 ดวล 1.00 กม. กับ ${nem.name} (${rank.thName}) • เพซคู่ปรับ ${paceStr}`);
      App.core.speakVoice(`คู่ปรับ ${nem.name} ท้าวิ่งแข่งระยะหนึ่งกิโลเมตร เริ่มการแข่งขัน`, true, 'combat');

      this.renderRaceBanner();
      this.renderProfileCard();
    },

    triggerSituationalSkill(slot, nem, gs) {
      const arch = getArchetypeById(nem.archetypeId);
      const sk = arch.skills[slot];
      if (!sk) return;

      const skillScale = 1 + ((Math.max(1, nem.skillLevel || 1) - 1) * 0.08);
      const cdMult = nem.traits.includes('quick_recovery') ? 0.80 : 1.0;

      activeSkill = {
        slot,
        id: sk.id,
        name: sk.name,
        icon: sk.icon,
        speedBonus: sk.speedBonus ? sk.speedBonus * skillScale : 0,
        dmgReduction: sk.dmgReduction || 0,
        timeLeft: sk.duration || 10
      };
      skillCooldowns[slot] = Math.round((sk.cooldown || 30) * cdMult);

      // Apply immediate skill effects
      if (sk.instantLeapKm) {
        nemesisRaceKm = Math.min(RACE_DISTANCE_KM - 0.01, nemesisRaceKm + sk.instantLeapKm);
      }
      if (sk.id === 'titan_charge') {
        staggerSecondsLeft = 0;
      } else if (sk.id === 'soul_siphon') {
        const drain = Math.round(18 * skillScale);
        gs.currentMp = Math.max(0, (gs.currentMp || 0) - drain);
        nemesisHpRemainKm = Math.min(nemesisMaxHpKm, nemesisHpRemainKm + nemesisMaxHpKm * 0.15);
        App.core.showToast(`💜 ${nem.name} ใช้ ${sk.name}! ดูดมานา -${drain} MP`);
      } else if (sk.id === 'static_shock') {
        const drain = Math.round(15 * skillScale);
        gs.ultimateCharge = Math.max(0, (gs.ultimateCharge || 0) - drain);
        App.core.showToast(`🌩️ ${nem.name} ใช้ ${sk.name}! สลายเกจไม้ตาย -${drain}%`);
      } else if (sk.id === 'permafrost_bite') {
        gs.currentMp = Math.max(0, (gs.currentMp || 0) - 12);
        App.core.breakPlayerFlow?.();
        App.core.showToast(`❄️ ${nem.name} ใช้ ${sk.name}! ขัดจังหวะ Flow & -12 MP`);
      } else if (sk.id === 'scorching_slash') {
        playerDebuffs.dmgPenaltySec = sk.duration;
        App.core.showToast(`⚔️ ${nem.name} ใช้ ${sk.name}! ดาเมจของคุณลด 20% (${sk.duration} วิ)`);
      } else if (sk.id === 'blazing_trail') {
        gs.currentMp = Math.max(0, (gs.currentMp || 0) - 10);
        App.core.showToast(`☄️ ${nem.name} ใช้ ${sk.name}! เผามานา -10 MP & เร่งหนี`);
      } else if (sk.id === 'seismic_slam') {
        gs.ultimateCharge = Math.max(0, (gs.ultimateCharge || 0) - 12);
        App.core.showToast(`💥 ${nem.name} ใช้ ${sk.name}! ลดเกจ -12% & กางเกราะหิน`);
      } else if (sk.id === 'earth_fortress') {
        nemesisHpRemainKm = Math.min(nemesisMaxHpKm, nemesisHpRemainKm + nemesisMaxHpKm * 0.25);
        App.core.showToast(`🪨 ${nem.name} ใช้ ${sk.name}! ฟื้นฟูเกราะ +25%`);
      } else if (sk.id === 'blinding_strike') {
        playerDebuffs.critPenaltySec = sk.duration;
        App.core.showToast(`⚔️ ${nem.name} ใช้ ${sk.name}! ลดโอกาสคริ -25% (${sk.duration} วิ)`);
      } else {
        App.core.showToast(`${sk.icon} ${nem.name} ใช้สกิล ${sk.name}!`);
      }

      if (slot === 'catchup') {
        App.core.speakVoice(`คู่ปรับใช้สกิล ${sk.name} เร่งความเร็วไล่ตามมาแล้ว`, false, 'combat');
      } else if (slot === 'clash') {
        App.core.speakVoice(`ระวัง คู่ปรับโจมตีด้วย ${sk.name}`, false, 'combat');
      }
      App.core.triggerHaptic?.('tap');
    },

    onPlayerDistanceDelta(distanceDeltaKm, baseDamageKm, context = {}) {
      const gs = App.core?.getGameState();
      if (!gs || distanceDeltaKm <= 0) return;

      const runDist = App.core.getRunDistanceKm ? App.core.getRunDistanceKm() : 0;

      if (!isRaceActive && raceCooldownSec <= 0 && (runDist - lastAutoTriggerKm) >= 1.5) {
        if (Math.random() < 0.40) {
          lastAutoTriggerKm = runDist;
          this.startRace(false);
          return;
        } else {
          lastAutoTriggerKm = runDist - 0.8;
        }
      }

      if (!isRaceActive) return;

      playerRaceKm = Math.max(0, runDist - playerRaceStartKm);
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);

      // Clash Zone (<= 45m): Running attacks break Nemesis Guard
      if (Math.abs(gapMeters) <= 45 && baseDamageKm > 0) {
        this.applyDamageToNemesis(baseDamageKm * 0.85, { source: 'run', isCrit: context.isCrit });
      }

      // Finish ONLY when reaching full 1.00 km
      if (isRaceActive && playerRaceKm >= RACE_DISTANCE_KM) {
        this.finishRace('win');
      } else {
        this.renderRaceBanner();
      }
    },

    applySpellDamage(baseSpellDmgKm, spellElement) {
      if (!isRaceActive || baseSpellDmgKm <= 0) return;
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);
      if (Math.abs(gapMeters) > 120) return;

      let mult = 1.0;
      if (App.MagicEngine && App.MagicEngine.getElementalMultiplier) {
        mult = App.MagicEngine.getElementalMultiplier(spellElement, nem.weakElement, nem.resistElement).mult;
      }

      if (nem.traits.includes(`elem_ward_${spellElement}`)) mult *= 0.70;
      raceSessionMemory.spellHitsByElement[spellElement] = (raceSessionMemory.spellHitsByElement[spellElement] || 0) + 1;
      this.applyDamageToNemesis(baseSpellDmgKm * mult * 0.75, { source: 'spell', element: spellElement });
    },

    applyUltimateDamage(burstDamageKm) {
      if (!isRaceActive || burstDamageKm <= 0) return;
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      raceSessionMemory.ultHits += 1;
      const parryMult = nem.traits.includes('blade_parry') ? 0.75 : 1.0;
      this.applyDamageToNemesis(burstDamageKm * 0.70 * parryMult, { source: 'ultimate' });
    },

    applyDamageToNemesis(dmgKm, meta = {}) {
      if (!isRaceActive || dmgKm <= 0) return;
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);

      const reduction = (activeSkill && activeSkill.dmgReduction) ? (1 - activeSkill.dmgReduction) : 1.0;
      const effectiveDmg = dmgKm * reduction;

      nemesisHpRemainKm = Math.max(0, parseFloat((nemesisHpRemainKm - effectiveDmg).toFixed(3)));

      // Breaking Nemesis Guard triggers heavy Stagger (-30% speed for 18s) while race continues to 1.00 km!
      if (nemesisHpRemainKm <= 0.001) {
        guardBreaksCount += 1;
        const immuneStagger = activeSkill && activeSkill.id === 'glacial_glide';
        if (!immuneStagger) {
          staggerSecondsLeft = 18;
          activeSkill = null;
          App.core.showToast(`💥 เกราะ ${nem.name} แตก! คู่ปรับหมดแรง -30% นาน 18 วิ รีบสปรินต์เข้าเส้นชัย 1 กม.!`);
          App.core.speakVoice(`ทำลายเกราะคู่ปรับสำเร็จ คู่ปรับชะลอความเร็วลงแล้ว รีบเร่งฝีเท้าเข้าเส้นชัย`, true, 'combat');
        } else {
          App.core.showToast(`🧊 เกราะ ${nem.name} แตก แต่ Glacial Glide ต้านชะงักไว้ได้!`);
        }
        // Reset Guard bar for next clash while continuing the 1.00 km race
        nemesisHpRemainKm = nemesisMaxHpKm;
      }

      this.renderRaceBanner();
    },

    tickSecond() {
      if (raceCooldownSec > 0) raceCooldownSec--;
      if (playerDebuffs.dmgPenaltySec > 0) playerDebuffs.dmgPenaltySec--;
      if (playerDebuffs.critPenaltySec > 0) playerDebuffs.critPenaltySec--;

      if (!isRaceActive) return;

      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const flags = App.core?.getCombatFlags ? App.core.getCombatFlags() : {};
      if (flags.isFlowStateActive) raceSessionMemory.flowSeconds += 1;

      if (staggerSecondsLeft > 0) staggerSecondsLeft--;
      if (skillCooldowns.catchup > 0) skillCooldowns.catchup--;
      if (skillCooldowns.clash > 0) skillCooldowns.clash--;
      if (skillCooldowns.lead > 0) skillCooldowns.lead--;

      if (activeSkill) {
        activeSkill.timeLeft--;
        if (activeSkill.timeLeft <= 0) activeSkill = null;
      }

      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);

      // Situational Skill AI:
      // 1) Behind by > 45m -> Use Catch-Up Speed Skill
      // 2) Close / Even (<= 45m) -> Use Clash Attack Skill against Player
      // 3) Leading by > 40m -> Use Lead / Defensive Skill
      if (!activeSkill && staggerSecondsLeft <= 0) {
        if (gapMeters > 45 && skillCooldowns.catchup <= 0) {
          this.triggerSituationalSkill('catchup', nem, gs);
        } else if (Math.abs(gapMeters) <= 45 && skillCooldowns.clash <= 0) {
          this.triggerSituationalSkill('clash', nem, gs);
        } else if (gapMeters < -40 && skillCooldowns.lead <= 0) {
          this.triggerSituationalSkill('lead', nem, gs);
        }
      }

      // Advance Nemesis distance based on current speed multipliers
      let speedMult = 1.0;
      if (staggerSecondsLeft > 0) speedMult *= 0.70;
      if (activeSkill && activeSkill.speedBonus) speedMult *= (1 + activeSkill.speedBonus);
      if (nem.traits.includes('final_kick') && (nemesisRaceKm / RACE_DISTANCE_KM) >= 0.75) {
        speedMult *= 1.08;
      }

      const kmPerSec = (1 / (nemesisBasePaceDec * 60)) * speedMult;
      nemesisRaceKm += kmPerSec;

      if (nemesisRaceKm >= RACE_DISTANCE_KM) {
        this.finishRace('loss');
        return;
      }

      this.renderRaceBanner();
    },

    evolveNemesisAfterMatch(nem, outcome) {
      const gs = App.core?.getGameState();
      nem.level = Math.max(nem.level + 1, (gs?.level || 1) + 1);
      nem.skillLevel = Math.min(10, (nem.skillLevel || 1) + 1);

      if (outcome === 'win') {
        nem.losses = (nem.losses || 0) + 1;
        nem.winStreak = (nem.winStreak || 0) + 1;
        nem.lastOutcome = 'win';

        let learnedTraitId = null;
        let topElem = null;
        let topHits = 0;
        Object.keys(raceSessionMemory.spellHitsByElement).forEach(el => {
          if (raceSessionMemory.spellHitsByElement[el] > topHits) {
            topHits = raceSessionMemory.spellHitsByElement[el];
            topElem = el;
          }
        });

        if (topElem && topHits >= 2 && !nem.traits.includes(`elem_ward_${topElem}`)) {
          learnedTraitId = `elem_ward_${topElem}`;
          const candidates = ELEMENT_KEYS.filter(e => e !== topElem && e !== nem.resistElement);
          nem.weakElement = pickRandom(candidates);
        } else if (raceSessionMemory.ultHits >= 1 && !nem.traits.includes('blade_parry')) {
          learnedTraitId = 'blade_parry';
        } else if (raceSessionMemory.flowSeconds >= 20 && !nem.traits.includes('final_kick')) {
          learnedTraitId = 'final_kick';
        } else {
          const fallbackPool = ['quick_recovery', 'final_kick', 'blade_parry'].filter(id => !nem.traits.includes(id));
          if (fallbackPool.length > 0) learnedTraitId = pickRandom(fallbackPool);
        }

        if (learnedTraitId && App.NEMESIS_TRAITS[learnedTraitId]) {
          if (nem.traits.length >= 3) nem.traits.shift();
          nem.traits.push(learnedTraitId);
          const tInfo = App.NEMESIS_TRAITS[learnedTraitId];
          App.core.showToast(`🧬 ${nem.name} อัปเกรดสกิล Lv.${nem.skillLevel} & เรียนรู้: ${tInfo.icon} ${tInfo.name}!`);
        }

        const lv = Math.max(1, gs?.level || 1);
        const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
        nem.bountyExp = Math.floor(850 * Math.pow(1.22, Math.min(35, lv - 1)) * rank.bountyMult);
        nem.bountyGold = Math.floor(480 * Math.pow(1.18, Math.min(35, lv - 1)) * rank.bountyMult);
      } else {
        nem.wins = (nem.wins || 0) + 1;
        nem.winStreak = 0;
        nem.lastOutcome = 'loss';
        if (nem.rankIndex < App.NEMESIS_RANKS.length - 1) nem.rankIndex += 1;
        nem.bountyGold = Math.floor((nem.bountyGold || 500) * 1.35);
        nem.bountyExp = Math.floor((nem.bountyExp || 800) * 1.35);

        if (nem.traits.length < 3) {
          const pool = ['quick_recovery', 'final_kick', 'blade_parry'].filter(id => !nem.traits.includes(id));
          if (pool.length > 0) nem.traits.push(pickRandom(pool));
        }
      }
    },

    finishRace(outcome) {
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!gs || !nem) return;

      isRaceActive = false;
      activeSkill = null;
      playerDebuffs = { dmgPenaltySec: 0, critPenaltySec: 0 };
      raceCooldownSec = 300;
      const banner = document.getElementById('nemesis-race-banner');
      if (banner) banner.style.display = 'none';

      const dqNem = (gs.dailyQuests || []).find(q => q.id === 'dq_nemesis');
      if (dqNem) dqNem.current = Math.min(dqNem.target, dqNem.current + 1);

      if (outcome === 'win') {
        const breakBonusMult = 1 + (Math.min(3, guardBreaksCount) * 0.15);
        const rewardExp = Math.floor((nem.bountyExp || 850) * breakBonusMult);
        const rewardGold = Math.floor((nem.bountyGold || 480) * breakBonusMult);

        gs.gold += rewardGold;
        gs.chestsAvailable = (gs.chestsAvailable || 0) + 1;
        App.core.addExp(rewardExp);
        const droppedRune = App.core.rollRandomRuneDrop(true);

        const tomeElem = nem.element || 'dark';
        if (App.MagicEngine && App.MagicEngine.awardSpellTome) {
          App.MagicEngine.awardSpellTome(tomeElem, 1);
        }

        gs.statsTrack.nemesisWins = (gs.statsTrack.nemesisWins || 0) + 1;
        gs.statsTrack.nemesisKoWins = (gs.statsTrack.nemesisKoWins || 0) + guardBreaksCount;

        const ach1 = gs.achievements.find(a => a.id === 'ach_nemesis_first');
        if (ach1) ach1.current = Math.min(ach1.target, gs.statsTrack.nemesisWins);
        const ach5 = gs.achievements.find(a => a.id === 'ach_nemesis_5');
        if (ach5) ach5.current = Math.min(ach5.target, gs.statsTrack.nemesisWins);
        const achKo = gs.achievements.find(a => a.id === 'ach_nemesis_ko');
        if (achKo) achKo.current = Math.min(achKo.target, gs.statsTrack.nemesisKoWins || 0);

        App.core.triggerHaptic?.('bossDefeat');
        App.core.playSfx?.('chest');
        App.core.spawnFloatingText?.('🏁 ชนะ 1.00 กม.!', 'fct-gold');
        App.core.recordSessionLoot?.({
          exp: rewardExp,
          gold: rewardGold,
          chests: 1,
          runes: [droppedRune.name],
          tomes: [{ element: tomeElem, qty: 1 }]
        });

        App.core.showToast(`🏆 ชนะ ${nem.name} ระยะ 1.00 กม.! +${rewardExp.toLocaleString()} EXP, +${rewardGold.toLocaleString()}🪙, +🪨${droppedRune.name}`);
        App.core.speakVoice(`เข้าเส้นชัยหนึ่งกิโลเมตรชนะคู่ปรับ ${nem.name} สำเร็จ`, true, 'combat');

        this.evolveNemesisAfterMatch(nem, 'win');
      } else {
        this.evolveNemesisAfterMatch(nem, 'loss');
        const newRank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
        App.core.triggerHaptic?.('goblin');
        App.core.showToast(`💀 ${nem.name} เข้าเส้นชัย 1.00 กม. ก่อน! เลื่อนขั้นเป็น ${newRank.thName} (ค่าหัว ${nem.bountyGold.toLocaleString()}🪙)`);
        App.core.speakVoice(`คู่ปรับ ${nem.name} เข้าเส้นชัยหนึ่งกิโลเมตรไปก่อนแล้ว เตรียมตัวล้างแค้นในรอบหน้า`, true, 'combat');
      }

      App.core.saveGame();
      App.core.renderUI();
    },

    rerollNemesis() {
      const gs = App.core?.getGameState();
      if (!gs) return;
      if (isRaceActive) {
        App.core.showToast('ไม่สามารถเปลี่ยนคู่ปรับระหว่างกำลังแข่งได้');
        return;
      }
      const nextGen = ((gs.nemesis && gs.nemesis.generation) || 1) + 1;
      const curArch = gs.nemesis ? gs.nemesis.archetypeId : null;
      gs.nemesis = App.createDefaultNemesis(gs.level || 1, nextGen, curArch);
      App.core.saveGame();
      App.core.renderUI();
      App.core.showToast(`🥷 คู่ปรับคนใหม่: ${gs.nemesis.name} ${gs.nemesis.title}!`);
    },

    renderRaceBanner() {
      const banner = document.getElementById('nemesis-race-banner');
      if (!banner) return;
      if (!isRaceActive) {
        banner.style.display = 'none';
        return;
      }

      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);
      const pPct = Math.min(100, Math.max(0, (playerRaceKm / RACE_DISTANCE_KM) * 100));
      const nPct = Math.min(100, Math.max(0, (nemesisRaceKm / RACE_DISTANCE_KM) * 100));
      const hpPct = Math.min(100, Math.max(0, (nemesisHpRemainKm / Math.max(0.01, nemesisMaxHpKm)) * 100));
      const weakInfo = App.ELEMENT_DATABASE[nem.weakElement];

      banner.style.display = 'flex';
      banner.classList.toggle('clash-active', Math.abs(gapMeters) <= 45);
      banner.classList.toggle('stagger-active', staggerSecondsLeft > 0);

      const titleEl = document.getElementById('nemesis-race-title');
      const gapEl = document.getElementById('nemesis-race-gap');
      const playerPinEl = document.getElementById('nemesis-track-player');
      const rivalPinEl = document.getElementById('nemesis-track-rival');
      const hpFillEl = document.getElementById('nemesis-race-hp-fill');
      const statusEl = document.getElementById('nemesis-race-status');

      if (titleEl) {
        titleEl.textContent = `${nem.avatar} ${nem.name} • ${playerRaceKm.toFixed(2)} / 1.00 กม.`;
      }
      if (gapEl) {
        if (gapMeters > 5) {
          gapEl.textContent = `นำ +${gapMeters} ม.`;
          gapEl.className = 'nemesis-gap-badge ahead';
        } else if (gapMeters < -5) {
          gapEl.textContent = `ตาม ${gapMeters} ม.`;
          gapEl.className = 'nemesis-gap-badge behind';
        } else {
          gapEl.textContent = `สูสี ${gapMeters >= 0 ? '+' : ''}${gapMeters} ม.`;
          gapEl.className = 'nemesis-gap-badge clash';
        }
      }
      if (playerPinEl) playerPinEl.style.left = `${pPct}%`;
      if (rivalPinEl) rivalPinEl.style.left = `${nPct}%`;
      if (hpFillEl) hpFillEl.style.width = `${hpPct}%`;

      if (statusEl) {
        const weakTxt = weakInfo ? `แพ้ ${weakInfo.icon}${weakInfo.name}` : '';
        if (staggerSecondsLeft > 0) {
          statusEl.textContent = `💥 เกราะแตก! คู่ปรับช้าลง -30% (${staggerSecondsLeft}s)`;
        } else if (activeSkill) {
          statusEl.textContent = `${activeSkill.icon} สกิลทำงาน: ${activeSkill.name} (${activeSkill.timeLeft}s)`;
        } else if (Math.abs(gapMeters) <= 45) {
          statusEl.textContent = `⚔️ ระยะปะทะ (≤45ม.) โจมตีทำลายเกราะได้ • ${weakTxt}`;
        } else {
          statusEl.textContent = `${rank.thName} • เพซ ${formatPaceFromDec(nemesisBasePaceDec)} • ${weakTxt}`;
        }
      }
    },

    renderProfileCard() {
      const container = document.getElementById('nemesis-profile-body');
      if (!container) return;

      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const arch = getArchetypeById(nem.archetypeId);
      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
      const mainEl = App.ELEMENT_DATABASE[nem.element];
      const weakEl = App.ELEMENT_DATABASE[nem.weakElement];

      const traitsHtml = nem.traits.length > 0
        ? nem.traits.map(tid => {
            const t = App.NEMESIS_TRAITS[tid];
            return t ? `<span class="nemesis-trait-pill" title="${t.desc}">${t.icon} ${t.name}</span>` : '';
          }).join('')
        : '<span class="nemesis-trait-empty">ยังไม่เรียนรู้ทักษะแก้ทาง</span>';

      const skillsHtml = ['catchup', 'clash', 'lead'].map(slot => {
        const sk = arch.skills[slot];
        return `
          <div class="nemesis-skill-row">
            <span class="nemesis-skill-icon">${sk.icon}</span>
            <div class="nemesis-skill-info">
              <div class="nemesis-skill-name">${sk.name} <span class="nemesis-skill-cond">${sk.triggerDesc}</span></div>
              <div class="nemesis-skill-desc">${sk.desc}</div>
            </div>
          </div>
        `;
      }).join('');

      container.innerHTML = `
        <div class="nemesis-profile-top">
          <div class="nemesis-avatar-box">${nem.avatar}</div>
          <div class="nemesis-info-col">
            <div class="nemesis-name-row">
              <span class="nemesis-name">${nem.name}</span>
              <span class="nemesis-rank-tag">${rank.thName} • LV.${nem.level}</span>
            </div>
            <div class="nemesis-title-sub">${nem.title} • สกิล Lv.${nem.skillLevel || 1}</div>
            <div class="nemesis-elem-row">
              ${mainEl ? `<span class="elem-badge ${mainEl.cssClass}">${mainEl.icon} ${mainEl.name}</span>` : ''}
              ${weakEl ? `<span class="elem-weak-tag">แพ้ ${weakEl.icon} ${weakEl.name}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="nemesis-stats-strip">
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">ชนะ / แพ้</span>
            <span class="ns-val">${nem.losses || 0} / ${nem.wins || 0}</span>
          </div>
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">ระยะดวล</span>
            <span class="ns-val">1.00 กม.</span>
          </div>
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">ค่าหัว</span>
            <span class="ns-val" style="color: var(--gold-glow);">🪙 ${(nem.bountyGold || 0).toLocaleString()}</span>
          </div>
        </div>
        <div class="nemesis-skills-list">${skillsHtml}</div>
        <div class="nemesis-traits-box">
          <span class="nemesis-traits-lbl">🧬 วิวัฒนาการแก้ทาง (${nem.traits.length}/3):</span>
          <div class="nemesis-traits-list">${traitsHtml}</div>
        </div>
        <div class="nemesis-actions-row">
          <button type="button" class="btn-nemesis-challenge" id="btn-nemesis-challenge" ${isRaceActive ? 'disabled' : ''}>
            ${isRaceActive ? '⚔️ กำลังดวล 1 กม.' : '⚔️ ท้าดวล 1.0 กม.'}
          </button>
          <button type="button" class="btn-nemesis-reroll" id="btn-nemesis-reroll" ${isRaceActive ? 'disabled' : ''}>
            🔄 เปลี่ยนคู่ปรับ
          </button>
        </div>
      `;

      const challengeBtn = document.getElementById('btn-nemesis-challenge');
      const rerollBtn = document.getElementById('btn-nemesis-reroll');
      if (challengeBtn) {
        challengeBtn.addEventListener('click', () => {
          if (App.core?.switchTab) App.core.switchTab('tab-hunt');
          this.startRace(true);
        });
      }
      if (rerollBtn) {
        rerollBtn.addEventListener('click', () => this.rerollNemesis());
      }
    }
  };
})();
