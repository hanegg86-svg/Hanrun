// ShadowStrider: Dark Run RPG - Module 6: IndexedDB, GPS, BLE, Voice & UI Renderer
(async function () {
  'use strict';

  const App = window.ShadowStriderApp = window.ShadowStriderApp || {};
  const ELEMENT_DATABASE = App.ELEMENT_DATABASE;
  const SET_DATABASE = App.SET_DATABASE;
  const RUNE_DATABASE = App.RUNE_DATABASE;
  const RUNEWORD_DATABASE = App.RUNEWORD_DATABASE;
  const BOSS_DATABASE = App.BOSS_DATABASE;
  const ROAMING_MONSTER_DATABASE = App.ROAMING_MONSTER_DATABASE;
  const ITEM_NAMES = App.ITEM_NAMES;
  const getBossMaxHp = App.getBossMaxHp;
  const getTitleForLevel = App.getTitleForLevel;
  const generateDailyQuests = App.generateDailyQuests;
  const generateAchievements = App.generateAchievements;

  // --- IndexedDB Database Layer ---
  const DB_NAME = 'ShadowStriderDB';
  const DB_VERSION = 1;
  const STORE_PLAYER = 'player_state';
  const STORE_HISTORY = 'run_history';

  const DB = {
    db: null,
    async init() {
      if (this.db) return this.db;
      return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE_PLAYER)) {
            db.createObjectStore(STORE_PLAYER, { keyPath: 'key' });
          }
          if (!db.objectStoreNames.contains(STORE_HISTORY)) {
            const histStore = db.createObjectStore(STORE_HISTORY, { keyPath: 'id', autoIncrement: true });
            histStore.createIndex('timestamp', 'timestamp', { unique: false });
          }
        };
        req.onsuccess = (e) => {
          this.db = e.target.result;
          if (navigator.storage && navigator.storage.persist) {
            navigator.storage.persist().catch(() => {});
          }
          resolve(this.db);
        };
        req.onerror = (e) => reject(e.target.error);
      });
    },
    async getPlayerState() {
      const db = await this.init();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_PLAYER, 'readonly');
        const store = tx.objectStore(STORE_PLAYER);
        const req = store.get('current');
        req.onsuccess = () => resolve(req.result ? req.result.data : null);
        req.onerror = () => resolve(null);
      });
    },
    async savePlayerState(state) {
      const db = await this.init();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_PLAYER, 'readwrite');
        const store = tx.objectStore(STORE_PLAYER);
        const req = store.put({ key: 'current', data: state, updatedAt: Date.now() });
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
      });
    },
    async getActiveRun() {
      const db = await this.init();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_PLAYER, 'readonly');
        const store = tx.objectStore(STORE_PLAYER);
        const req = store.get('active_run');
        req.onsuccess = () => resolve(req.result ? req.result.data : null);
        req.onerror = () => resolve(null);
      });
    },
    async saveActiveRun(runData) {
      const db = await this.init();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_PLAYER, 'readwrite');
        const store = tx.objectStore(STORE_PLAYER);
        const req = store.put({ key: 'active_run', data: runData, updatedAt: Date.now() });
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
      });
    },
    async clearActiveRun() {
      const db = await this.init();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_PLAYER, 'readwrite');
        const store = tx.objectStore(STORE_PLAYER);
        const req = store.delete('active_run');
        req.onsuccess = () => resolve();
        req.onerror = (e) => reject(e.target.error);
      });
    },
    async addRunRecord(record) {
      const db = await this.init();
      return new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_HISTORY, 'readwrite');
        const store = tx.objectStore(STORE_HISTORY);
        const req = store.add(record);
        req.onsuccess = () => resolve(req.result);
        req.onerror = (e) => reject(e.target.error);
      });
    },
    async getAllRunHistory() {
      const db = await this.init();
      return new Promise((resolve) => {
        const tx = db.transaction(STORE_HISTORY, 'readonly');
        const store = tx.objectStore(STORE_HISTORY);
        const req = store.getAll();
        req.onsuccess = () => {
          const list = req.result || [];
          list.sort((a, b) => b.timestamp - a.timestamp);
          resolve(list);
        };
        req.onerror = () => resolve([]);
      });
    },
    async clearAndRestoreAll(playerData, historyData) {
      const db = await this.init();
      return new Promise((resolve, reject) => {
        const tx = db.transaction([STORE_PLAYER, STORE_HISTORY], 'readwrite');
        const pStore = tx.objectStore(STORE_PLAYER);
        const hStore = tx.objectStore(STORE_HISTORY);

        pStore.clear();
        hStore.clear();

        pStore.put({ key: 'current', data: playerData, updatedAt: Date.now() });
        historyData.forEach(item => {
          delete item.id;
          hStore.add(item);
        });

        tx.oncomplete = () => resolve();
        tx.onerror = (e) => reject(e.target.error);
      });
    }
  };

  // --- Screen Wake Lock API Manager ---
  let wakeLockSentinel = null;

  async function acquireWakeLock() {
    if ('wakeLock' in navigator) {
      try {
        wakeLockSentinel = await navigator.wakeLock.request('screen');
        wakeLockSentinel.addEventListener('release', () => {
          wakeLockSentinel = null;
        });
      } catch (err) {
        console.warn('Wake Lock request failed:', err);
      }
    }
  }

  function releaseWakeLock() {
    if (wakeLockSentinel !== null) {
      wakeLockSentinel.release().catch(() => {});
      wakeLockSentinel = null;
    }
  }

  document.addEventListener('visibilitychange', async () => {
    if (document.visibilityState === 'visible' && isRunning && wakeLockSentinel === null) {
      await acquireWakeLock();
    }
  });

  // --- Pull-to-Refresh & Accident Reload Prevention ---
  window.addEventListener('beforeunload', (e) => {
    if (isRunning || runDistanceKm > 0.02) {
      e.preventDefault();
      e.returnValue = '';
      return '';
    }
  });

  let touchStartY = 0;
  document.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) {
      touchStartY = e.touches[0].clientY;
    }
  }, { passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!e.cancelable) return;
    const touchY = e.touches[0].clientY;
    const touchDiff = touchY - touchStartY;
    if (window.scrollY <= 0 && touchDiff > 0) {
      const scrollable = e.target.closest('.inventory-grid, .daily-list, .history-list, .achievements-claimed-list, .rune-grid, .socket-runes-list, .modal-card-scrollable, .dungeon-map-box');
      if (!scrollable || scrollable.scrollTop <= 0) {
        e.preventDefault();
      }
    }
  }, { passive: false });

  // --- Web Speech Synthesis Narrative Engine (Audio Coach Categories) ---
  function getAudioCoachConfig() {
    if (!gameState.audioCoach) {
      gameState.audioCoach = { enabled: true, sfx: true, distance: true, hrZone: true, combat: true, ui: true };
    }
    return gameState.audioCoach;
  }

  function speakVoice(text, isUrgent = false, category = 'combat') {
    const coach = getAudioCoachConfig();
    if (!coach.enabled || !('speechSynthesis' in window)) return;
    if (category && coach[category] === false) return;
    if (isUrgent) {
      window.speechSynthesis.cancel();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'th-TH';
    utterance.rate = 1.05;
    utterance.pitch = 0.95;
    window.speechSynthesis.speak(utterance);
  }

  function triggerHaptic(type = 'tap') {
    if (!('vibrate' in navigator)) return;
    const patterns = {
      tap: 15,
      spell: 25,
      ultimate: [35, 30, 60],
      engage: [45, 40, 45],
      goblin: [30, 30, 30, 30, 50],
      defeat: [40, 30, 50],
      bossDefeat: [60, 40, 60, 40, 100]
    };
    try {
      navigator.vibrate(patterns[type] || 20);
    } catch (e) {}
  }

  const voiceDebounceTimers = {};
  const voiceBatchState = {
    elixirCount: 0,
    bladeAttempts: 0,
    bladeSuccessLevel: null,
    charmAttempts: 0,
    charmSuccessLevel: null,
    eyeAttempts: 0,
    eyeSuccessLevel: null
  };

  function scheduleBatchVoice(key, callback, delay = 850) {
    if (voiceDebounceTimers[key]) {
      clearTimeout(voiceDebounceTimers[key]);
    }
    voiceDebounceTimers[key] = setTimeout(() => {
      callback();
      delete voiceDebounceTimers[key];
    }, delay);
  }

  function getUpgradeBaseSuccessRate(currentLevel) {
    return Math.max(20, 100 - (currentLevel * 2));
  }

  function getUpgradeEffectiveSuccessRate(itemKey) {
    const currentLevel = gameState.upgrades[itemKey] || 0;
    const baseRate = getUpgradeBaseSuccessRate(currentLevel);
    const failStreak = (gameState.upgradeFailStreak && gameState.upgradeFailStreak[itemKey]) || 0;
    const bonusRate = failStreak * 10;
    return Math.min(100, baseRate + bonusRate);
  }

  let gameState = App.createDefaultState();
  let currentInvFilter = 'all';

  async function loadGameState() {
    let saved = await DB.getPlayerState();
    if (!saved) {
      const legacySave = localStorage.getItem('shadow_strider_save');
      if (legacySave) {
        try {
          saved = JSON.parse(legacySave);
          localStorage.removeItem('shadow_strider_save');
        } catch (e) {
          console.warn('โหลด save เดิมไม่สำเร็จ', e);
        }
      }
    }

    const freshTemplate = App.createDefaultState();
    if (saved) {
      gameState = Object.assign({}, freshTemplate, saved);
      gameState.playerName = saved.playerName || freshTemplate.playerName;
      gameState.stats = Object.assign({}, freshTemplate.stats, saved.stats || {});
      gameState.upgrades = Object.assign({ elixir: 0, bag: 0 }, freshTemplate.upgrades, saved.upgrades || {});
      gameState.upgradeFailStreak = Object.assign({ blade: 0, charm: 0, eye: 0 }, freshTemplate.upgradeFailStreak, saved.upgradeFailStreak || {});
      gameState.equipment = Object.assign({ ring: null, bracelet: null }, freshTemplate.equipment, saved.equipment || {});
      gameState.inventory = saved.inventory || [];
      gameState.runeStash = Object.assign({}, freshTemplate.runeStash, saved.runeStash || {});
      gameState.bestiary = Object.assign({}, freshTemplate.bestiary, saved.bestiary || {});
      gameState.roamingMonsters = Array.isArray(saved.roamingMonsters) ? saved.roamingMonsters : [];
      gameState.streak = Object.assign({}, freshTemplate.streak, saved.streak || {});
      gameState.career = Object.assign({}, freshTemplate.career, saved.career || {});
      gameState.dailyQuests = saved.dailyQuests || generateDailyQuests(gameState.level || 1);
      gameState.achievements = saved.achievements || generateAchievements();
      gameState.ultimateCharge = typeof saved.ultimateCharge === 'number' ? Math.min(300, saved.ultimateCharge) : 0;
      gameState.bossLoopCycle = typeof saved.bossLoopCycle === 'number' ? saved.bossLoopCycle : 0;
      gameState.isHistoryCollapsed = typeof saved.isHistoryCollapsed === 'boolean' ? saved.isHistoryCollapsed : false;
      gameState.hideCompletedAchievements = typeof saved.hideCompletedAchievements === 'boolean' ? saved.hideCompletedAchievements : true;
      gameState.isCodexHidden = typeof saved.isCodexHidden === 'boolean' ? saved.isCodexHidden : false;
      gameState.isRuneStashHidden = typeof saved.isRuneStashHidden === 'boolean' ? saved.isRuneStashHidden : false;
      gameState.compactQuestMode = typeof saved.compactQuestMode === 'boolean' ? saved.compactQuestMode : true;
      gameState.isClaimedAchAccordionOpen = typeof saved.isClaimedAchAccordionOpen === 'boolean' ? saved.isClaimedAchAccordionOpen : false;
      gameState.autoMagicMode = typeof saved.autoMagicMode === 'boolean' ? saved.autoMagicMode : false;
      gameState.autoMagicInterval = [0, 15, 30, 60].includes(saved.autoMagicInterval)
        ? saved.autoMagicInterval
        : (gameState.autoMagicMode ? 15 : 0);
      gameState.autoMagicSmartWeakness = typeof saved.autoMagicSmartWeakness === 'boolean' ? saved.autoMagicSmartWeakness : true;
      gameState.selectedAutoSpell = saved.selectedAutoSpell || null;
      gameState.audioCoach = Object.assign(
        { enabled: true, sfx: true, distance: true, hrZone: true, combat: true, ui: true },
        saved.audioCoach || {}
      );
      gameState.spellLevels = Object.assign({}, freshTemplate.spellLevels, saved.spellLevels || {});
      gameState.spellTomes = Object.assign({}, freshTemplate.spellTomes, saved.spellTomes || {});
      gameState.nemesis = saved.nemesis || (App.createDefaultNemesis ? App.createDefaultNemesis(gameState.level || 1, 1) : null);
      gameState.statsTrack = Object.assign({
        berserkSeconds: 0,
        ultCastCount: 0,
        goblinCaughtCount: 0,
        flowStateCount: 0,
        roamingKills: 0,
        spellsCastCount: 0,
        nemesisWins: 0,
        nemesisKoWins: 0
      }, saved.statsTrack || {});
    } else {
      gameState = freshTemplate;
    }

    const updatedGoldValues = {
      cosmic: 350000,
      mythic: 150000,
      legendary: 60000,
      epic: 25000,
      rare: 10000,
      common: 3000
    };

    if (gameState.inventory && gameState.inventory.length > 0) {
      gameState.inventory.forEach(item => {
        if (item.goldValue < (updatedGoldValues[item.rarity] || 3000)) {
          item.goldValue = updatedGoldValues[item.rarity] || 3000;
        }
        if (typeof item.socketsMax !== 'number') {
          item.socketsMax = 0;
          item.socketedRunes = [];
          item.activeRuneword = null;
        }
      });
    }

    if (gameState.equipment) {
      Object.keys(gameState.equipment).forEach(slot => {
        const item = gameState.equipment[slot];
        if (item && typeof item.socketsMax !== 'number') {
          item.socketsMax = 0;
          item.socketedRunes = [];
          item.activeRuneword = null;
        }
      });
    }

    BOSS_DATABASE.forEach(b => {
      if (!gameState.bestiary[b.id]) {
        gameState.bestiary[b.id] = { kills: 0, name: b.name };
      }
    });

    ROAMING_MONSTER_DATABASE.forEach(rm => {
      if (!gameState.bestiary[rm.id]) {
        gameState.bestiary[rm.id] = { kills: 0, name: rm.name };
      }
    });

    const defaultAchs = generateAchievements();
    defaultAchs.forEach(defAch => {
      const existing = gameState.achievements.find(a => a.id === defAch.id);
      if (!existing) {
        gameState.achievements.push(defAch);
      } else {
        existing.name = defAch.name;
        existing.desc = defAch.desc;
        existing.target = defAch.target;
        existing.rewardExp = defAch.rewardExp;
        existing.rewardGold = defAch.rewardGold;
        existing.unit = defAch.unit;
      }
    });

    const defaultDqs = generateDailyQuests(gameState.level || 1);
    defaultDqs.forEach(defQ => {
      const existing = gameState.dailyQuests.find(q => q.id === defQ.id);
      if (!existing) {
        gameState.dailyQuests.push(defQ);
      } else {
        existing.name = defQ.name;
        existing.target = defQ.target;
        existing.rewardExp = defQ.rewardExp;
        existing.rewardGold = defQ.rewardGold;
        existing.unit = defQ.unit;
      }
    });

    const validAutoModes = ['off', 'tier1', 'tier2', 'tier3'];
    if (!validAutoModes.includes(gameState.autoCastMode)) {
      gameState.autoCastMode = gameState.autoCastMode === 'smart' ? 'tier3' : 'off';
    }

    const activeRun = await DB.getActiveRun();
    if (activeRun) {
      if (typeof activeRun.bossIndex === 'number') gameState.bossIndex = activeRun.bossIndex;
      if (typeof activeRun.bossHpRemain === 'number') gameState.bossHpRemain = activeRun.bossHpRemain;
      if (typeof activeRun.bossLoopCycle === 'number') gameState.bossLoopCycle = activeRun.bossLoopCycle;
      if (App.CombatEngine) App.CombatEngine.restoreBossVulnerableTimer(activeRun.bossVulnerableTimer || 0);
    }

    // Clamp bossIndex & bossHpRemain safely for persistent progression
    if (typeof gameState.bossIndex !== 'number' || gameState.bossIndex < 0 || gameState.bossIndex >= BOSS_DATABASE.length) {
      gameState.bossIndex = 0;
    }
    const maxHpGuard = getBossMaxHp(gameState.bossIndex, gameState.bossLoopCycle || 0);
    if (typeof gameState.bossHpRemain !== 'number' || isNaN(gameState.bossHpRemain) || gameState.bossHpRemain <= 0 || gameState.bossHpRemain > maxHpGuard) {
      gameState.bossHpRemain = maxHpGuard;
    }
    if (App.NemesisEngine) App.NemesisEngine.ensureNemesisState(gameState);
    verifyDailyAndStreakReset();
    await DB.savePlayerState(gameState);
  }

  function saveGame() {
    DB.savePlayerState(gameState).catch(err => console.error('Save error', err));
  }

  function verifyDailyAndStreakReset() {
    const today = new Date().toDateString();
    if (gameState.lastDailyDate !== today) {
      const lastDateObj = new Date(gameState.streak.lastDate);
      const todayDateObj = new Date(today);
      const diffTime = Math.abs(todayDateObj - lastDateObj);
      const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays === 1) {
        gameState.streak.count += 1;
        showToast(`🔥 วันล่าต่อเนื่องวันที่ ${gameState.streak.count}! ได้รับโบนัสทองคำเพิ่ม`);
      } else if (diffDays > 1) {
        gameState.streak.count = 1;
      }
      gameState.streak.lastDate = today;

      const achStreak14 = gameState.achievements.find(a => a.id === 'ach_streak14');
      if (achStreak14) achStreak14.current = Math.min(achStreak14.target, gameState.streak.count || 1);

      gameState.lastDailyDate = today;
      gameState.dailyQuests = generateDailyQuests(gameState.level || 1);
      saveGame();
    }
  }

  // --- Run Tracking Variables ---
  let isRunning = false;
  let isSimMode = false;
  let activeTabId = 'tab-hunt';
  let runDistanceKm = 0.0;
  let runSeconds = 0;
  let runTimerInterval = null;
  let watchId = null;
  let lastCoord = null;
  let sessionBossKills = 0;
  let currentGpxTrack = [];
  let lastFinishedRunTimestamp = null;
  let toastTimer = null;
  let lastGpsMoveTime = Date.now();

  function createEmptySessionStats() {
    return {
      exp: 0,
      gold: 0,
      chests: 0,
      roamingKills: 0,
      goblins: 0,
      runes: [],
      tomes: {},
      bossNames: [],
      kmSplits: [],
      lastSplitSec: 0
    };
  }
  let sessionStats = createEmptySessionStats();

  function recordSessionLoot(payload = {}) {
    if (!payload) return;
    if (payload.exp) sessionStats.exp += payload.exp;
    if (payload.gold) sessionStats.gold += payload.gold;
    if (payload.chests) sessionStats.chests += payload.chests;
    if (payload.roamingKills) sessionStats.roamingKills += payload.roamingKills;
    if (payload.goblins) sessionStats.goblins += payload.goblins;
    if (Array.isArray(payload.runes)) {
      payload.runes.forEach(r => sessionStats.runes.push(r));
    }
    if (Array.isArray(payload.bossNames)) {
      payload.bossNames.forEach(b => sessionStats.bossNames.push(b));
    }
    if (Array.isArray(payload.tomes)) {
      payload.tomes.forEach(t => {
        if (t && t.element) {
          sessionStats.tomes[t.element] = (sessionStats.tomes[t.element] || 0) + (t.qty || 1);
        }
      });
    }
  }

  let bluetoothDevice = null;
  let hrCharacteristic = null;
  let currentHeartRate = 0;
  let currentHrZone = 0;
  let previousHrZone = 0;
  let isBleConnected = false;

  let isFrenzyActive = false;
  let nextChestKmCheckpoint = 1.0;
  let nextKmAnnounceCheckpoint = 1.0;
  let paceSamples = [];

  let isOverdriveActive = false;
  let overdriveSecondsRemaining = 0;
  let isFlowStateActive = false;
  let rhythmBaselinePace = null;
  let rhythmConsistentDistance = 0.0;
  let flowGraceStrikes = 0;
  let tempestCritBuffSeconds = 0;

  function rollRandomRuneDrop(isBoss = false) {
    const runeKeys = Object.keys(RUNE_DATABASE);
    const roll = Math.random();
    let selectedIndex = 0;

    if (isBoss || (gameState.bossLoopCycle || 0) >= 2) {
      if (roll < 0.05) selectedIndex = 18;
      else if (roll < 0.12) selectedIndex = 17;
      else if (roll < 0.22) selectedIndex = 16;
      else if (roll < 0.35) selectedIndex = 14;
      else if (roll < 0.50) selectedIndex = 12;
      else if (roll < 0.70) selectedIndex = Math.floor(Math.random() * 5) + 6;
      else selectedIndex = Math.floor(Math.random() * 6);
    } else {
      if (roll < 0.02) selectedIndex = 16;
      else if (roll < 0.08) selectedIndex = 14;
      else if (roll < 0.25) selectedIndex = Math.floor(Math.random() * 5) + 6;
      else selectedIndex = Math.floor(Math.random() * 6);
    }

    const rKey = runeKeys[selectedIndex] || 'el';
    gameState.runeStash[rKey] = (gameState.runeStash[rKey] || 0) + 1;
    return RUNE_DATABASE[rKey];
  }

  function rollRandomItem(isBossDrop = false, loopCount = 0) {
    const types = ['weapon', 'armor', 'boots', 'relic', 'ring', 'bracelet'];
    const type = types[Math.floor(Math.random() * types.length)];
    const roll = Math.random();

    let rarity = 'common';
    let baseMain = 6;
    let baseSub = 0;
    let sub2Val = 0;

    if (loopCount > 0 || isBossDrop) {
      const cosmicThreshold = Math.min(0.08, 0.02 + (loopCount * 0.02));
      const mythicThreshold = cosmicThreshold + Math.min(0.22, 0.06 + (loopCount * 0.04));
      const legThreshold = mythicThreshold + 0.22;
      const epicThreshold = legThreshold + 0.35;

      if (roll < cosmicThreshold) {
        rarity = 'cosmic'; baseMain = 65; baseSub = 28; sub2Val = 25;
      } else if (roll < mythicThreshold) {
        rarity = 'mythic'; baseMain = 45; baseSub = 20; sub2Val = 15;
      } else if (roll < legThreshold) {
        rarity = 'legendary'; baseMain = 32; baseSub = 14;
      } else if (roll < epicThreshold) {
        rarity = 'epic'; baseMain = 22; baseSub = 8;
      } else if (roll < 0.88) {
        rarity = 'rare'; baseMain = 14; baseSub = 4;
      } else {
        rarity = 'common'; baseMain = 6; baseSub = 0;
      }
    } else {
      if (roll < 0.01) {
        rarity = 'cosmic'; baseMain = 65; baseSub = 28; sub2Val = 25;
      } else if (roll < 0.04) {
        rarity = 'mythic'; baseMain = 45; baseSub = 20; sub2Val = 15;
      } else if (roll < 0.14) {
        rarity = 'legendary'; baseMain = 32; baseSub = 14;
      } else if (roll < 0.38) {
        rarity = 'epic'; baseMain = 22; baseSub = 8;
      } else if (roll < 0.70) {
        rarity = 'rare'; baseMain = 14; baseSub = 4;
      } else {
        rarity = 'common'; baseMain = 6; baseSub = 0;
      }
    }

    const loopScale = 1 + (loopCount * 0.15);
    const mainStatVal = Math.round(baseMain * loopScale);
    const subStatVal = baseSub > 0 ? Math.round(baseSub * loopScale) : 0;
    const subStat2Val = sub2Val > 0 ? Math.round(sub2Val * loopScale) : 0;

    const setKeys = Object.keys(SET_DATABASE);
    const setId = setKeys[Math.floor(Math.random() * setKeys.length)];
    const setInfo = SET_DATABASE[setId];

    const nameList = ITEM_NAMES[type];
    const baseName = nameList[Math.floor(Math.random() * nameList.length)];
    const icons = { weapon: '🗡️', armor: '🛡️', boots: '🥾', relic: '🧿', ring: '💍', bracelet: '📿' };

    const goldValues = {
      cosmic: 350000,
      mythic: 150000,
      legendary: 60000,
      epic: 25000,
      rare: 10000,
      common: 3000
    };

    let socketsMax = 0;
    const sRoll = Math.random();
    if (rarity === 'cosmic') socketsMax = 3;
    else if (rarity === 'mythic') socketsMax = sRoll < 0.5 ? 3 : 2;
    else if (rarity === 'legendary') socketsMax = sRoll < 0.4 ? 3 : 2;
    else if (rarity === 'epic') socketsMax = sRoll < 0.5 ? 2 : 1;
    else if (rarity === 'rare') socketsMax = sRoll < 0.6 ? 1 : 0;

    return {
      id: `item_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      name: `${baseName}แห่ง${setInfo.name.replace('เซ็ต', '')}`,
      type,
      rarity,
      setId,
      mainStatVal,
      subStatVal,
      subStat2Val,
      loopLevel: loopCount,
      icon: icons[type],
      goldValue: goldValues[rarity] || 3000,
      socketsMax,
      socketedRunes: [],
      activeRuneword: null
    };
  }

  function getActiveEquippedSets() {
    const counts = { shadowstalker: 0, bloodknight: 0, voidwalker: 0, voidannihilator: 0, darktempest: 0 };
    const eq = gameState.equipment;
    ['weapon', 'armor', 'boots', 'relic', 'ring', 'bracelet'].forEach(slot => {
      const item = eq[slot];
      if (item && item.setId && counts[item.setId] !== undefined) {
        counts[item.setId]++;
      }
    });
    return counts;
  }

  function checkRuneword(item) {
    if (!item || !item.socketedRunes || item.socketedRunes.length === 0) return null;
    if (item.socketedRunes.length !== item.socketsMax) return null;

    const sequence = item.socketedRunes.join('-');
    for (const rw of RUNEWORD_DATABASE) {
      if (rw.types.includes(item.type) && rw.runes.join('-') === sequence) {
        return rw;
      }
    }
    return null;
  }

  function hasActiveRuneword(rwId) {
    if (!gameState || !gameState.equipment) return false;
    return ['weapon', 'armor', 'boots', 'relic', 'ring', 'bracelet'].some(slot => {
      const item = gameState.equipment[slot];
      return item && item.activeRuneword && item.activeRuneword.id === rwId;
    });
  }

  function calculateEquipmentBonuses() {
    let bonusDmg = 0;
    let bonusSta = 0;
    let bonusCrit = 0;
    let bonusCritDmg = 0;
    let bonusGold = 0;
    let bonusUltDmg = 0;
    let bonusArmorPierce = 0;
    let bonusUltCharge = 0;
    let bonusExp = 0;
    let bonusFlow = 0;
    let bonusMp = 0;

    const eq = gameState.equipment;
    ['weapon', 'armor', 'boots', 'relic', 'ring', 'bracelet'].forEach(slot => {
      const item = eq[slot];
      if (!item) return;

      if (slot === 'weapon') bonusDmg += item.mainStatVal;
      if (slot === 'armor') bonusSta += item.mainStatVal;
      if (slot === 'boots') bonusDmg += item.mainStatVal;
      if (slot === 'relic') bonusGold += item.mainStatVal;
      if (slot === 'ring') bonusUltDmg += item.mainStatVal;
      if (slot === 'bracelet') {
        bonusCritDmg += (item.mainStatVal * 0.01);
        bonusDmg += Math.floor(item.mainStatVal * 0.5);
      }

      if (item.subStatVal) {
        if (slot === 'weapon' || slot === 'boots' || slot === 'ring' || slot === 'bracelet') bonusCrit += item.subStatVal;
        if (slot === 'armor') bonusDmg += item.subStatVal;
        if (slot === 'relic') bonusSta += item.subStatVal;
      }

      if (item.subStat2Val) {
        bonusCritDmg += (item.subStat2Val * 0.01);
      }

      if (item.rarity === 'cosmic') {
        bonusArmorPierce += 10;
      }

      if (item.socketedRunes && item.socketedRunes.length > 0) {
        item.socketedRunes.forEach(rKey => {
          const r = RUNE_DATABASE[rKey];
          if (!r) return;
          if (r.statType === 'dmg') bonusDmg += r.statVal;
          if (r.statType === 'sta') bonusSta += r.statVal;
          if (r.statType === 'pierce') bonusArmorPierce += r.statVal;
          if (r.statType === 'crit') bonusCrit += r.statVal;
          if (r.statType === 'critPlus') { bonusCrit += r.statVal; bonusCritDmg += 0.20; }
          if (r.statType === 'gold') bonusGold += r.statVal;
          if (r.statType === 'ultCharge') bonusUltCharge += r.statVal;
          if (r.statType === 'exp') bonusExp += r.statVal;
          if (r.statType === 'flow') bonusFlow += r.statVal;
          if (r.statType === 'lum') { bonusSta += r.statVal; bonusGold += r.statVal; }
          if (r.mpVal) bonusMp += r.mpVal;
        });
      }

      if (item.activeRuneword) {
        const rw = item.activeRuneword;
        if (rw.bonusDmg) bonusDmg += rw.bonusDmg;
        if (rw.bonusSta) bonusSta += rw.bonusSta;
        if (rw.bonusCrit) bonusCrit += rw.bonusCrit;
        if (rw.bonusCritDmg) bonusCritDmg += rw.bonusCritDmg;
        if (rw.bonusPierce) bonusArmorPierce += rw.bonusPierce;
        if (rw.bonusUltDmg) bonusUltDmg += rw.bonusUltDmg;
        if (rw.bonusUltCharge) bonusUltCharge += rw.bonusUltCharge;
        if (rw.bonusExp) bonusExp += rw.bonusExp;
        if (rw.bonusGold) bonusGold += rw.bonusGold;
        if (rw.bonusFlow) bonusFlow += rw.bonusFlow;
        if (rw.bonusMp) bonusMp += rw.bonusMp;
      }
    });

    const setCounts = getActiveEquippedSets();
    if (setCounts.shadowstalker >= 2) bonusCrit += 10;
    if (setCounts.bloodknight >= 2) {
      bonusSta += 25;
      bonusGold += 20;
    }
    if (setCounts.voidannihilator >= 4) bonusUltDmg += 80;
    if (setCounts.darktempest >= 2 && (currentHrZone >= 3 || isFrenzyActive)) bonusDmg += 20;

    return {
      bonusDmg,
      bonusSta,
      bonusCrit,
      bonusCritDmg,
      bonusGold,
      bonusUltDmg,
      bonusArmorPierce,
      bonusUltCharge,
      bonusExp,
      bonusFlow,
      bonusMp,
      setCounts
    };
  }

  function calculateCritStats() {
    const eqBonus = calculateEquipmentBonuses();
    const baseAgi = gameState.stats.agi;

    const agiCritRate = Math.min(70, baseAgi * 0.7);
    const agiOverflowCritDmg = Math.max(0, (baseAgi - 100) * 0.01);
    const eyeCritDmgBonus = (gameState.upgrades.eye || 0) * 0.10;

    const rawCrit = agiCritRate + eqBonus.bonusCrit;
    const cap = 70;
    let effectiveChance = (isFrenzyActive || tempestCritBuffSeconds > 0) ? 100 : Math.min(100, rawCrit);

    let critMultiplier = 1.80 + agiOverflowCritDmg + eyeCritDmgBonus + (eqBonus.bonusCritDmg || 0);
    critMultiplier = parseFloat(critMultiplier.toFixed(2));

    return {
      rawCrit,
      effectiveChance,
      critMultiplier,
      cap,
      agiCritRate,
      agiOverflowCritDmg,
      eyeCritDmgBonus
    };
  }

  // --- DOM Elements ---
  const playerNameEl = document.getElementById('player-name');
  const btnCharManage = document.getElementById('btn-char-manage');
  const btnUtilityCharacter = document.getElementById('btn-utility-character');
  const charModalEl = document.getElementById('char-modal');
  const inputCharNameEl = document.getElementById('input-char-name');
  const btnSaveCharName = document.getElementById('btn-save-char-name');
  const btnModalCreateChar = document.getElementById('btn-modal-create-char');
  const btnModalDeleteChar = document.getElementById('btn-modal-delete-char');
  const btnCharModalClose = document.getElementById('btn-char-modal-close');

  const playerTitleEl = document.getElementById('player-title');
  const playerLevelEl = document.getElementById('player-level');
  const expBarFillEl = document.getElementById('exp-bar-fill');
  const expCurrentEl = document.getElementById('exp-current');
  const expNextEl = document.getElementById('exp-next');
  const goldValueEl = document.getElementById('gold-value');
  const streakValEl = document.getElementById('streak-val');

  const statPointsBarEl = document.getElementById('stat-points-bar');
  const statPointsValEl = document.getElementById('stat-points-val');
  const statStrEl = document.getElementById('stat-str');
  const statStaEl = document.getElementById('stat-sta');
  const statAgiEl = document.getElementById('stat-agi');
  const strMultEl = document.getElementById('str-mult');
  const staMultEl = document.getElementById('sta-mult');
  const agiCritEl = document.getElementById('agi-crit');
  const btnAddStr = document.getElementById('btn-add-str');
  const btnAddSta = document.getElementById('btn-add-sta');
  const btnAddAgi = document.getElementById('btn-add-agi');

  const bossCardEl = document.getElementById('boss-card');
  const bossTierEl = document.getElementById('boss-tier');
  const bossAvatarEl = document.getElementById('boss-avatar');
  const bossNameEl = document.getElementById('boss-name');
  const bossElemMainEl = document.getElementById('boss-elem-main');
  const bossElemWeakEl = document.getElementById('boss-elem-weak');
  const bossElemResEl = document.getElementById('boss-elem-res');
  const bossDescEl = document.getElementById('boss-desc');
  const bossHpBarEl = document.getElementById('boss-hp-bar');
  const bossHpRemainEl = document.getElementById('boss-hp-remain');
  const bossHpMaxEl = document.getElementById('boss-hp-max');
  const bossGimmickBannerEl = document.getElementById('boss-gimmick-banner');
  const bossGimmickTagEl = document.getElementById('boss-gimmick-tag');
  const bossGimmickTextEl = document.getElementById('boss-gimmick-text');

  const chestCardEl = document.getElementById('chest-card');
  const chestCountEl = document.getElementById('chest-count');
  const btnOpenChest = document.getElementById('btn-open-chest');

  const runHudEl = document.getElementById('run-hud');
  const frenzyBannerEl = document.getElementById('frenzy-banner');
  const overdriveBannerEl = document.getElementById('overdrive-banner');
  const overdriveTimeLeftEl = document.getElementById('overdrive-time-left');
  const goblinBannerEl = document.getElementById('goblin-banner');

  const distanceValEl = document.getElementById('distance-val');
  const timeValEl = document.getElementById('time-val');
  const paceValEl = document.getElementById('pace-val');
  const flowBadgeEl = document.getElementById('flow-badge');
  const calValEl = document.getElementById('cal-val');
  const gpsStatusEl = document.getElementById('gps-status');

  const ultPctValEl = document.getElementById('ult-pct-val');
  const ultBarFillEl = document.getElementById('ult-bar-fill');
  const btnCastUlt1 = document.getElementById('btn-cast-ult-1');
  const btnCastUlt2 = document.getElementById('btn-cast-ult-2');
  const btnCastUlt3 = document.getElementById('btn-cast-ult-3');

  const btnToggleRun = document.getElementById('btn-toggle-run');
  const btnRunText = document.getElementById('btn-run-text');
  const btnFinishRun = document.getElementById('btn-finish-run');
  const simToggleBtn = document.getElementById('sim-toggle-btn');
  const simControls = document.getElementById('sim-controls');
  const questsListEl = document.getElementById('quests-list');
  const achievementsListEl = document.getElementById('achievements-list');
  const achievementsCounterEl = document.getElementById('achievements-counter');
  const btnToggleClaimedAch = document.getElementById('btn-toggle-claimed-ach');
  const achievementsClaimedContainer = document.getElementById('achievements-claimed-container');
  const btnToggleClaimedGroup = document.getElementById('btn-toggle-claimed-group');
  const claimedAchCountEl = document.getElementById('claimed-ach-count');
  const claimedAccordionArrow = document.getElementById('claimed-accordion-arrow');
  const achievementsClaimedList = document.getElementById('achievements-claimed-list');
  const gameToastEl = document.getElementById('game-toast');

  const hrBpmEl = document.getElementById('hr-bpm');
  const hrZoneBadgeEl = document.getElementById('hr-zone-badge');
  const btnBleConnect = document.getElementById('btn-ble-connect');
  const voiceToggleBtn = document.getElementById('voice-toggle-btn');
  const btnAudioCoachSettings = document.getElementById('btn-audio-coach-settings');
  const audioCoachModal = document.getElementById('audio-coach-modal');
  const coachToggleMaster = document.getElementById('coach-toggle-master');
  const coachToggleSfx = document.getElementById('coach-toggle-sfx');
  const coachToggleDistance = document.getElementById('coach-toggle-distance');
  const coachToggleHrZone = document.getElementById('coach-toggle-hrzone');
  const coachToggleCombat = document.getElementById('coach-toggle-combat');
  const coachToggleUi = document.getElementById('coach-toggle-ui');
  const btnCoachTest = document.getElementById('btn-coach-test');
  const btnCoachClose = document.getElementById('btn-coach-close');

  const navLiveDot = document.getElementById('nav-live-dot');
  const pocketHrBpm = document.getElementById('pocket-hr-bpm');
  const pocketHrZone = document.getElementById('pocket-hr-zone');
  const pocketBossName = document.getElementById('pocket-boss-name');
  const pocketBossHpText = document.getElementById('pocket-boss-hp-text');
  const pocketBossHpFill = document.getElementById('pocket-boss-hp-fill');

  const runSummaryModal = document.getElementById('run-summary-modal');
  const summaryDateLabel = document.getElementById('summary-date-label');
  const summaryDistEl = document.getElementById('summary-dist');
  const summaryPaceEl = document.getElementById('summary-pace');
  const summaryTimeEl = document.getElementById('summary-time');
  const summaryCalEl = document.getElementById('summary-cal');
  const summaryBossesEl = document.getElementById('summary-bosses');
  const summaryRoamingEl = document.getElementById('summary-roaming');
  const summaryGoblinsEl = document.getElementById('summary-goblins');
  const summaryLootChipsEl = document.getElementById('summary-loot-chips');
  const summarySplitsBoxEl = document.getElementById('summary-splits-box');
  const summarySplitsListEl = document.getElementById('summary-splits-list');
  const btnSummaryGpx = document.getElementById('btn-summary-gpx');
  const btnSummaryClose = document.getElementById('btn-summary-close');

  const priceElixirEl = document.getElementById('price-elixir');
  const btnBuyElixir = document.getElementById('btn-buy-elixir');
  const lvlBagEl = document.getElementById('lvl-bag');
  const bagSlotsCurrentEl = document.getElementById('bag-slots-current');
  const priceBagEl = document.getElementById('price-bag');
  const btnBuyBag = document.getElementById('btn-buy-bag');
  const invMaxEl = document.getElementById('inv-max');
  const btnExpandInv = document.getElementById('btn-expand-inv');
  const lvlBladeEl = document.getElementById('lvl-blade');
  const bladeBonusEl = document.getElementById('blade-bonus');
  const priceBladeEl = document.getElementById('price-blade');
  const rateBladeEl = document.getElementById('rate-blade');
  const btnBuyBlade = document.getElementById('btn-buy-blade');

  const lvlCharmEl = document.getElementById('lvl-charm');
  const charmBonusEl = document.getElementById('charm-bonus');
  const charmMpBonusEl = document.getElementById('charm-mp-bonus');
  const priceCharmEl = document.getElementById('price-charm');
  const rateCharmEl = document.getElementById('rate-charm');
  const btnBuyCharm = document.getElementById('btn-buy-charm');

  const lvlEyeEl = document.getElementById('lvl-eye');
  const eyeBonusEl = document.getElementById('eye-bonus');
  const priceEyeEl = document.getElementById('price-eye');
  const rateEyeEl = document.getElementById('rate-eye');
  const btnBuyEye = document.getElementById('btn-buy-eye');

  const careerDistanceEl = document.getElementById('career-distance');
  const careerTimeEl = document.getElementById('career-time');
  const careerBossesEl = document.getElementById('career-bosses');
  const careerLongestEl = document.getElementById('career-longest');

  const historySectionEl = document.getElementById('history-section');
  const btnToggleHistory = document.getElementById('btn-toggle-history');
  const historyCollapsedSummary = document.getElementById('history-collapsed-summary');
  const historyMiniText = document.getElementById('history-mini-text');
  const historyListEl = document.getElementById('history-list');
  const dailyListEl = document.getElementById('daily-list');
  const historyCountEl = document.getElementById('history-count');
  const tabBtnDaily = document.getElementById('tab-btn-daily');
  const tabBtnSessions = document.getElementById('tab-btn-sessions');
  const viewDaily = document.getElementById('view-daily');
  const viewSessions = document.getElementById('view-sessions');

  const pocketBtn = document.getElementById('pocket-btn');
  const pocketOverlay = document.getElementById('pocket-overlay');
  const pocketDistVal = document.getElementById('pocket-dist-val');
  const pocketTimeVal = document.getElementById('pocket-time-val');
  const pocketPaceVal = document.getElementById('pocket-pace-val');
  const pocketUnlockBar = document.getElementById('pocket-unlock-bar');

  const btnAutocastToggle = document.getElementById('btn-autocast-toggle');
  const autocastStatusText = document.getElementById('autocast-status-text');
  const btnQuickCastUlt = document.getElementById('btn-quick-cast-ult');
  const quickUltSub = document.getElementById('quick-ult-sub');

  const confirmFinishModal = document.getElementById('confirm-finish-modal');
  const btnModalFinishConfirm = document.getElementById('btn-modal-finish-confirm');
  const btnModalFinishCancel = document.getElementById('btn-modal-finish-cancel');

  const badgeHunt = document.getElementById('badge-hunt');
  const badgeHero = document.getElementById('badge-hero');
  const badgeQuests = document.getElementById('badge-quests');

  const equipSummaryEl = document.getElementById('equip-summary');
  const setBonusesContainerEl = document.getElementById('set-bonuses-container');
  const inventoryGridEl = document.getElementById('inventory-grid');
  const invCountEl = document.getElementById('inv-count');

  const runeCountSummaryEl = document.getElementById('rune-count-summary');
  const runeGridEl = document.getElementById('rune-grid');
  const runeStashBodyEl = document.getElementById('rune-stash-body');
  const runeEmptyMsgEl = document.getElementById('rune-empty-msg');
  const btnToggleRuneStash = document.getElementById('btn-toggle-rune-stash');
  const btnOpenRunewordCodex = document.getElementById('btn-open-runeword-codex');
  const runewordCodexModalEl = document.getElementById('runeword-codex-modal');
  const runewordCodexListEl = document.getElementById('runeword-codex-list');
  const btnRwCodexClose = document.getElementById('btn-rw-codex-close');

  const itemModalEl = document.getElementById('item-modal');
  const modalItemIconEl = document.getElementById('modal-item-icon');
  const modalItemNameEl = document.getElementById('modal-item-name');
  const modalItemRarityEl = document.getElementById('modal-item-rarity');
  const modalItemSetEl = document.getElementById('modal-item-set');
  const modalSocketsRowEl = document.getElementById('modal-sockets-row');
  const modalMainStatEl = document.getElementById('modal-main-stat');
  const modalSubStatEl = document.getElementById('modal-sub-stat');
  const modalSubStat2El = document.getElementById('modal-sub-stat-2');
  const modalCosmicPerkEl = document.getElementById('modal-cosmic-perk');
  const modalRunewordDescBoxEl = document.getElementById('modal-runeword-desc-box');
  const modalRunewordTitleEl = document.getElementById('modal-runeword-title');
  const modalRunewordDescEl = document.getElementById('modal-runeword-desc');
  const modalRwAdvisorBoxEl = document.getElementById('modal-rw-advisor-box');
  const modalRwAdvisorListEl = document.getElementById('modal-rw-advisor-list');
  const modalSetBonus2El = document.getElementById('modal-set-bonus-2');
  const modalSetBonus4El = document.getElementById('modal-set-bonus-4');
  const btnModalEquip = document.getElementById('btn-modal-equip');
  const btnModalSocket = document.getElementById('btn-modal-socket');
  const btnModalSalvage = document.getElementById('btn-modal-salvage');
  const btnModalCancel = document.getElementById('btn-modal-cancel');

  const socketModalEl = document.getElementById('socket-modal');
  const socketTargetSummaryEl = document.getElementById('socket-target-summary');
  const socketSlotsDisplayEl = document.getElementById('socket-slots-display');
  const socketAdvisorBoxEl = document.getElementById('socket-advisor-box');
  const socketAdvisorListEl = document.getElementById('socket-advisor-list');
  const socketRunesListEl = document.getElementById('socket-runes-list');
  const btnModalUnsocket = document.getElementById('btn-modal-unsocket');
  const btnSocketModalClose = document.getElementById('btn-socket-modal-close');

  const codexListEl = document.getElementById('codex-list');
  const codexRoamingListEl = document.getElementById('codex-roaming-list');
  const codexCounterEl = document.getElementById('codex-counter');
  const codexBodyEl = document.getElementById('codex-body');
  const codexEmptyMsgEl = document.getElementById('codex-empty-msg');
  const codexBossHeaderEl = document.getElementById('codex-boss-header');
  const codexRoamingHeaderEl = document.getElementById('codex-roaming-header');
  const btnToggleCodex = document.getElementById('btn-toggle-codex');
  const questQueueBadgeEl = document.getElementById('quest-queue-badge');
  const btnExportBackup = document.getElementById('btn-export-backup');
  const inputImportBackup = document.getElementById('input-import-backup');

  let selectedInventoryItem = null;

  function calculateDistance(lat1, lon1, lat2, lon2) {
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  }

  function showToast(msg) {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    gameToastEl.textContent = msg;
    gameToastEl.classList.add('show');
    toastTimer = setTimeout(() => {
      gameToastEl.classList.remove('show');
      toastTimer = null;
    }, 2800);
  }

  function flashBossHit() {
    // Disabled flashing brightness effect per user preference
  }

  function triggerOverdriveBuff(seconds = 60) {
    isOverdriveActive = true;
    overdriveSecondsRemaining = Math.max(overdriveSecondsRemaining, seconds);
    runHudEl.classList.add('overdrive-active');
    overdriveBannerEl.style.display = 'block';
    overdriveTimeLeftEl.textContent = overdriveSecondsRemaining;
  }

  function getBladePrice() { return Math.floor(400 * Math.pow(1.25, gameState.upgrades.blade || 0)); }
  function getCharmPrice() { return Math.floor(350 * Math.pow(1.30, gameState.upgrades.charm || 0)); }
  function getEyePrice() { return Math.floor(500 * Math.pow(1.32, gameState.upgrades.eye || 0)); }
  function getMaxInventorySlots() { return 30 + (((gameState.upgrades && gameState.upgrades.bag) || 0) * 5); }
  function getBagPrice() { return Math.floor(500 * Math.pow(1.30, (gameState.upgrades && gameState.upgrades.bag) || 0)); }
  function getElixirPrice() { return Math.floor(200 * Math.pow(1.28, gameState.upgrades.elixir || 0)); }

  function addExp(amount) {
    const eqBonus = calculateEquipmentBonuses();
    const expScale = 1 + ((eqBonus.bonusExp || 0) * 0.01);
    const finalExp = Math.floor(amount * expScale);
    gameState.currentExp += finalExp;
    let leveledUp = false;
    while (gameState.currentExp >= gameState.nextExp) {
      gameState.currentExp -= gameState.nextExp;
      gameState.level += 1;
      gameState.nextExp = Math.floor(gameState.nextExp * 1.35);
      gameState.statPoints = (gameState.statPoints || 0) + 3;
      leveledUp = true;
      showToast(`⭐ เลเวลอัป! สู่ระดับ LV. ${gameState.level} (+3 แต้มสเตตัส)`);
    }
    if (leveledUp) {
      gameState.title = getTitleForLevel(gameState.level);
      speakVoice(`เลเวลอัป สู่ระดับ ${gameState.level}`, true);
    }
    saveGame();
    renderUI();
  }

  function addUltimateCharge(amount) {
    const setCounts = getActiveEquippedSets();
    const eqBonus = calculateEquipmentBonuses();
    let finalAmount = amount;

    if (setCounts.shadowstalker >= 2) finalAmount *= 1.25;
    if (setCounts.voidannihilator >= 2) finalAmount *= 1.45;
    if (eqBonus.bonusUltCharge > 0) finalAmount *= (1 + (eqBonus.bonusUltCharge * 0.01));

    const prevCharge = gameState.ultimateCharge;
    gameState.ultimateCharge = Math.min(300, Math.max(0, gameState.ultimateCharge + finalAmount));

    if (prevCharge < 100 && gameState.ultimateCharge >= 100) {
      speakVoice('เกจไม้ตายระดับหนึ่งพร้อมใช้งาน', true);
      showToast('⚡ ท่าไม้ตายระดับ 1 พร้อมใช้งาน!');
    } else if (prevCharge < 200 && gameState.ultimateCharge >= 200) {
      speakVoice('เกจไม้ตายระดับสองชาร์จเสร็จสิ้น', true);
      showToast('⚡⚡ ท่าไม้ตายระดับ 2 พร้อมใช้งาน!');
    } else if (prevCharge < 300 && gameState.ultimateCharge >= 300) {
      speakVoice('เกจไม้ตายระดับสามเต็มเปี่ยม ปลดปล่อยคมดาบทำลายล้างสูงสุดได้แล้ว!', true);
      showToast('💥💥💥 ท่าไม้ตายระดับ 3 (MAX) เต็มเปี่ยม!');
    }

    renderHUD();
  }

  function recordPaceSample(timestamp, distKm) {
    paceSamples.push({ time: timestamp, dist: distKm });
    const cutoff = timestamp - 15000;
    paceSamples = paceSamples.filter(s => s.time >= cutoff);
  }

  function getRecentRollingPace() {
    const now = Date.now();
    const cutoff = now - 15000;
    paceSamples = paceSamples.filter(s => s.time >= cutoff);
    if (paceSamples.length < 2) return null;

    const oldest = paceSamples[0];
    const newest = paceSamples[paceSamples.length - 1];

    if (now - newest.time > 5000) return null;

    const dDist = newest.dist - oldest.dist;
    const dTimeSec = (newest.time - oldest.time) / 1000;

    if (dDist >= 0.010 && dTimeSec >= 1.5) {
      return (dTimeSec / 60) / dDist;
    }
    return null;
  }

  function evaluateFlowStateProgress(distanceDeltaKm, rollingPace, setCounts, eqBonus) {
    const baseFlowKm = setCounts.voidwalker >= 2 ? 0.15 : 0.30;
    const flowSpeedMult = 1 + ((eqBonus.bonusFlow || 0) * 0.01);
    const flowThresholdKm = baseFlowKm / flowSpeedMult;

    if (rollingPace !== null && rollingPace >= 2.5 && rollingPace <= 15.0) {
      if (rhythmBaselinePace === null) {
        rhythmBaselinePace = rollingPace;
        rhythmConsistentDistance = 0.0;
        flowGraceStrikes = 0;
      } else {
        const paceDiff = Math.abs(rollingPace - rhythmBaselinePace);
        if (paceDiff <= 0.45) {
          rhythmConsistentDistance += distanceDeltaKm;
          flowGraceStrikes = 0;
          rhythmBaselinePace = (rhythmBaselinePace * 0.75) + (rollingPace * 0.25);

          if (rhythmConsistentDistance >= flowThresholdKm && !isFlowStateActive) {
            isFlowStateActive = true;
            gameState.statsTrack.flowStateCount = (gameState.statsTrack.flowStateCount || 0) + 1;
            const achFlow = gameState.achievements.find(a => a.id === 'ach_flow_count');
            if (achFlow) achFlow.current = Math.min(achFlow.target, gameState.statsTrack.flowStateCount);

            const achF60 = gameState.achievements.find(a => a.id === 'ach_flow60');
            if (achF60) achF60.current = Math.min(achF60.target, gameState.statsTrack.flowStateCount);

            showToast('🌊 เข้าสู่สภาวะ FLOW STATE! ฟื้นฟูมานาไว x1.5 & EXP +50%');
            speakVoice('เข้าสู่สภาวะโฟลว์สเตท ฟื้นฟูมานาเร็วขึ้น');
          }
        } else {
          flowGraceStrikes++;
          if (flowGraceStrikes > 3) {
            rhythmBaselinePace = rollingPace;
            rhythmConsistentDistance = 0.0;
            flowGraceStrikes = 0;
            if (isFlowStateActive) {
              isFlowStateActive = false;
              showToast('หลุดจากสภาวะ Flow State');
            }
          }
        }
      }
    }
  }

  function checkDistanceCheckpoints(setCounts) {
    const bossMaxHp = getBossMaxHp(gameState.bossIndex, gameState.bossLoopCycle || 0);
    if (runDistanceKm >= nextChestKmCheckpoint) {
      nextChestKmCheckpoint += 1.0;
      const chestChance = setCounts.darktempest >= 4 ? 0.85 : 0.65;
      if (Math.random() < chestChance) {
        gameState.chestsAvailable += 1;
        recordSessionLoot({ chests: 1 });
        showToast('📦 สัญชาตญาณเงาตรวจพบ: คุณค้นพบหีบสมบัติดันเจี้ยน!');
        speakVoice('ค้นพบหีบสมบัติใหม่', false, 'combat');
      }
    }

    if (runDistanceKm >= nextKmAnnounceCheckpoint) {
      const kmMark = Math.floor(nextKmAnnounceCheckpoint);
      const splitSec = Math.max(1, runSeconds - (sessionStats.lastSplitSec || 0));
      sessionStats.lastSplitSec = runSeconds;
      const splitPaceStr = calculatePace(splitSec, 1.0);
      sessionStats.kmSplits.push({ km: kmMark, splitSec, paceStr: splitPaceStr });

      const currentPace = calculatePace(runSeconds, runDistanceKm);
      const bossRemainPct = Math.round((gameState.bossHpRemain / bossMaxHp) * 100);
      speakVoice(`ผ่านไปแล้ว ${kmMark} กิโลเมตร เพซเฉลี่ย ${currentPace} เลือดบอสเหลืออีก ${bossRemainPct} เปอร์เซ็นต์`, false, 'distance');
      nextKmAnnounceCheckpoint += 1.0;
    }
  }

  function calculateHrZone(bpm, maxHr) {
    if (bpm <= 0) return 0;
    const pct = (bpm / maxHr) * 100;
    if (pct < 60) return 1;
    if (pct < 70) return 2;
    if (pct < 80) return 3;
    if (pct < 90) return 4;
    return 5;
  }

  function updateHeartRate(bpm) {
    currentHeartRate = bpm;
    hrBpmEl.textContent = bpm > 0 ? bpm : '--';
    const zone = calculateHrZone(bpm, gameState.maxHr || 178);
    currentHrZone = zone;

    hrZoneBadgeEl.className = `hr-zone-badge zone-${zone}`;
    const zoneNames = {
      0: 'ไม่พบสัญญาณ',
      1: 'Zone 1: วอร์มอัป',
      2: 'Zone 2: สมาธิเงา (+EXP & MP)',
      3: 'Zone 3: BERSERK FRENZY! ⚡',
      4: 'Zone 4: เขตพลังสูง',
      5: 'Zone 5: อันตราย! (ผ่อนฝีเท้า)'
    };
    hrZoneBadgeEl.textContent = zoneNames[zone] || `Zone ${zone}`;

    runHudEl.classList.remove('hr-zone-glow-2', 'hr-zone-glow-4', 'hr-zone-glow-5');
    if (zone === 2 || zone === 4 || zone === 5) {
      runHudEl.classList.add(`hr-zone-glow-${zone}`);
    }

    if (zone !== previousHrZone && isRunning) {
      if (zone === 3) {
        triggerHaptic('engage');
        speakVoice('เข้าสู่โซนสาม สภาวะเบอร์เซิร์กปะทุ! พลังโจมตีติดคริติคอลร้อยเปอร์เซ็นต์', true, 'hrZone');
        showToast('⚡ BERSERK FRENZY: ชีพจร Zone 3 ล็อกเป้า! คริติคอล 100%');
      } else if (zone === 5) {
        triggerHaptic('goblin');
        speakVoice('คำเตือน! อัตราการเต้นหัวใจสูงเกินพิกัด กรุณาผ่อนฝีเท้าเพื่อความปลอดภัย', true, 'hrZone');
        showToast('⚠️ ระวัง! อัตราการเต้นหัวใจแตะ Zone 5 อันตราย');
      } else if (zone === 2) {
        speakVoice('เข้าสู่โซนสอง สมาธิเงาทำงาน ฟื้นฟูมานาและค่าประสบการณ์ไวขึ้น', false, 'hrZone');
      } else if (previousHrZone === 3 && zone !== 3) {
        speakVoice('หลุดจากโซนสาม สภาวะเบอร์เซิร์กสงบลง', false, 'hrZone');
      }
      previousHrZone = zone;
    }

    evaluateFrenzyState();
    renderHUD();
  }

  function evaluateFrenzyState() {
    if (isBleConnected) {
      if (currentHrZone === 3) {
        if (!isFrenzyActive) {
          isFrenzyActive = true;
          runHudEl.classList.add('frenzy-active');
          frenzyBannerEl.style.display = 'block';
        }
      } else if (isFrenzyActive) {
        isFrenzyActive = false;
        runHudEl.classList.remove('frenzy-active');
        frenzyBannerEl.style.display = 'none';
      }
    } else {
      if (runDistanceKm >= 0.05 && runSeconds > 10) {
        const rollingPace = getRecentRollingPace();
        if (rollingPace !== null && rollingPace <= 6.5 && rollingPace >= 5.5) {
          if (!isFrenzyActive) {
            isFrenzyActive = true;
            runHudEl.classList.add('frenzy-active');
            frenzyBannerEl.style.display = 'block';
            speakVoice('เข้าสู่เพซจำลองโซนสาม สภาวะเบอร์เซิร์กทำงาน!', true);
          }
        } else if (isFrenzyActive) {
          isFrenzyActive = false;
          runHudEl.classList.remove('frenzy-active');
          frenzyBannerEl.style.display = 'none';
        }
      } else if (isFrenzyActive) {
        isFrenzyActive = false;
        runHudEl.classList.remove('frenzy-active');
        frenzyBannerEl.style.display = 'none';
      }
    }
  }

  async function setupGattConnection(device) {
    bluetoothDevice = device;
    bluetoothDevice.addEventListener('gattserverdisconnected', onBluetoothDisconnected);

    const server = await bluetoothDevice.gatt.connect();
    const service = await server.getPrimaryService('heart_rate');
    hrCharacteristic = await service.getCharacteristic('heart_rate_measurement');

    await hrCharacteristic.startNotifications();
    hrCharacteristic.addEventListener('characteristicvaluechanged', handleHeartRateNotification);

    isBleConnected = true;
    const devName = bluetoothDevice.name || 'อุปกรณ์วัดชีพจร';
    gameState.lastBleDeviceName = devName;
    saveGame();

    btnBleConnect.classList.add('connected');
    btnBleConnect.textContent = `เชื่อมต่อแล้ว: ${devName}`;
    showToast(`🔗 เชื่อมต่อ ${devName} สำเร็จ!`);
    speakVoice('เชื่อมต่อสายวัดหัวใจเรียบร้อย ระบบพร้อมตรวจจับโซน');
  }

  async function connectBluetoothHeartRate(forceNew = false) {
    if (!('bluetooth' in navigator)) {
      showToast('⚠️ เบราว์เซอร์นี้ยังไม่รองรับ Web Bluetooth');
      return;
    }

    if (isBleConnected && bluetoothDevice && bluetoothDevice.gatt.connected) {
      bluetoothDevice.gatt.disconnect();
      return;
    }

    try {
      if (!forceNew && 'getDevices' in navigator.bluetooth) {
        const pairedDevices = await navigator.bluetooth.getDevices();
        if (pairedDevices.length > 0) {
          const matchedDevice = pairedDevices.find(d => d.name === gameState.lastBleDeviceName) || pairedDevices[0];
          if (matchedDevice) {
            showToast(`⚡ กำลังเชื่อมต่อด่วนกับ ${matchedDevice.name || 'อุปกรณ์เดิม'}...`);
            try {
              await setupGattConnection(matchedDevice);
              return;
            } catch (reconnectErr) {
              console.warn('เชื่อมต่อเดิมไม่สำเร็จ:', reconnectErr);
            }
          }
        }
      }

      showToast('กำลังค้นหา Smartwatch & สายวัดชีพจร...');
      const device = await navigator.bluetooth.requestDevice({
        filters: [
          { services: ['heart_rate'] },
          { namePrefix: 'HUAWEI' },
          { namePrefix: 'Huawei' },
          { namePrefix: 'Watch' },
          { namePrefix: 'Band' },
          { namePrefix: 'Garmin' },
          { namePrefix: 'Polar' },
          { namePrefix: 'Magene' },
          { namePrefix: 'CooSpo' },
          { namePrefix: 'Coros' }
        ],
        optionalServices: ['heart_rate']
      });

      await setupGattConnection(device);
    } catch (err) {
      console.warn('Bluetooth connection error:', err);
      showToast('ยกเลิกหรือล้มเหลวในการเชื่อมต่อ Bluetooth');
    }
  }

  function handleHeartRateNotification(event) {
    const value = event.target.value;
    const flags = value.getUint8(0);
    const is16Bit = (flags & 0x01) !== 0;
    let hrValue = is16Bit ? value.getUint16(1, true) : value.getUint8(1);
    updateHeartRate(hrValue);
  }

  function onBluetoothDisconnected() {
    isBleConnected = false;
    currentHeartRate = 0;
    currentHrZone = 0;
    btnBleConnect.classList.remove('connected');
    const labelName = gameState.lastBleDeviceName ? `🔗 เชื่อมต่อ: ${gameState.lastBleDeviceName}` : '🔗 เชื่อมต่อสายคาดอก BLE';
    btnBleConnect.textContent = labelName;
    updateHeartRate(0);
    showToast('⚠️ สัญญาณสายวัดหัวใจ Bluetooth ขาดการเชื่อมต่อ');
    speakVoice('สายวัดหัวใจตัดการเชื่อมต่อ');
  }

  btnBleConnect.addEventListener('click', () => connectBluetoothHeartRate(false));
  btnBleConnect.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showToast('กำลังค้นหาและจับคู่อุปกรณ์บลูทูธตัวใหม่...');
    connectBluetoothHeartRate(true);
  });

  function syncAudioCoachUI() {
    const coach = getAudioCoachConfig();
    if (voiceToggleBtn) {
      voiceToggleBtn.classList.toggle('muted', !coach.enabled);
      voiceToggleBtn.textContent = coach.enabled ? '🔊 เปิด' : '🔇 ปิด';
    }
    if (coachToggleMaster) coachToggleMaster.checked = !!coach.enabled;
    if (coachToggleSfx) coachToggleSfx.checked = coach.sfx !== false;
    if (coachToggleDistance) coachToggleDistance.checked = !!coach.distance;
    if (coachToggleHrZone) coachToggleHrZone.checked = !!coach.hrZone;
    if (coachToggleCombat) coachToggleCombat.checked = !!coach.combat;
    if (coachToggleUi) coachToggleUi.checked = !!coach.ui;
  }

  voiceToggleBtn.addEventListener('click', () => {
    const coach = getAudioCoachConfig();
    coach.enabled = !coach.enabled;
    syncAudioCoachUI();
    saveGame();
    if (coach.enabled) {
      speakVoice('เปิดระบบเสียงโค้ชนำทาง', true, null);
      showToast('🔊 เปิดเสียงโค้ชแล้ว');
    } else {
      window.speechSynthesis.cancel();
      showToast('🔇 ปิดเสียงโค้ชแล้ว');
    }
  });

  if (btnAudioCoachSettings && audioCoachModal) {
    btnAudioCoachSettings.addEventListener('click', () => {
      syncAudioCoachUI();
      audioCoachModal.style.display = 'flex';
    });
  }
  if (btnCoachClose && audioCoachModal) {
    btnCoachClose.addEventListener('click', () => {
      audioCoachModal.style.display = 'none';
    });
  }
  if (btnCoachTest) {
    btnCoachTest.addEventListener('click', () => {
      const coach = getAudioCoachConfig();
      if (!coach.enabled) {
        showToast('กรุณาเปิดสวิตช์หลักของเสียงโค้ชก่อนทดสอบ');
        return;
      }
      speakVoice('ระบบเสียงโค้ชพร้อมนำทางนักล่าเงาแล้วครับ', true, null);
    });
  }

  const bindCoachCheck = (el, key) => {
    if (!el) return;
    el.addEventListener('change', () => {
      const coach = getAudioCoachConfig();
      coach[key] = el.checked;
      if (key === 'enabled' && !el.checked && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      syncAudioCoachUI();
      saveGame();
    });
  };
  bindCoachCheck(coachToggleMaster, 'enabled');
  bindCoachCheck(coachToggleSfx, 'sfx');
  bindCoachCheck(coachToggleDistance, 'distance');
  bindCoachCheck(coachToggleHrZone, 'hrZone');
  bindCoachCheck(coachToggleCombat, 'combat');
  bindCoachCheck(coachToggleUi, 'ui');

  function updateHistoryAccordionUI() {
    if (gameState.isHistoryCollapsed) {
      historySectionEl.classList.add('collapsed');
      btnToggleHistory.textContent = '▸ กางออก';
    } else {
      historySectionEl.classList.remove('collapsed');
      btnToggleHistory.textContent = '▾ พับเก็บ';
    }
  }

  btnToggleHistory.addEventListener('click', () => {
    gameState.isHistoryCollapsed = !gameState.isHistoryCollapsed;
    updateHistoryAccordionUI();
    saveGame();
  });

  historyCollapsedSummary.addEventListener('click', () => {
    gameState.isHistoryCollapsed = false;
    updateHistoryAccordionUI();
    saveGame();
  });

  function openMysteryChest() {
    if (gameState.chestsAvailable <= 0) return;
    gameState.chestsAvailable -= 1;

    const roll = Math.random();
    const maxSlots = getMaxInventorySlots();
    if (roll < 0.40 && gameState.inventory.length < maxSlots) {
      const newItem = rollRandomItem(true, gameState.bossLoopCycle || 0);
      gameState.inventory.push(newItem);
      const setLabel = SET_DATABASE[newItem.setId] ? ` [${SET_DATABASE[newItem.setId].name}]` : '';
      showToast(`🎁 พบอุปกรณ์: [${newItem.rarity.toUpperCase()}] ${newItem.name}${setLabel}!`);
      speakVoice(`ได้รับอุปกรณ์ระดับ ${newItem.rarity}`, false, 'ui');
    } else if (roll < 0.65) {
      const droppedRune = rollRandomRuneDrop(false);
      showToast(`🪨 พบหินรูนโบราณ: ${droppedRune.name} Rune! (${droppedRune.statDesc})`);
      speakVoice(`ได้รับหินรูน ${droppedRune.name}`, false, 'ui');
    } else if (roll < 0.85) {
      const loopGoldBonus = 1 + ((gameState.bossLoopCycle || 0) * 0.2);
      const goldDrop = Math.floor((120 + Math.random() * 220) * loopGoldBonus);
      gameState.gold += goldDrop;
      showToast(`🎁 พบถุงทองโบราณ +${goldDrop} 🪙`);
    } else if (roll < 0.95) {
      const expDrop = Math.floor(800 + Math.random() * 1000);
      showToast(`🎁 ดูดซับผลึกวิญญาณ +${expDrop} EXP`);
      addExp(expDrop);
    } else {
      gameState.statPoints = (gameState.statPoints || 0) + 1;
      showToast(`🌟 JACKPOT! หีบสมบัติมอบ +1 แต้มสเตตัสอิสระ!`);
      speakVoice('แจ็กพอต ได้รับแต้มสเตตัสอิสระ', false, 'ui');
    }

    saveGame();
    renderUI();
  }

  btnOpenChest.addEventListener('click', openMysteryChest);

  // --- Runeword Advisor & One-Click Socketing Helper ---
  function getCompatibleRunewordsForItem(item) {
    if (!item) return [];
    return RUNEWORD_DATABASE.filter(rw => rw.types.includes(item.type));
  }

  function socketFullRuneword(rwId) {
    const item = selectedInventoryItem;
    const rw = RUNEWORD_DATABASE.find(r => r.id === rwId);
    if (!item || !rw) return;

    if (!rw.types.includes(item.type) || item.socketsMax !== rw.runes.length) {
      showToast('⚠️ จำนวนช่องเจาะของไอเทมไม่ตรงกับสูตรคำรูนนี้');
      return;
    }

    const inserted = item.socketedRunes || [];
    for (let i = 0; i < inserted.length; i++) {
      if (inserted[i] !== rw.runes[i]) {
        showToast('⚠️ ลำดับรูนที่ฝังไว้ก่อนหน้าไม่ตรงกับสูตรคำรูนนี้');
        return;
      }
    }

    const neededCounts = {};
    for (let i = inserted.length; i < rw.runes.length; i++) {
      const rk = rw.runes[i];
      neededCounts[rk] = (neededCounts[rk] || 0) + 1;
    }

    for (const rk of Object.keys(neededCounts)) {
      if ((gameState.runeStash[rk] || 0) < neededCounts[rk]) {
        const rName = RUNE_DATABASE[rk] ? RUNE_DATABASE[rk].name : rk;
        showToast(`⚠️ หินรูน ${rName} ในคลังไม่เพียงพอ`);
        return;
      }
    }

    for (let i = inserted.length; i < rw.runes.length; i++) {
      const rk = rw.runes[i];
      gameState.runeStash[rk] -= 1;
      item.socketedRunes.push(rk);
    }

    const activatedRw = checkRuneword(item);
    if (activatedRw) {
      item.activeRuneword = activatedRw;
      showToast(`⚡ ฝังรูนครบเซ็ตและปลุกพลังคำรูน: ${activatedRw.name} สำเร็จ!`);
      speakVoice(`ปลุกพลังคำรูนโบราณสำเร็จ ${activatedRw.name} พลังอสูรตื่นขึ้นแล้ว`, true);
    }

    saveGame();
    renderUI();
    renderSocketModalUI();
  }

  function renderRunewordAdvisorForItem(item, containerEl, listEl, allowDirectSocket = false) {
    if (!containerEl || !listEl || !item) return;

    const typeMatches = getCompatibleRunewordsForItem(item);
    if (typeMatches.length === 0) {
      containerEl.style.display = 'none';
      return;
    }

    containerEl.style.display = 'flex';
    listEl.innerHTML = '';

    const inserted = item.socketedRunes || [];

    typeMatches.forEach(rw => {
      const reqCount = rw.runes.length;
      const isExactSocketCount = item.socketsMax === reqCount;

      let prefixMatches = true;
      for (let i = 0; i < inserted.length; i++) {
        if (inserted[i] !== rw.runes[i]) {
          prefixMatches = false;
          break;
        }
      }

      const neededCounts = {};
      for (let i = inserted.length; i < reqCount; i++) {
        const rk = rw.runes[i];
        neededCounts[rk] = (neededCounts[rk] || 0) + 1;
      }
      let hasAllNeeded = isExactSocketCount && prefixMatches && inserted.length < reqCount;
      Object.keys(neededCounts).forEach(rk => {
        if ((gameState.runeStash[rk] || 0) < neededCounts[rk]) {
          hasAllNeeded = false;
        }
      });

      const card = document.createElement('div');
      card.className = `rw-advisor-item ${isExactSocketCount ? 'exact-match' : 'incompatible-sockets'}`;

      let statusTagHtml = '';
      if (!isExactSocketCount) {
        statusTagHtml = `<span class="rw-advisor-tag warn">ต้องใช้ ${reqCount} ช่อง (ชิ้นนี้มี ${item.socketsMax} ช่อง)</span>`;
      } else if (item.activeRuneword && item.activeRuneword.id === rw.id) {
        statusTagHtml = `<span class="rw-advisor-tag ready">⚡ ปลุกพลังแล้ว!</span>`;
      } else if (!prefixMatches && inserted.length > 0) {
        statusTagHtml = `<span class="rw-advisor-tag warn">ลำดับรูนที่ฝังไม่ตรง</span>`;
      } else if (hasAllNeeded) {
        statusTagHtml = `<span class="rw-advisor-tag ready">✅ รูนในคลังครบ พร้อมสร้าง!</span>`;
      } else {
        statusTagHtml = `<span class="rw-advisor-tag">ตรงช่องเจาะ (${reqCount} ช่อง)</span>`;
      }

      const pillsHtml = rw.runes.map((rk, idx) => {
        const rInfo = RUNE_DATABASE[rk];
        const isAlreadyIn = idx < inserted.length && inserted[idx] === rk;
        const isOwned = (gameState.runeStash[rk] || 0) > 0;
        const pillClass = isAlreadyIn ? 'inserted' : (isOwned ? 'owned' : '');
        const mark = isAlreadyIn ? '✓' : (isOwned ? '●' : '○');
        return `<span class="rw-rune-pill ${pillClass}">${mark} ${rInfo ? rInfo.name : rk} (#${rInfo ? rInfo.number : '?'})</span>`;
      }).join(' ➔ ');

      const quickSocketBtnHtml = (allowDirectSocket && hasAllNeeded)
        ? `<button type="button" class="btn-socket-runeword-now" data-rwid="${rw.id}">⚡ ฝังรูนครบเซ็ตตามสูตรนี้ทันที</button>`
        : '';

      card.innerHTML = `
        <div class="rw-advisor-header">
          <span class="rw-advisor-name">⚡ ${rw.name}</span>
          ${statusTagHtml}
        </div>
        <div class="rw-recipe-pills">${pillsHtml}</div>
        <div class="rw-advisor-desc">${rw.desc}</div>
        ${quickSocketBtnHtml}
      `;

      const quickBtn = card.querySelector('.btn-socket-runeword-now');
      if (quickBtn) {
        quickBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          socketFullRuneword(rw.id);
        });
      }

      listEl.appendChild(card);
    });
  }

  function openRunewordCodexModal() {
    if (!runewordCodexModalEl || !runewordCodexListEl) return;
    runewordCodexListEl.innerHTML = '';

    RUNEWORD_DATABASE.forEach(rw => {
      const pillsHtml = rw.runes.map(rk => {
        const rInfo = RUNE_DATABASE[rk];
        const isOwned = (gameState.runeStash[rk] || 0) > 0;
        return `<span class="rw-rune-pill ${isOwned ? 'owned' : ''}">${rInfo.name} (#${rInfo.number})</span>`;
      }).join(' ➔ ');

      const card = document.createElement('div');
      card.className = 'rw-advisor-item exact-match';
      card.innerHTML = `
        <div class="rw-advisor-header">
          <span class="rw-advisor-name">⚡ ${rw.name}</span>
          <span class="rw-advisor-tag">${rw.typeLabels || rw.types.join(', ')}</span>
        </div>
        <div class="rw-recipe-pills">${pillsHtml}</div>
        <div class="rw-advisor-desc">${rw.desc}</div>
      `;
      runewordCodexListEl.appendChild(card);
    });

    runewordCodexModalEl.style.display = 'flex';
  }

  if (btnOpenRunewordCodex) btnOpenRunewordCodex.addEventListener('click', openRunewordCodexModal);
  if (btnRwCodexClose) btnRwCodexClose.addEventListener('click', () => { runewordCodexModalEl.style.display = 'none'; });

  function renderRuneStash() {
    if (!runeGridEl || !runeCountSummaryEl) return;
    let totalRunes = 0;
    const ownedKeys = [];

    Object.keys(RUNE_DATABASE).forEach(rKey => {
      const count = gameState.runeStash[rKey] || 0;
      if (count > 0) {
        totalRunes += count;
        ownedKeys.push(rKey);
      }
    });

    runeCountSummaryEl.textContent = ownedKeys.length > 0
      ? `${totalRunes} ก้อน (${ownedKeys.length} ชนิด)`
      : '0 ก้อน';

    const isHidden = !!gameState.isRuneStashHidden;
    if (runeStashBodyEl) {
      runeStashBodyEl.style.display = isHidden ? 'none' : 'block';
    }
    if (btnToggleRuneStash) {
      btnToggleRuneStash.textContent = isHidden ? '▸ แสดง' : '▾ ซ่อน';
    }
    if (isHidden) return;

    runeGridEl.innerHTML = '';
    if (ownedKeys.length === 0) {
      if (runeEmptyMsgEl) runeEmptyMsgEl.style.display = 'block';
      runeGridEl.style.display = 'none';
      return;
    }

    if (runeEmptyMsgEl) runeEmptyMsgEl.style.display = 'none';
    runeGridEl.style.display = 'grid';

    ownedKeys.forEach(rKey => {
      const r = RUNE_DATABASE[rKey];
      const count = gameState.runeStash[rKey] || 0;
      const card = document.createElement('div');
      card.className = 'rune-card has-rune';
      card.title = r.statDesc;
      card.innerHTML = `
        <span class="rune-card-icon">${r.icon}</span>
        <span class="rune-card-name">${r.name}</span>
        <span class="rune-card-tier">#${r.number}</span>
        <span class="rune-card-qty">x${count}</span>
      `;
      runeGridEl.appendChild(card);
    });
  }

  if (btnToggleRuneStash) {
    btnToggleRuneStash.addEventListener('click', () => {
      gameState.isRuneStashHidden = !gameState.isRuneStashHidden;
      saveGame();
      renderRuneStash();
    });
  }

  function renderEquipmentAndInventory() {
    const eq = gameState.equipment;
    const eqBonus = calculateEquipmentBonuses();
    const critBonusText = eqBonus.bonusCritDmg > 0 ? ` | คริแรง +${Math.round(eqBonus.bonusCritDmg * 100)}%` : '';
    const ultBonusText = eqBonus.bonusUltDmg > 0 ? ` | ไม้ตาย +${eqBonus.bonusUltDmg}%` : '';
    const pierceText = eqBonus.bonusArmorPierce > 0 ? ` | ทะลุเกราะ +${eqBonus.bonusArmorPierce}%` : '';
    equipSummaryEl.textContent = `ดาเมจ +${eqBonus.bonusDmg}% | STA +${eqBonus.bonusSta}% | คริ +${eqBonus.bonusCrit}%${critBonusText}${ultBonusText}${pierceText}`;

    const slots = ['weapon', 'armor', 'boots', 'relic', 'ring', 'bracelet'];
    slots.forEach(slotType => {
      const slotBox = document.getElementById(`slot-${slotType}`);
      const iconEl = document.getElementById(`icon-slot-${slotType}`);
      const nameEl = document.getElementById(`name-slot-${slotType}`);
      const setTagEl = document.getElementById(`set-slot-${slotType}`);
      const equippedItem = eq[slotType];

      if (equippedItem) {
        slotBox.classList.add('equipped');
        iconEl.textContent = equippedItem.icon;
        nameEl.textContent = equippedItem.activeRuneword ? `⚡ ${equippedItem.activeRuneword.name.split(' ')[0]}` : equippedItem.name;

        if (equippedItem.setId && SET_DATABASE[equippedItem.setId]) {
          const s = SET_DATABASE[equippedItem.setId];
          slotBox.classList.add('has-set');
          setTagEl.textContent = s.name.replace('เซ็ต', '');
          setTagEl.style.backgroundColor = `${s.color}22`;
          setTagEl.style.color = s.color;
          setTagEl.style.borderColor = s.color;
        } else {
          slotBox.classList.remove('has-set');
        }
      } else {
        slotBox.classList.remove('equipped', 'has-set');
        const defaultIcons = { weapon: '🗡️', armor: '🛡️', boots: '🥾', relic: '🧿', ring: '💍', bracelet: '📿' };
        iconEl.textContent = defaultIcons[slotType];
        nameEl.textContent = 'ว่างเปล่า';
      }
    });

    setBonusesContainerEl.innerHTML = '';
    const setCounts = eqBonus.setCounts;
    let hasAnySet = false;

    Object.keys(SET_DATABASE).forEach(sId => {
      const count = setCounts[sId] || 0;
      if (count >= 2) {
        hasAnySet = true;
        const s = SET_DATABASE[sId];
        const card = document.createElement('div');
        card.className = 'set-bonus-badge';
        card.style.borderColor = `${s.color}55`;
        card.innerHTML = `
          <div class="set-bonus-header" style="color: ${s.color};">
            <span>${s.icon} ${s.name} (${count}/4 ชิ้น)</span>
            <span>${count >= 4 ? '✨ ปลดล็อกครบ 4 ชิ้น' : '⚡ ปลดล็อก 2 ชิ้น'}</span>
          </div>
          <div class="set-bonus-text ${count >= 2 ? 'active' : ''}">• (2 ชิ้น): ${s.bonuses[2]}</div>
          <div class="set-bonus-text ${count >= 4 ? 'active' : ''}">• (4 ชิ้น): ${s.bonuses[4]}</div>
        `;
        setBonusesContainerEl.appendChild(card);
      }
    });

    if (!hasAnySet) {
      setBonusesContainerEl.innerHTML = `
        <div style="font-size: 0.62rem; color: #71717a; text-align: center; padding: 4px;">
          สวมใส่อุปกรณ์ในเซ็ตเดียวกัน 2 หรือ 4 ชิ้น เพื่อปลดล็อกพลังเซ็ตโบราณ
        </div>
      `;
    }

    invCountEl.textContent = gameState.inventory.length;
    const currentMaxSlots = getMaxInventorySlots();
    if (invMaxEl) invMaxEl.textContent = currentMaxSlots;
    if (btnExpandInv) {
      const bagCost = getBagPrice();
      const isMaxBag = currentMaxSlots >= 150;
      btnExpandInv.textContent = isMaxBag ? '🎒 MAX (150)' : ('🎒 +5 ช่อง (' + bagCost.toLocaleString() + '🪙)');
      btnExpandInv.disabled = isMaxBag || (gameState.gold < bagCost);
    }
    inventoryGridEl.innerHTML = '';

    const filteredItems = currentInvFilter === 'all'
      ? gameState.inventory
      : gameState.inventory.filter(i => i.type === currentInvFilter);

    if (filteredItems.length === 0) {
      inventoryGridEl.innerHTML = '<div style="grid-column: span 4; font-size: 0.66rem; color: #71717a; text-align: center; padding: 18px 0;">ไม่มีไอเทมในหมวดหมู่นี้</div>';
    } else {
      filteredItems.forEach(item => {
        const card = document.createElement('div');
        card.className = `inv-item-card rarity-${item.rarity}`;
        
        let setDotHtml = '';
        if (item.setId && SET_DATABASE[item.setId]) {
          setDotHtml = `<div class="inv-item-set-dot" style="background: ${SET_DATABASE[item.setId].color};" title="${SET_DATABASE[item.setId].name}"></div>`;
        }

        let socketIndicator = '';
        if (item.socketsMax > 0) {
          const filled = (item.socketedRunes || []).length;
          socketIndicator = `<span class="inv-item-socket-tag">${item.activeRuneword ? '⚡' : '⬡'} ${filled}/${item.socketsMax}</span>`;
        }

        const displayName = item.activeRuneword ? `⚡ ${item.activeRuneword.name.split(' ')[0]}` : item.name;

        card.innerHTML = `
          ${setDotHtml}
          <span class="inv-item-icon">${item.icon}</span>
          <span class="inv-item-name">${displayName}</span>
          ${socketIndicator}
        `;
        card.addEventListener('click', () => openItemModal(item));
        inventoryGridEl.appendChild(card);
      });
    }
  }

  document.querySelectorAll('.inv-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.inv-tab-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      currentInvFilter = btn.getAttribute('data-filter');
      renderEquipmentAndInventory();
    });
  });

  function openItemModal(item) {
    selectedInventoryItem = item;
    modalItemIconEl.textContent = item.icon;
    modalItemNameEl.textContent = item.activeRuneword ? `⚡ [คำรูน] ${item.activeRuneword.name}` : item.name;
    const loopText = item.loopLevel ? ` [Loop ${item.loopLevel}]` : '';
    modalItemRarityEl.className = `modal-item-rarity rarity-${item.rarity}`;
    modalItemRarityEl.textContent = `ระดับ: ${item.rarity.toUpperCase()}${loopText}`;
    modalItemRarityEl.style.color = item.rarity === 'cosmic' ? '#38bdf8' : `var(--rarity-${item.rarity})`;

    if (item.setId && SET_DATABASE[item.setId]) {
      const s = SET_DATABASE[item.setId];
      modalItemSetEl.style.display = 'inline-block';
      modalItemSetEl.textContent = `${s.icon} ${s.name}`;
      modalItemSetEl.style.color = s.color;
      modalItemSetEl.style.borderColor = `${s.color}66`;
      modalItemSetEl.style.backgroundColor = `${s.color}15`;
      modalSetBonus2El.textContent = `(2 ชิ้น) ${s.bonuses[2]}`;
      modalSetBonus4El.textContent = `(4 ชิ้น) ${s.bonuses[4]}`;
      document.getElementById('modal-set-desc-box').style.display = 'flex';
    } else {
      modalItemSetEl.style.display = 'none';
      document.getElementById('modal-set-desc-box').style.display = 'none';
    }

    if (item.socketsMax > 0) {
      modalSocketsRowEl.style.display = 'flex';
      modalSocketsRowEl.innerHTML = '';
      for (let i = 0; i < item.socketsMax; i++) {
        const node = document.createElement('span');
        const rKey = (item.socketedRunes || [])[i];
        if (rKey && RUNE_DATABASE[rKey]) {
          node.className = 'socket-node';
          node.textContent = `⬢ ${RUNE_DATABASE[rKey].name} (#${RUNE_DATABASE[rKey].number})`;
        } else {
          node.className = 'socket-node empty';
          node.textContent = '⬡ ช่องว่าง';
        }
        modalSocketsRowEl.appendChild(node);
      }
      btnModalSocket.style.display = 'inline-block';
    } else {
      modalSocketsRowEl.style.display = 'none';
      btnModalSocket.style.display = 'none';
    }

    if (item.activeRuneword) {
      modalRunewordDescBoxEl.style.display = 'flex';
      modalRunewordTitleEl.textContent = `⚡ คำรูน: ${item.activeRuneword.name}`;
      modalRunewordDescEl.textContent = item.activeRuneword.desc;
    } else {
      modalRunewordDescBoxEl.style.display = 'none';
    }

    renderRunewordAdvisorForItem(item, modalRwAdvisorBoxEl, modalRwAdvisorListEl, false);

    const statTypeNames = {
      weapon: 'ดาเมจพื้นฐาน',
      armor: 'ความอึด STA',
      boots: 'ดาเมจความเร็ว',
      relic: 'โบนัสเหรียญทอง',
      ring: 'พลังทำลายล้างท่าไม้ตาย',
      bracelet: 'คริติคอลดาเมจ & ดาเมจ'
    };

    modalMainStatEl.textContent = `ค่าพลังหลัก: +${item.mainStatVal}% (${statTypeNames[item.type] || 'ตามชิ้นส่วน'})`;
    modalSubStatEl.textContent = item.subStatVal ? `ออปชันเสริม: +${item.subStatVal}% คริติคอล/ดาเมจ` : 'ไม่มีออปชันเสริม';

    if (modalSubStat2El) {
      if (item.subStat2Val) {
        modalSubStat2El.style.display = 'block';
        modalSubStat2El.textContent = `✨ ออปชันโบราณ: +${item.subStat2Val}% คริติคอลดาเมจ (Crit DMG)`;
      } else {
        modalSubStat2El.style.display = 'none';
      }
    }

    if (modalCosmicPerkEl) {
      modalCosmicPerkEl.style.display = item.rarity === 'cosmic' ? 'block' : 'none';
    }

    btnModalSalvage.textContent = `ย่อยเป็น +${item.goldValue.toLocaleString()} 🪙`;
    itemModalEl.style.display = 'flex';
  }

  function closeItemModal() {
    itemModalEl.style.display = 'none';
    selectedInventoryItem = null;
  }

  btnModalCancel.addEventListener('click', closeItemModal);

  btnModalEquip.addEventListener('click', () => {
    if (!selectedInventoryItem) return;
    const type = selectedInventoryItem.type;
    const currentEquipped = gameState.equipment[type];

    gameState.inventory = gameState.inventory.filter(i => i.id !== selectedInventoryItem.id);
    if (currentEquipped) gameState.inventory.push(currentEquipped);
    gameState.equipment[type] = selectedInventoryItem;

    showToast(`⚔️ สวมใส่ ${selectedInventoryItem.name} เรียบร้อย!`);
    closeItemModal();
    saveGame();
    renderUI();
  });

  btnModalSalvage.addEventListener('click', () => {
    if (!selectedInventoryItem) return;
    gameState.inventory = gameState.inventory.filter(i => i.id !== selectedInventoryItem.id);
    gameState.gold += selectedInventoryItem.goldValue;
    showToast(`♻ ย่อยสลายไอเทม ได้รับ +${selectedInventoryItem.goldValue.toLocaleString()} 🪙`);
    closeItemModal();
    saveGame();
    renderUI();
  });

  document.querySelectorAll('.slot-box').forEach(slot => {
    slot.addEventListener('click', () => {
      const type = slot.getAttribute('data-slottype');
      const item = gameState.equipment[type];
      if (item) {
        const maxSlots = getMaxInventorySlots();
        if (gameState.inventory.length >= maxSlots) {
          showToast('กระเป๋าเต็ม (สูงสุด ' + maxSlots + ' ชิ้น) ไม่สามารถถอดอุปกรณ์ได้');
          return;
        }
        gameState.inventory.push(item);
        gameState.equipment[type] = null;
        showToast(`ถอด ${item.name} เก็บเข้ากระเป๋า`);
        saveGame();
        renderUI();
      }
    });
  });

  function openSocketModal() {
    if (!selectedInventoryItem || selectedInventoryItem.socketsMax <= 0) return;
    itemModalEl.style.display = 'none';
    renderSocketModalUI();
    socketModalEl.style.display = 'flex';
  }

  function closeSocketModal() {
    socketModalEl.style.display = 'none';
    if (selectedInventoryItem) openItemModal(selectedInventoryItem);
  }

  function renderSocketModalUI() {
    const item = selectedInventoryItem;
    if (!item) return;

    socketTargetSummaryEl.textContent = `🎯 ${item.name} (${item.socketedRunes.length}/${item.socketsMax} ช่อง)`;
    socketSlotsDisplayEl.innerHTML = '';

    for (let i = 0; i < item.socketsMax; i++) {
      const rKey = (item.socketedRunes || [])[i];
      const row = document.createElement('div');
      row.className = 'socket-slot-row';
      if (rKey && RUNE_DATABASE[rKey]) {
        const r = RUNE_DATABASE[rKey];
        row.innerHTML = `
          <span class="socket-slot-title">ช่องที่ ${i + 1}: ${r.icon} ${r.name} (#${r.number})</span>
          <span class="socket-slot-value">${r.statDesc}</span>
        `;
      } else {
        row.innerHTML = `
          <span class="socket-slot-title">ช่องที่ ${i + 1}: ⬡ ช่องว่าง</span>
          <span class="socket-slot-value" style="color: #a1a1aa;">พร้อมฝัง</span>
        `;
      }
      socketSlotsDisplayEl.appendChild(row);
    }

    renderRunewordAdvisorForItem(item, socketAdvisorBoxEl, socketAdvisorListEl, true);

    const hasEmptySlot = item.socketedRunes.length < item.socketsMax;
    socketRunesListEl.innerHTML = '';

    if (!hasEmptySlot) {
      socketRunesListEl.innerHTML = '<div style="grid-column: span 3; font-size: 0.65rem; color: #a1a1aa; text-align: center; padding: 12px 0;">ช่องเจาะของไอเทมนี้เต็มแล้ว</div>';
    } else {
      let availableCount = 0;
      Object.keys(RUNE_DATABASE).forEach(rKey => {
        const count = gameState.runeStash[rKey] || 0;
        if (count > 0) {
          availableCount++;
          const r = RUNE_DATABASE[rKey];
          const choice = document.createElement('div');
          choice.className = 'socket-rune-choice';
          choice.innerHTML = `
            <span style="font-size: 1.1rem;">${r.icon}</span>
            <span class="socket-choice-name">${r.name} (#${r.number})</span>
            <span class="socket-choice-qty">${r.statDesc} (x${count})</span>
          `;
          choice.addEventListener('click', () => insertRuneIntoItem(rKey));
          socketRunesListEl.appendChild(choice);
        }
      });

      if (availableCount === 0) {
        socketRunesListEl.innerHTML = '<div style="grid-column: span 3; font-size: 0.65rem; color: #a1a1aa; text-align: center; padding: 12px 0;">ไม่มีหินรูนใน Stash (ออกล่าเพื่อค้นหา)</div>';
      }
    }

    const hasHel = (gameState.runeStash['hel'] || 0) > 0;
    const hasAnySocketed = item.socketedRunes.length > 0;
    if (hasAnySocketed) {
      btnModalUnsocket.style.display = 'inline-block';
      btnModalUnsocket.textContent = hasHel ? 'ล้างรูน (ใช้ Hel 1 ก้อน)' : 'ต้องการ Hel Rune เพื่อล้าง';
      btnModalUnsocket.disabled = !hasHel;
    } else {
      btnModalUnsocket.style.display = 'none';
    }
  }

  function insertRuneIntoItem(runeKey) {
    const item = selectedInventoryItem;
    if (!item || item.socketedRunes.length >= item.socketsMax) return;
    if ((gameState.runeStash[runeKey] || 0) <= 0) return;

    gameState.runeStash[runeKey] -= 1;
    item.socketedRunes.push(runeKey);

    const r = RUNE_DATABASE[runeKey];
    showToast(`🪨 ฝัง ${r.name} Rune ลงใน ${item.name} สำเร็จ!`);

    const runeword = checkRuneword(item);
    if (runeword) {
      item.activeRuneword = runeword;
      showToast(`⚡ ปลุกพลังคำรูนโบราณสำเร็จ: ${runeword.name}!`);
      speakVoice(`ปลุกพลังคำรูนโบราณสำเร็จ ${runeword.name} พลังอสูรตื่นขึ้นแล้ว`, true);
    }

    saveGame();
    renderUI();
    renderSocketModalUI();
  }

  function unsocketItemWithHel() {
    const item = selectedInventoryItem;
    if (!item || !item.socketedRunes || item.socketedRunes.length === 0) return;
    if ((gameState.runeStash['hel'] || 0) <= 0) {
      showToast('⚠️ ต้องการ Hel Rune (#15) ใน Stash 1 ก้อนเพื่อล้างรูน');
      return;
    }

    gameState.runeStash['hel'] -= 1;
    item.socketedRunes = [];
    item.activeRuneword = null;

    showToast(`✨ ใช้ Hel Rune ล้างช่องเจาะของ ${item.name} เรียบร้อย!`);
    speakVoice('ล้างหินรูนออกจากอุปกรณ์เรียบร้อย');

    saveGame();
    renderUI();
    renderSocketModalUI();
  }

  btnModalSocket.addEventListener('click', openSocketModal);
  btnSocketModalClose.addEventListener('click', closeSocketModal);
  btnModalUnsocket.addEventListener('click', unsocketItemWithHel);

  function renderMonsterCodex() {
    const defeatedBosses = BOSS_DATABASE.filter(boss => ((gameState.bestiary[boss.id] && gameState.bestiary[boss.id].kills) || 0) > 0);
    const defeatedRoaming = ROAMING_MONSTER_DATABASE.filter(rm => ((gameState.bestiary[rm.id] && gameState.bestiary[rm.id].kills) || 0) > 0);
    const defeatedTotal = defeatedBosses.length + defeatedRoaming.length;
    const totalMonsters = BOSS_DATABASE.length + ROAMING_MONSTER_DATABASE.length;

    if (codexCounterEl) {
      codexCounterEl.textContent = `ปลดล็อก ${defeatedTotal}/${totalMonsters}`;
    }

    const isHidden = !!gameState.isCodexHidden;
    if (codexBodyEl) {
      codexBodyEl.style.display = isHidden ? 'none' : 'block';
    }
    if (btnToggleCodex) {
      btnToggleCodex.textContent = isHidden ? '▸ แสดง' : '▾ ซ่อน';
    }
    if (isHidden) return;

    if (codexEmptyMsgEl) {
      codexEmptyMsgEl.style.display = defeatedTotal === 0 ? 'block' : 'none';
    }

    codexListEl.innerHTML = '';
    if (codexBossHeaderEl) {
      codexBossHeaderEl.style.display = defeatedBosses.length > 0 ? 'block' : 'none';
      codexBossHeaderEl.textContent = `⚠️ ดันเจี้ยนบอสที่พิชิตแล้ว (${defeatedBosses.length}/${BOSS_DATABASE.length})`;
    }
    defeatedBosses.forEach(boss => {
      const bInfo = gameState.bestiary[boss.id] || { kills: 0 };
      const weakEl = ELEMENT_DATABASE[boss.weakElement];
      const resEl = ELEMENT_DATABASE[boss.resistElement];
      const card = document.createElement('div');
      card.className = 'codex-item';
      card.innerHTML = `
        <div class="codex-avatar">${boss.avatar}</div>
        <div class="codex-info">
          <div class="codex-name">${boss.name}</div>
          <div class="codex-tier">${boss.tier} • แพ้: ${weakEl ? weakEl.icon + weakEl.name : '-'} | ต้าน: ${resEl ? resEl.icon + resEl.name : '-'}</div>
        </div>
        <div class="codex-kills">สยบ: ${bInfo.kills}</div>
      `;
      codexListEl.appendChild(card);
    });

    if (codexRoamingListEl) {
      codexRoamingListEl.innerHTML = '';
      if (codexRoamingHeaderEl) {
        codexRoamingHeaderEl.style.display = defeatedRoaming.length > 0 ? 'block' : 'none';
        codexRoamingHeaderEl.textContent = `🗺️ อสูรบนแผนที่ที่พิชิตแล้ว (${defeatedRoaming.length}/${ROAMING_MONSTER_DATABASE.length})`;
      }
      defeatedRoaming.forEach(rm => {
        const bInfo = gameState.bestiary[rm.id] || { kills: 0 };
        const scaled = App.getRoamingMonsterScaledStats(rm, gameState.level || 1);
        const tomeInfo = ELEMENT_DATABASE[rm.dropTomeElement];
        const card = document.createElement('div');
        card.className = 'codex-item roaming-codex';
        card.innerHTML = `
          <div class="codex-avatar">${rm.avatar}</div>
          <div class="codex-info">
            <div class="codex-name">${rm.name} (${rm.thName})</div>
            <div class="codex-tier">HP LV.${scaled.level}: ${scaled.maxHpKm.toFixed(2)} กม. • ดรอป: 📕 คัมภีร์${tomeInfo ? tomeInfo.name : '-'}</div>
          </div>
          <div class="codex-kills">สยบ: ${bInfo.kills}</div>
        `;
        codexRoamingListEl.appendChild(card);
      });
    }
  }

  if (btnToggleCodex) {
    btnToggleCodex.addEventListener('click', () => {
      gameState.isCodexHidden = !gameState.isCodexHidden;
      saveGame();
      renderMonsterCodex();
    });
  }

  btnExportBackup.addEventListener('click', async () => {
    const history = await DB.getAllRunHistory();
    const backupData = {
      app: 'ShadowStrider',
      version: 3,
      exportedAt: new Date().toISOString(),
      playerState: gameState,
      history
    };

    const blob = new Blob([JSON.stringify(backupData, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ShadowStrider_Backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('📥 ส่งออกไฟล์สำรอง JSON สำเร็จ');
  });

  inputImportBackup.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (ev) => {
      try {
        const imported = JSON.parse(ev.target.result);
        if (imported.playerState && Array.isArray(imported.history)) {
          await DB.clearAndRestoreAll(imported.playerState, imported.history);
          gameState = imported.playerState;
          showToast('📤 กู้คืนข้อมูลสำเร็จ! กำลังรีเฟรช...');
          setTimeout(() => location.reload(), 1500);
        } else {
          showToast('❌ รูปแบบไฟล์สำรองไม่ถูกต้อง');
        }
      } catch (err) {
        showToast('❌ เกิดข้อผิดพลาดในการอ่านไฟล์');
      }
    };
    reader.readAsText(file);
  });

  window.downloadRunGPX = async function (runTimestamp) {
    const history = await DB.getAllRunHistory();
    const run = history.find(r => r.timestamp === runTimestamp);
    if (!run || !run.gpxTrack || run.gpxTrack.length === 0) {
      showToast('⚠️ รอบนี้ไม่มีข้อมูลพิกัด GPS บันทึกไว้');
      return;
    }

    let gpxXml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="ShadowStrider Dark Run RPG" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>ShadowStrider Hunt - ${run.displayDate}</name>
    <time>${new Date(run.timestamp).toISOString()}</time>
  </metadata>
  <trk>
    <name>ShadowStrider Hunt (${run.distanceKm.toFixed(2)} km)</name>
    <type>9</type>
    <trkseg>
`;

    run.gpxTrack.forEach(pt => {
      gpxXml += `      <trkpt lat="${pt.lat}" lon="${pt.lon}">
        <time>${new Date(pt.time).toISOString()}</time>
      </trkpt>
`;
    });

    gpxXml += `    </trkseg>
  </trk>
</gpx>`;

    const blob = new Blob([gpxXml], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ShadowStrider_${run.timestamp}.gpx`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('🗺️ ส่งออกไฟล์ GPX สำเร็จ! นำเข้า Strava ได้');
  };

  async function renderHistoryAndDailyUI() {
    const history = await DB.getAllRunHistory();
    historyCountEl.textContent = `${history.length} รอบ`;

    if (history.length === 0) {
      historyMiniText.textContent = 'ยังไม่มีประวัติการล่า จงเริ่มออกวิ่งรอบแรก!';
    } else {
      const latestRun = history[0];
      historyMiniText.textContent = `ล่าสุด: ${latestRun.distanceKm.toFixed(2)} กม. (${latestRun.pace}) | ทั้งหมด ${history.length} รอบ [แตะดูกราฟ/ประวัติ]`;
    }

    updateHistoryAccordionUI();

    historyListEl.innerHTML = '';
    if (history.length === 0) {
      historyListEl.innerHTML = '<div class="history-empty">ยังไม่มีประวัติการล่า จงเริ่มออกวิ่งรอบแรก!</div>';
    } else {
      history.slice(0, 25).forEach(item => {
        const hasGpx = item.gpxTrack && item.gpxTrack.length > 0;
        const card = document.createElement('div');
        card.className = 'history-card';
        card.innerHTML = `
          <div class="history-header">
            <span class="history-date">${item.displayDate}</span>
            <div class="history-header-actions">
              ${hasGpx ? `<button class="btn-gpx-export" onclick="window.downloadRunGPX(${item.timestamp})">GPX 🗺️</button>` : ''}
              ${item.bossKills > 0 ? `<span class="history-boss-tag">โค่นบอส ${item.bossKills} ตัว</span>` : ''}
            </div>
          </div>
          <div class="history-metrics">
            <div class="history-metric-item">
              <span class="h-lbl">ระยะทาง</span>
              <span class="h-val">${item.distanceKm.toFixed(2)} กม.</span>
            </div>
            <div class="history-metric-item">
              <span class="h-lbl">เวลา</span>
              <span class="h-val">${item.formattedTime}</span>
            </div>
            <div class="history-metric-item">
              <span class="h-lbl">เพซ</span>
              <span class="h-val">${item.pace}</span>
            </div>
            <div class="history-metric-item">
              <span class="h-lbl">แคลอรี</span>
              <span class="h-val">${item.calories}</span>
            </div>
          </div>
        `;
        historyListEl.appendChild(card);
      });
    }

    dailyListEl.innerHTML = '';
    if (history.length === 0) {
      dailyListEl.innerHTML = '<div class="history-empty">ยังไม่มีสถิติรายวัน เริ่มออกล่าเพื่อเก็บสถิติ!</div>';
      return;
    }

    const dailyMap = new Map();
    history.forEach(item => {
      const dateObj = new Date(item.timestamp);
      const dateKey = dateObj.toLocaleDateString('th-TH', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        weekday: 'short'
      });

      if (!dailyMap.has(dateKey)) {
        dailyMap.set(dateKey, {
          dateStr: dateKey,
          totalDistance: 0.0,
          totalSeconds: 0,
          totalCalories: 0,
          totalBossKills: 0,
          runsCount: 0,
          latestTimestamp: item.timestamp
        });
      }

      const dayRecord = dailyMap.get(dateKey);
      dayRecord.totalDistance += item.distanceKm;
      dayRecord.totalSeconds += item.durationSeconds;
      dayRecord.totalCalories += item.calories;
      dayRecord.totalBossKills += (item.bossKills || 0);
      dayRecord.runsCount += 1;
    });

    const sortedDays = Array.from(dailyMap.values()).sort((a, b) => b.latestTimestamp - a.latestTimestamp);

    sortedDays.forEach(day => {
      const avgPace = calculatePace(day.totalSeconds, day.totalDistance);
      const card = document.createElement('div');
      card.className = 'daily-card';
      card.innerHTML = `
        <div class="daily-card-header">
          <span class="daily-date-title">📅 ${day.dateStr}</span>
          <span class="daily-runs-tag">${day.runsCount} รอบวิ่ง</span>
        </div>
        <div class="daily-summary-row">
          <div>
            <span class="daily-distance-big">${day.totalDistance.toFixed(2)}</span>
            <span class="daily-distance-unit">กิโลเมตร</span>
          </div>
          ${day.totalBossKills > 0 ? `<span class="daily-bosses-badge">🏆 พิชิตบอส ${day.totalBossKills} ตัว</span>` : ''}
        </div>
        <div class="daily-sub-grid">
          <div class="daily-grid-col">
            <span class="dg-lbl">เวลารวม</span>
            <span class="dg-val">${formatTime(day.totalSeconds)}</span>
          </div>
          <div class="daily-grid-col">
            <span class="dg-lbl">เพซเฉลี่ย</span>
            <span class="dg-val">${avgPace}</span>
          </div>
          <div class="daily-grid-col">
            <span class="dg-lbl">แคลอรีรวม</span>
            <span class="dg-val">${day.totalCalories} kcal</span>
          </div>
        </div>
      `;
      dailyListEl.appendChild(card);
    });
  }

  function renderHUD() {
    if (playerNameEl) playerNameEl.textContent = gameState.playerName || 'Abyss Stalker';
    playerTitleEl.textContent = gameState.title || getTitleForLevel(gameState.level);
    playerLevelEl.textContent = `LV. ${gameState.level}`;
    const expPercent = Math.min(100, Math.round((gameState.currentExp / gameState.nextExp) * 100));
    expBarFillEl.style.width = `${expPercent}%`;
    expCurrentEl.textContent = gameState.currentExp;
    expNextEl.textContent = gameState.nextExp;
    goldValueEl.textContent = gameState.gold.toLocaleString();
    streakValEl.textContent = gameState.streak.count || 1;

    const hasPoints = (gameState.statPoints || 0) > 0;
    statPointsBarEl.style.display = hasPoints ? 'block' : 'none';
    statPointsValEl.textContent = gameState.statPoints || 0;

    [btnAddStr, btnAddSta, btnAddAgi].forEach(btn => btn.classList.toggle('active', hasPoints));

    statStrEl.textContent = gameState.stats.str;
    statStaEl.textContent = gameState.stats.sta;
    statAgiEl.textContent = gameState.stats.agi;

    const eqBonus = calculateEquipmentBonuses();
    const frenzyDmgBonus = isFrenzyActive ? 1.5 : 1.0;
    const currentStrMult = ((1 + Math.max(0, (gameState.stats.str - 10) * 0.05) + (gameState.upgrades.blade * 0.05) + (eqBonus.bonusDmg * 0.01)) * frenzyDmgBonus).toFixed(2);
    strMultEl.textContent = currentStrMult;
    staMultEl.textContent = Math.round(Math.max(0, (gameState.stats.sta - 10) * 2) + eqBonus.bonusSta);
    
    const critStats = calculateCritStats();
    if (isFrenzyActive || tempestCritBuffSeconds > 0) {
      agiCritEl.textContent = `100% (แรง x${critStats.critMultiplier.toFixed(2)})`;
    } else if (gameState.stats.agi > 100) {
      const extraCritDmgPct = Math.round(critStats.agiOverflowCritDmg * 100);
      agiCritEl.textContent = `คริ 70% MAX (แรง +${extraCritDmgPct}%)`;
    } else {
      agiCritEl.textContent = `คริติคอล ${critStats.agiCritRate.toFixed(1)}% (แรง x${critStats.critMultiplier.toFixed(2)})`;
    }

    // Boss Display & Elemental Weakness/Resistance Tags
    const boss = BOSS_DATABASE[gameState.bossIndex];
    const isLoop = (gameState.bossLoopCycle || 0) >= 1;
    const currentBossMaxHp = getBossMaxHp(gameState.bossIndex, gameState.bossLoopCycle || 0);
    const combatSnap = App.CombatEngine ? App.CombatEngine.getCombatSnapshot() : { bossVulnerableTimer: 0 };

    bossTierEl.textContent = isLoop ? `${boss.tier} [LOOP ${gameState.bossLoopCycle}]` : boss.tier;
    bossTierEl.classList.toggle('loop-active', isLoop);
    bossCardEl.classList.toggle('awakened-active', isLoop);
    bossAvatarEl.textContent = boss.avatar;
    bossNameEl.textContent = isLoop ? `Awakened ${boss.name}` : boss.name;

    const mainEl = ELEMENT_DATABASE[boss.element];
    const weakEl = ELEMENT_DATABASE[boss.weakElement];
    const resEl = ELEMENT_DATABASE[boss.resistElement];
    if (bossElemMainEl && mainEl) {
      bossElemMainEl.className = `elem-badge ${mainEl.cssClass}`;
      bossElemMainEl.textContent = `${mainEl.icon} ธาตุ${mainEl.name}`;
    }
    if (bossElemWeakEl && weakEl) {
      bossElemWeakEl.textContent = `แพ้ทาง: ${weakEl.icon} ${weakEl.name} (x2)`;
    }
    if (bossElemResEl && resEl) {
      bossElemResEl.textContent = `ต้านทาน: ${resEl.icon} ${resEl.name}`;
    }

    bossDescEl.textContent = boss.desc;
    bossHpMaxEl.textContent = currentBossMaxHp.toFixed(2);
    bossHpRemainEl.textContent = gameState.bossHpRemain.toFixed(2);
    const hpPercent = Math.max(0, Math.min(100, (gameState.bossHpRemain / currentBossMaxHp) * 100));
    bossHpBarEl.style.width = `${hpPercent}%`;

    const bossHpPct = gameState.bossHpRemain / currentBossMaxHp;
    bossGimmickBannerEl.className = 'boss-gimmick-banner';
    bossCardEl.classList.remove('eclipse-active', 'supernova-active', 'singularity-active', 'chrono-active', 'superboss-active', 'secretboss-active', 'juggernaut-active');

    if (isLoop) bossGimmickBannerEl.classList.add('active-awakened');

    if (boss.gimmick === 'juggernaut') {
      bossGimmickBannerEl.style.display = 'flex';
      bossCardEl.classList.add('juggernaut-active');
      if (bossHpPct > 0.50) {
        bossGimmickTagEl.textContent = '🦏 ปราการเหล็กทมิฬ';
        bossGimmickTextEl.textContent = isFlowStateActive ? '🌊 Flow State ทะลวงเกราะเหล็กแล้ว!' : 'เกราะเหล็กลดดาเมจ 35% (เข้าสู่ Flow State หรือร่ายไม้ตาย/เวทดินเพื่อเจาะเกราะ)';
      } else {
        bossGimmickBannerEl.classList.add('active-supernova');
        bossGimmickTagEl.textContent = '💥 ทุบแผ่นดินเดือด';
        bossGimmickTextEl.textContent = 'เร่งเพซ < 6:00 หรือดันชีพจร Zone 3 เคาน์เตอร์ดาเมจ x1.75!';
      }
    } else if (boss.gimmick === 'mist') {
      bossGimmickBannerEl.style.display = 'flex';
      const mistThresh = isLoop ? 0.85 : 0.75;
      if (bossHpPct <= mistThresh) {
        bossGimmickBannerEl.classList.add('active-mist');
        bossGimmickTagEl.textContent = '🌫️ หมอกสูบวิญญาณ';
        bossGimmickTextEl.textContent = 'คุมเพซให้เร็วกว่า 7:30/กม. หรือแช่แข็งด้วยเวทน้ำแข็งเพื่อหยุดการฮีล!';
      } else {
        bossGimmickTagEl.textContent = '⏳ ผนึกหมอก';
        bossGimmickTextEl.textContent = `หมอกคำสาปจะปะทุเมื่อเลือดบอสต่ำกว่า ${Math.round(mistThresh * 100)}%`;
      }
    } else if (boss.gimmick === 'carapace') {
      bossGimmickBannerEl.style.display = 'flex';
      if (combatSnap.bossVulnerableTimer > 0) {
        bossGimmickBannerEl.classList.add('active-vulnerable');
        bossGimmickTagEl.textContent = '🛡️ เกราะแตกสะบั้น!';
        bossGimmickTextEl.textContent = `บอสเปราะบาง รับดาเมจ x2 นานอีก ${combatSnap.bossVulnerableTimer} วิ`;
      } else {
        bossGimmickBannerEl.classList.add('active-carapace');
        bossGimmickTagEl.textContent = '🗿 เกราะศิลาหนา';
        bossGimmickTextEl.textContent = 'ลดดาเมจ 45% (กะเทาะเกราะด้วยคริติคอล, Shadow Slash หรือเวทพสุธา)';
      }
    } else if (boss.gimmick === 'empress') {
      bossGimmickBannerEl.style.display = 'flex';
      if (bossHpPct > 0.65) {
        bossGimmickTagEl.textContent = '👑 เฟส 1: ร่างเงาหลอก';
        bossGimmickTextEl.textContent = isFlowStateActive ? '🌊 Flow State ทลายร่างลวงตาแล้ว!' : 'วิ่งคุมเพซเพื่อเข้าสู่ Flow State มิฉะนั้นดาเมจลด 45%';
      } else if (bossHpPct > 0.25) {
        bossGimmickBannerEl.classList.add('active-vulnerable');
        bossGimmickTagEl.textContent = '⚡ เฟส 2: เรโซแนนซ์';
        bossGimmickTextEl.textContent = 'วิ่ง Zone 2-3 ชาร์จไม้ตาย Shadow Slash ไวขึ้น 2 เท่า!';
      } else {
        bossGimmickBannerEl.classList.add('active-eclipse');
        bossCardEl.classList.add('eclipse-active');
        bossGimmickTagEl.textContent = '🌑 เฟส 3: จันทรคราส';
        bossGimmickTextEl.textContent = 'จันทรคราสปะทุ! ดาเมจ +40% และคริติคอล +25%';
      }
    } else if (boss.gimmick === 'supernova') {
      bossGimmickBannerEl.style.display = 'flex';
      if (bossHpPct > 0.50) {
        bossGimmickBannerEl.classList.add('active-carapace');
        bossGimmickTagEl.textContent = '☄ สุริยะเพลิง';
        bossGimmickTextEl.textContent = 'สะสมระยะทางฝ่าเปลวเพลิงสุริยะเพื่อบุกทะลวงครึ่งแรก';
      } else {
        bossGimmickBannerEl.classList.add('active-supernova');
        bossCardEl.classList.add('supernova-active');
        bossGimmickTagEl.textContent = '💥 SUPERNOVA';
        bossGimmickTextEl.textContent = 'สภาวะซูเปอร์โนวา! เกจไม้ตายชาร์จไว x1.5 ปลดปล่อย Shadow Slash สังหาร!';
      }
    } else if (boss.gimmick === 'singularity') {
      bossGimmickBannerEl.style.display = 'flex';
      if (bossHpPct > 0.50) {
        bossGimmickBannerEl.classList.add('active-carapace');
        bossGimmickTagEl.textContent = '🌌 สนามแรงโน้มถ่วง';
        bossGimmickTextEl.textContent = 'ฝ่าแรงดึงดูดมิติอเวจี สะสมระยะทางกดดันเลเวียธาน';
      } else if (bossHpPct <= 0.50 && bossHpPct > 0.20) {
        bossGimmickBannerEl.classList.add('active-mist');
        bossGimmickTagEl.textContent = '🕳️ หลุมดำดูดกลืน';
        bossGimmickTextEl.textContent = 'หลุมดำดูดกลืนพลัง เกจไม้ตายไม่ชาร์จตามเวลา ต้องอาศัยก้าววิ่ง!';
      } else {
        bossGimmickBannerEl.classList.add('active-singularity');
        bossCardEl.classList.add('singularity-active');
        bossGimmickTagEl.textContent = '🌀 SINGULARITY';
        bossGimmickTextEl.textContent = 'ซิงกูลาริตียุบตัว! วิ่ง Zone 3-4 หรือคริติคอล ดาเมจทะลวง x2.5!';
      }
    } else if (boss.gimmick === 'chrono') {
      bossGimmickBannerEl.style.display = 'flex';
      bossCardEl.classList.add('chrono-active');
      bossGimmickBannerEl.classList.add('active-chrono');
      bossGimmickTagEl.textContent = '⏳ CHRONO DISTORTION';
      bossGimmickTextEl.textContent = 'เร่งเพซต่ำกว่า 6:30 เพื่อทำดาเมจ x3.0! ช้ากว่า 8:00 บอสจะฮีล (หยุดฮีลด้วยเวทน้ำแข็ง)';
    } else if (boss.gimmick === 'superboss') {
      bossGimmickBannerEl.style.display = 'flex';
      bossCardEl.classList.add('superboss-active');
      bossGimmickBannerEl.classList.add('active-superboss');
      bossGimmickTagEl.textContent = '👁️‍🗨️ Cosmic Dread';
      bossGimmickTextEl.textContent = 'เกราะมิติลดดาเมจ 70%! สลายด้วย Shadow Slash หรือทัณฑ์แสงพิพากษา';
    } else if (boss.gimmick === 'secretboss') {
      bossGimmickBannerEl.style.display = 'flex';
      bossCardEl.classList.add('secretboss-active');
      bossGimmickBannerEl.classList.add('active-secretboss');
      bossGimmickTagEl.textContent = '🌌 Primordial Sovereign';
      bossGimmickTextEl.textContent = 'มหาอสูรลับแห่งห้วงอเวจี! แพ้ทางอัสนีบาตฟาดพิภพ';
    } else {
      bossGimmickBannerEl.style.display = 'none';
    }

    if (gameState.chestsAvailable > 0) {
      chestCardEl.style.display = 'block';
      chestCountEl.textContent = gameState.chestsAvailable;
    } else {
      chestCardEl.style.display = 'none';
    }

    distanceValEl.textContent = runDistanceKm.toFixed(2);
    calValEl.textContent = `${Math.floor(runDistanceKm * 65)} kcal`;
    updatePace();

    // Render Mana & 6 Elemental Spells HUD
    if (App.MagicEngine && App.MagicEngine.renderMagicHUD) {
      App.MagicEngine.renderMagicHUD();
    }
    if (App.NemesisEngine && App.NemesisEngine.renderRaceBanner) {
      App.NemesisEngine.renderRaceBanner();
    }

    const ultCharge = Math.min(300, Math.floor(gameState.ultimateCharge));
    const stockCount = Math.floor(ultCharge / 100);
    ultPctValEl.textContent = `${ultCharge}% (สต็อก: ${stockCount}/3)`;
    ultBarFillEl.style.width = `${Math.min(100, (ultCharge / 300) * 100)}%`;

    if (isRunning) {
      btnCastUlt1.disabled = ultCharge < 100;
      btnCastUlt1.className = `btn-cast-ult ${ultCharge >= 100 ? 'ready' : ''}`;
      btnCastUlt2.disabled = ultCharge < 200;
      btnCastUlt2.className = `btn-cast-ult ${ultCharge >= 200 ? 'ready-tier2' : ''}`;
      btnCastUlt3.disabled = ultCharge < 300;
      btnCastUlt3.className = `btn-cast-ult ${ultCharge >= 300 ? 'ready-tier3' : ''}`;

      if (btnQuickCastUlt && quickUltSub) {
        if (ultCharge >= 300) {
          btnQuickCastUlt.disabled = false;
          btnQuickCastUlt.className = 'btn-quick-cast-ult ready-tier3';
          quickUltSub.textContent = 'ระเบิดพลังสูงสุด Lv.3 (300%)! แตะเพื่อร่าย';
        } else if (ultCharge >= 200) {
          btnQuickCastUlt.disabled = false;
          btnQuickCastUlt.className = 'btn-quick-cast-ult ready';
          quickUltSub.textContent = 'พร้อมร่ายระดับ Lv.2 (200%)! แตะเพื่อร่าย';
        } else if (ultCharge >= 100) {
          btnQuickCastUlt.disabled = false;
          btnQuickCastUlt.className = 'btn-quick-cast-ult ready';
          quickUltSub.textContent = 'พร้อมร่ายระดับ Lv.1 (100%)! แตะเพื่อร่าย';
        } else {
          btnQuickCastUlt.disabled = true;
          btnQuickCastUlt.className = 'btn-quick-cast-ult';
          quickUltSub.textContent = `สะสมเกจ... (${ultCharge}%/100%)`;
        }
      }
    } else {
      btnCastUlt1.disabled = true;
      btnCastUlt2.disabled = true;
      btnCastUlt3.disabled = true;
      btnCastUlt1.className = 'btn-cast-ult';
      btnCastUlt2.className = 'btn-cast-ult';
      btnCastUlt3.className = 'btn-cast-ult';

      if (btnQuickCastUlt && quickUltSub) {
        btnQuickCastUlt.disabled = true;
        btnQuickCastUlt.className = 'btn-quick-cast-ult';
        quickUltSub.textContent = 'เริ่มออกล่าเพื่อสะสมเกจไม้ตาย';
      }
    }

    updateAutoCastUI();
    flowBadgeEl.style.display = isFlowStateActive ? 'inline-block' : 'none';
    document.body.classList.toggle('is-hunting', isRunning);
    if (navLiveDot) {
      navLiveDot.style.display = (isRunning && activeTabId !== 'tab-hunt') ? 'block' : 'none';
    }

    // Pocket Mode Sync (Distance, Time, HR Zone & Boss HP)
    pocketDistVal.textContent = `${runDistanceKm.toFixed(2)} KM`;
    pocketTimeVal.textContent = timeValEl.textContent;
    if (pocketHrBpm) pocketHrBpm.textContent = currentHeartRate > 0 ? currentHeartRate : '--';
    if (pocketHrZone) {
      pocketHrZone.className = `pocket-hr-zone zone-${currentHrZone}`;
      pocketHrZone.textContent = currentHrZone > 0 ? `Zone ${currentHrZone}` : 'ยังไม่เชื่อมต่อ';
    }
    if (pocketBossName) pocketBossName.textContent = isLoop ? `Awakened ${boss.name}` : boss.name;
    if (pocketBossHpText) pocketBossHpText.textContent = `${gameState.bossHpRemain.toFixed(2)} / ${currentBossMaxHp.toFixed(2)} กม.`;
    if (pocketBossHpFill) pocketBossHpFill.style.width = `${hpPercent}%`;

    if (!isBleConnected) {
      btnBleConnect.textContent = gameState.lastBleDeviceName ? `🔗 เชื่อมต่อ: ${gameState.lastBleDeviceName}` : '🔗 เชื่อมต่อสายคาดอก BLE';
    }

    btnBuyBlade.disabled = gameState.gold < getBladePrice();
    btnBuyCharm.disabled = gameState.gold < getCharmPrice();
    btnBuyEye.disabled = gameState.gold < getEyePrice();
    btnBuyElixir.disabled = gameState.gold < getElixirPrice();
    if (btnBuyBag) {
      btnBuyBag.disabled = (getMaxInventorySlots() >= 150) || (gameState.gold < getBagPrice());
    }
  }

  function renderShopRateText(el, itemKey) {
    const effRate = getUpgradeEffectiveSuccessRate(itemKey);
    const baseRate = getUpgradeBaseSuccessRate(gameState.upgrades[itemKey] || 0);
    const failStreak = (gameState.upgradeFailStreak && gameState.upgradeFailStreak[itemKey]) || 0;

    if (failStreak > 0 && baseRate < 100) {
      el.innerHTML = `${effRate}% <span class="pity-bonus-tag">(+${failStreak * 10}% สะสม)</span>`;
    } else {
      el.textContent = `${effRate}%`;
    }
  }

  function renderShop() {
    lvlBladeEl.textContent = gameState.upgrades.blade;
    bladeBonusEl.textContent = gameState.upgrades.blade * 5;
    priceBladeEl.textContent = getBladePrice();
    renderShopRateText(rateBladeEl, 'blade');

    lvlCharmEl.textContent = gameState.upgrades.charm;
    charmBonusEl.textContent = gameState.upgrades.charm * 10;
    if (charmMpBonusEl) charmMpBonusEl.textContent = gameState.upgrades.charm * 10;
    priceCharmEl.textContent = getCharmPrice();
    renderShopRateText(rateCharmEl, 'charm');

    lvlEyeEl.textContent = gameState.upgrades.eye;
    eyeBonusEl.textContent = (gameState.upgrades.eye || 0) * 10;
    priceEyeEl.textContent = getEyePrice();
    renderShopRateText(rateEyeEl, 'eye');

    priceElixirEl.textContent = getElixirPrice();

    if (lvlBagEl) lvlBagEl.textContent = (gameState.upgrades && gameState.upgrades.bag) || 0;
    if (bagSlotsCurrentEl) bagSlotsCurrentEl.textContent = getMaxInventorySlots() + ' ช่อง';
    if (priceBagEl) {
      const isMaxBag = getMaxInventorySlots() >= 150;
      priceBagEl.textContent = isMaxBag ? 'MAX' : getBagPrice().toLocaleString();
    }
    if (btnBuyBag) {
      const isMaxBag = getMaxInventorySlots() >= 150;
      btnBuyBag.textContent = isMaxBag ? 'เต็มแล้ว' : 'ขยาย';
      btnBuyBag.disabled = isMaxBag || (gameState.gold < getBagPrice());
    }
  }

  function renderQuestsList() {
    questsListEl.innerHTML = '';
    const ACTIVE_SLOTS = 2;
    const allQuests = gameState.dailyQuests || [];
    const claimedCount = allQuests.filter(q => q.claimed).length;
    const unclaimed = allQuests.filter(q => !q.claimed);

    // Prioritize ready-to-claim quests first, then queued quests in order
    const readyToClaim = unclaimed.filter(q => q.current >= q.target);
    const inProgress = unclaimed.filter(q => q.current < q.target);
    const visibleQuests = [...readyToClaim, ...inProgress].slice(0, ACTIVE_SLOTS);
    const queuedRemaining = Math.max(0, unclaimed.length - visibleQuests.length);

    if (questQueueBadgeEl) {
      if (unclaimed.length === 0) {
        questQueueBadgeEl.textContent = `✓ สำเร็จครบทั้งหมด (${claimedCount}/${allQuests.length})`;
      } else {
        questQueueBadgeEl.textContent = `สำเร็จ ${claimedCount}/${allQuests.length}` + (queuedRemaining > 0 ? ` • รอคิวอีก ${queuedRemaining} ภารกิจ` : '');
      }
    }

    if (visibleQuests.length === 0) {
      const doneCard = document.createElement('div');
      doneCard.className = 'quest-all-done';
      doneCard.textContent = `✨ พิชิตภารกิจประจำวันครบทั้งหมดแล้ว (${claimedCount}/${allQuests.length}) — รอรีเซ็ตพรุ่งนี้`;
      questsListEl.appendChild(doneCard);
      return;
    }

    visibleQuests.forEach((quest) => {
      const isDone = quest.current >= quest.target;
      const pct = Math.min(100, Math.round((quest.current / quest.target) * 100));

      const card = document.createElement('div');
      card.className = `quest-card ${isDone ? 'completed' : ''}`;
      card.innerHTML = `
        <div class="quest-title-row">
          <span class="quest-name">${quest.name}</span>
          <span class="quest-reward">+${quest.rewardExp.toLocaleString()} EXP / +${quest.rewardGold.toLocaleString()}G</span>
        </div>
        <div class="quest-progress-bar">
          <div class="quest-progress-fill" style="width: ${pct}%;"></div>
        </div>
        <div class="quest-footer">
          <span>ความคืบหน้า: ${quest.current}/${quest.target} ${quest.unit}</span>
          ${isDone && !quest.claimed
            ? `<button class="btn-claim-quest" data-qid="${quest.id}">รับรางวัล & เปลี่ยนเควส</button>`
            : `<span>กำลังทำ</span>`}
        </div>
      `;
      questsListEl.appendChild(card);
    });

    if (queuedRemaining > 0) {
      const hint = document.createElement('div');
      hint.className = 'quest-queue-hint';
      hint.textContent = `⏳ มีอีก ${queuedRemaining} ภารกิจรอคิว — เมื่อรับรางวัลจะสลับเควสใหม่ขึ้นมาอัตโนมัติ`;
      questsListEl.appendChild(hint);
    }

    document.querySelectorAll('.btn-claim-quest').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const qid = e.target.getAttribute('data-qid');
        const q = gameState.dailyQuests.find(item => item.id === qid);
        if (q && !q.claimed) {
          q.claimed = true;
          gameState.gold += q.rewardGold;
          addExp(q.rewardExp);
          const hasNext = gameState.dailyQuests.some(item => !item.claimed);
          showToast(hasNext
            ? `🎁 รับรางวัล +${q.rewardGold.toLocaleString()}G • ส่งภารกิจใหม่เข้าคิวแล้ว!`
            : `🎉 พิชิตภารกิจประจำวันครบทั้งหมดแล้ว! +${q.rewardGold.toLocaleString()}G`);
          speakVoice(`เคลมภารกิจสำเร็จ ได้รับ ${q.rewardGold} เหรียญทอง`, false, 'ui');
          saveGame();
          renderUI();
        }
      });
    });
  }

  function renderAchievementsList() {
    let claimedCount = 0;
    achievementsListEl.innerHTML = '';
    achievementsClaimedList.innerHTML = '';

    const claimedItems = [];
    const activeItems = [];

    gameState.achievements.forEach(ach => {
      if (ach.claimed) {
        claimedCount++;
        claimedItems.push(ach);
      } else {
        activeItems.push(ach);
      }
    });

    achievementsCounterEl.textContent = `${claimedCount}/${gameState.achievements.length} สำเร็จ`;
    claimedAchCountEl.textContent = claimedCount;

    const isCompact = gameState.compactQuestMode !== false;
    btnToggleClaimedAch.classList.toggle('active', isCompact);
    btnToggleClaimedAch.textContent = isCompact ? '📋 ดูทั้งหมด' : '✨ โหมดคิว (3 รายการ)';

    const renderCard = (ach) => {
      const isDone = ach.current >= ach.target;
      const pct = Math.min(100, Math.round((ach.current / ach.target) * 100));
      const card = document.createElement('div');
      card.className = `achievement-card ${isDone ? 'completed' : ''}`;
      card.innerHTML = `
        <div class="quest-title-row">
          <div>
            <span class="quest-name">🏅 ${ach.name}</span>
            <div style="font-size: 0.65rem; color: #a1a1aa; margin-top: 2px;">${ach.desc}</div>
          </div>
          <span class="quest-reward">+${ach.rewardExp} EXP / +${ach.rewardGold}G</span>
        </div>
        <div class="quest-progress-bar">
          <div class="quest-progress-fill" style="width: ${pct}%;"></div>
        </div>
        <div class="quest-footer">
          <span>ความคืบหน้า: ${ach.current}/${ach.target} ${ach.unit}</span>
          ${isDone && !ach.claimed
            ? `<button class="btn-claim-ach" data-aid="${ach.id}">รับรางวัลเกียรติยศ</button>`
            : ach.claimed ? `<span>✓ ปลดล็อกแล้ว</span>` : `<span>ยังไม่ปลดล็อก</span>`}
        </div>
      `;
      return card;
    };

    if (gameState.compactQuestMode !== false) {
      const sortedActive = [...activeItems].sort((a, b) => {
        const aReady = a.current >= a.target ? 1 : 0;
        const bReady = b.current >= b.target ? 1 : 0;
        if (aReady !== bReady) return bReady - aReady;
        const aPct = a.target > 0 ? a.current / a.target : 0;
        const bPct = b.target > 0 ? b.current / b.target : 0;
        return bPct - aPct;
      });
      const visibleAch = sortedActive.slice(0, 3);
      const queuedAch = Math.max(0, sortedActive.length - visibleAch.length);

      visibleAch.forEach(ach => achievementsListEl.appendChild(renderCard(ach)));

      if (queuedAch > 0) {
        const hint = document.createElement('div');
        hint.className = 'quest-queue-hint';
        hint.textContent = `⏳ แสดง 3 เป้าหมายถัดไป (รอคิวอีก ${queuedAch} รายการ — ผ่านแล้วจะเปลี่ยนให้อัตโนมัติ)`;
        achievementsListEl.appendChild(hint);
      }

      if (claimedItems.length > 0) {
        achievementsClaimedContainer.style.display = 'block';
        claimedItems.forEach(ach => achievementsClaimedList.appendChild(renderCard(ach)));

        if (gameState.isClaimedAchAccordionOpen) {
          achievementsClaimedList.style.display = 'flex';
          claimedAccordionArrow.textContent = '▾ พับเก็บ';
        } else {
          achievementsClaimedList.style.display = 'none';
          claimedAccordionArrow.textContent = '▸ กางออก';
        }
      } else {
        achievementsClaimedContainer.style.display = 'none';
      }
    } else {
      gameState.achievements.forEach(ach => achievementsListEl.appendChild(renderCard(ach)));
      achievementsClaimedContainer.style.display = 'none';
    }

    document.querySelectorAll('.btn-claim-ach').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const aid = e.target.getAttribute('data-aid');
        const a = gameState.achievements.find(item => item.id === aid);
        if (a && !a.claimed) {
          a.claimed = true;
          gameState.gold += a.rewardGold;
          addExp(a.rewardExp);
          showToast(`🏆 ปลดล็อกเกียรติยศ! +${a.rewardGold} ทอง & EXP`);
          speakVoice('ปลดล็อกรางวัลเกียรติยศแห่งเงา', false, 'ui');
          saveGame();
          renderUI();
        }
      });
    });
  }

  btnToggleClaimedAch.addEventListener('click', () => {
    gameState.compactQuestMode = !(gameState.compactQuestMode !== false);
    saveGame();
    renderAchievementsList();
  });

  btnToggleClaimedGroup.addEventListener('click', () => {
    gameState.isClaimedAchAccordionOpen = !gameState.isClaimedAchAccordionOpen;
    saveGame();
    renderAchievementsList();
  });

  function renderCareerUI() {
    careerDistanceEl.textContent = `${(gameState.career.totalDistanceKm || 0).toFixed(2)} กม.`;
    careerTimeEl.textContent = formatTime(gameState.career.totalSeconds || 0);
    careerBossesEl.textContent = `${gameState.career.totalBossDefeated || 0} ตัว`;
    careerLongestEl.textContent = `${(gameState.career.longestRunKm || 0).toFixed(2)} กม.`;
  }

  function updateTabBadges() {
    const combatSnap = App.CombatEngine ? App.CombatEngine.getCombatSnapshot() : { isGoblinActive: false };
    if (badgeHunt) {
      badgeHunt.style.display = (gameState.chestsAvailable > 0 || combatSnap.isGoblinActive) ? 'flex' : 'none';
    }
    if (badgeHero) {
      const hasTomeUpgrade = Object.keys(App.SPELL_DATABASE || {}).some(k => ((gameState.spellTomes && gameState.spellTomes[k]) || 0) >= ((gameState.spellLevels && gameState.spellLevels[k]) || 1));
      badgeHero.style.display = (gameState.statPoints > 0 || hasTomeUpgrade) ? 'flex' : 'none';
    }
    if (badgeQuests) {
      const hasUnclaimedQuest = (gameState.dailyQuests || []).some(q => q.current >= q.target && !q.claimed);
      const hasUnclaimedAch = (gameState.achievements || []).some(a => a.current >= a.target && !a.claimed);
      badgeQuests.style.display = (hasUnclaimedQuest || hasUnclaimedAch) ? 'flex' : 'none';
    }
  }

  function updateAutoCastUI() {
    if (!btnAutocastToggle || !autocastStatusText) return;
    const mode = gameState.autoCastMode || 'off';
    btnAutocastToggle.className = 'btn-autocast-toggle';
    if (mode === 'tier1') {
      btnAutocastToggle.classList.add('active');
      autocastStatusText.textContent = 'ออโต้: ระดับ 1 (100%)';
    } else if (mode === 'tier2') {
      btnAutocastToggle.classList.add('active-tier2');
      autocastStatusText.textContent = 'ออโต้: ระดับ 2 (200%)';
    } else if (mode === 'tier3') {
      btnAutocastToggle.classList.add('active-tier3');
      autocastStatusText.textContent = 'ออโต้: ระดับ 3 (300%)';
    } else {
      autocastStatusText.textContent = 'ออโต้: ปิด';
    }
  }

  function renderUI() {
    renderHUD();
    if (App.MagicEngine && App.MagicEngine.renderTomesGrimoire) {
      App.MagicEngine.renderTomesGrimoire();
    }
    if (App.NemesisEngine && App.NemesisEngine.renderProfileCard) {
      App.NemesisEngine.renderProfileCard();
    }
    renderEquipmentAndInventory();
    renderRuneStash();
    renderMonsterCodex();
    renderShop();
    renderQuestsList();
    renderAchievementsList();
    renderCareerUI();
    updateTabBadges();
    if (App.MapEngine) {
      App.MapEngine.renderMapAndRadar();
      App.MapEngine.renderEncounterCard();
    }
  }

  function openCharacterModal() {
    if (inputCharNameEl) inputCharNameEl.value = gameState.playerName || 'Abyss Stalker';
    if (charModalEl) charModalEl.style.display = 'flex';
  }

  function closeCharacterModal() {
    if (charModalEl) charModalEl.style.display = 'none';
  }

  if (btnCharManage) btnCharManage.addEventListener('click', openCharacterModal);
  if (btnUtilityCharacter) btnUtilityCharacter.addEventListener('click', openCharacterModal);
  if (btnCharModalClose) btnCharModalClose.addEventListener('click', closeCharacterModal);

  if (btnSaveCharName) {
    btnSaveCharName.addEventListener('click', () => {
      const trimmed = inputCharNameEl.value.trim();
      if (!trimmed) {
        showToast('กรุณากรอกชื่อตัวละคร');
        return;
      }
      gameState.playerName = trimmed;
      saveGame();
      renderUI();
      showToast(`💾 บันทึกชื่อตัวละครเป็น "${trimmed}" เรียบร้อย`);
      speakVoice(`เปลี่ยนชื่อตัวละครเป็น ${trimmed}`);
      closeCharacterModal();
    });
  }

  function resetSessionVisualsAndBuffers() {
    runDistanceKm = 0.0;
    runSeconds = 0;
    sessionBossKills = 0;
    nextChestKmCheckpoint = 1.0;
    nextKmAnnounceCheckpoint = 1.0;
    currentGpxTrack = [];
    paceSamples = [];
    sessionStats = createEmptySessionStats();
    isOverdriveActive = false;
    overdriveSecondsRemaining = 0;
    isFrenzyActive = false;
    isFlowStateActive = false;
    rhythmBaselinePace = null;
    rhythmConsistentDistance = 0.0;
    flowGraceStrikes = 0;
    tempestCritBuffSeconds = 0;
    runHudEl.classList.remove('overdrive-active', 'frenzy-active');
    if (overdriveBannerEl) overdriveBannerEl.style.display = 'none';
    if (frenzyBannerEl) frenzyBannerEl.style.display = 'none';
    if (timeValEl) timeValEl.textContent = '00:00:00';
    if (paceValEl) paceValEl.textContent = `--'--"`;
    if (btnRunText) btnRunText.textContent = 'เริ่มออกล่า';
    if (btnFinishRun) btnFinishRun.setAttribute('disabled', 'true');
    cancelUnlockHold();
    if (pocketOverlay) pocketOverlay.style.display = 'none';
    document.body.classList.remove('is-hunting');
  }

  if (btnModalCreateChar) {
    btnModalCreateChar.addEventListener('click', () => {
      const enteredName = (inputCharNameEl ? inputCharNameEl.value.trim() : '') || 'Abyss Stalker';
      if (isRunning) pauseRunEngine();
      DB.clearActiveRun().catch(() => {});

      const fresh = App.createDefaultState();
      fresh.playerName = enteredName;
      fresh.lastDailyDate = new Date().toDateString();
      fresh.streak.lastDate = new Date().toDateString();

      gameState = fresh;
      if (App.CombatEngine) App.CombatEngine.resetSessionCombat();
      resetSessionVisualsAndBuffers();
      syncAudioCoachUI();

      if (App.MapEngine) App.MapEngine.ensureMonstersSpawned();

      saveGame();
      renderUI();
      closeCharacterModal();
      showToast(`✨ สร้างตัวละครใหม่ "${enteredName}" สำเร็จ! เริ่มต้นการเดินทาง`);
      speakVoice(`สร้างตัวละครใหม่ ${enteredName} เริ่มต้นการล่า`, true, 'ui');
    });
  }

  if (btnModalDeleteChar) {
    btnModalDeleteChar.addEventListener('click', async () => {
      if (isRunning) pauseRunEngine();
      await DB.clearActiveRun();

      const fresh = App.createDefaultState();
      fresh.playerName = 'Shadow Initiate';
      fresh.lastDailyDate = new Date().toDateString();
      fresh.streak.lastDate = new Date().toDateString();

      gameState = fresh;
      if (App.CombatEngine) App.CombatEngine.resetSessionCombat();
      resetSessionVisualsAndBuffers();
      syncAudioCoachUI();

      if (App.MapEngine) App.MapEngine.ensureMonstersSpawned();

      await DB.savePlayerState(gameState);
      renderUI();
      closeCharacterModal();
      showToast(`🗑️ ลบตัวละครเดิมเรียบร้อยแล้ว กรุณาตั้งชื่อตัวละครใหม่`);
      speakVoice('ลบตัวละครเดิมเรียบร้อยแล้ว', false, 'ui');
      setTimeout(() => openCharacterModal(), 500);
    });
  }

  btnBuyElixir.addEventListener('click', () => {
    const cost = getElixirPrice();
    if (gameState.gold >= cost) {
      gameState.gold -= cost;
      gameState.upgrades.elixir = (gameState.upgrades.elixir || 0) + 1;
      gameState.statPoints = (gameState.statPoints || 0) + 1;
      showToast(`🧪 ดื่มน้ำยาจิตวิญญาณ: ได้รับ +1 แต้มสเตตัส!`);

      voiceBatchState.elixirCount++;
      scheduleBatchVoice('elixir', () => {
        const count = voiceBatchState.elixirCount;
        voiceBatchState.elixirCount = 0;
        speakVoice(count === 1 ? 'ดื่มน้ำยาจิตวิญญาณ ได้รับหนึ่งแต้มสเตตัส' : `ดื่มน้ำยาจิตวิญญาณ ${count} ขวด ได้รับ ${count} แต้มสเตตัส`, true, 'ui');
      }, 900);

      saveGame();
      renderUI();
    }
  });

  btnBuyBlade.addEventListener('click', () => {
    const cost = getBladePrice();
    if (gameState.gold >= cost) {
      gameState.gold -= cost;
      const rate = getUpgradeEffectiveSuccessRate('blade');
      if (Math.random() * 100 < rate) {
        gameState.upgrades.blade += 1;
        gameState.upgradeFailStreak.blade = 0;
        showToast(`🗡️ ตีบวกดาบเงาสำเร็จเป็น Lv.${gameState.upgrades.blade}!`);
        voiceBatchState.bladeSuccessLevel = gameState.upgrades.blade;
      } else {
        gameState.upgradeFailStreak.blade = (gameState.upgradeFailStreak.blade || 0) + 1;
        showToast(`❌ ตีบวกล้มเหลว! โอกาสสำเร็จครั้งถัดไป +10%`);
      }
      scheduleBatchVoice('blade', () => {
        speakVoice(voiceBatchState.bladeSuccessLevel !== null ? `ตีบวกดาบเงาสำเร็จ เลเวล ${voiceBatchState.bladeSuccessLevel}` : 'การตีบวกล้มเหลว ได้รับโบนัสก้าวหน้า', true, 'ui');
        voiceBatchState.bladeSuccessLevel = null;
      }, 850);
      saveGame();
      renderUI();
    }
  });

  btnBuyCharm.addEventListener('click', () => {
    const cost = getCharmPrice();
    if (gameState.gold >= cost) {
      gameState.gold -= cost;
      const rate = getUpgradeEffectiveSuccessRate('charm');
      if (Math.random() * 100 < rate) {
        gameState.upgrades.charm += 1;
        gameState.upgradeFailStreak.charm = 0;
        showToast(`🧿 เสริมพลังเครื่องรางสำเร็จเป็น Lv.${gameState.upgrades.charm}!`);
        voiceBatchState.charmSuccessLevel = gameState.upgrades.charm;
      } else {
        gameState.upgradeFailStreak.charm = (gameState.upgradeFailStreak.charm || 0) + 1;
        showToast(`❌ เสริมพลังล้มเหลว! โอกาสสำเร็จครั้งถัดไป +10%`);
      }
      scheduleBatchVoice('charm', () => {
        speakVoice(voiceBatchState.charmSuccessLevel !== null ? `เสริมพลังเครื่องรางสำเร็จ เลเวล ${voiceBatchState.charmSuccessLevel}` : 'การอัปเกรดล้มเหลว ได้รับโบนัสก้าวหน้า', true, 'ui');
        voiceBatchState.charmSuccessLevel = null;
      }, 850);
      saveGame();
      renderUI();
    }
  });

  function buyBagExpansion() {
    const MAX_SLOTS = 150;
    const currentMax = getMaxInventorySlots();
    if (currentMax >= MAX_SLOTS) {
      showToast('🎒 กระเป๋าขยายถึงขนาดสูงสุดแล้ว (150 ช่อง)!');
      return;
    }
    const cost = getBagPrice();
    if (gameState.gold < cost) {
      showToast('🪙 เหรียญทองไม่เพียงพอ ต้องการ ' + cost.toLocaleString() + ' 🪙');
      return;
    }
    gameState.gold -= cost;
    gameState.upgrades.bag = (gameState.upgrades.bag || 0) + 1;
    const newMax = getMaxInventorySlots();
    showToast('🎒 ขยายขนาดกระเป๋าสำเร็จเป็น ' + newMax + ' ช่อง! (+5 ช่อง)');
    speakVoice('ขยายขนาดกระเป๋าเก็บไอเทมเป็น ' + newMax + ' ช่อง สำเร็จ', true, 'ui');
    saveGame();
    renderUI();
  }

  if (btnBuyBag) btnBuyBag.addEventListener('click', buyBagExpansion);
  if (btnExpandInv) btnExpandInv.addEventListener('click', buyBagExpansion);

  btnBuyEye.addEventListener('click', () => {
    const cost = getEyePrice();
    if (gameState.gold >= cost) {
      gameState.gold -= cost;
      const rate = getUpgradeEffectiveSuccessRate('eye');
      if (Math.random() * 100 < rate) {
        gameState.upgrades.eye += 1;
        gameState.upgradeFailStreak.eye = 0;
        showToast(`👁️ เบิกเนตรอเวจีสำเร็จเป็น Lv.${gameState.upgrades.eye}!`);
        voiceBatchState.eyeSuccessLevel = gameState.upgrades.eye;
      } else {
        gameState.upgradeFailStreak.eye = (gameState.upgradeFailStreak.eye || 0) + 1;
        showToast(`❌ เบิกเนตรล้มเหลว! โอกาสสำเร็จครั้งถัดไป +10%`);
      }
      scheduleBatchVoice('eye', () => {
        speakVoice(voiceBatchState.eyeSuccessLevel !== null ? `เบิกเนตรอเวจีสำเร็จ เลเวล ${voiceBatchState.eyeSuccessLevel}` : 'การอัปเกรดล้มเหลว ได้รับโบนัสก้าวหน้า', true, 'ui');
        voiceBatchState.eyeSuccessLevel = null;
      }, 850);
      saveGame();
      renderUI();
    }
  });

  function formatTime(totalSecs) {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${hrs.toString().padStart(2, '0')}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }

  function calculatePace(totalSecs, distanceKm) {
    const displayDist = Math.round(distanceKm * 100) / 100;
    if (displayDist >= 0.02 && totalSecs > 0) {
      const paceDec = (totalSecs / 60) / distanceKm;
      if (paceDec > 30 || paceDec < 2) return `--'--"`;
      const paceMin = Math.floor(paceDec);
      let paceSec = Math.round((paceDec - paceMin) * 60);
      if (paceSec === 60) return `${paceMin + 1}'00"`;
      return `${paceMin}'${paceSec.toString().padStart(2, '0')}"`;
    }
    return `--'--"`;
  }

  function updatePace() {
    const pStr = calculatePace(runSeconds, runDistanceKm);
    paceValEl.textContent = pStr;
    if (pocketPaceVal) pocketPaceVal.textContent = pStr;
  }

  tabBtnDaily.addEventListener('click', () => {
    tabBtnDaily.classList.add('active');
    tabBtnSessions.classList.remove('active');
    viewDaily.style.display = 'block';
    viewSessions.style.display = 'none';
  });

  tabBtnSessions.addEventListener('click', () => {
    tabBtnSessions.classList.add('active');
    tabBtnDaily.classList.remove('active');
    viewSessions.style.display = 'block';
    viewDaily.style.display = 'none';
  });

  let unlockProgress = 0;
  let unlockInterval = null;

  function cancelUnlockHold() {
    if (unlockInterval !== null) {
      clearInterval(unlockInterval);
      unlockInterval = null;
    }
    unlockProgress = 0;
    pocketUnlockBar.style.width = '0%';
  }

  function startUnlockHold(e) {
    if (e) e.preventDefault();
    cancelUnlockHold();

    unlockInterval = setInterval(() => {
      unlockProgress += 10;
      pocketUnlockBar.style.width = `${Math.min(100, unlockProgress)}%`;
      if (unlockProgress >= 100) {
        cancelUnlockHold();
        pocketOverlay.style.display = 'none';
        showToast('🔓 ปลดล็อกหน้าจอเรียบร้อย');
      }
    }, 150);
  }

  pocketOverlay.addEventListener('pointerdown', startUnlockHold);
  pocketOverlay.addEventListener('pointerup', cancelUnlockHold);
  pocketOverlay.addEventListener('pointercancel', cancelUnlockHold);
  pocketOverlay.addEventListener('pointerleave', cancelUnlockHold);

  pocketBtn.addEventListener('click', () => {
    cancelUnlockHold();
    pocketOverlay.style.display = 'flex';
    showToast('🔒 เปิดโหมดพักจอ (แตะค้างเพื่อปลดล็อก)');
  });

  function saveCurrentActiveRun() {
    if (runDistanceKm <= 0 && runSeconds <= 0) {
      DB.clearActiveRun().catch(() => {});
      return;
    }
    const combatSnap = App.CombatEngine ? App.CombatEngine.getCombatSnapshot() : { bossVulnerableTimer: 0 };
    const runSnapshot = {
      runDistanceKm,
      runSeconds,
      sessionBossKills,
      currentGpxTrack: currentGpxTrack.slice(-300),
      isFrenzyActive,
      isOverdriveActive,
      overdriveSecondsRemaining,
      bossVulnerableTimer: combatSnap.bossVulnerableTimer,
      nextChestKmCheckpoint,
      nextKmAnnounceCheckpoint,
      bossIndex: gameState.bossIndex,
      bossHpRemain: gameState.bossHpRemain,
      bossLoopCycle: gameState.bossLoopCycle,
      sessionStats,
      savedAt: Date.now()
    };
    DB.saveActiveRun(runSnapshot).catch(() => {});
  }

  async function checkAndRestoreActiveRun() {
    const activeRun = await DB.getActiveRun();
    if (activeRun && (activeRun.runDistanceKm > 0.02 || activeRun.runSeconds > 5)) {
      runDistanceKm = activeRun.runDistanceKm || 0.0;
      runSeconds = activeRun.runSeconds || 0;
      sessionBossKills = activeRun.sessionBossKills || 0;
      currentGpxTrack = activeRun.currentGpxTrack || [];
      isOverdriveActive = activeRun.isOverdriveActive || false;
      overdriveSecondsRemaining = activeRun.overdriveSecondsRemaining || 0;
      if (App.CombatEngine) App.CombatEngine.restoreBossVulnerableTimer(activeRun.bossVulnerableTimer || 0);
      nextChestKmCheckpoint = activeRun.nextChestKmCheckpoint || 1.0;
      nextKmAnnounceCheckpoint = activeRun.nextKmAnnounceCheckpoint || 1.0;
      sessionStats = Object.assign(createEmptySessionStats(), activeRun.sessionStats || {});

      if (typeof activeRun.bossIndex === 'number') gameState.bossIndex = activeRun.bossIndex;
      if (typeof activeRun.bossHpRemain === 'number') gameState.bossHpRemain = activeRun.bossHpRemain;
      if (typeof activeRun.bossLoopCycle === 'number') gameState.bossLoopCycle = activeRun.bossLoopCycle;

      timeValEl.textContent = formatTime(runSeconds);
      pocketTimeVal.textContent = timeValEl.textContent;
      distanceValEl.textContent = runDistanceKm.toFixed(2);
      pocketDistVal.textContent = `${runDistanceKm.toFixed(2)} KM`;
      updatePace();

      btnToggleRun.classList.remove('running');
      btnRunText.textContent = 'ออกล่าต่อ (กู้คืน)';
      btnFinishRun.removeAttribute('disabled');

      showToast(`⚡ กู้คืนข้อมูลการวิ่งล่าสุด (${runDistanceKm.toFixed(2)} กม.) สำเร็จ!`);
      speakVoice('ตรวจพบข้อมูลการวิ่งเดิมที่ค้างอยู่ กู้คืนข้อมูลเรียบร้อย สามารถกดออกล่าต่อได้ทันที');
    }
  }

  async function startRunEngine() {
    lastGpsMoveTime = Date.now();
    if (runSeconds === 0) {
      if (App.CombatEngine) App.CombatEngine.resetSessionCombat();
      if (App.MapEngine) App.MapEngine.ensureMonstersSpawned();
      if (App.MagicEngine) {
        gameState.currentMp = App.MagicEngine.getMaxMp(gameState);
      }
      saveGame();
      renderHUD();
    }

    isRunning = true;
    btnToggleRun.classList.add('running');
    btnRunText.textContent = 'หยุดชั่วคราว';
    btnFinishRun.removeAttribute('disabled');

    speakVoice('เริ่มการออกล่า จงวิ่งเพื่อกำราบอสูรเงา');
    await acquireWakeLock();

    runTimerInterval = setInterval(() => {
      runSeconds++;
      timeValEl.textContent = formatTime(runSeconds);
      pocketTimeVal.textContent = timeValEl.textContent;
      updatePace();

      if (App.MapEngine) App.MapEngine.tickSecond();
      if (App.CombatEngine) App.CombatEngine.tickSecond();
      if (App.MagicEngine) App.MagicEngine.tickSecond();
      if (App.NemesisEngine) App.NemesisEngine.tickSecond();

      if (runSeconds % 3 === 0) saveCurrentActiveRun();
      if (tempestCritBuffSeconds > 0) tempestCritBuffSeconds--;

      if (isFrenzyActive || currentHrZone === 3) {
        const currentBoss = BOSS_DATABASE[gameState.bossIndex];
        const bossMaxHp = getBossMaxHp(gameState.bossIndex, gameState.bossLoopCycle || 0);
        const bossHpPct = gameState.bossHpRemain / bossMaxHp;
        if (!(currentBoss.gimmick === 'singularity' && bossHpPct <= 0.50)) {
          addUltimateCharge(isFlowStateActive ? 0.2 : 0.1);
        }

        gameState.statsTrack.berserkSeconds = (gameState.statsTrack.berserkSeconds || 0) + 1;
        const achBerserk = gameState.achievements.find(a => a.id === 'ach_berserk_time');
        if (achBerserk) achBerserk.current = Math.min(achBerserk.target, gameState.statsTrack.berserkSeconds);

        const questFrenzy = gameState.dailyQuests.find(q => q.id === 'dq_frenzy');
        if (questFrenzy) questFrenzy.current = Math.min(questFrenzy.target, questFrenzy.current + 1);
      }

      // Auto-Cast Ultimate Skill by Level (1, 2, or 3)
      if (isRunning && gameState.autoCastMode && gameState.autoCastMode !== 'off' && App.CombatEngine) {
        if (gameState.autoCastMode === 'tier1' && gameState.ultimateCharge >= 100) {
          App.CombatEngine.activateUltimateSkill(1);
        } else if (gameState.autoCastMode === 'tier2' && gameState.ultimateCharge >= 200) {
          App.CombatEngine.activateUltimateSkill(2);
        } else if (gameState.autoCastMode === 'tier3' && gameState.ultimateCharge >= 300) {
          App.CombatEngine.activateUltimateSkill(3);
        }
      }

      if (isOverdriveActive) {
        overdriveSecondsRemaining--;
        overdriveTimeLeftEl.textContent = overdriveSecondsRemaining;
        if (overdriveSecondsRemaining <= 0) {
          isOverdriveActive = false;
          runHudEl.classList.remove('overdrive-active');
          overdriveBannerEl.style.display = 'none';
          speakVoice('สถานะโอเวอร์ไดรฟ์หมดเวลาลงแล้ว');
          showToast('สถานะ Overdrive สิ้นสุดลง');
        }
      }

      const questTime = gameState.dailyQuests.find(q => q.id === 'dq_time');
      if (questTime) questTime.current = Math.min(questTime.target, questTime.current + 1);

      const questCal = gameState.dailyQuests.find(q => q.id === 'dq_cal');
      if (questCal) questCal.current = Math.min(questCal.target, Math.floor(runDistanceKm * 65));

      evaluateFrenzyState();
      renderHUD();
    }, 1000);

    if (!isSimMode && 'geolocation' in navigator) {
      gpsStatusEl.textContent = 'GPS: กำลังเชื่อมสัญญาณ...';
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          gpsStatusEl.textContent = 'GPS: ล็อกพิกัดแล้ว 🟢';
          const { latitude, longitude, accuracy, altitude } = pos.coords;

          if (accuracy > 35) return;

          if (App.MapEngine) App.MapEngine.updatePlayerPosition(latitude, longitude, true);

          const now = Date.now();
          if (!lastCoord) {
            lastCoord = { latitude, longitude, time: now };
            currentGpxTrack.push({ lat: latitude, lon: longitude, ele: altitude || 0, time: now });
            return;
          }

          const deltaKm = calculateDistance(lastCoord.latitude, lastCoord.longitude, latitude, longitude);
          const timeDeltaSec = (now - (lastCoord.time || now)) / 1000;

          if (timeDeltaSec < 0.8) return;

          const speedKmh = deltaKm / (timeDeltaSec / 3600);

          if (speedKmh >= 1.2 && speedKmh <= 26.0) {
            lastGpsMoveTime = now;
            runDistanceKm += deltaKm;
            recordPaceSample(now, runDistanceKm);
            currentGpxTrack.push({ lat: latitude, lon: longitude, ele: altitude || 0, time: now });
            if (App.CombatEngine) App.CombatEngine.applyDistanceDamage(deltaKm);
            saveCurrentActiveRun();
            lastCoord = { latitude, longitude, time: now };
          } else {
            lastCoord = { latitude, longitude, time: now };
          }

          renderHUD();
        },
        (err) => {
          gpsStatusEl.textContent = 'GPS: ไม่พบสัญญาณ ⚠️';
          console.warn('GPS Error', err);
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 2000 }
      );
    } else if (isSimMode) {
      gpsStatusEl.textContent = 'โหมด: จำลองระยะทาง 🏃';
    }
  }

  function pauseRunEngine() {
    isRunning = false;
    btnToggleRun.classList.remove('running');
    btnRunText.textContent = 'ออกล่าต่อ';
    clearInterval(runTimerInterval);
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    lastCoord = null;
    gpsStatusEl.textContent = 'GPS: หยุดชั่วคราว';

    isFrenzyActive = false;
    runHudEl.classList.remove('frenzy-active');
    frenzyBannerEl.style.display = 'none';

    isFlowStateActive = false;
    rhythmBaselinePace = null;
    rhythmConsistentDistance = 0.0;
    flowGraceStrikes = 0;
    flowBadgeEl.style.display = 'none';

    saveCurrentActiveRun();
    speakVoice('หยุดการล่าชั่วคราว');
    releaseWakeLock();
  }

  async function finishRunSession() {
    if (runDistanceKm < 0.05) {
      pauseRunEngine();
      await DB.clearActiveRun();
      cancelUnlockHold();
      pocketOverlay.style.display = 'none';
      runDistanceKm = 0.0;
      runSeconds = 0;
      sessionBossKills = 0;
      currentGpxTrack = [];
      paceSamples = [];
      timeValEl.textContent = '00:00:00';
      paceValEl.textContent = `--'--"`;
      btnRunText.textContent = 'เริ่มออกล่า';
      btnFinishRun.setAttribute('disabled', 'true');

      if (App.CombatEngine) App.CombatEngine.resetSessionCombat();

      renderUI();
      showToast('ยกเลิกรอบการล่าเรียบร้อย');
      return;
    }

    pauseRunEngine();
    await DB.clearActiveRun();
    cancelUnlockHold();
    pocketOverlay.style.display = 'none';
    showToast(`🏁 จบการออกล่า! สะสมระยะทางได้ ${runDistanceKm.toFixed(2)} กม.`);
    speakVoice(`จบการออกล่ารอบนี้ สะสมระยะทางได้ ${runDistanceKm.toFixed(2)} กิโลเมตร เก่งมากนักล่าเงา`, true);

    const staMultiplier = 1 + Math.max(0, (gameState.stats.sta - 10) * 0.02);
    const bonusExp = Math.floor(runDistanceKm * 800 * staMultiplier);
    if (bonusExp > 0) addExp(bonusExp);

    gameState.career.totalRuns = (gameState.career.totalRuns || 0) + 1;
    gameState.career.totalDistanceKm = parseFloat(((gameState.career.totalDistanceKm || 0) + runDistanceKm).toFixed(2));
    gameState.career.totalSeconds = (gameState.career.totalSeconds || 0) + runSeconds;
    if (runDistanceKm > (gameState.career.longestRunKm || 0)) {
      gameState.career.longestRunKm = parseFloat(runDistanceKm.toFixed(2));
    }

    const achFirst = gameState.achievements.find(a => a.id === 'ach_first');
    if (achFirst) achFirst.current = Math.min(achFirst.target, achFirst.current + 1);

    const distAchievements = [
      ['ach_dist10', gameState.career.totalDistanceKm],
      ['ach_dist50', gameState.career.totalDistanceKm],
      ['ach_dist100', gameState.career.totalDistanceKm],
      ['ach_dist250', gameState.career.totalDistanceKm],
      ['ach_dist500', gameState.career.totalDistanceKm],
      ['ach_dist1000', gameState.career.totalDistanceKm],
      ['ach_single_long', runDistanceKm],
      ['ach_single_halfmarathon', runDistanceKm],
      ['ach_single_marathon', runDistanceKm]
    ];
    distAchievements.forEach(([id, val]) => {
      const a = gameState.achievements.find(item => item.id === id);
      if (a) a.current = Math.min(a.target, Math.max(a.current, val));
    });

    const historyItem = {
      timestamp: Date.now(),
      displayDate: new Date().toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' }),
      distanceKm: runDistanceKm,
      durationSeconds: runSeconds,
      formattedTime: formatTime(runSeconds),
      pace: paceValEl.textContent,
      calories: Math.floor(runDistanceKm * 65),
      bossKills: sessionBossKills,
      expGained: bonusExp,
      avgHeartRate: currentHeartRate > 0 ? currentHeartRate : null,
      gpxTrack: [...currentGpxTrack]
    };

    await DB.addRunRecord(historyItem);

    const summarySnapshot = {
      timestamp: historyItem.timestamp,
      displayDate: historyItem.displayDate,
      distanceKm: historyItem.distanceKm,
      formattedTime: historyItem.formattedTime,
      pace: historyItem.pace,
      calories: historyItem.calories,
      bossKills: historyItem.bossKills,
      hasGpx: historyItem.gpxTrack && historyItem.gpxTrack.length > 0,
      totalExp: (sessionStats.exp || 0) + bonusExp,
      totalGold: sessionStats.gold || 0,
      roamingKills: sessionStats.roamingKills || 0,
      goblins: sessionStats.goblins || 0,
      chests: sessionStats.chests || 0,
      runes: [...(sessionStats.runes || [])],
      tomes: Object.assign({}, sessionStats.tomes || {}),
      kmSplits: [...(sessionStats.kmSplits || [])]
    };

    resetSessionVisualsAndBuffers();

    if (App.CombatEngine) App.CombatEngine.resetSessionCombat();

    saveGame();
    renderUI();
    await renderHistoryAndDailyUI();
    openRunSummaryModal(summarySnapshot);
  }

  function openRunSummaryModal(data) {
    if (!runSummaryModal || !data) return;
    lastFinishedRunTimestamp = data.timestamp;
    if (summaryDateLabel) summaryDateLabel.textContent = data.displayDate;
    if (summaryDistEl) summaryDistEl.textContent = `${data.distanceKm.toFixed(2)} กม.`;
    if (summaryPaceEl) summaryPaceEl.textContent = data.pace;
    if (summaryTimeEl) summaryTimeEl.textContent = data.formattedTime;
    if (summaryCalEl) summaryCalEl.textContent = `${data.calories} kcal`;
    if (summaryBossesEl) summaryBossesEl.textContent = data.bossKills;
    if (summaryRoamingEl) summaryRoamingEl.textContent = data.roamingKills;
    if (summaryGoblinsEl) summaryGoblinsEl.textContent = data.goblins;

    if (summaryLootChipsEl) {
      summaryLootChipsEl.innerHTML = '';
      const addChip = (text, cls = '') => {
        const chip = document.createElement('span');
        chip.className = `summary-loot-chip ${cls}`.trim();
        chip.textContent = text;
        summaryLootChipsEl.appendChild(chip);
      };
      addChip(`⭐ +${data.totalExp.toLocaleString()} EXP`, 'exp');
      if (data.totalGold > 0) addChip(`🪙 +${data.totalGold.toLocaleString()} ทอง`, 'gold');
      if (data.chests > 0) addChip(`📦 หีบสมบัติ x${data.chests}`, 'gold');
      if (data.runes.length > 0) addChip(`🪨 หินรูน x${data.runes.length} (${data.runes.slice(0, 4).join(', ')}${data.runes.length > 4 ? '...' : ''})`);
      Object.keys(data.tomes).forEach(elKey => {
        const elInfo = ELEMENT_DATABASE[elKey];
        if (elInfo && data.tomes[elKey] > 0) {
          addChip(`📕 คัมภีร์${elInfo.name} x${data.tomes[elKey]}`);
        }
      });
    }

    if (summarySplitsBoxEl && summarySplitsListEl) {
      if (data.kmSplits && data.kmSplits.length > 0) {
        summarySplitsBoxEl.style.display = 'flex';
        summarySplitsListEl.innerHTML = '';
        data.kmSplits.forEach(sp => {
          const row = document.createElement('div');
          row.className = 'summary-split-row';
          row.innerHTML = `<span>กม.ที่ ${sp.km}</span><span class="summary-split-pace">${sp.paceStr} /กม.</span>`;
          summarySplitsListEl.appendChild(row);
        });
      } else {
        summarySplitsBoxEl.style.display = 'none';
      }
    }

    if (btnSummaryGpx) {
      btnSummaryGpx.style.display = data.hasGpx ? 'inline-block' : 'none';
    }
    runSummaryModal.style.display = 'flex';
  }

  if (btnSummaryClose && runSummaryModal) {
    btnSummaryClose.addEventListener('click', () => {
      runSummaryModal.style.display = 'none';
    });
  }
  if (btnSummaryGpx) {
    btnSummaryGpx.addEventListener('click', () => {
      if (lastFinishedRunTimestamp) {
        window.downloadRunGPX(lastFinishedRunTimestamp);
      }
    });
  }

  function upgradeStat(statKey) {
    if ((gameState.statPoints || 0) > 0) {
      gameState.statPoints -= 1;
      gameState.stats[statKey] += 1;
      if (statKey === 'sta' && App.MagicEngine) {
        gameState.currentMp = Math.min(App.MagicEngine.getMaxMp(gameState), (gameState.currentMp || 0) + 5);
        showToast(`💪 เสริมพลัง STA เป็น ${gameState.stats.sta}! (Max MP: ${App.MagicEngine.getMaxMp(gameState)})`);
      } else {
        showToast(`💪 เสริมพลัง ${statKey.toUpperCase()} เป็น ${gameState.stats[statKey]}!`);
      }
      saveGame();
      renderUI();
    }
  }

  btnAddStr.addEventListener('click', () => upgradeStat('str'));
  btnAddSta.addEventListener('click', () => upgradeStat('sta'));
  btnAddAgi.addEventListener('click', () => upgradeStat('agi'));

  btnCastUlt1.addEventListener('click', () => App.CombatEngine && App.CombatEngine.activateUltimateSkill(1));
  btnCastUlt2.addEventListener('click', () => App.CombatEngine && App.CombatEngine.activateUltimateSkill(2));
  btnCastUlt3.addEventListener('click', () => App.CombatEngine && App.CombatEngine.activateUltimateSkill(3));

  window.shadowStrider = {
    simulateStep(km) {
      if (!isRunning) {
        showToast('กรุณากด "เริ่มออกล่า" ก่อนเพื่อบันทึกระยะ');
        return;
      }
      runDistanceKm += km;
      const now = Date.now();
      lastGpsMoveTime = now;
      recordPaceSample(now, runDistanceKm);

      if (App.MapEngine) {
        const cur = App.MapEngine.getPlayerCoords();
        const dLat = (km * 0.7) / 111.32;
        const dLon = (km * 0.7) / (111.32 * Math.cos(cur.lat * Math.PI / 180));
        App.MapEngine.updatePlayerPosition(cur.lat + dLat, cur.lon + dLon, false);
        currentGpxTrack.push({ lat: cur.lat + dLat, lon: cur.lon + dLon, ele: 3, time: now });
      }

      if (App.CombatEngine) App.CombatEngine.applyDistanceDamage(km);
      saveCurrentActiveRun();
      renderHUD();
      showToast(`⚡ จำลองวิ่งก้าวหน้า +${(km * 1000).toFixed(0)} เมตร!`);
    },
    triggerGoblin() {
      if (!isRunning) {
        showToast('กรุณากด "เริ่มออกล่า" ก่อนเพื่อสปอว์นโกบลิน');
        return;
      }
      if (App.CombatEngine) App.CombatEngine.startGoblinChaseEvent();
    },
    simulateApproachNearest() {
      if (App.MapEngine) App.MapEngine.simulateApproachNearest();
    },
    triggerNemesis() {
      if (App.NemesisEngine) App.NemesisEngine.startRace(true);
    }
  };

  btnToggleRun.addEventListener('click', () => {
    if (!isRunning) startRunEngine();
    else pauseRunEngine();
  });

  if (btnAutocastToggle) {
    btnAutocastToggle.addEventListener('click', () => {
      const modes = ['off', 'tier1', 'tier2', 'tier3'];
      const currentIdx = modes.indexOf(gameState.autoCastMode || 'off');
      const nextMode = modes[(currentIdx + 1) % modes.length];
      gameState.autoCastMode = nextMode;
      updateAutoCastUI();
      saveGame();

      const modeVoices = {
        off: 'ปิดระบบร่ายไม้ตายอัตโนมัติ',
        tier1: 'เปิดระบบร่ายไม้ตายอัตโนมัติ ระดับหนึ่ง',
        tier2: 'เปิดระบบร่ายไม้ตายอัตโนมัติ ระดับสอง',
        tier3: 'เปิดระบบร่ายไม้ตายอัตโนมัติ ระดับสาม'
      };
      speakVoice(modeVoices[nextMode] || 'เปลี่ยนโหมดร่ายอัตโนมัติ', true);
      showToast(`⚡ โหมดร่ายไม้ตาย: ${autocastStatusText.textContent}`);
    });
  }

  if (btnQuickCastUlt) {
    btnQuickCastUlt.addEventListener('click', () => {
      if (!App.CombatEngine) return;
      if (gameState.ultimateCharge >= 300) App.CombatEngine.activateUltimateSkill(3);
      else if (gameState.ultimateCharge >= 200) App.CombatEngine.activateUltimateSkill(2);
      else if (gameState.ultimateCharge >= 100) App.CombatEngine.activateUltimateSkill(1);
      else showToast('เกจไม้ตายยังไม่ถึง 100%');
    });
  }

  btnFinishRun.addEventListener('click', () => {
    if (runDistanceKm < 0.05) {
      finishRunSession();
      return;
    }
    if (confirmFinishModal) confirmFinishModal.style.display = 'flex';
    else finishRunSession();
  });

  if (btnModalFinishConfirm) {
    btnModalFinishConfirm.addEventListener('click', () => {
      if (confirmFinishModal) confirmFinishModal.style.display = 'none';
      finishRunSession();
    });
  }

  if (btnModalFinishCancel) {
    btnModalFinishCancel.addEventListener('click', () => {
      if (confirmFinishModal) confirmFinishModal.style.display = 'none';
    });
  }

  function switchTab(tabId) {
    activeTabId = tabId;
    if (navLiveDot) {
      navLiveDot.style.display = (isRunning && activeTabId !== 'tab-hunt') ? 'block' : 'none';
    }
    document.querySelectorAll('.tab-page').forEach(page => {
      page.classList.remove('active');
      page.style.display = 'none';
    });
    const targetPage = document.getElementById(tabId);
    if (targetPage) {
      targetPage.classList.add('active');
      targetPage.style.display = 'flex';
    }
    document.querySelectorAll('.nav-tab-btn').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-tab') === tabId);
    });
    if (tabId === 'tab-map' && App.MapEngine) {
      App.MapEngine.onTabOpened();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tabId = btn.getAttribute('data-tab');
      if (tabId) switchTab(tabId);
    });
  });

  simToggleBtn.addEventListener('click', () => {
    isSimMode = !isSimMode;
    simToggleBtn.classList.toggle('active', isSimMode);
    simToggleBtn.textContent = `จำลอง: ${isSimMode ? 'เปิด' : 'ปิด'}`;
    simControls.style.display = isSimMode ? 'flex' : 'none';
    if (App.MapEngine) App.MapEngine.renderMapAndRadar();
    showToast(isSimMode ? 'เปิดโหมดจำลองวิ่ง (เทสต์ในห้องได้)' : 'ปิดโหมดจำลอง กลับสู่ระบบ GPS จริง');
  });


  // =========================================================================
  // V36: DIABLO ANCIENT ARCANE MOBILE UX/UI INTERACTION ENGINE
  // =========================================================================
  let audioCtx = null;

  function ensureAudioCtx() {
    if (!audioCtx && (window.AudioContext || window.webkitAudioContext)) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playSfx(type = 'tap', variant = null) {
    const coach = getAudioCoachConfig();
    if (coach.sfx === false) return;
    const ctx = ensureAudioCtx();
    if (!ctx) return;

    const now = ctx.currentTime;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (type === 'tap') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(210, now);
        osc.frequency.exponentialRampToValueAtTime(95, now + 0.055);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
        osc.start(now);
        osc.stop(now + 0.065);
      } else if (type === 'tab') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(290, now);
        osc.frequency.exponentialRampToValueAtTime(185, now + 0.08);
        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
        osc.start(now);
        osc.stop(now + 0.09);
      } else if (type === 'spell') {
        const pitchMap = {
          earth: [110, 62, 'sawtooth'],
          ice: [760, 420, 'sine'],
          fire: [240, 90, 'sawtooth'],
          lightning: [880, 260, 'square'],
          light: [580, 880, 'triangle'],
          dark: [150, 52, 'sawtooth']
        };
        const [f1, f2, wave] = pitchMap[variant] || [380, 190, 'triangle'];
        osc.type = wave;
        osc.frequency.setValueAtTime(f1, now);
        osc.frequency.exponentialRampToValueAtTime(f2, now + 0.22);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === 'crit') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
        gain.gain.setValueAtTime(0.11, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.16);
      } else if (type === 'ultimate') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.45);
        gain.gain.setValueAtTime(0.16, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
        osc.start(now);
        osc.stop(now + 0.5);
      } else if (type === 'chest') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(660, now + 0.08);
        osc.frequency.setValueAtTime(880, now + 0.16);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
        osc.start(now);
        osc.stop(now + 0.36);
      }
    } catch (e) {}
  }

  function spawnFloatingText(text, styleClass = '', anchorEl = null) {
    const vfxLayer = document.getElementById('vfx-layer');
    if (!vfxLayer) return;

    const el = document.createElement('div');
    el.className = `floating-combat-text ${styleClass}`.trim();
    el.textContent = text;

    const rect = (anchorEl || bossCardEl)?.getBoundingClientRect();
    if (rect && rect.width > 0) {
      el.style.left = `${rect.left + rect.width * 0.5}px`;
      el.style.top = `${Math.max(70, rect.top + rect.height * 0.35)}px`;
    }
    const jitterX = Math.round((Math.random() - 0.5) * 86);
    el.style.setProperty('--fx', `${jitterX}px`);

    vfxLayer.appendChild(el);
    setTimeout(() => el.remove(), 1180);
  }

  function triggerScreenVfx() {
    // Disabled screen flash & shake effects per user preference
  }

  function spawnTouchRipple(x, y, variant = '') {
    return; // Disabled in v38 Clean UI
    const vfxLayer = document.getElementById('vfx-layer');
    if (!vfxLayer) return;

    const ripple = document.createElement('div');
    ripple.className = `touch-ripple ${variant}`.trim();
    ripple.style.left = `${x}px`;
    ripple.style.top = `${y}px`;
    vfxLayer.appendChild(ripple);
    setTimeout(() => ripple.remove(), 500);

    const sparkCount = 4;
    for (let i = 0; i < sparkCount; i++) {
      const spark = document.createElement('div');
      spark.className = 'touch-spark';
      spark.style.left = `${x}px`;
      spark.style.top = `${y}px`;
      const angle = (Math.PI * 2 * i) / sparkCount + (Math.random() * 0.7);
      const dist = 16 + Math.random() * 18;
      spark.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
      spark.style.setProperty('--dy', `${Math.sin(angle) * dist}px`);
      vfxLayer.appendChild(spark);
      setTimeout(() => spark.remove(), 500);
    }
  }

  // Global Tactile Mobile Tap Listener (Ripple + Spark + Haptic + Subtle SFX)
  document.addEventListener('pointerdown', (e) => {
    const target = e.target.closest('button, .inv-item-card, .slot-box, .rune-card, .socket-rune-choice, #hud-radar-box');
    if (!target || target.disabled) return;

    let variant = '';
    if (target.classList.contains('btn-cast-spell') || target.classList.contains('btn-quick-cast-ult') || target.classList.contains('btn-cast-ult')) {
      variant = 'ripple-arcane';
    } else if (target.classList.contains('btn-primary-action') && target.classList.contains('running')) {
      variant = 'ripple-crimson';
    }

    spawnTouchRipple(e.clientX, e.clientY, variant);
    triggerHaptic('tap');

    if (target.classList.contains('nav-tab-btn')) {
      playSfx('tab');
    } else if (target.id === 'btn-open-chest') {
      playSfx('chest');
    } else if (!target.classList.contains('btn-cast-spell') && !target.classList.contains('btn-quick-cast-ult')) {
      playSfx('tap');
    }
  }, { passive: true });

  // Tap Dark Backdrop to Close Non-Critical Bottom-Sheet Modals
  ['char-modal', 'audio-coach-modal', 'run-summary-modal', 'item-modal', 'socket-modal', 'runeword-codex-modal'].forEach(modalId => {
    const m = document.getElementById(modalId);
    if (!m) return;
    m.addEventListener('click', (e) => {
      if (e.target === m) {
        m.style.display = 'none';
        playSfx('tap');
      }
    });
  });

  // Mobile Horizontal Swipe Between Tabs (Ignoring Map, Scrollable Bars & Modals)
  const TAB_ORDER = ['tab-hunt', 'tab-map', 'tab-hero', 'tab-armory', 'tab-quests', 'tab-records'];
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeBlocked = false;

  document.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    swipeStartX = t.clientX;
    swipeStartY = t.clientY;
    swipeBlocked = !!e.target.closest('#dungeon-map, .inv-tabs, .modal-overlay, .pocket-overlay');
  }, { passive: true });

  document.addEventListener('touchend', (e) => {
    if (swipeBlocked || e.changedTouches.length !== 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - swipeStartX;
    const dy = t.clientY - swipeStartY;
    if (Math.abs(dx) > 68 && Math.abs(dx) > Math.abs(dy) * 1.8) {
      const idx = TAB_ORDER.indexOf(activeTabId);
      if (idx === -1) return;
      const nextIdx = dx < 0 ? idx + 1 : idx - 1;
      if (nextIdx >= 0 && nextIdx < TAB_ORDER.length) {
        switchTab(TAB_ORDER[nextIdx]);
        triggerHaptic('tap');
        playSfx('tab');
      }
    }
  }, { passive: true });

  // Ambient Rising Hellfire Embers & Arcane Motes Canvas
  function initDiabloEmbers() {
    return; // Disabled in v38 Clean UI
    const canvas = document.getElementById('diablo-ember-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const EMBER_COUNT = 26;
    const embers = Array.from({ length: EMBER_COUNT }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      r: 1.0 + Math.random() * 2.1,
      vy: 0.25 + Math.random() * 0.55,
      vx: (Math.random() - 0.5) * 0.35,
      alpha: 0.18 + Math.random() * 0.5,
      phase: Math.random() * Math.PI * 2,
      isArcane: Math.random() < 0.22
    }));

    function frame() {
      if (document.visibilityState === 'visible' && (!pocketOverlay || pocketOverlay.style.display === 'none')) {
        ctx.clearRect(0, 0, w, h);
        for (const p of embers) {
          p.y -= p.vy;
          p.phase += 0.02;
          p.x += p.vx + Math.sin(p.phase) * 0.22;

          if (p.y < -10) {
            p.y = h + 10;
            p.x = Math.random() * w;
          }
          if (p.x < -10) p.x = w + 10;
          if (p.x > w + 10) p.x = -10;

          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fillStyle = p.isArcane
            ? `rgba(192, 132, 252, ${p.alpha})`
            : `rgba(245, 158, 11, ${p.alpha})`;
          ctx.fill();
        }
      }
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  initDiabloEmbers();

  // Manual Reset Boss to Tier I button handler
  const btnResetBossTier = document.getElementById('btn-reset-boss-tier');
  if (btnResetBossTier) {
    btnResetBossTier.addEventListener('click', () => {
      if (isRunning) {
        showToast('กรุณาหยุดวิ่งชั่วคราวก่อนรีเซ็ตบอส');
        return;
      }
      gameState.bossLoopCycle = 0;
      gameState.bossIndex = 0;
      gameState.bossHpRemain = getBossMaxHp(0, 0);
      if (App.CombatEngine) App.CombatEngine.resetBossState();
      saveGame();
      renderUI();
      showToast('🔄 รีเซ็ตบอสกลับสู่ Tier I (Gargoyle of the Crypt) เรียบร้อย');
    });
  }

  async function getBaselineRunnerPace() {
    try {
      const history = await DB.getAllRunHistory();
      const valid = history.filter(r => r.distanceKm >= 0.5 && r.durationSeconds >= 120).slice(0, 5);
      if (valid.length === 0) return null;
      const totalKm = valid.reduce((s, r) => s + r.distanceKm, 0);
      const totalSec = valid.reduce((s, r) => s + r.durationSeconds, 0);
      if (totalKm <= 0) return null;
      return (totalSec / 60) / totalKm;
    } catch (e) {
      return null;
    }
  }

  // Expose Core Bridge for CombatEngine, MagicEngine, MapEngine & NemesisEngine
  App.core = {
    getSecondsSinceLastMove: () => Math.max(0, Math.floor((Date.now() - lastGpsMoveTime) / 1000)),
    breakPlayerFlow: () => {
      isFlowStateActive = false;
      rhythmBaselinePace = null;
      rhythmConsistentDistance = 0.0;
      flowGraceStrikes = 0;
      if (flowBadgeEl) flowBadgeEl.style.display = 'none';
    },
    getBaselineRunnerPace,
    getGameState: () => gameState,
    saveGame,
    renderUI,
    renderHUD,
    showToast,
    speakVoice,
    triggerHaptic,
    flashBossHit,
    spawnFloatingText,
    triggerScreenVfx,
    playSfx,
    hasActiveRuneword,
    recordSessionLoot,
    addExp,
    addUltimateCharge,
    rollRandomRuneDrop,
    triggerOverdriveBuff,
    calculateDistance,
    calculateEquipmentBonuses,
    calculateCritStats,
    getRecentRollingPace,
    evaluateFlowStateProgress,
    checkDistanceCheckpoints,
    switchTab,
    isRunning: () => isRunning,
    isSimMode: () => isSimMode,
    getRunDistanceKm: () => runDistanceKm,
    getRunSeconds: () => runSeconds,
    incrementSessionBossKills: () => { sessionBossKills += 1; },
    setTempestCritBuffSeconds: (sec) => { tempestCritBuffSeconds = sec; },
    getCombatFlags: () => ({
      isFrenzyActive,
      isFlowStateActive,
      isOverdriveActive,
      currentHrZone,
      isBleConnected
    })
  };

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch(err => {
        console.log('SW registration failed:', err);
      });
    });
  }

  await loadGameState();
  syncAudioCoachUI();
  await checkAndRestoreActiveRun();
  if (App.MagicEngine) App.MagicEngine.initControls();
  if (App.MapEngine) App.MapEngine.init();
  renderUI();
  await renderHistoryAndDailyUI();
})();
