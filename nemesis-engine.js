// ShadowStrider: Dark Run RPG - Module 7: Nemesis Rival Racing & Adaptive Evolution Engine
(function () {
  'use strict';

  const App = window.ShadowStriderApp = window.ShadowStriderApp || {};

  const RIVAL_FIRST_NAMES = [
    'Vexor', 'Kaelen', 'Malrik', 'Nyxen', 'Draven',
    'Sylas', 'Valkor', 'Zareth', 'Morwen', 'Riven'
  ];

  const RIVAL_TITLES = [
    'the Crimson Strider',
    'the Eclipse Runner',
    'the Phantom Pacer',
    'the Ash Stalker',
    'the Iron Sprinter',
    'the Void Chaser'
  ];

  const RIVAL_AVATARS = ['🥷', '🧛', '⚔️', '💀', '🦊', '🦅'];

  App.NEMESIS_RANKS = [
    { id: 'stalker', name: 'Shadow Stalker', thName: 'นักสะกดรอยเงา', paceBoostPct: 0.02, bountyMult: 1.0, raceKm: 1.0, hpMult: 0.55 },
    { id: 'hunter', name: 'Abyssal Hunter', thName: 'นักล่าอเวจี', paceBoostPct: 0.035, bountyMult: 1.45, raceKm: 1.5, hpMult: 0.85 },
    { id: 'warlord', name: 'Dread Warlord', thName: 'ขุนพลทมิฬ', paceBoostPct: 0.05, bountyMult: 2.0, raceKm: 2.0, hpMult: 1.20 },
    { id: 'eternal', name: 'Eternal Nemesis', thName: 'คู่ปรับนิรันดร์', paceBoostPct: 0.065, bountyMult: 2.8, raceKm: 2.5, hpMult: 1.60 }
  ];

  App.NEMESIS_TRAITS = {
    elem_ward_earth: { id: 'elem_ward_earth', name: 'เกราะศิลาต้านดิน', icon: '🌍', desc: 'ลดดาเมจเวทดิน 30%', resistElem: 'earth' },
    elem_ward_ice: { id: 'elem_ward_ice', name: 'ม่านต้านเหมันต์', icon: '❄️', desc: 'ลดดาเมจเวทน้ำแข็ง 30%', resistElem: 'ice' },
    elem_ward_fire: { id: 'elem_ward_fire', name: 'เกราะกันเพลิงนรก', icon: '🔥', desc: 'ลดดาเมจเวทไฟ 30%', resistElem: 'fire' },
    elem_ward_lightning: { id: 'elem_ward_lightning', name: 'สายล่อฟ้าอเวจี', icon: '⚡', desc: 'ลดดาเมจเวทสายฟ้า 30%', resistElem: 'lightning' },
    elem_ward_light: { id: 'elem_ward_light', name: 'เงาหักเหแสง', icon: '✨', desc: 'ลดดาเมจเวทแสง 30%', resistElem: 'light' },
    elem_ward_dark: { id: 'elem_ward_dark', name: 'เกราะความมืด', icon: '🌑', desc: 'ลดดาเมจเวทความมืด 30%', resistElem: 'dark' },
    blade_parry: { id: 'blade_parry', name: 'ปัดป้องคมดาบ', icon: '🛡️', desc: 'ลดดาเมจท่าไม้ตาย Shadow Slash 25%' },
    final_kick: { id: 'final_kick', name: 'สปรินต์ช่วงท้าย', icon: '💨', desc: 'เร่งความเร็ว +8% ในช่วง 25% สุดท้ายของเส้นชัย' },
    blood_surge: { id: 'blood_surge', name: 'คลั่งเร่งฝีเท้า', icon: '🩸', desc: 'เข้าสู่จังหวะ Surge บ่อยขึ้นและนานขึ้น' },
    iron_stride: { id: 'iron_stride', name: 'ก้าวเหล็กฟื้นพลัง', icon: '⚙️', desc: 'ฟื้นฟู HP เล็กน้อยเมื่อนำห่างผู้เล่นเกิน 60 ม.' }
  };

  const ELEMENT_KEYS = ['earth', 'ice', 'fire', 'lightning', 'light', 'dark'];

  // Runtime active race state
  let isRaceActive = false;
  let raceTargetKm = 1.0;
  let playerRaceStartKm = 0.0;
  let playerRaceKm = 0.0;
  let nemesisRaceKm = 0.0;
  let nemesisBasePaceDec = 6.5; // min/km
  let nemesisMaxHpKm = 0.55;
  let nemesisHpRemainKm = 0.55;
  let nextStaggerHpThreshold = 0.65;
  let staggerSecondsLeft = 0;
  let surgeSecondsLeft = 0;
  let surgeCooldownSec = 35;
  let raceCooldownSec = 0;
  let lastAutoTriggerKm = 0.0;
  let raceSessionMemory = {
    spellHitsByElement: { earth: 0, ice: 0, fire: 0, lightning: 0, light: 0, dark: 0 },
    ultHits: 0,
    flowSeconds: 0
  };
  let lastGapAnnounceState = 'even'; // 'ahead' | 'behind' | 'clash' | 'even'

  function pickRandom(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function pickWeaknessAndResist(mainElem) {
    const others = ELEMENT_KEYS.filter(k => k !== mainElem);
    const weak = pickRandom(others);
    return { weakElement: weak, resistElement: mainElem };
  }

  App.createDefaultNemesis = function (playerLevel = 1, generation = 1) {
    const lv = Math.max(1, playerLevel || 1);
    const elem = pickRandom(ELEMENT_KEYS);
    const { weakElement, resistElement } = pickWeaknessAndResist(elem);
    const baseExp = Math.floor(800 * Math.pow(1.22, lv - 1));
    const baseGold = Math.floor(450 * Math.pow(1.18, lv - 1));

    return {
      name: pickRandom(RIVAL_FIRST_NAMES),
      title: pickRandom(RIVAL_TITLES),
      avatar: pickRandom(RIVAL_AVATARS),
      rankIndex: 0,
      level: lv,
      wins: 0,
      losses: 0,
      winStreak: 0,
      bountyGold: baseGold,
      bountyExp: baseExp,
      element: elem,
      weakElement,
      resistElement,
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
      if (!gs.nemesis || !gs.nemesis.name) {
        gs.nemesis = App.createDefaultNemesis(gs.level || 1, 1);
      }
      if (!Array.isArray(gs.nemesis.traits)) gs.nemesis.traits = [];
      if (typeof gs.nemesis.rankIndex !== 'number') gs.nemesis.rankIndex = 0;
      gs.nemesis.rankIndex = Math.max(0, Math.min(App.NEMESIS_RANKS.length - 1, gs.nemesis.rankIndex));
      gs.nemesis.level = Math.max(gs.nemesis.level || 1, gs.level || 1);
      return gs.nemesis;
    },

    isRaceActive() {
      return isRaceActive;
    },

    getRaceSnapshot() {
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);
      return {
        isRaceActive,
        raceTargetKm,
        playerRaceKm,
        nemesisRaceKm,
        gapMeters,
        inClashZone: isRaceActive && Math.abs(gapMeters) <= 50,
        staggerSecondsLeft,
        surgeSecondsLeft,
        nemesisHpRemainKm,
        nemesisMaxHpKm,
        nemesis: nem
      };
    },

    resetSessionRace() {
      isRaceActive = false;
      playerRaceKm = 0;
      nemesisRaceKm = 0;
      staggerSecondsLeft = 0;
      surgeSecondsLeft = 0;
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
        baselinePace = 6.5; // Default comfortable running pace 6'30"/km
      }

      // Nemesis runs slightly faster than player's baseline pace based on rank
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
        if (manual) App.core.showToast('⚔️ กำลังแข่งขันกับคู่ปรับ Nemesis อยู่แล้ว!');
        return;
      }

      const nem = this.ensureNemesisState(gs);
      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];

      nem.level = Math.max(nem.level || 1, gs.level || 1);
      nemesisBasePaceDec = await this.computeAdaptivePaceDec();
      raceTargetKm = rank.raceKm;
      playerRaceStartKm = App.core.getRunDistanceKm ? App.core.getRunDistanceKm() : 0;
      playerRaceKm = 0.0;
      nemesisRaceKm = 0.02; // Slight 20m head start for dramatic chase

      const levelHpScale = 1 + ((nem.level - 1) * 0.10);
      nemesisMaxHpKm = parseFloat((rank.hpMult * levelHpScale).toFixed(2));
      nemesisHpRemainKm = nemesisMaxHpKm;
      nextStaggerHpThreshold = 0.65;
      staggerSecondsLeft = 0;
      surgeSecondsLeft = 0;
      surgeCooldownSec = nem.traits.includes('blood_surge') ? 28 : 42;
      lastGapAnnounceState = 'even';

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
      App.core.showToast(`🥷 คู่ปรับ ${nem.name} (${rank.thName}) ท้าวิ่งแข่ง ${raceTargetKm.toFixed(1)} กม.! เพซเป้าหมาย ${paceStr}`);
      App.core.speakVoice(`คู่ปรับแห่งเงา ${nem.name} ปรากฏตัว ท้าดวลวิ่งแข่งระยะ ${raceTargetKm} กิโลเมตร จงเร่งฝีเท้าเอาชนะให้ได้`, true, 'combat');

      this.renderRaceBanner();
      this.renderProfileCard();
    },

    onPlayerDistanceDelta(distanceDeltaKm, baseDamageKm, context = {}) {
      const gs = App.core?.getGameState();
      if (!gs || distanceDeltaKm <= 0) return;

      const runDist = App.core.getRunDistanceKm ? App.core.getRunDistanceKm() : 0;

      // Auto-trigger Nemesis encounter periodically during real runs
      if (!isRaceActive && raceCooldownSec <= 0 && (runDist - lastAutoTriggerKm) >= 1.5) {
        if (Math.random() < 0.40) {
          lastAutoTriggerKm = runDist;
          this.startRace(false);
          return;
        } else {
          lastAutoTriggerKm = runDist - 0.8; // Re-roll sooner
        }
      }

      if (!isRaceActive) return;

      playerRaceKm = Math.max(0, runDist - playerRaceStartKm);
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);

      // Clash Zone: within 50m of Rival, running damage hits Nemesis HP/Guard!
      if (Math.abs(gapMeters) <= 50 && baseDamageKm > 0) {
        const clashDmg = baseDamageKm * 0.85;
        this.applyDamageToNemesis(clashDmg, { source: 'run', isCrit: context.isCrit });
      }

      if (isRaceActive && playerRaceKm >= raceTargetKm) {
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
      // Spells reach up to 120m away during a race
      if (Math.abs(gapMeters) > 120) return;

      let mult = 1.0;
      if (App.MagicEngine && App.MagicEngine.getElementalMultiplier) {
        mult = App.MagicEngine.getElementalMultiplier(spellElement, nem.weakElement, nem.resistElement).mult;
      }

      // Check evolved elemental ward trait
      const wardId = `elem_ward_${spellElement}`;
      if (nem.traits.includes(wardId)) {
        mult *= 0.70;
      }

      raceSessionMemory.spellHitsByElement[spellElement] = (raceSessionMemory.spellHitsByElement[spellElement] || 0) + 1;
      const finalDmg = baseSpellDmgKm * mult * 0.75;
      this.applyDamageToNemesis(finalDmg, { source: 'spell', element: spellElement, isWeak: mult >= 1.5 });
    },

    applyUltimateDamage(burstDamageKm) {
      if (!isRaceActive || burstDamageKm <= 0) return;
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      raceSessionMemory.ultHits += 1;
      const parryMult = nem.traits.includes('blade_parry') ? 0.75 : 1.0;
      const finalDmg = burstDamageKm * 0.70 * parryMult;
      this.applyDamageToNemesis(finalDmg, { source: 'ultimate', forceStagger: true });
    },

    applyDamageToNemesis(dmgKm, meta = {}) {
      if (!isRaceActive || dmgKm <= 0) return;
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);

      nemesisHpRemainKm = Math.max(0, parseFloat((nemesisHpRemainKm - dmgKm).toFixed(3)));
      const hpRatio = nemesisHpRemainKm / Math.max(0.01, nemesisMaxHpKm);

      if (meta.forceStagger || meta.isWeak || hpRatio <= nextStaggerHpThreshold) {
        if (hpRatio <= nextStaggerHpThreshold) {
          nextStaggerHpThreshold = Math.max(0, nextStaggerHpThreshold - 0.35);
        }
        if (staggerSecondsLeft <= 3) {
          staggerSecondsLeft = 15;
          surgeSecondsLeft = 0;
          App.core.showToast(`💥 โจมตี ${nem.name} ชะงัก! ความเร็วคู่ปรับลดลง 25% นาน 15 วิ`);
          App.core.speakVoice(`โจมตีคู่ปรับชะงักแล้ว เร่งฝีเท้าแซงขึ้นหน้าเลย`, false, 'combat');
        }
      }

      if (nemesisHpRemainKm <= 0.001) {
        this.finishRace('ko');
      } else {
        this.renderRaceBanner();
      }
    },

    tickSecond() {
      if (raceCooldownSec > 0) raceCooldownSec--;
      if (!isRaceActive) return;

      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const flags = App.core?.getCombatFlags ? App.core.getCombatFlags() : {};
      if (flags.isFlowStateActive) {
        raceSessionMemory.flowSeconds += 1;
      }

      if (staggerSecondsLeft > 0) staggerSecondsLeft--;
      if (surgeSecondsLeft > 0) surgeSecondsLeft--;

      // Surge trigger
      if (staggerSecondsLeft <= 0 && surgeSecondsLeft <= 0) {
        surgeCooldownSec--;
        if (surgeCooldownSec <= 0) {
          const hasBloodSurge = nem.traits.includes('blood_surge');
          surgeSecondsLeft = hasBloodSurge ? 22 : 16;
          surgeCooldownSec = hasBloodSurge ? 38 : 52;
          App.core.showToast(`🔥 ${nem.name} เร่งสปีด (SURGE)! ระวังโดนแซง!`);
          App.core.speakVoice(`คู่ปรับ ${nem.name} กำลังเร่งฝีเท้าแซงขึ้นหน้า`, false, 'combat');
        }
      }

      // Compute Nemesis current speed (km per second)
      let speedMult = 1.0;
      if (staggerSecondsLeft > 0) speedMult *= 0.75;
      if (surgeSecondsLeft > 0) speedMult *= 1.10;
      if (nem.traits.includes('final_kick') && (nemesisRaceKm / raceTargetKm) >= 0.75) {
        speedMult *= 1.08;
      }

      const kmPerSec = (1 / (nemesisBasePaceDec * 60)) * speedMult;
      nemesisRaceKm += kmPerSec;

      // Iron Stride trait: small HP regen if Rival is > 60m ahead
      const gapMeters = Math.round((playerRaceKm - nemesisRaceKm) * 1000);
      if (nem.traits.includes('iron_stride') && gapMeters < -60 && nemesisHpRemainKm < nemesisMaxHpKm) {
        nemesisHpRemainKm = Math.min(nemesisMaxHpKm, nemesisHpRemainKm + 0.002);
      }

      // Voice cues on lead changes
      if (Math.abs(gapMeters) <= 50 && lastGapAnnounceState !== 'clash') {
        lastGapAnnounceState = 'clash';
      } else if (gapMeters > 70 && lastGapAnnounceState !== 'ahead') {
        lastGapAnnounceState = 'ahead';
      } else if (gapMeters < -70 && lastGapAnnounceState !== 'behind') {
        lastGapAnnounceState = 'behind';
      }

      if (nemesisRaceKm >= raceTargetKm) {
        this.finishRace('loss');
        return;
      }

      this.renderRaceBanner();
    },

    evolveNemesisAfterMatch(nem, outcome) {
      const gs = App.core?.getGameState();
      nem.level = Math.max(nem.level + 1, (gs?.level || 1) + 1);

      if (outcome === 'win' || outcome === 'ko') {
        nem.losses = (nem.losses || 0) + 1;
        nem.winStreak = (nem.winStreak || 0) + 1;
        nem.lastOutcome = outcome;

        // Learn from how the player defeated them
        let learnedTraitId = null;

        // 1. Check most used spell element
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
          // Also rotate weakness away from that element
          const candidates = ELEMENT_KEYS.filter(e => e !== topElem && e !== nem.resistElement);
          nem.weakElement = pickRandom(candidates);
        } else if (raceSessionMemory.ultHits >= 1 && !nem.traits.includes('blade_parry')) {
          learnedTraitId = 'blade_parry';
        } else if (raceSessionMemory.flowSeconds >= 20 && !nem.traits.includes('final_kick')) {
          learnedTraitId = 'final_kick';
        } else {
          const fallbackPool = ['blood_surge', 'iron_stride', 'final_kick', 'blade_parry']
            .filter(id => !nem.traits.includes(id));
          if (fallbackPool.length > 0) learnedTraitId = pickRandom(fallbackPool);
        }

        if (learnedTraitId && App.NEMESIS_TRAITS[learnedTraitId]) {
          if (nem.traits.length >= 3) {
            nem.traits.shift(); // Replace oldest trait to keep max 3
          }
          nem.traits.push(learnedTraitId);
          const tInfo = App.NEMESIS_TRAITS[learnedTraitId];
          App.core.showToast(`🧬 ${nem.name} พัฒนาตัวและเรียนรู้ทักษะใหม่: ${tInfo.icon} ${tInfo.name}!`);
        }

        // Recalculate fresh bounty scaled to player level
        const lv = Math.max(1, gs?.level || 1);
        const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
        nem.bountyExp = Math.floor(850 * Math.pow(1.22, lv - 1) * rank.bountyMult);
        nem.bountyGold = Math.floor(480 * Math.pow(1.18, lv - 1) * rank.bountyMult);
      } else {
        // Nemesis won -> promote Rank & increase Bounty!
        nem.wins = (nem.wins || 0) + 1;
        nem.winStreak = 0;
        nem.lastOutcome = 'loss';
        if (nem.rankIndex < App.NEMESIS_RANKS.length - 1) {
          nem.rankIndex += 1;
        }
        nem.bountyGold = Math.floor((nem.bountyGold || 500) * 1.35);
        nem.bountyExp = Math.floor((nem.bountyExp || 800) * 1.35);

        if (nem.traits.length < 3) {
          const pool = ['blood_surge', 'final_kick', 'iron_stride'].filter(id => !nem.traits.includes(id));
          if (pool.length > 0) nem.traits.push(pickRandom(pool));
        }
      }
    },

    finishRace(outcome) {
      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!gs || !nem) return;

      isRaceActive = false;
      raceCooldownSec = 300; // 5 min cooldown before next auto-trigger
      const banner = document.getElementById('nemesis-race-banner');
      if (banner) banner.style.display = 'none';

      // Daily Quest progress
      const dqNem = (gs.dailyQuests || []).find(q => q.id === 'dq_nemesis');
      if (dqNem) dqNem.current = Math.min(dqNem.target, dqNem.current + 1);

      if (outcome === 'win' || outcome === 'ko') {
        const koMult = outcome === 'ko' ? 1.30 : 1.0;
        const rewardExp = Math.floor((nem.bountyExp || 800) * koMult);
        const rewardGold = Math.floor((nem.bountyGold || 500) * koMult);

        gs.gold += rewardGold;
        gs.chestsAvailable = (gs.chestsAvailable || 0) + 1;
        App.core.addExp(rewardExp);
        const droppedRune = App.core.rollRandomRuneDrop(true);

        const tomeElem = nem.element || 'dark';
        if (App.MagicEngine && App.MagicEngine.awardSpellTome) {
          App.MagicEngine.awardSpellTome(tomeElem, 1);
        }

        gs.statsTrack.nemesisWins = (gs.statsTrack.nemesisWins || 0) + 1;
        if (outcome === 'ko') {
          gs.statsTrack.nemesisKoWins = (gs.statsTrack.nemesisKoWins || 0) + 1;
        }

        const ach1 = gs.achievements.find(a => a.id === 'ach_nemesis_first');
        if (ach1) ach1.current = Math.min(ach1.target, gs.statsTrack.nemesisWins);
        const ach5 = gs.achievements.find(a => a.id === 'ach_nemesis_5');
        if (ach5) ach5.current = Math.min(ach5.target, gs.statsTrack.nemesisWins);
        const achKo = gs.achievements.find(a => a.id === 'ach_nemesis_ko');
        if (achKo) achKo.current = Math.min(achKo.target, gs.statsTrack.nemesisKoWins || 0);

        App.core.triggerHaptic?.('bossDefeat');
        App.core.playSfx?.('chest');
        App.core.spawnFloatingText?.(outcome === 'ko' ? '🏆 RIVAL KO!' : '🏁 ชนะคู่ปรับ!', 'fct-gold');
        App.core.recordSessionLoot?.({
          exp: rewardExp,
          gold: rewardGold,
          chests: 1,
          runes: [droppedRune.name],
          tomes: [{ element: tomeElem, qty: 1 }]
        });

        const winLabel = outcome === 'ko' ? 'น็อกเอาต์กลางสนาม (KO)' : 'เข้าเส้นชัยชนะ';
        App.core.showToast(`🏆 ${winLabel} ${nem.name}! +${rewardExp.toLocaleString()} EXP, +${rewardGold.toLocaleString()}🪙, +🪨${droppedRune.name}`);
        App.core.speakVoice(`ชนะการแข่งขันคู่ปรับ ${nem.name} สำเร็จ ได้รับรางวัลค่าหัวและหินรูน ${droppedRune.name}`, true, 'combat');

        this.evolveNemesisAfterMatch(nem, outcome);
      } else {
        this.evolveNemesisAfterMatch(nem, 'loss');
        const newRank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
        App.core.triggerHaptic?.('goblin');
        App.core.showToast(`💀 พ่ายแพ้ให้ ${nem.name}! คู่ปรับเลื่อนขั้นเป็น ${newRank.thName} (ค่าหัวพุ่งเป็น ${nem.bountyGold.toLocaleString()}🪙)`);
        App.core.speakVoice(`คู่ปรับ ${nem.name} เข้าเส้นชัยไปก่อน และแข็งแกร่งขึ้นแล้ว เตรียมตัวล้างแค้นในรอบหน้า`, true, 'combat');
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
      gs.nemesis = App.createDefaultNemesis(gs.level || 1, nextGen);
      App.core.saveGame();
      App.core.renderUI();
      App.core.showToast(`🥷 พบคู่ปรับคนใหม่: ${gs.nemesis.name} ${gs.nemesis.title}!`);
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
      const pPct = Math.min(100, Math.max(0, (playerRaceKm / raceTargetKm) * 100));
      const nPct = Math.min(100, Math.max(0, (nemesisRaceKm / raceTargetKm) * 100));
      const hpPct = Math.min(100, Math.max(0, (nemesisHpRemainKm / Math.max(0.01, nemesisMaxHpKm)) * 100));
      const weakInfo = App.ELEMENT_DATABASE[nem.weakElement];

      banner.style.display = 'flex';
      banner.classList.toggle('clash-active', Math.abs(gapMeters) <= 50);
      banner.classList.toggle('surge-active', surgeSecondsLeft > 0);
      banner.classList.toggle('stagger-active', staggerSecondsLeft > 0);

      const titleEl = document.getElementById('nemesis-race-title');
      const gapEl = document.getElementById('nemesis-race-gap');
      const playerPinEl = document.getElementById('nemesis-track-player');
      const rivalPinEl = document.getElementById('nemesis-track-rival');
      const hpFillEl = document.getElementById('nemesis-race-hp-fill');
      const statusEl = document.getElementById('nemesis-race-status');

      if (titleEl) {
        titleEl.textContent = `${nem.avatar} ${nem.name} (${rank.thName} LV.${nem.level})`;
      }
      if (gapEl) {
        if (gapMeters > 5) {
          gapEl.textContent = `นำหน้า +${gapMeters} ม.`;
          gapEl.className = 'nemesis-gap-badge ahead';
        } else if (gapMeters < -5) {
          gapEl.textContent = `ตามหลัง ${gapMeters} ม.`;
          gapEl.className = 'nemesis-gap-badge behind';
        } else {
          gapEl.textContent = `สูสี (${gapMeters >= 0 ? '+' : ''}${gapMeters} ม.)`;
          gapEl.className = 'nemesis-gap-badge clash';
        }
      }
      if (playerPinEl) playerPinEl.style.left = `${pPct}%`;
      if (rivalPinEl) rivalPinEl.style.left = `${nPct}%`;
      if (hpFillEl) hpFillEl.style.width = `${hpPct}%`;

      if (statusEl) {
        const weakTxt = weakInfo ? `แพ้ ${weakInfo.icon}${weakInfo.name}` : '';
        if (staggerSecondsLeft > 0) {
          statusEl.textContent = `💥 คู่ปรับชะงัก -25% (${staggerSecondsLeft}s) • ${playerRaceKm.toFixed(2)}/${raceTargetKm.toFixed(1)} กม.`;
        } else if (surgeSecondsLeft > 0) {
          statusEl.textContent = `🔥 คู่ปรับเร่งสปีด! (${surgeSecondsLeft}s) • ${weakTxt}`;
        } else if (Math.abs(gapMeters) <= 50) {
          statusEl.textContent = `⚔️ ระยะปะทะ! โจมตีลด HP ได้ • ${weakTxt} • ${playerRaceKm.toFixed(2)}/${raceTargetKm.toFixed(1)} กม.`;
        } else {
          statusEl.textContent = `🏁 เป้าหมาย ${raceTargetKm.toFixed(1)} กม. • เพซคู่ปรับ ${formatPaceFromDec(nemesisBasePaceDec)} • ${weakTxt}`;
        }
      }
    },

    renderProfileCard() {
      const container = document.getElementById('nemesis-profile-body');
      if (!container) return;

      const gs = App.core?.getGameState();
      const nem = this.ensureNemesisState(gs);
      if (!nem) return;

      const rank = App.NEMESIS_RANKS[nem.rankIndex] || App.NEMESIS_RANKS[0];
      const mainEl = App.ELEMENT_DATABASE[nem.element];
      const weakEl = App.ELEMENT_DATABASE[nem.weakElement];

      const traitsHtml = nem.traits.length > 0
        ? nem.traits.map(tid => {
            const t = App.NEMESIS_TRAITS[tid];
            return t ? `<span class="nemesis-trait-pill" title="${t.desc}">${t.icon} ${t.name}</span>` : '';
          }).join('')
        : '<span class="nemesis-trait-empty">ยังไม่เรียนรู้ทักษะแก้ทาง (จะพัฒนาหลังแข่งกับคุณ)</span>';

      container.innerHTML = `
        <div class="nemesis-profile-top">
          <div class="nemesis-avatar-box">${nem.avatar}</div>
          <div class="nemesis-info-col">
            <div class="nemesis-name-row">
              <span class="nemesis-name">${nem.name}</span>
              <span class="nemesis-rank-tag">${rank.thName} • LV.${nem.level}</span>
            </div>
            <div class="nemesis-title-sub">${nem.title} (รุ่นที่ ${nem.generation || 1})</div>
            <div class="nemesis-elem-row">
              ${mainEl ? `<span class="elem-badge ${mainEl.cssClass}">${mainEl.icon} ธาตุ${mainEl.name}</span>` : ''}
              ${weakEl ? `<span class="elem-weak-tag">แพ้ทาง: ${weakEl.icon} ${weakEl.name}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="nemesis-stats-strip">
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">สถิติคุณ (ชนะ/แพ้)</span>
            <span class="ns-val">${nem.losses || 0} / ${nem.wins || 0}</span>
          </div>
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">ระยะดวล</span>
            <span class="ns-val">${rank.raceKm.toFixed(1)} กม.</span>
          </div>
          <div class="nemesis-stat-cell">
            <span class="ns-lbl">ค่าหัวปัจจุบัน</span>
            <span class="ns-val" style="color: var(--gold-glow);">🪙 ${(nem.bountyGold || 0).toLocaleString()}</span>
          </div>
        </div>
        <div class="nemesis-traits-box">
          <span class="nemesis-traits-lbl">🧬 วิวัฒนาการที่เรียนรู้จากคุณ (${nem.traits.length}/3):</span>
          <div class="nemesis-traits-list">${traitsHtml}</div>
        </div>
        <div class="nemesis-actions-row">
          <button type="button" class="btn-nemesis-challenge" id="btn-nemesis-challenge" ${isRaceActive ? 'disabled' : ''}>
            ${isRaceActive ? '⚔️ กำลังดวลอยู่...' : '⚔️ ท้าดวลวิ่งแข่งตอนนี้'}
          </button>
          <button type="button" class="btn-nemesis-reroll" id="btn-nemesis-reroll" ${isRaceActive ? 'disabled' : ''}>
            🔄 สุ่มคู่ปรับใหม่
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
