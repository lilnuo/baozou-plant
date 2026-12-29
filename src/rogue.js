/* 暴走植物园 · 局内 Roguelike 三选一（招募植物可叠对合成 + 强化 + 元素/暴走全局词条） */
(function () {
  'use strict';

  window.MOD = window.MOD || {};
  const DATA = window.MOD.data;

  const BOOSTS = [
    { id: 'dmg',   name: '火力飙升', icon: '⚔️', stat: 'dmg',   desc: '该类植物伤害 +28%', value: 0.28 },
    { id: 'rate',  name: '狂暴生长', icon: '⚡', stat: 'rate',  desc: '该类植物攻速 +22%', value: 0.22 },
    { id: 'range', name: '超远视野', icon: '🔭', stat: 'range', desc: '该类植物射程 +20%', value: 0.20 },
  ];

  const SYNERGIES = [
    { id: 'rx_dmg',    name: '化学大师', icon: '🧪', tag: '全局', desc: '所有元素反应伤害 +45%', color: '#ff9a3c' },
    { id: 'rage_fast', name: '怒火中烧', icon: '🔥', tag: '全局', desc: '暴走充能速度 +40%，持续 +1.5s', color: '#ff5e7e' },
    { id: 'hero_pwr',  name: '铁桶狂战士', icon: '🧝', tag: '全局', desc: '铁桶小子攻速 +30%、伤害 +35%', color: '#ffd24d' },
    { id: 'heal_rage', name: '光合回春', icon: '💚', tag: '全局', desc: '基地回血 +900 且暴走槽 +55%', color: '#a6e83f' },
  ];

  function makeRecruit(pid, ownedMap, plantedCounts) {
    const p = DATA.PMAP[pid];
    const el = DATA.ELEMS[p.elem];
    const cnt = (plantedCounts && plantedCounts[pid]) || 0;
    const isNew = !(ownedMap && ownedMap[pid]);
    return {
      type: 'recruit',
      pid: pid,
      id: 'recruit_' + pid,
      name: p.name,
      title: p.name,
      sub: el ? (el.icon + ' ' + el.name + ' · ' + p.title) : p.title,
      desc: cnt > 0 ? ('再拿 1 株，可拖到同类上合体升星！') : p.desc,
      icon: p.emoji,
      tag: cnt > 0 ? '可合成 ★' : (isNew ? '新植物' : '招募'),
      rarityColor: cnt > 0 ? '#ffd75e' : '#a6e83f',
    };
  }

  function makeBoost(pid, b, boostsMap) {
    const p = DATA.PMAP[pid];
    const lv = (((boostsMap && boostsMap[pid]) || {})[b.stat] || 0) + 1;
    return {
      type: 'boost',
      pid: pid,
      stat: b.stat,
      id: 'boost_' + pid + '_' + b.stat,
      name: b.name,
      title: p.name + ' · ' + b.name,
      sub: '强化 Lv' + lv,
      desc: b.desc,
      icon: b.icon,
      value: b.value,
      level: lv,
      tag: '强化',
      rarityColor: '#8fd6ff',
    };
  }

  function makeSynergy(s) {
    return {
      type: 'synergy',
      sid: s.id,
      id: 'syn_' + s.id,
      name: s.name,
      title: s.name,
      sub: '全局被动',
      desc: s.desc,
      icon: s.icon,
      tag: s.tag,
      rarityColor: s.color,
    };
  }

  /**
   * 生成 3 个选项：
   * - initial: 开局给 3 株不同攻击植物（不含坚果墙/自爆椒）
   * - 局内常规: 保证至少 1 个「招募植物」（优先推荐场上已有 1 株可凑对合成的，或新元素植物），其余为强化/全局被动
   */
  function rollChoices(talentState, plantedCounts, mode) {
    const owned = (talentState && talentState.ownedPlants) || {};
    const boosts = (talentState && talentState.plantBoosts) || {};
    const allPids = DATA.PLANTS.map(p => p.id);

    if (mode === 'initial') {
      const pool = allPids.filter(id => id !== 'nut' && id !== 'chili');
      const picks = [];
      const copy = pool.slice();
      while (picks.length < 3 && copy.length) {
        const k = Math.floor(Math.random() * copy.length);
        picks.push(makeRecruit(copy.splice(k, 1)[0], owned, plantedCounts));
      }
      return picks;
    }

    const options = [];
    const usedIds = new Set();
    const pushOpt = (opt) => {
      if (!opt || usedIds.has(opt.id)) return false;
      usedIds.add(opt.id);
      options.push(opt);
      return true;
    };

    const plantedPids = Object.keys(plantedCounts || {}).filter(k => plantedCounts[k] > 0 && k !== 'chili');
    const unownedPids = allPids.filter(id => !owned[id]);

    // 1) 必给一个招募位（45% 给场上已有的凑合体，55% 给新植物或随机植物）
    let firstPid = null;
    if (plantedPids.length > 0 && Math.random() < 0.5) {
      firstPid = plantedPids[Math.floor(Math.random() * plantedPids.length)];
    } else if (unownedPids.length > 0) {
      firstPid = unownedPids[Math.floor(Math.random() * unownedPids.length)];
    } else {
      firstPid = allPids[Math.floor(Math.random() * allPids.length)];
    }
    pushOpt(makeRecruit(firstPid, owned, plantedCounts));

    // 2) 其余两个槽位混合：再招募 / 强化场上植物 / 全局协同
    let guard = 30;
    while (options.length < 3 && guard-- > 0) {
      const r = Math.random();
      if (r < 0.38) {
        const pid = allPids[Math.floor(Math.random() * allPids.length)];
        pushOpt(makeRecruit(pid, owned, plantedCounts));
      } else if (r < 0.78 && plantedPids.length > 0) {
        const pid = plantedPids[Math.floor(Math.random() * plantedPids.length)];
        const b = BOOSTS[Math.floor(Math.random() * BOOSTS.length)];
        pushOpt(makeBoost(pid, b, boosts));
      } else {
        const s = SYNERGIES[Math.floor(Math.random() * SYNERGIES.length)];
        pushOpt(makeSynergy(s));
      }
    }

    // 洗牌
    for (let i = options.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = options[i]; options[i] = options[j]; options[j] = tmp;
    }
    return options.slice(0, 3);
  }

  function applyChoice(talentState, choice) {
    if (!talentState || !choice) return null;
    talentState.ownedPlants = talentState.ownedPlants || {};
    talentState.plantBoosts = talentState.plantBoosts || {};
    if (choice.type === 'recruit' || choice.type === 'unlock') {
      talentState.ownedPlants[choice.pid] = true;
      return { recruited: choice.pid };
    }
    if (choice.type === 'boost') {
      const b = talentState.plantBoosts[choice.pid] || (talentState.plantBoosts[choice.pid] = {});
      b[choice.stat] = (b[choice.stat] || 0) + 1;
      return { boosted: choice.pid, stat: choice.stat, level: b[choice.stat] };
    }
    if (choice.type === 'synergy') {
      return { synergy: choice.sid };
    }
    return null;
  }

  function boostMul(talentState, pid) {
    const b = ((talentState && talentState.plantBoosts) || {})[pid] || {};
    return {
      dmg: 1 + (b.dmg || 0) * 0.28,
      rate: Math.max(0.35, 1 - (b.rate || 0) * 0.20),
      range: 1 + (b.range || 0) * 0.20,
    };
  }

  window.MOD.rogue = {
    BOOSTS, SYNERGIES,
    rollChoices, applyChoice, boostMul,
  };
})();
