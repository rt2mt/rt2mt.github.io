    // =========================================================================
    // 3. STATE, COOKIES & PERSISTENCE ENGINE
    // =========================================================================
    function createDefaultState() {
      return {
        version: 4,
        theme: 'dark',
        saveMode: 'hybrid',
        progressMode: 'incremental',
        paperQuirk: false,
        militaryPass: false,
        easiestLmtOnly: false,
        sales: new Array(ITEMS.length).fill(0),
        goals: new Array(ITEMS.length).fill(1),
        collapsedGroups: {},
        income: {
          workerCostPerMin: 0,
          workers: createDefaultWorkers(),
          adCampaign: 'none',
          subcat: '',
          adModel: 'mult',
          basePeriod: 'hr',
          demandRush: false,
          baseIncomeHr: 700000,
          currNetWorth: 0,
          goalNetWorth: 1000000000
        },
        sim: {
          mt: 0,
          lmt: 0
        },
        rankingSort: 'mtRankAsc',
        popupDirection: 'mtRankAsc',
        popupTierFilter: 'ALL',
        storeStats: null
      };
    }

    let state = createDefaultState();
    let storageDiag = {
      backend: 'Cookies + Local',
      cookiesWritable: false,
      cookieChunks: 0,
      cookieBytes: 0,
      crc: '00000000'
    };

    function fnv1a32(str) {
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return (h >>> 0).toString(16).padStart(8, '0');
    }

    function encodeSparseArray(arr, defaultVal) {
      const entries = [];
      for (let i = 0; i < arr.length; i++) {
        if (arr[i] !== defaultVal && Number.isFinite(arr[i]) && arr[i] >= 0) {
          entries.push(`${i.toString(36)}:${Math.floor(arr[i]).toString(36)}`);
        }
      }
      return entries.join(',');
    }

    function decodeSparseArray(encoded, len, defaultVal) {
      const out = new Array(len).fill(defaultVal);
      if (!encoded || typeof encoded !== 'string') return out;
      encoded.split(',').forEach(part => {
        const idxColon = part.indexOf(':');
        if (idxColon > 0) {
          const i = parseInt(part.slice(0, idxColon), 36);
          const v = parseInt(part.slice(idxColon + 1), 36);
          if (!Number.isNaN(i) && i >= 0 && i < len && !Number.isNaN(v) && v >= 0) {
            out[i] = v;
          }
        }
      });
      return out;
    }

    function toBase64Url(utf8Str) {
      const bytes = new TextEncoder().encode(utf8Str);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }

    function fromBase64Url(b64url) {
      let b64 = b64url.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return new TextDecoder().decode(bytes);
    }

    function buildCompactPayload(st) {
      const compact = {
        v: 4,
        t: st.theme === 'light' ? 'l' : 'd',
        m: st.saveMode,
        p: st.progressMode === 'cumulative' ? 'c' : 'i',
        q: st.paperQuirk ? 1 : 0,
        mp: st.militaryPass ? 1 : 0,
        el: st.easiestLmtOnly ? 1 : 0,
        s: encodeSparseArray(st.sales, 0),
        g: encodeSparseArray(st.goals, 1),
        inc: [
          st.income.workerCostPerMin || 0,
          0,
          st.income.baseIncomeHr || 700000,
          st.income.currNetWorth || 0,
          st.income.goalNetWorth || 1000000000,
          getAdCampaignInfo(st.income.adCampaign).code,
          SUBCAT_META.findIndex(sg => sg.subcat === st.income.subcat),
          getAdModelCode(st.income.adModel),
          (st.income.demandRush ? 4 : 0)
            | (st.income.basePeriod === '5m' ? 8 : 0)
        ],
        sim: [
          Math.max(0, Math.floor(st.sim.mt || 0)),
          Math.min(LMT_CAP, Math.max(0, Math.floor(st.sim.lmt || 0)))
        ]
      };
      const wkArr = encodeWorkersCompact(st.income.workers);
      if (wkArr) compact.wk = wkArr;
      const jsonStr = JSON.stringify(compact);
      const crc = fnv1a32(jsonStr);
      return { raw: `${crc}.${toBase64Url(jsonStr)}`, crc };
    }

    function parseCompactPayload(rawStr) {
      if (!rawStr || typeof rawStr !== 'string') return null;
      const trimmed = rawStr.trim().replace(/^RT2V4:/, '');
      const dotIdx = trimmed.indexOf('.');
      if (dotIdx <= 0) return null;
      const crc = trimmed.slice(0, dotIdx);
      const b64 = trimmed.slice(dotIdx + 1);
      const jsonStr = fromBase64Url(b64);
      if (fnv1a32(jsonStr) !== crc) {
        throw new Error('Checksum mismatch (FNV-1a verification failed)');
      }
      const c = JSON.parse(jsonStr);
      if (!c || c.v !== 4) throw new Error('Unsupported compact payload version');

      const next = createDefaultState();
      next.theme = c.t === 'l' ? 'light' : 'dark';
      next.saveMode = ['hybrid', 'cookies', 'local'].includes(c.m) ? c.m : 'hybrid';
      next.progressMode = c.p === 'c' ? 'cumulative' : 'incremental';
      next.paperQuirk = Boolean(c.q);
      next.easiestLmtOnly = Boolean(c.el);
      next.sales = decodeSparseArray(c.s || '', ITEMS.length, 0);
      next.goals = decodeSparseArray(c.g || '', ITEMS.length, 1);
      next.militaryPass = c.mp !== undefined ? Boolean(c.mp) : hasAnyMilitarySales(next.sales);
      if (Array.isArray(c.inc) && c.inc.length >= 5) {
        next.income.workerCostPerMin = Math.max(0, Number(c.inc[0]) || 0);
        next.income.baseIncomeHr = Math.max(0, Number(c.inc[2]) || 700000);
        next.income.currNetWorth = Math.max(0, Number(c.inc[3]) || 0);
        next.income.goalNetWorth = Math.max(0, Number(c.inc[4]) || 1000000000);
        if (c.inc.length >= 6) {
          next.income.adCampaign = normalizeAdCampaignId(Number(c.inc[5]));
        }
        if (c.inc.length >= 7) {
          const sIdx = Number(c.inc[6]);
          next.income.subcat = (Number.isInteger(sIdx) && sIdx >= 0 && sIdx < SUBCAT_META.length)
            ? SUBCAT_META[sIdx].subcat
            : '';
        }
        if (c.inc.length >= 8) {
          next.income.adModel = normalizeAdModel(Number(c.inc[7]));
        }
        if (c.inc.length >= 9) {
          const flags = Number(c.inc[8]) || 0;
          next.income.demandRush = Boolean(flags & 4);
          next.income.basePeriod = (flags & 8) ? '5m' : 'hr';
        }
      }
      if (Array.isArray(c.wk)) {
        next.income.workers = decodeWorkersCompact(c.wk);
        next.income.workerCostPerMin = computeWorkersSummary(next.income.workers).totalPerMin;
      }
      if (Array.isArray(c.sim) && c.sim.length >= 2) {
        next.sim.mt = Math.max(0, Math.floor(Number(c.sim[0]) || 0));
        next.sim.lmt = Math.min(LMT_CAP, Math.max(0, Math.floor(Number(c.sim[1]) || 0)));
      }
      return { state: next, crc };
    }

    function clearAllCookies() {
      const parts = document.cookie ? document.cookie.split(';') : [];
      for (const p of parts) {
        const eq = p.indexOf('=');
        const name = (eq >= 0 ? p.slice(0, eq) : p).trim();
        if (name.startsWith(COOKIE_PREFIX)) {
          document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/; SameSite=Lax`;
        }
      }
    }

    function readCookiesPayload() {
      const map = new Map();
      const parts = document.cookie ? document.cookie.split(';') : [];
      for (const p of parts) {
        const eq = p.indexOf('=');
        if (eq <= 0) continue;
        const name = p.slice(0, eq).trim();
        const val = p.slice(eq + 1);
        if (name.startsWith(COOKIE_PREFIX)) {
          map.set(name, val);
        }
      }
      const metaRaw = map.get(`${COOKIE_PREFIX}meta`);
      if (!metaRaw) return null;
      const count = parseInt(metaRaw, 10);
      if (!Number.isInteger(count) || count <= 0 || count > 40) return null;
      let joined = '';
      for (let i = 0; i < count; i++) {
        const chunk = map.get(`${COOKIE_PREFIX}${i}`);
        if (chunk === undefined) return null;
        joined += chunk;
      }
      return { raw: joined, chunkCount: count };
    }

    function writeCookiesPayload(rawStr) {
      clearAllCookies();
      const chunks = [];
      for (let i = 0; i < rawStr.length; i += COOKIE_MAX_CHUNK_BYTES) {
        chunks.push(rawStr.slice(i, i + COOKIE_MAX_CHUNK_BYTES));
      }
      if (chunks.length === 0) chunks.push('');
      const maxAge = 60 * 60 * 24 * 365;
      document.cookie = `${COOKIE_PREFIX}meta=${chunks.length}; max-age=${maxAge}; path=/; SameSite=Lax`;
      for (let i = 0; i < chunks.length; i++) {
        document.cookie = `${COOKIE_PREFIX}${i}=${chunks[i]}; max-age=${maxAge}; path=/; SameSite=Lax`;
      }
      // Verify writability
      const readBack = readCookiesPayload();
      const ok = Boolean(readBack && readBack.raw === rawStr);
      return { ok, chunkCount: chunks.length, bytes: new TextEncoder().encode(rawStr).length };
    }

    function saveState() {
      const { raw, crc } = buildCompactPayload(state);
      const mode = state.saveMode || 'hybrid';
      let cookieRes = { ok: false, chunkCount: 0, bytes: new TextEncoder().encode(raw).length };

      if (mode === 'hybrid' || mode === 'cookies') {
        try {
          cookieRes = writeCookiesPayload(raw);
        } catch (err) {
          cookieRes.ok = false;
        }
      } else {
        clearAllCookies();
      }

      if (mode === 'hybrid' || mode === 'local') {
        try {
          localStorage.setItem(STORAGE_KEY_V4, JSON.stringify({
            version: 4,
            crc,
            compact: raw,
            storeStats: state.storeStats || null,
            updatedAt: new Date().toISOString()
          }));
        } catch (err) {
          // ignore quota errors
        }
      }

      storageDiag = {
        backend: mode === 'cookies' ? 'Cookies Only' : (mode === 'local' ? 'Local Storage' : 'Cookies + Local'),
        cookiesWritable: cookieRes.ok,
        cookieChunks: (mode === 'cookies' || mode === 'hybrid') ? cookieRes.chunkCount : 0,
        cookieBytes: cookieRes.bytes,
        crc
      };
      updateStoragePill();
    }

    function loadInitialState() {
      // 1. Try cookies first
      try {
        const cPay = readCookiesPayload();
        if (cPay) {
          const parsed = parseCompactPayload(cPay.raw);
          if (parsed) {
            storageDiag.cookiesWritable = true;
            storageDiag.cookieChunks = cPay.chunkCount;
            storageDiag.cookieBytes = new TextEncoder().encode(cPay.raw).length;
            storageDiag.crc = parsed.crc;
            try {
              const rawLs = localStorage.getItem(STORAGE_KEY_V4);
              if (rawLs) {
                const lsObj = JSON.parse(rawLs);
                if (lsObj && lsObj.storeStats) parsed.state.storeStats = lsObj.storeStats;
              }
            } catch (e) {}
            return parsed.state;
          }
        }
      } catch (err) {
        // fallback to local storage
      }

      // 2. Try v4 localStorage
      try {
        const rawV4 = localStorage.getItem(STORAGE_KEY_V4);
        if (rawV4) {
          const obj = JSON.parse(rawV4);
          if (obj && obj.compact) {
            const parsed = parseCompactPayload(obj.compact);
            if (parsed) {
              if (obj.storeStats && typeof obj.storeStats === 'object') {
                parsed.state.storeStats = obj.storeStats;
              }
              storageDiag.crc = parsed.crc;
              return parsed.state;
            }
          }
        }
      } catch (err) {}

      // 3. Migrate legacy v3 / v2 / v1 if present
      for (const legacyKey of [STORAGE_KEY_V3, STORAGE_KEY_V2, STORAGE_KEY_V1]) {
        try {
          const rawLeg = localStorage.getItem(legacyKey);
          if (rawLeg) {
            const leg = JSON.parse(rawLeg);
            const next = createDefaultState();
            if (Array.isArray(leg.sales)) {
              for (let i = 0; i < Math.min(leg.sales.length, ITEMS.length); i++) {
                next.sales[i] = Math.max(0, Math.floor(Number(leg.sales[i]) || 0));
              }
            }
            if (Array.isArray(leg.goals)) {
              for (let i = 0; i < Math.min(leg.goals.length, ITEMS.length); i++) {
                next.goals[i] = Math.max(1, Math.floor(Number(leg.goals[i]) || 1));
              }
            }
            if (leg.income) {
              Object.assign(next.income, leg.income);
              delete next.income.mode;
              next.income.demandRush = Boolean(next.income.demandRush);
              delete next.income.basketsCarts;
              delete next.income.mobilityScooters;
              next.income.basePeriod = next.income.basePeriod === '5m' ? '5m' : 'hr';
              next.income.adCampaign = normalizeAdCampaignId(next.income.adCampaign);
              next.income.subcat = (typeof next.income.subcat === 'string' && SELLABLE_MAP.has(next.income.subcat))
                ? next.income.subcat
                : '';
              next.income.adModel = normalizeAdModel(next.income.adModel);
              next.income.workers = normalizeWorkers(leg.income.workers);
              const wkSum = computeWorkersSummary(next.income.workers);
              if (wkSum.totalWorkers > 0) next.income.workerCostPerMin = wkSum.totalPerMin;
            }
            if (leg.sim) {
              next.sim.mt = Math.max(0, Math.floor(Number(leg.sim.mt) || 0));
              next.sim.lmt = Math.min(LMT_CAP, Math.max(0, Math.floor(Number(leg.sim.lmt) || 0)));
            }
            next.militaryPass = typeof leg.militaryPass === 'boolean' ? leg.militaryPass : hasAnyMilitarySales(next.sales);
            return next;
          }
        } catch (err) {}
      }

      return createDefaultState();
    }

    function updateStoragePill() {
      const pill = document.getElementById('storageStatusPill');
      const dot = document.getElementById('storageDot');
      const txt = document.getElementById('storageStatusText');
      if (!pill || !dot || !txt) return;

      if (state.saveMode === 'local') {
        dot.className = 'storage-dot warn';
        txt.textContent = 'Local Storage Only';
      } else if (storageDiag.cookiesWritable) {
        dot.className = 'storage-dot';
        txt.textContent = `Cookies Saved (${storageDiag.cookieChunks}c · ${storageDiag.cookieBytes}B)`;
      } else {
        dot.className = 'storage-dot err';
        txt.textContent = 'Cookies Restricted (Local Fallback)';
      }
    }

    // =========================================================================
    // 4. MONEY TREE FORMULAS (UNCAPPED MT, 218 BMT CAP)
    // =========================================================================
    function getMilestoneAtTier(initMt, tier) {
      if (tier <= 0) return 0;
      const raw = initMt * Math.pow(2.5, tier - 1);
      return Math.floor(raw);
    }

    function computeItemMetrics(item, salesVal) {
      const sales = Math.max(0, Math.floor(Number(salesVal) || 0));
      let mtLevel = 0;
      while (sales >= getMilestoneAtTier(item.initMt, mtLevel + 1)) {
        mtLevel++;
        if (mtLevel > 100) break;
      }

      const prevMilestone = mtLevel === 0 ? 0 : getMilestoneAtTier(item.initMt, mtLevel);
      const nextMilestone = getMilestoneAtTier(item.initMt, mtLevel + 1);
      const unitsToSell = Math.max(0, nextMilestone - sales);
      const span = Math.max(1, nextMilestone - prevMilestone);

      let progressPct = 0;
      if (state.progressMode === 'cumulative') {
        progressPct = nextMilestone > 0 ? Math.min(100, Math.max(0, (sales / nextMilestone) * 100)) : 0;
      } else {
        progressPct = Math.min(100, Math.max(0, ((sales - prevMilestone) / span) * 100));
      }

      const lmtEligible = mtLevel >= 5 ? 1 : 0;
      const bmtBonus = item.isSingle && mtLevel >= 5 ? 1 : 0;

      return {
        sales,
        mtLevel,
        prevMilestone,
        nextMilestone,
        unitsToSell,
        progressPct,
        lmtEligible,
        bmtBonus
      };
    }

    function computeGlobalSummary() {
      const counts = getAccessibleCounts();
      let sumMtLevels = 0;
      let sumLmtEligibleItems = 0;
      let sumBmtBonus = 0;
      let totalSales = 0;
      const itemMetrics = [];

      for (let i = 0; i < ITEMS.length; i++) {
        const it = ITEMS[i];
        const m = computeItemMetrics(it, state.sales[i]);
        itemMetrics.push(m);
        if (!isItemAccessible(it)) continue;
        sumMtLevels += m.mtLevel;
        sumLmtEligibleItems += m.lmtEligible;
        sumBmtBonus += m.bmtBonus;
        totalSales += m.sales;
      }

      let completedMultiSubcats = 0;
      for (const sg of SUBCAT_META) {
        if (!sg.isSingle && isSubcatAccessible(sg)) {
          let allEligible = true;
          for (let id = sg.startId; id <= sg.endId; id++) {
            if (!itemMetrics[id].lmtEligible) {
              allEligible = false;
              break;
            }
          }
          if (allEligible) completedMultiSubcats++;
        }
      }

      // BMT cap: 218 with Military Gamepass (172 items + 46 multi), 211 without (166 + 45)
      const activeLmtCap = counts.lmtCap;
      const rawLmt = sumLmtEligibleItems + completedMultiSubcats;
      const currentLmt = Math.min(activeLmtCap, rawLmt);

      // Normal MT is UNCAPPED: sum(MT) + sum(EMT) - sum(BMT-eligible items)
      const currentMt = Math.max(0, sumMtLevels + sumBmtBonus - sumLmtEligibleItems);

      const boostPct = (currentMt * 0.02 + currentLmt * 0.20) * 100;
      const multiplier = 1 + (currentMt * 0.02 + currentLmt * 0.20);

      return {
        itemMetrics,
        counts,
        activeLmtCap,
        currentMt,
        currentLmt,
        rawLmt,
        sumLmtEligibleItems,
        completedMultiSubcats,
        sumBmtBonus,
        totalSales,
        boostPct,
        multiplier
      };
    }

    function computeIncomeStats(summary) {
      const workerCostMin = Math.max(0, Number(state.income.workerCostPerMin) || 0);
      const workerCostHr = workerCostMin * 60;
      const baseHr = Math.max(0, Number(state.income.baseIncomeHr) || 0);
      const grossBaseHr = baseHr + workerCostHr;

      const mtMult = summary.multiplier;
      const adInfo = getAdCampaignInfo(state.income.adCampaign);
      const adCostHr = adInfo.costPerHr;
      const adModel = normalizeAdModel(state.income.adModel);
      const sellable = getIncomeSellable(state.income.subcat);
      const demandRush = Boolean(state.income.demandRush);

      const adBoost = getAdBoostDetails(adInfo, mtMult, sellable, adModel, demandRush);
      const effectiveMtMult = adBoost.effectiveMtMult;

      const grossWithMt = grossBaseHr * effectiveMtMult;
      const hourlyBeforeAds = grossWithMt - workerCostHr;

      const combinedMult = effectiveMtMult * adBoost.adMult * adBoost.rushMult;
      const grossWithMtAndAds = grossBaseHr * effectiveMtMult * adBoost.adMult;
      const adBoostHr = grossWithMtAndAds - grossWithMt;
      const grossFinal = grossBaseHr * combinedMult;
      const hourlyWithMt = grossFinal - workerCostHr - adCostHr;
      const netAdImpactHr = adBoostHr - adCostHr;

      return {
        baseHr,
        workerCostHr,
        grossBaseHr,
        mtMult,
        effectiveMtMult,
        grossWithMt,
        hourlyBeforeAds,
        adInfo,
        adCostHr,
        adModel,
        sellable,
        demandRush,
        adBoost,
        combinedMult,
        adBoostHr,
        netAdImpactHr,
        hourlyWithMt,
        daily: hourlyWithMt * 24,
        weekly: hourlyWithMt * 168,
        monthly: hourlyWithMt * 720,
        yearly: hourlyWithMt * 8760
      };
    }

    function formatDurationHours(hours) {
      if (!Number.isFinite(hours) || hours <= 0) return '0.00 hrs';
      if (hours < 48) return `${hours.toFixed(2)} hrs`;
      const days = hours / 24;
      if (days < 60) return `${days.toFixed(2)} days`;
      return `${(days / 30).toFixed(2)} mos`;
    }

    function fmtNum(n) {
      return Math.round(Number(n) || 0).toLocaleString('en-US');
    }

    function fmtMoney(n) {
      const r = Math.round(Number(n) || 0);
      return r < 0 ? '-$' + Math.abs(r).toLocaleString('en-US') : '$' + r.toLocaleString('en-US');
    }

    // =========================================================================
    // 5. RANKED EASIEST MT LIST & POPUP LOGIC
    // =========================================================================
    function getMtBadgeClass(mtLevel) {
      if (mtLevel >= 5) return 'b-lmt';
      if (mtLevel > 0) return 'b-mt';
      return 'b-zero';
    }

    function formatEntryMtCell(entry) {
      const badge = `<span class="badge ${getMtBadgeClass(entry.minMt)}">${entry.minMt} MT</span>`;
      if (entry.itemCount > 1 && entry.minMt !== entry.maxMt) {
        return `${badge} <span class="small muted">avg ${entry.avgMt.toFixed(1)}</span>`;
      }
      return badge;
    }

    function getRankedSubcatEntries(sortMode = 'mtRankAsc', tierFilter = 'ALL', query = '', lmtOnly = false) {
      const q = (query || '').trim().toLowerCase();
      const list = SUBCAT_META.filter(isSubcatAccessible).map(sg => {
        let sumMt = 0;
        let minMt = Infinity;
        let maxMt = -Infinity;
        let nextItemId = sg.startId;
        let nextItemUnitsLeft = Infinity;

        let lmtDoneCount = 0;
        let lmtNextItemId = -1;
        let lmtNextUnitsLeft = Infinity;
        let lmtNextMt = 0;
        let lmtTotalUnitsLeft = 0;

        for (let id = sg.startId; id <= sg.endId; id++) {
          const it = ITEMS[id];
          const m = computeItemMetrics(it, state.sales[id]);
          sumMt += m.mtLevel;
          if (m.mtLevel > maxMt) maxMt = m.mtLevel;
          if (
            m.mtLevel < minMt ||
            (m.mtLevel === minMt && m.unitsToSell < nextItemUnitsLeft)
          ) {
            minMt = m.mtLevel;
            nextItemId = id;
            nextItemUnitsLeft = m.unitsToSell;
          }

          if (m.mtLevel >= 5) {
            lmtDoneCount++;
          } else {
            const tier5Req = getMilestoneAtTier(it.initMt, 5);
            const gapToLmt = Math.max(0, tier5Req - m.sales);
            lmtTotalUnitsLeft += gapToLmt;
            if (gapToLmt < lmtNextUnitsLeft) {
              lmtNextUnitsLeft = gapToLmt;
              lmtNextItemId = id;
              lmtNextMt = m.mtLevel;
            }
          }
        }

        const avgMt = sg.itemCount > 0 ? (sumMt / sg.itemCount) : 0;
        const sellInfo = SELLABLE_MAP.get(sg.subcat) || { sell: 0, demand: '—', unitSize: 0 };
        const bonus = getSubcatBonusStatus(sg);
        const lmtRemainingItems = sg.itemCount - lmtDoneCount;

        return {
          ...sg,
          bonus,
          sumMt,
          minMt: Number.isFinite(minMt) ? minMt : 0,
          maxMt: Number.isFinite(maxMt) ? maxMt : 0,
          avgMt,
          nextItemId,
          nextItemName: ITEMS[nextItemId].name,
          minUnitsLeft: Number.isFinite(nextItemUnitsLeft) ? nextItemUnitsLeft : 0,
          closestItemName: ITEMS[nextItemId].name,
          lmtDoneCount,
          lmtRemainingItems,
          lmtComplete: lmtRemainingItems <= 0,
          lmtNextItemId,
          lmtNextItemName: lmtNextItemId >= 0 ? ITEMS[lmtNextItemId].name : '',
          lmtNextMt,
          lmtNextUnitsLeft: Number.isFinite(lmtNextUnitsLeft) ? lmtNextUnitsLeft : 0,
          lmtTotalUnitsLeft,
          sellPrice: sellInfo.sell,
          demand: sellInfo.demand,
          unitSize: sellInfo.unitSize
        };
      });

      const filtered = list.filter(entry => {
        if (lmtOnly && entry.lmtComplete) return false;
        if (tierFilter === 'STANDARD' && entry.givenRank < 1) return false;
        if (tierFilter === 'SEASONAL' && entry.givenRank !== 0) return false;
        if (tierFilter === 'TOP10' && (entry.givenRank < 1 || entry.givenRank > 10)) return false;
        if (tierFilter === 'TOP25' && (entry.givenRank < 1 || entry.givenRank > 25)) return false;
        if (tierFilter === 'SINGLE' && !entry.isSingle) return false;
        if (tierFilter === 'MULTI' && entry.isSingle) return false;
        if (q) {
          const matchSub = entry.subcat.toLowerCase().includes(q) || entry.group.toLowerCase().includes(q);
          const matchItem = ITEMS.slice(entry.startId, entry.endId + 1).some(it => it.name.toLowerCase().includes(q));
          if (!matchSub && !matchItem) return false;
        }
        return true;
      });

      filtered.sort((a, b) => {
        if (sortMode === 'lmtClosestRank') {
          return (b.lmtNextMt - a.lmtNextMt) || (a.givenRank - b.givenRank) || (a.lmtNextUnitsLeft - b.lmtNextUnitsLeft) || a.subcat.localeCompare(b.subcat);
        }
        if (sortMode === 'mtRankDesc') {
          return (b.minMt - a.minMt) || (a.givenRank - b.givenRank) || a.subcat.localeCompare(b.subcat);
        }
        if (sortMode === 'asc' || sortMode === 'rankAsc') {
          return (a.givenRank - b.givenRank) || a.subcat.localeCompare(b.subcat);
        }
        if (sortMode === 'desc' || sortMode === 'rankDesc') {
          return (b.givenRank - a.givenRank) || a.subcat.localeCompare(b.subcat);
        }
        if (sortMode === 'initAsc') {
          return (a.initMt - b.initMt) || (a.givenRank - b.givenRank);
        }
        if (sortMode === 'initDesc') {
          return (b.initMt - a.initMt) || (a.givenRank - b.givenRank);
        }
        if (sortMode === 'itemsAsc') {
          return (a.itemCount - b.itemCount) || (a.givenRank - b.givenRank);
        }
        if (sortMode === 'bmtMeta') {
          // Multi-item high-demand subcategories (like Condiments: 3 BMT / +60%) prioritized before single-item (+22%)
          const aScore = a.lmtComplete ? -1 : (a.isSingle ? 1 : (a.itemCount + 1) / Math.max(1, a.lmtRemainingItems));
          const bScore = b.lmtComplete ? -1 : (b.isSingle ? 1 : (b.itemCount + 1) / Math.max(1, b.lmtRemainingItems));
          if (a.lmtComplete !== b.lmtComplete) return a.lmtComplete ? 1 : -1;
          if (a.isSingle !== b.isSingle) return a.isSingle ? 1 : -1;
          return (a.lmtRemainingItems - b.lmtRemainingItems) || (a.givenRank - b.givenRank) || (bScore - aScore) || a.subcat.localeCompare(b.subcat);
        }
        if (sortMode === 'sellDesc') {
          return (b.sellPrice - a.sellPrice) || (a.givenRank - b.givenRank);
        }
        // Default: 'mtRankAsc' — firstly lowest MT already owned, then ranking
        return (a.minMt - b.minMt) || (a.givenRank - b.givenRank) || a.subcat.localeCompare(b.subcat);
      });

      return filtered;
    }

    function renderEasiestQuickStrip() {
      const strip = document.getElementById('easiestQuickStrip');
      if (!strip) return;

      const counts = getAccessibleCounts();
      const lmtOnly = Boolean(state.easiestLmtOnly);

      const toggleBtn = document.getElementById('easiestLmtToggleBtn');
      if (toggleBtn) {
        toggleBtn.classList.toggle('on', lmtOnly);
        toggleBtn.setAttribute('aria-pressed', String(lmtOnly));
        toggleBtn.innerHTML = `<img class="mt-icon sm" width="14" height="14" src="${LMT_ICON_SRC}" alt="" />Big Tree: ${lmtOnly ? 'ON' : 'OFF'}`;
      }

      const subtitle = document.getElementById('quickStripSubtitle');
      if (subtitle) {
        subtitle.textContent = lmtOnly ? '(Closest to 5 MT → Rank)' : '(Your MT → Rank)';
      }

      const allEntries = getRankedSubcatEntries(
        lmtOnly ? 'lmtClosestRank' : 'mtRankAsc',
        'STANDARD',
        '',
        lmtOnly
      );

      const quickMeta = document.getElementById('quickStripMeta');
      if (quickMeta) {
        const milSuffix = state.militaryPass ? '' : ' · Military hidden';
        quickMeta.textContent = lmtOnly
          ? `${allEntries.length}/${counts.stdSubcats} standard need BMT${milSuffix}`
          : `Standard (${counts.stdSubcats} subcats${milSuffix})`;
      }

      const topEntries = allEntries.slice(0, 4);

      if (lmtOnly) {
        if (topEntries.length === 0) {
          strip.innerHTML = `<div class="small muted" style="grid-column:1 / -1;padding:8px 2px;">All ${counts.stdSubcats} standard subcategories have unlocked 5 MT (Big Money Trees)! Check <strong>Easiest MT</strong> for any remaining seasonal items.</div>`;
          return;
        }

        strip.innerHTML = topEntries.map(entry => {
          const isTop3 = entry.givenRank >= 1 && entry.givenRank <= 3;
          const rankCls = isTop3 ? 'rank-num top-3' : 'rank-num';
          const isFinalBonus = !entry.isSingle && entry.lmtRemainingItems === 1;
          const subcatBmtTotal = entry.isSingle ? 1 : (entry.itemCount + 1);
          const subcatBoostPct = entry.isSingle ? 22 : (subcatBmtTotal * 20);
          const bonusHint = isFinalBonus
            ? `<span class="badge b-lmt" style="margin-left:4px;font-size:0.62rem;padding:1px 5px;" title="Unlocking this final item also awards +1 Extra Big Money Tree (+40% jump)">+2 BMT</span>`
            : (entry.isSingle
              ? `<span class="badge b-bmt" style="margin-left:4px;font-size:0.62rem;padding:1px 5px;" title="Single-item subcategory: 5 MT gives 1 BMT + 1 EMT (+22%)">1 BMT+EMT</span>`
              : `<span class="badge b-lmt" style="margin-left:4px;font-size:0.62rem;padding:1px 5px;" title="Completing all ${entry.itemCount} items to 5 MT awards ${subcatBmtTotal} BMTs (+${subcatBoostPct}%)">${subcatBmtTotal} BMT (+${subcatBoostPct}%)</span>`);
          const badgeTitle = entry.itemCount > 1
            ? `title="${entry.lmtDoneCount}/${entry.itemCount} items at 5 MT · ${fmtNum(entry.lmtTotalUnitsLeft)} total units left for Extra Big Money Tree"`
            : `title="Target: 5 MT (${fmtNum(entry.lmtNextUnitsLeft)} units left)"`;

          return `
            <div class="quick-card lmt-mode">
              <div class="quick-card-top">
                <span><span class="${rankCls}">#${entry.givenRank}</span> ${entry.subcat}${bonusHint}</span>
                <span class="badge b-lmt" ${badgeTitle}>${entry.lmtNextMt}/5 MT</span>
              </div>
              <div class="quick-card-meta">
                <span>To BMT: <strong>${entry.lmtNextItemName}</strong> (${fmtNum(entry.lmtNextUnitsLeft)} left)</span>
                <button class="mini-btn lmt-btn" onclick="quickAddUnits(${entry.lmtNextItemId}, ${Math.max(1, entry.lmtNextUnitsLeft)})">
                  +To BMT
                </button>
              </div>
            </div>
          `;
        }).join('');
        return;
      }

      strip.innerHTML = topEntries.map(entry => {
        const isTop3 = entry.givenRank >= 1 && entry.givenRank <= 3;
        const rankCls = isTop3 ? 'rank-num top-3' : 'rank-num';
        const multiTitle = (entry.itemCount > 1 && entry.minMt !== entry.maxMt)
          ? `title="Lowest item MT in ${entry.subcat}: ${entry.minMt} MT (total ${entry.sumMt}, avg ${entry.avgMt.toFixed(1)})"`
          : '';
        return `
          <div class="quick-card ${entry.bonus.cls}">
            <div class="quick-card-top">
              <span><span class="${rankCls}">#${entry.givenRank}</span> ${entry.subcat}${entry.bonus.badgeHtml}</span>
              <span class="badge ${getMtBadgeClass(entry.minMt)}" ${multiTitle}>${entry.minMt} MT</span>
            </div>
            <div class="quick-card-meta">
              <span>Next: <strong>${entry.nextItemName}</strong> (${fmtNum(entry.minUnitsLeft)} left)</span>
              <button class="mini-btn primary" onclick="quickAddUnits(${entry.nextItemId}, ${Math.max(1, entry.minUnitsLeft)})">
                +Next MT
              </button>
            </div>
          </div>
        `;
      }).join('');
    }

    function renderEasiestPopup() {
      const sortMode = document.getElementById('popupRankDirection')?.value || state.popupDirection || 'mtRankAsc';
      const tier = document.getElementById('popupTierFilter')?.value || state.popupTierFilter || 'ALL';
      const query = document.getElementById('popupSearchInput')?.value || '';
      const entries = getRankedSubcatEntries(sortMode, tier, query);
      const totalAccessible = getAccessibleCounts().subcats;

      const countEl = document.getElementById('popupCountLabel');
      if (countEl) countEl.textContent = `Showing ${entries.length} of ${totalAccessible} ranked subcategories`;

      const tbody = document.getElementById('easiestPopupTbody');
      if (!tbody) return;

      tbody.innerHTML = entries.map(entry => {
        const isTop3 = entry.givenRank >= 1 && entry.givenRank <= 3;
        const isSeasonal = entry.givenRank === 0;
        const rankCls = isSeasonal ? 'rank-num seasonal' : (isTop3 ? 'rank-num top-3' : 'rank-num');

        return `
          <tr class="item-row ${entry.bonus.cls}">
            <td class="center"><span class="${rankCls}">${entry.rankLabel}</span></td>
            <td>
              <strong>${entry.subcat}</strong>
              <span class="small">(${entry.group})</span>
              ${entry.isSingle ? '<span class="badge b-bmt" style="margin-left:4px;" title="Extra Money Tree">EMT</span>' : '<span class="badge b-lmt" style="margin-left:4px;" title="Extra Big Money Tree (EBMT)">EBMT</span>'}
              ${entry.bonus.badgeHtml}
            </td>
            <td class="num tabular">${fmtNum(entry.initMt)}</td>
            <td class="num tabular">${entry.itemCount}</td>
            <td class="num tabular">${fmtMoney(entry.sellPrice)}</td>
            <td class="num tabular">${formatEntryMtCell(entry)}</td>
            <td class="num tabular">${fmtNum(entry.minUnitsLeft)} <span class="small">(${entry.nextItemName})</span></td>
            <td class="center">
              <button class="mini-btn" onclick="jumpToSubcatInTracker('${entry.subcat.replace(/'/g, "\\'")}')">View</button>
              <button class="mini-btn primary" onclick="quickAddUnits(${entry.nextItemId}, ${Math.max(1, entry.minUnitsLeft)})">+1 MT</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function updateMilitaryPassUi(counts) {
      const owned = Boolean(state.militaryPass);
      const btn = document.getElementById('militaryPassToggleBtn');
      if (btn) {
        btn.className = `pass-toggle ${owned ? 'owned' : 'locked'}`;
        btn.setAttribute('aria-pressed', String(owned));
        btn.textContent = owned ? '🪖 Military Pass: ON' : '🪖 Military Pass: OFF';
      }

      const hdrCap = document.getElementById('headerLmtCapPill');
      if (hdrCap) hdrCap.textContent = `BMT CAP: ${counts.lmtCap}`;

      const hdrSub = document.getElementById('headerSubText');
      if (hdrSub) {
        hdrSub.textContent = `${counts.items} Items · ${counts.subcats} Subcats · ${counts.vehicles} Vehicles · OCR & Cookies`;
      }

      const tabTracker = document.getElementById('tabBtnTracker');
      if (tabTracker) tabTracker.textContent = `📋 Tracker (${counts.items})`;

      const tabVehicles = document.getElementById('tabBtnVehicles');
      if (tabVehicles) tabVehicles.textContent = `🚚 Vehicles (${counts.vehicles})`;

      const kpiCapPill = document.getElementById('kpiLmtCapPill');
      if (kpiCapPill) kpiCapPill.textContent = `MAX ${counts.lmtCap}`;

      const trackerTitle = document.getElementById('trackerPanelTitle');
      if (trackerTitle) trackerTitle.textContent = `Money Tree Item Tracker (${counts.items} Items)`;

      const sellTitle = document.getElementById('sellablesPanelTitle');
      if (sellTitle) sellTitle.textContent = `Sellables Economics (${counts.subcats} Subcategories)`;

      const vehTitle = document.getElementById('vehiclesPanelTitle');
      if (vehTitle) vehTitle.textContent = `Vehicles & Dock Capacity (${counts.vehicles} Vehicles)`;

      const vehAllOpt = document.getElementById('vehFilterAllOpt');
      if (vehAllOpt) vehAllOpt.textContent = `All Vehicles (${counts.vehicles})`;

    }

    function openEasiestPopup() {
      document.getElementById('popupRankDirection').value = state.popupDirection || 'mtRankAsc';
      document.getElementById('popupTierFilter').value = state.popupTierFilter || 'ALL';
      renderEasiestPopup();
      document.getElementById('easiestModal').classList.add('open');
    }

    function closeEasiestPopup() {
      document.getElementById('easiestModal').classList.remove('open');
    }

    window.jumpToSubcatInTracker = function(subcatName) {
      closeEasiestPopup();
      switchTab('tracker');
      const searchEl = document.getElementById('searchInput');
      searchEl.value = subcatName;
      renderTracker();
    };

    // =========================================================================
    // 6. RENDERERS FOR ALL TABS & KPIs
    // =========================================================================
    function renderAll() {
      const summary = computeGlobalSummary();
      const inc = computeIncomeStats(summary);

      const counts = summary.counts;
      const activeCap = summary.activeLmtCap;
      updateMilitaryPassUi(counts);

      // KPI Strip
      document.getElementById('kpiMt').textContent = fmtNum(summary.currentMt);
      document.getElementById('kpiMtSub').textContent = `Uncapped · EMT bonus: +${summary.sumBmtBonus}`;
      const mtFpEl = document.getElementById('kpiMtFootprint');
      if (mtFpEl) {
        mtFpEl.textContent = `Footprint: ${fmtNum(summary.currentMt * 4)} tiles (2×2 ea)`;
      }

      document.getElementById('kpiLmt').textContent = `${summary.currentLmt} / ${activeCap}`;
      document.getElementById('kpiLmtBar').style.width = `${Math.min(100, (summary.currentLmt / Math.max(1, activeCap)) * 100)}%`;
      document.getElementById('kpiLmtSub').textContent = `Items (≥5 MT): ${summary.sumLmtEligibleItems}/${counts.items} · Subcats: ${summary.completedMultiSubcats}/${counts.multiSubcats}`;
      const fpEl = document.getElementById('kpiLmtFootprint');
      if (fpEl) {
        fpEl.textContent = `Footprint: ${fmtNum(summary.currentLmt * 4)} base / ${fmtNum(summary.currentLmt * 16)} upper tiles`;
      }

      const normalMultAdd = summary.currentMt * 0.02;
      const bigMultAdd = summary.currentLmt * 0.20;
      document.getElementById('kpiMult').textContent = `${summary.multiplier.toFixed(2)}x`;
      const multNormalEl = document.getElementById('kpiMultNormal');
      if (multNormalEl) {
        multNormalEl.textContent = `Normal: +${normalMultAdd.toFixed(2)}x`;
      }
      const multBigEl = document.getElementById('kpiMultBig');
      if (multBigEl) {
        multBigEl.textContent = `Big: +${bigMultAdd.toFixed(2)}x`;
      }
      const multCardEl = document.getElementById('kpiMultCard');
      if (multCardEl) {
        multCardEl.title = `Base: 1.00x · Normal MTs (${fmtNum(summary.currentMt)}): +${normalMultAdd.toFixed(2)}x · Big MTs (${fmtNum(summary.currentLmt)}): +${bigMultAdd.toFixed(2)}x`;
      }

      document.getElementById('kpiHourly').textContent = fmtMoney(inc.hourlyWithMt);
      document.getElementById('kpiDaily').textContent = inc.adInfo.id !== 'none'
        ? `Daily: ${fmtMoney(inc.daily)} · Ad net: ${inc.netAdImpactHr >= 0 ? '+' : ''}${fmtMoney(inc.netAdImpactHr)}/hr`
        : `Daily: ${fmtMoney(inc.daily)}`;

      document.getElementById('kpiTotalSales').textContent = fmtNum(summary.totalSales);

      // Closest BMT-eligible accessible item
      let bestLmtIdx = -1;
      let minLmtGap = Infinity;
      ITEMS.forEach((it, idx) => {
        if (!isItemAccessible(it)) return;
        const m = summary.itemMetrics[idx];
        const tier5Req = getMilestoneAtTier(it.initMt, 5);
        const gap = Math.max(0, tier5Req - m.sales);
        if (m.mtLevel < 5 && gap < minLmtGap) {
          minLmtGap = gap;
          bestLmtIdx = idx;
        }
      });
      const kpiNextEl = document.getElementById('kpiUnitsNext');
      if (summary.sumLmtEligibleItems >= counts.items || bestLmtIdx < 0) {
        kpiNextEl.textContent = `All ${counts.items} items ≥5 MT!`;
      } else {
        kpiNextEl.textContent = `Closest ≥5 MT: ${ITEMS[bestLmtIdx].name} (${fmtNum(minLmtGap)})`;
      }

      renderActiveTab(summary, inc);
      if (document.getElementById('easiestModal').classList.contains('open')) {
        renderEasiestPopup();
      }
    }

    function renderTracker() {
      const tbody = document.getElementById('trackerTbody');
      if (!tbody) return;

      const q = (document.getElementById('searchInput').value || '').trim().toLowerCase();
      const groupVal = document.getElementById('groupFilter').value;
      const statusVal = document.getElementById('statusFilter').value;
      const sortVal = document.getElementById('trackerSortSelect').value;

      const filteredIndices = [];
      for (let i = 0; i < ITEMS.length; i++) {
        const it = ITEMS[i];
        if (!isItemAccessible(it)) continue;
        const m = computeItemMetrics(it, state.sales[i]);
        if (groupVal !== 'ALL' && it.group !== groupVal) continue;
        if (statusVal === 'IN_PROGRESS' && m.sales <= 0) continue;
        if (statusVal === 'UNSTARTED' && m.sales > 0) continue;
        const itemGoal = Math.max(1, Number(state.goals[i]) || 1);
        if (statusVal === 'BELOW_GOAL' && m.mtLevel >= itemGoal) continue;
        if (statusVal === 'LMT_READY' && !m.lmtEligible) continue;
        if (statusVal === 'LMT_NEAR' && (m.mtLevel < 3 || m.mtLevel > 4)) continue;

        if (q) {
          const match = it.name.toLowerCase().includes(q)
            || it.subcat.toLowerCase().includes(q)
            || it.group.toLowerCase().includes(q);
          if (!match) continue;
        }
        filteredIndices.push(i);
      }

      if (sortVal === 'mtRankAsc') {
        filteredIndices.sort((a, b) => {
          const ma = computeItemMetrics(ITEMS[a], state.sales[a]);
          const mb = computeItemMetrics(ITEMS[b], state.sales[b]);
          return (ma.mtLevel - mb.mtLevel) || (ITEMS[a].givenRank - ITEMS[b].givenRank) || (ma.unitsToSell - mb.unitsToSell) || (a - b);
        });
      } else if (sortVal === 'rank') {
        filteredIndices.sort((a, b) => ITEMS[a].givenRank - ITEMS[b].givenRank || a - b);
      } else if (sortVal === 'unitsAsc') {
        filteredIndices.sort((a, b) => computeItemMetrics(ITEMS[a], state.sales[a]).unitsToSell - computeItemMetrics(ITEMS[b], state.sales[b]).unitsToSell || a - b);
      } else if (sortVal === 'mtDesc') {
        filteredIndices.sort((a, b) => computeItemMetrics(ITEMS[b], state.sales[b]).mtLevel - computeItemMetrics(ITEMS[a], state.sales[a]).mtLevel || a - b);
      } else if (sortVal === 'salesDesc') {
        filteredIndices.sort((a, b) => state.sales[b] - state.sales[a] || a - b);
      }

      const grouped = new Map();
      filteredIndices.forEach(idx => {
        const g = ITEMS[idx].group;
        if (!grouped.has(g)) grouped.set(g, []);
        grouped.get(g).push(idx);
      });

      let html = '';
      for (const [grpName, idxs] of grouped.entries()) {
        const isCollapsed = Boolean(state.collapsedGroups[grpName]);
        const grpMtSum = idxs.reduce((acc, idx) => acc + computeItemMetrics(ITEMS[idx], state.sales[idx]).mtLevel, 0);
        const grpSubcats = SUBCAT_META.filter(sg => sg.group === grpName && isSubcatAccessible(sg));
        let grpBonusCls = '';
        let grpBonusBadges = '';
        const metSubcats = grpSubcats
          .map(sg => ({ sg, bonus: getSubcatBonusStatus(sg) }))
          .filter(x => x.bonus.met);
        if (metSubcats.length > 0) {
          if (grpSubcats.length === 1) {
            grpBonusCls = metSubcats[0].bonus.cls;
            grpBonusBadges = metSubcats[0].bonus.badgeHtml;
          } else {
            grpBonusCls = metSubcats.some(x => x.bonus.type === 'lmt') ? 'subcat-lmt-met' : 'subcat-bmt-met';
            grpBonusBadges = metSubcats
              .map(x => `<span class="badge ${x.bonus.type === 'bmt' ? 'badge-bmt-met' : 'badge-lmt-met'}" style="margin-left:6px;" title="${x.bonus.type === 'bmt' ? 'Extra Money Tree' : 'Extra Big Money Tree (EBMT)'}">★ ${x.sg.subcat} ${x.bonus.type === 'bmt' ? 'EMT' : '+1 EBMT'}</span>`)
              .join('');
          }
        }
        const safeGrp = grpName.replace(/'/g, "\\'");
        html += `
          <tr class="group-header ${grpBonusCls}" onclick="toggleGroupCollapse('${safeGrp}')">
            <td colspan="11">
              <div class="grp-head-flex">
                <div>
                  ${isCollapsed ? '▶' : '▼'} <strong>${grpName}</strong>
                  <span class="small tabular" style="margin-left:10px;">(${idxs.length} items · ${grpMtSum} MT)</span>
                  ${grpBonusBadges}
                </div>
                <div class="grp-bulk-actions" onclick="event.stopPropagation()">
                  <button type="button" class="mini-btn primary" onclick="bulkGroupAction('${safeGrp}', 'next')" title="Bump every visible item in ${grpName} to its next MT level">+1 MT All</button>
                  <button type="button" class="mini-btn lmt-btn" onclick="bulkGroupAction('${safeGrp}', 'bmt')" title="Set every visible item in ${grpName} below 5 MT to 5 MT (BMT)">Hit 5 MT</button>
                </div>
              </div>
            </td>
          </tr>
        `;
        if (isCollapsed) continue;

        idxs.forEach(idx => {
          const it = ITEMS[idx];
          const m = computeItemMetrics(it, state.sales[idx]);
          const goal = Math.max(1, Number(state.goals[idx]) || 1);
          const statusBadge = m.lmtEligible
            ? `<span class="badge b-lmt"><img class="mt-icon sm" width="14" height="14" src="${LMT_ICON_SRC}" alt="" />BMT Ready</span>`
            : (m.mtLevel > 0 ? `<span class="badge b-mt"><img class="mt-icon sm" width="14" height="14" src="${MT_ICON_SRC}" alt="" />MT ${m.mtLevel}</span>` : `<span class="badge b-zero">0 MT</span>`);

          html += `
            <tr class="item-row">
              <td><strong>${it.name}</strong> ${statusBadge}</td>
              <td>
                <span class="small">${it.subcat}</span>
                <span class="rank-num" style="margin-left:4px;font-size:0.68rem;height:18px;min-width:22px;">${it.rankLabel}</span>
              </td>
              <td class="num">
                <input type="number" inputmode="numeric" min="0" class="sales-input" value="${m.sales}"
                  onchange="onItemSalesChange(${idx}, this.value)" aria-label="Sales for ${it.name}" />
              </td>
              <td class="num tabular">${fmtNum(m.nextMilestone)}</td>
              <td class="num tabular">${fmtNum(m.unitsToSell)}</td>
              <td class="prog-cell">
                <div class="small tabular" style="display:flex;justify-content:space-between;">
                  <span>${m.progressPct.toFixed(1)}%</span>
                </div>
                <div class="prog-bar"><div style="width:${m.progressPct.toFixed(1)}%"></div></div>
              </td>
              <td class="center tabular"><strong>${m.mtLevel}</strong></td>
              <td class="center tabular">${m.lmtEligible ? `<span class="badge b-lmt"><img class="mt-icon sm" width="14" height="14" src="${LMT_ICON_SRC}" alt="" />1</span>` : '<span class="muted">0</span>'}</td>
              <td class="center tabular">${m.bmtBonus ? '<span class="badge b-bmt">+1</span>' : '<span class="muted">-</span>'}</td>
              <td class="center">
                <input type="number" inputmode="numeric" min="1" class="goal-input" value="${goal}"
                  onchange="onItemGoalChange(${idx}, this.value)" aria-label="MT Goal for ${it.name}" />
              </td>
              <td class="center">
                <button class="mini-btn" onclick="quickAddUnits(${idx}, 100)">+100</button>
                <button class="mini-btn primary" onclick="quickAddUnits(${idx}, ${Math.max(1, m.unitsToSell)})">+Next</button>${
                  goal > m.mtLevel + 1
                    ? ` <button class="mini-btn emerald" title="Add units to reach your custom ${goal} MT goal" onclick="quickAddUnits(${idx}, ${Math.max(1, getMilestoneAtTier(it.initMt, goal) - m.sales)})">+${goal} MT</button>`
                    : ''
                }
              </td>
            </tr>
          `;
        });
      }

      tbody.innerHTML = html || `<tr><td colspan="11" class="center muted" style="padding:20px;">No matching items.</td></tr>`;

      // Update Custom MT Goal summary bar
      const goalBar = document.getElementById('customGoalBar');
      if (goalBar) {
        let customGoalCount = 0;
        let customGoalMet = 0;
        let customGoalUnits = 0;
        ITEMS.forEach((it, i) => {
          if (!isItemAccessible(it)) return;
          const g = Math.max(1, Number(state.goals[i]) || 1);
          if (g <= 1) return;
          customGoalCount++;
          const m = computeItemMetrics(it, state.sales[i]);
          if (m.mtLevel >= g) customGoalMet++;
          else customGoalUnits += Math.max(0, getMilestoneAtTier(it.initMt, g) - m.sales);
        });
        goalBar.classList.toggle('hidden', customGoalCount === 0);
        if (customGoalCount > 0) {
          goalBar.innerHTML = `
            <span>🎯 <strong>Custom MT Goals (>1 MT):</strong> ${customGoalMet} / ${customGoalCount} complete · <strong class="tabular">${fmtNum(customGoalUnits)}</strong> units remaining</span>
            <button type="button" class="mini-btn primary" onclick="document.getElementById('statusFilter').value='BELOW_GOAL';renderTracker();">Filter Below Goal</button>
          `;
        }
      }
      updateUndoButton();
    }

    const DEMAND_WEIGHT = { Best: 6, Amazing: 5, Great: 4, Good: 3, Okay: 2, Terrible: 1 };
    const sellablesSort = { key: null, dir: 'desc' };

    function renderSellables() {
      const tbody = document.getElementById('sellablesTbody');
      if (!tbody) return;
      const q = (document.getElementById('sellablesSearch').value || '').trim().toLowerCase();
      const fixFilter = (document.getElementById('sellablesFixtureFilter')?.value || 'ALL').toLowerCase();
      const quirk = state.paperQuirk;
      const curMtMult = computeGlobalSummary().multiplier;

      // Update sort arrows on Sellables table headers
      document.querySelectorAll('#sellablesThead th[data-sell-sort]').forEach(th => {
        const k = th.getAttribute('data-sell-sort');
        if (!th.dataset.baseLabel) th.dataset.baseLabel = th.textContent.trim();
        th.textContent = sellablesSort.key === k
          ? `${th.dataset.baseLabel} ${sellablesSort.dir === 'asc' ? '▲' : '▼'}`
          : th.dataset.baseLabel;
      });

      const enriched = SELLABLES_DATA.filter(s => {
        if (!isSubcatAccessible(s)) return false;
        const fix = SUBCAT_FIXTURES[s.subcat] || 'Standard Shelf';
        if (fixFilter !== 'all' && !fix.toLowerCase().includes(fixFilter)) return false;
        if (!q) return true;
        return s.subcat.toLowerCase().includes(q)
          || s.group.toLowerCase().includes(q)
          || s.demand.toLowerCase().includes(q)
          || fix.toLowerCase().includes(q);
      }).map((s, idx) => {
        const buy25 = s.buy * 1.25;
        const baseProfit = s.sell - s.buy;
        let profit25 = s.sell - buy25;
        let pct25 = buy25 > 0 ? ((buy25 + profit25) / buy25) * 100 : 0;
        if (quirk && s.subcat === 'Paper Goods') {
          profit25 = baseProfit / 1.25;
          pct25 = 169.33;
        }
        const basePct = s.buy > 0 ? ((s.buy + baseProfit) / s.buy) * 100 : 0;
        const twoPct = baseProfit * 0.02;
        const fix = SUBCAT_FIXTURES[s.subcat] || 'Standard Shelf';
        const rankNum = getGivenRank(s.subcat);
        return { s, idx, buy25, baseProfit, profit25, pct25, basePct, twoPct, fix, rankNum };
      });

      if (sellablesSort.key) {
        const k = sellablesSort.key;
        const mult = sellablesSort.dir === 'asc' ? 1 : -1;
        enriched.sort((a, b) => {
          let cmp = 0;
          if (k === 'subcat') cmp = a.s.subcat.localeCompare(b.s.subcat);
          else if (k === 'rank') cmp = a.rankNum - b.rankNum;
          else if (k === 'fixture') cmp = a.fix.localeCompare(b.fix);
          else if (k === 'buy') cmp = a.s.buy - b.s.buy;
          else if (k === 'buy25') cmp = a.buy25 - b.buy25;
          else if (k === 'sell') cmp = a.s.sell - b.s.sell;
          else if (k === 'profit') cmp = a.baseProfit - b.baseProfit;
          else if (k === 'profit25') cmp = a.profit25 - b.profit25;
          else if (k === 'profitPct') cmp = a.basePct - b.basePct;
          else if (k === 'profit25Pct') cmp = a.pct25 - b.pct25;
          else if (k === 'unitSize') cmp = a.s.unitSize - b.s.unitSize;
          else if (k === 'demand') cmp = (DEMAND_WEIGHT[a.s.demand] || 0) - (DEMAND_WEIGHT[b.s.demand] || 0);
          else if (k === 'initMt') cmp = a.s.initMt - b.s.initMt;
          else if (k === 'twoPct') cmp = a.twoPct - b.twoPct;
          return (cmp * mult) || (a.idx - b.idx);
        });
      }

      tbody.innerHTML = enriched.map(({ s, buy25, baseProfit, profit25, pct25, basePct, twoPct, fix }) => {
        const rnk = getRankBadgeLabel(s.subcat);
        const sgMeta = SUBCAT_META.find(sg => sg.subcat === s.subcat);
        const bonus = getSubcatBonusStatus(sgMeta);

        // Instant Delivery (+25%) negative-margin trap indicator & exact break-even MT multiplier
        let idTrapHtml = '';
        if (profit25 < 0 && baseProfit > 0) {
          const beMult = (0.25 * s.buy) / baseProfit;
          const cleared = curMtMult >= beMult;
          idTrapHtml = cleared
            ? `<div class="small" style="color:var(--accent-mint);font-size:0.67rem;" title="Your ${curMtMult.toFixed(2)}x MT clears the ${beMult.toFixed(2)}x Instant Delivery break-even">✔ Clears @ ${beMult.toFixed(2)}x</div>`
            : `<div class="small" style="color:var(--danger);font-size:0.67rem;" title="Loses money on Instant Delivery until ${beMult.toFixed(2)}x MT multiplier">⚠ +25% Loss &lt;${beMult.toFixed(2)}x</div>`;
        }

        // Confirmed in-game SU quirk tooltip for Small & Large Electronics
        const suQuirkTip = s.subcat === 'Small Electronics'
          ? '<span class="info-dot" title="Verified in-game quirk: Small Electronics consume 600 SU per unit (larger than Large Electronics at 400 SU).">i</span>'
          : (s.subcat === 'Large Electronics'
            ? '<span class="info-dot" title="Verified in-game quirk: Large Electronics take 400 SU (smaller than Small Electronics at 600 SU).">i</span>'
            : '');

        return `
          <tr class="item-row ${bonus.cls}">
            <td><strong>${s.subcat}</strong> <span class="small">(${s.group})</span>${bonus.badgeHtml}</td>
            <td class="center"><span class="rank-num">${rnk}</span></td>
            <td><span class="small">${fix}</span></td>
            <td class="num tabular">${fmtMoney(s.buy)}</td>
            <td class="num tabular">${fmtMoney(Math.round(buy25))}</td>
            <td class="num tabular">${fmtMoney(s.sell)}</td>
            <td class="num tabular" style="color:${baseProfit >= 0 ? 'var(--accent-2)' : 'var(--danger)'}">${fmtMoney(baseProfit)}</td>
            <td class="num tabular" style="color:${profit25 >= 0 ? 'var(--accent-2)' : 'var(--danger)'}">${fmtMoney(Math.round(profit25))}${idTrapHtml}</td>
            <td class="num tabular">${basePct.toFixed(2)}%</td>
            <td class="num tabular">${pct25.toFixed(2)}%</td>
            <td class="num tabular">${fmtNum(s.unitSize)}${suQuirkTip}</td>
            <td><span class="badge b-mt" title="Community-estimated demand tier">${s.demand}</span></td>
            <td class="num tabular">${fmtNum(s.initMt)}</td>
            <td class="num tabular">${twoPct < 10 ? '$' + twoPct.toFixed(2) : fmtMoney(twoPct)}</td>
          </tr>
        `;
      }).join('');

      updateFitCalculator();
    }

    function updateFitCalculator() {
      const subcatName = document.getElementById('fitSubcatSelect').value;
      const qty = Math.max(1, Math.floor(Number(document.getElementById('fitQtyInput').value) || 1));
      const fleet = Math.max(1, Math.min(20, Math.floor(Number(document.getElementById('fitFleetInput')?.value) || 1)));
      const vIdx = Number(document.getElementById('fitVehicleSelect').value) || 0;
      const sCand = SELLABLE_MAP.get(subcatName);
      const s = (sCand && isSubcatAccessible(sCand)) ? sCand : (SELLABLES_DATA.find(isSubcatAccessible) || SELLABLES_DATA[0]);
      const vCand = VEHICLES_DATA[vIdx];
      const v = (vCand && isVehicleAccessible(vCand)) ? vCand : (VEHICLES_DATA.find(isVehicleAccessible) || VEHICLES_DATA[0]);

      const neededUnits = qty * s.unitSize;
      const racksNeeded = Math.ceil(neededUnits / 500);
      const rackCost = racksNeeded * 500;
      const orderCost = qty * s.buy;
      const resEl = document.getElementById('fitResultText');

      const storagePart = `Storage: <strong>${fmtNum(racksNeeded)}</strong> rack${racksNeeded === 1 ? '' : 's'} (${fmtMoney(rackCost)}) · Order: <strong>${fmtMoney(orderCost)}</strong>`;

      if (!v.cargo) {
        resEl.innerHTML = `Needed: <strong>${fmtNum(neededUnits)} SU</strong> · ${storagePart} · <span style="color:var(--warning)">${v.name} has no cargo capacity (N/A)</span>`;
        return;
      }
      const totalCargo = v.cargo * fleet;
      const loads = Math.ceil(neededUnits / totalCargo);
      const fits = neededUnits <= totalCargo;
      const dockSec = parseDockTimeSeconds(v.dockTime);
      const estMins = (dockSec && v.capMin) ? (neededUnits / (v.capMin * fleet)) : null;
      const timeStr = estMins != null ? ` · ~${estMins < 1 ? Math.round(estMins * 60) + 's' : estMins.toFixed(1) + ' min'} dock time` : '';

      resEl.innerHTML = `Needed: <strong>${fmtNum(neededUnits)} SU</strong> vs. <strong>${fmtNum(totalCargo)} SU</strong> (${fleet}×) · `
        + (fits
          ? `<span style="color:var(--accent-2)">✔ Fits in 1 wave</span>`
          : `<span style="color:var(--warning)">⚠ ${loads} waves</span>`)
        + `${timeStr} · ${storagePart}`;
    }

    function renderRanking() {
      const tbody = document.getElementById('rankingTbody');
      if (!tbody) return;
      const sortEl = document.getElementById('rankingSortSelect');
      const sortMode = sortEl ? sortEl.value : (state.rankingSort || 'mtRankAsc');
      const entries = getRankedSubcatEntries(sortMode, 'ALL', '');

      tbody.innerHTML = entries.map(e => {
        const tierLabel = e.givenRank === 0
          ? `<span class="badge b-mid">Seasonal Priority</span>`
          : (e.givenRank <= 10 ? `<span class="badge b-bmt">Top 10 Easiest</span>` : `<span class="badge b-mt">Ranked #${e.givenRank}</span>`);
        return `
          <tr class="item-row ${e.bonus.cls}">
            <td class="center"><span class="rank-num ${e.givenRank === 0 ? 'seasonal' : (e.givenRank <= 3 ? 'top-3' : '')}">${e.rankLabel}</span></td>
            <td>${tierLabel}</td>
            <td><strong>${e.subcat}</strong> <span class="small">(${e.group})</span>${e.bonus.badgeHtml}</td>
            <td class="num tabular">${fmtNum(e.initMt)}</td>
            <td class="num tabular">${e.itemCount}</td>
            <td class="num tabular">${fmtMoney(e.sellPrice)}</td>
            <td class="num tabular">${formatEntryMtCell(e)}</td>
            <td class="num tabular">${fmtNum(e.minUnitsLeft)} <span class="small">(${e.nextItemName})</span></td>
            <td class="center">
              <button class="mini-btn primary" onclick="quickAddUnits(${e.nextItemId}, ${Math.max(1, e.minUnitsLeft)})">+1 MT (${e.nextItemName})</button>
            </td>
          </tr>
        `;
      }).join('');
    }

    function renderAdCampaignTable(inc) {
      const tbody = document.getElementById('adCampaignCostTbody');
      if (!tbody) return;
      const activeId = inc.adInfo.id;

      const noteEl = document.getElementById('adCampaignTableNote');
      if (noteEl) {
        noteEl.textContent = inc.sellable
          ? `Includes visitor + price boost & cost · ${inc.sellable.subcat}`
          : 'Generic approx. — select a subcategory for exact boost';
      }

      tbody.innerHTML = AD_CAMPAIGNS.filter(c => c.id !== 'none').map(c => {
        const info = getAdCampaignInfo(c.id);
        const boost = getAdBoostDetails(info, inc.mtMult, inc.sellable, inc.adModel);
        const extraHr = inc.grossWithMt * boost.adBoostRate;
        const netHr = extraHr - info.costPerHr;
        const isActive = c.id === activeId;
        const netPrefix = netHr > 0 ? '+' : '';
        const netColor = netHr > 0 ? 'var(--accent-mint)' : (netHr < 0 ? 'var(--danger)' : 'inherit');

        return `
          <tr class="${isActive ? 'ad-row-active' : ''}" onclick="selectAdCampaign('${c.id}')" title="Click to ${isActive ? 'turn off' : 'apply'} ${c.name}">
            <td><strong>${c.name.replace(' Ad Campaign', '')}</strong>${isActive ? ' <span class="badge b-done" style="padding:1px 5px;font-size:0.64rem;">ACTIVE</span>' : ''}</td>
            <td class="num tabular">${fmtMoney(c.cost)}</td>
            <td class="center">${c.durationLabel}</td>
            <td class="num tabular">${fmtMoney(info.costPerHr)}</td>
            <td class="num tabular">+${(boost.adBoostRate * 100).toFixed(1)}%</td>
            <td class="num tabular" style="color:${netColor};"><strong>${netPrefix}${fmtMoney(netHr)}</strong></td>
          </tr>
        `;
      }).join('');
    }

    window.selectAdCampaign = function(id) {
      const norm = normalizeAdCampaignId(id);
      state.income.adCampaign = (state.income.adCampaign === norm && norm !== 'none') ? 'none' : norm;
      saveState();
      renderAll();
    };

    const nwUnitScale = { curr: 1, goal: 1e9 };

    function formatScaledValue(rawVal, scale) {
      const scaled = (Number(rawVal) || 0) / scale;
      if (scaled === 0) return '0';
      return Number(scaled.toPrecision(12)).toString();
    }

    function syncNetWorthInputDisplay(which) {
      const inputId = which === 'goal' ? 'goalNetWorthInput' : 'currNetWorthInput';
      const rawVal = which === 'goal'
        ? Math.max(0, Number(state.income.goalNetWorth) || 0)
        : Math.max(0, Number(state.income.currNetWorth) || 0);
      const scale = nwUnitScale[which] || 1;
      const inputEl = document.getElementById(inputId);
      if (inputEl) inputEl.value = formatScaledValue(rawVal, scale);
      document.querySelectorAll(`.unit-btn-group[data-nw-group="${which}"] .unit-btn`).forEach(b => {
        b.classList.toggle('active', Number(b.dataset.unit) === scale);
      });
    }

    function renderWorkerTriggerButton() {
      const valEl = document.getElementById('workerCostTriggerVal');
      const hintEl = document.getElementById('workerCostTriggerHint');
      if (!valEl || !hintEl) return;

      const wkSum = computeWorkersSummary(state.income.workers);
      const costMin = Math.max(0, Number(state.income.workerCostPerMin) || 0);
      valEl.textContent = `${fmtMoney(costMin)} / min`;

      if (wkSum.totalWorkers > 0) {
        const parts = [];
        if (wkSum.totalAwake > 0) parts.push(`${wkSum.totalAwake} awake`);
        if (wkSum.totalSleeping > 0) parts.push(`${wkSum.totalSleeping} sleeping`);
        hintEl.textContent = `${parts.join(', ')} · ✏️`;
      } else if (costMin > 0) {
        hintEl.textContent = 'Legacy cost · Select 👷';
      } else {
        hintEl.textContent = 'Select Workers 👷';
      }
    }

    function renderWorkerModal() {
      const tbody = document.getElementById('workerModalTbody');
      const summaryEl = document.getElementById('workerModalSummary');
      const legacyNote = document.getElementById('workerLegacyNote');
      if (!tbody || !summaryEl) return;

      const wkSum = computeWorkersSummary(state.income.workers);
      const savedCost = Math.max(0, Number(state.income.workerCostPerMin) || 0);

      if (legacyNote) {
        const showLegacy = wkSum.totalWorkers === 0 && savedCost > 0;
        legacyNote.classList.toggle('hidden', !showLegacy);
        if (showLegacy) {
          legacyNote.innerHTML = `Currently using a saved legacy worker cost of <strong>${fmtMoney(savedCost)}/min</strong>. Adjust any worker count below (or click <strong>Reset All</strong>) to switch to exact worker-based billing.`;
        }
      }

      tbody.innerHTML = WORKER_TYPES.map(w => {
        const entry = wkSum.workers[w.id];
        const halfRate = w.rate / 2;
        const rowCost = entry.awake * w.rate + entry.sleeping * halfRate;
        return `
          <tr class="item-row">
            <td>
              <strong>${w.icon} ${w.name}</strong>
            </td>
            <td class="num tabular">
              <div><strong>${fmtMoney(w.rate)}</strong>/min</div>
              <div class="small muted">${fmtMoney(halfRate)}/min sleeping</div>
            </td>
            <td class="center">
              <div class="worker-stepper">
                <button type="button" class="mini-btn" onclick="stepWorkerCount('${w.id}', 'awake', -1)" aria-label="Decrease awake ${w.name}">−</button>
                <input type="number" inputmode="numeric" min="0" class="worker-count-input" value="${entry.awake}"
                  onchange="setWorkerCount('${w.id}', 'awake', this.value)" aria-label="Awake ${w.name} count" />
                <button type="button" class="mini-btn emerald" onclick="stepWorkerCount('${w.id}', 'awake', 1)" aria-label="Increase awake ${w.name}">+</button>
              </div>
            </td>
            <td class="center">
              <div class="worker-stepper">
                <button type="button" class="mini-btn" onclick="stepWorkerCount('${w.id}', 'sleeping', -1)" aria-label="Decrease sleeping ${w.name}">−</button>
                <input type="number" inputmode="numeric" min="0" class="worker-count-input" value="${entry.sleeping}"
                  onchange="setWorkerCount('${w.id}', 'sleeping', this.value)" aria-label="Sleeping ${w.name} count" />
                <button type="button" class="mini-btn primary" onclick="stepWorkerCount('${w.id}', 'sleeping', 1)" aria-label="Increase sleeping ${w.name}">+</button>
              </div>
            </td>
            <td class="num tabular"><strong style="color:${rowCost > 0 ? 'var(--accent-mint)' : 'var(--text-muted)'};">${fmtMoney(rowCost)}/min</strong></td>
          </tr>
        `;
      }).join('');

      summaryEl.innerHTML = `
        <div class="store-stat-tile">
          <div class="lbl">Human Workers</div>
          <div class="val">${fmtNum(wkSum.totalWorkers)} <span class="small muted">(${wkSum.totalAwake} awake · ${wkSum.totalSleeping} sleeping)</span></div>
        </div>
        <div class="store-stat-tile">
          <div class="lbl">Total Cost / Min</div>
          <div class="val">${fmtMoney(wkSum.totalPerMin)}</div>
        </div>
        <div class="store-stat-tile">
          <div class="lbl">Total Cost / HR</div>
          <div class="val">${fmtMoney(wkSum.totalPerHr)}</div>
        </div>
      `;

      // Robot Worker Replacement ROI Calculator (all 7 human roles replaceable; 1,000x hire fee, $0/min wages, Level 5 speed)
      const roiBox = document.getElementById('workerRobotRoiBox');
      if (roiBox) {
        let robotCount = 0;
        let robotBuyout = 0;
        let robotSavedHr = 0;
        WORKER_TYPES.forEach(w => {
          const entry = wkSum.workers[w.id];
          const total = entry.awake + entry.sleeping;
          const unitCost = ROBOT_COSTS[w.id] || (w.rate * 10000);
          robotCount += total;
          robotBuyout += total * unitCost;
          robotSavedHr += (entry.awake * w.rate + entry.sleeping * (w.rate / 2)) * 60;
        });

        if (robotCount === 0) {
          roiBox.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px;">
              <strong class="small" style="color:var(--text-primary);">🤖 Robot Worker Replacement ROI <span class="tab-new-badge">NEW</span></strong>
              <span class="small muted">Always 1,000× human hire fee ($200k / $300k / $400k)</span>
            </div>
            <div class="small muted">All 7 human worker roles can be replaced by Level-5-speed Robot Workers (1,000× hire cost, $0/min wages). Add workers above to calculate total buyout cost and break-even hours (~166.7h for awake workers).</div>
          `;
        } else {
          const paybackHrs = robotSavedHr > 0 ? (robotBuyout / robotSavedHr) : 0;
          roiBox.innerHTML = `
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <strong class="small" style="color:var(--text-primary);">🤖 Robot Worker Replacement ROI <span class="tab-new-badge">NEW</span></strong>
              <span class="small muted">All ${robotCount} human worker${robotCount === 1 ? '' : 's'} replaceable · $0/min wages</span>
            </div>
            <div class="worker-summary-grid" style="margin-top:0;">
              <div class="store-stat-tile">
                <div class="lbl">Robot Buyout (${robotCount})</div>
                <div class="val" style="color:var(--warning);">${fmtMoney(robotBuyout)}</div>
              </div>
              <div class="store-stat-tile">
                <div class="lbl">Wage Savings / HR</div>
                <div class="val">${fmtMoney(robotSavedHr)}</div>
              </div>
              <div class="store-stat-tile">
                <div class="lbl">Break-Even Time</div>
                <div class="val">${formatDurationHours(paybackHrs)}</div>
              </div>
            </div>
          `;
        }
      }
    }

    function openWorkerModal() {
      state.income.workers = normalizeWorkers(state.income.workers);
      renderWorkerModal();
      document.getElementById('workerModal').classList.add('open');
    }

    function closeWorkerModal() {
      const modal = document.getElementById('workerModal');
      if (modal) modal.classList.remove('open');
    }

    window.stepWorkerCount = function(workerId, status, delta) {
      state.income.workers = normalizeWorkers(state.income.workers);
      if (!state.income.workers[workerId]) return;
      const cur = Number(state.income.workers[workerId][status]) || 0;
      state.income.workers[workerId][status] = Math.max(0, cur + delta);
      state.income.workerCostPerMin = computeWorkersSummary(state.income.workers).totalPerMin;
      saveState();
      renderAll();
      renderWorkerModal();
    };

    window.setWorkerCount = function(workerId, status, val) {
      state.income.workers = normalizeWorkers(state.income.workers);
      if (!state.income.workers[workerId]) return;
      state.income.workers[workerId][status] = Math.max(0, Math.floor(Number(val) || 0));
      state.income.workerCostPerMin = computeWorkersSummary(state.income.workers).totalPerMin;
      saveState();
      renderAll();
      renderWorkerModal();
    };

    function renderIncomeTab(summary, inc) {
      const activeAdId = normalizeAdCampaignId(state.income.adCampaign);
      const hasAd = activeAdId !== 'none';
      state.income.adCampaign = activeAdId;
      state.income.adModel = inc.adModel;

      renderWorkerTriggerButton();
      if (document.getElementById('workerModal').classList.contains('open')) {
        renderWorkerModal();
      }
      const is5mBase = state.income.basePeriod === '5m';
      const hasRush = Boolean(inc.demandRush);
      const hasAnyExtra = hasAd || hasRush;

      document.getElementById('incomeSubcatSelect').value = inc.sellable ? inc.sellable.subcat : '';
      document.getElementById('adCampaignSelect').value = activeAdId;
      document.getElementById('incomeAdModelSelect').value = inc.adModel;
      document.getElementById('incomeAdModelRow').classList.toggle('hidden', !hasAd);

      // Sync Demand Rush chip
      document.getElementById('modDemandRushChk').checked = inc.demandRush;
      document.getElementById('modDemandRushLabel').classList.toggle('active-rush', inc.demandRush);

      // Sync Base Income HR / 5m display
      document.getElementById('incPeriodHrBtn').classList.toggle('active', !is5mBase);
      document.getElementById('incPeriod5mBtn').classList.toggle('active', is5mBase);
      document.getElementById('incomeSourceLabel').textContent = is5mBase
        ? 'Base Income / 5 Min (Owner Desk graph)'
        : 'Base Income / HR (w/o trees & ads)';
      const baseInputEl = document.getElementById('baseIncomeInput');
      if (document.activeElement !== baseInputEl) {
        const dispBase = is5mBase ? (state.income.baseIncomeHr / 12) : state.income.baseIncomeHr;
        baseInputEl.value = dispBase === 0 ? '0' : String(Number(dispBase.toPrecision(12)));
      }
      syncNetWorthInputDisplay('curr');
      syncNetWorthInputDisplay('goal');

      // Show subcategory price/profit breakdown (including Demand Rush additive price quirk!)
      const subcatInfoEl = document.getElementById('incomeSubcatInfo');
      if (subcatInfoEl) {
        if (inc.sellable) {
          subcatInfoEl.classList.remove('hidden');
          const b = inc.adBoost;
          const adPriceText = hasAd
            ? ` → <strong>${fmtMoney(b.adPrice)}</strong> w/ Ad (<strong style="color:var(--accent-mint);">${fmtMoney(b.adProfit)}</strong> profit, +${(b.priceProfitBoost * 100).toFixed(1)}%)`
            : '';
          const rushText = hasRush
            ? ` → <strong style="color:var(--warning);">${fmtMoney(b.rushPrice)}</strong> w/ Rush (<strong>+${fmtMoney(b.rushPriceDelta)}</strong> additive, +50% demand)`
            : '';
          subcatInfoEl.innerHTML = `
            <span><strong>${inc.sellable.subcat}</strong></span>
            <span>Buy: <strong>${fmtMoney(inc.sellable.buy)}</strong></span>
            <span>Sell w/ MT: <strong>${fmtMoney(b.mtPrice)}</strong> (${fmtMoney(b.mtProfit)} profit)${adPriceText}${rushText}</span>
          `;
        } else if (hasAd || hasRush) {
          subcatInfoEl.classList.remove('hidden');
          subcatInfoEl.innerHTML = `<span style="color:var(--warning);">Tip: Select your selling subcategory above for exact floored sell prices, Ad leverage, and Demand Rush additive price delta.</span>`;
        } else {
          subcatInfoEl.classList.add('hidden');
        }
      }

      // Hero Card & Multiplier Pills
      const isNetNeg = inc.hourlyWithMt <= 0;
      document.getElementById('calcHeroCard').classList.toggle('is-neg', isNetNeg);

      const mtPill = document.getElementById('calcMtMult');
      mtPill.textContent = inc.sellable && Math.abs(inc.effectiveMtMult - inc.mtMult) > 0.005
        ? `MT ${inc.effectiveMtMult.toFixed(2)}x`
        : `MT ${inc.mtMult.toFixed(2)}x`;
      mtPill.title = inc.sellable && Math.abs(inc.effectiveMtMult - inc.mtMult) > 0.005
        ? `Floored MT multiplier: ${inc.effectiveMtMult.toFixed(2)}x (raw ${inc.mtMult.toFixed(2)}x)`
        : `Money Tree multiplier: ${inc.mtMult.toFixed(2)}x`;

      const adMultPill = document.getElementById('calcAdBoostMult');
      adMultPill.classList.toggle('hidden', !hasAd);
      adMultPill.textContent = `Ad +${(inc.adBoost.adBoostRate * 100).toFixed(1)}%${inc.adBoost.isExactSubcat ? '' : ' est.'}`;
      adMultPill.title = `Ad Campaign multiplier: ${inc.adBoost.adMult.toFixed(2)}x`;

      const rushPill = document.getElementById('calcRushMult');
      rushPill.classList.toggle('hidden', !hasRush);
      rushPill.textContent = `Rush +${(inc.adBoost.rushBoostRate * 100).toFixed(1)}%`;
      rushPill.title = `Demand Rush: +${((inc.adBoost.rushUnitRatio - 1) * 100).toFixed(1)}% unit profit × 1.50x demand (${inc.adBoost.rushMult.toFixed(2)}x)`;

      const combPill = document.getElementById('calcCombinedMult');
      combPill.classList.toggle('hidden', !hasAnyExtra);
      combPill.textContent = `Total ${inc.combinedMult.toFixed(2)}x`;

      const labelParts = ['MTs'];
      if (hasAd) labelParts.push('Ads');
      if (hasRush) labelParts.push('Rush');
      document.getElementById('calcHourlyLabel').textContent = `Net Hourly Income (${labelParts.join(' + ')})`;

      const calcHourlyEl = document.getElementById('calcHourly');
      calcHourlyEl.textContent = `${fmtMoney(inc.hourlyWithMt)} / hr`;
      calcHourlyEl.classList.toggle('text-danger', isNetNeg);
      document.getElementById('calcPer5m').textContent = `${fmtMoney(inc.hourlyWithMt / 12)} / 5 min`;

      // Breakdown sub-pills
      const showBefore = hasAnyExtra;
      document.getElementById('calcBeforeAdsPill').classList.toggle('hidden', !showBefore);
      document.getElementById('calcBeforeAds').textContent = fmtMoney(inc.hourlyBeforeAds);

      document.getElementById('calcAdBoostHrPill').classList.toggle('hidden', !hasAd);
      document.getElementById('calcAdBoostHr').textContent = `+${fmtMoney(inc.adBoostHr)}`;

      document.getElementById('calcAdCostHrPill').classList.toggle('hidden', inc.adCostHr <= 0);
      document.getElementById('calcAdCostHr').textContent = `-${fmtMoney(inc.adCostHr)}`;

      document.getElementById('calcWorkerHrPill').classList.toggle('hidden', inc.workerCostHr <= 0);
      document.getElementById('calcWorkerHr').textContent = `-${fmtMoney(inc.workerCostHr)}/hr`;

      document.getElementById('calcBreakdownPills').classList.toggle(
        'hidden',
        !showBefore && !hasAd && inc.adCostHr <= 0 && inc.workerCostHr <= 0
      );

      // 4-Card Projections Grid
      [
        ['calcDaily', inc.daily],
        ['calcWeekly', inc.weekly],
        ['calcMonthly', inc.monthly],
        ['calcYearly', inc.yearly]
      ].forEach(([id, val]) => {
        const el = document.getElementById(id);
        el.textContent = fmtMoney(val);
        el.classList.toggle('text-danger', val <= 0);
      });

      // Goal Net Worth Progress Card
      const currNw = Math.max(0, Number(state.income.currNetWorth) || 0);
      const goalNw = Math.max(0, Number(state.income.goalNetWorth) || 0);
      const remainingNw = Math.max(0, goalNw - currNw);
      const goalPct = goalNw > 0 ? Math.min(100, (currNw / goalNw) * 100) : 100;

      document.getElementById('calcGoalPct').textContent = remainingNw === 0
        ? '100% · Reached!'
        : `${goalPct.toFixed(1)}%`;
      document.getElementById('calcGoalBar').style.width = `${goalPct.toFixed(1)}%`;
      document.getElementById('calcGoalRem').textContent = remainingNw === 0
        ? 'Target achieved'
        : `Remaining: ${fmtMoney(remainingNw)}`;

      const calc1BEl = document.getElementById('calc1B');
      calc1BEl.textContent = inc.hourlyWithMt > 0
        ? formatDurationHours(1000000000 / inc.hourlyWithMt)
        : 'Net ≤ $0';
      calc1BEl.classList.toggle('text-danger', inc.hourlyWithMt <= 0);

      const calcGoalEl = document.getElementById('calcGoalTime');
      if (remainingNw === 0) {
        calcGoalEl.textContent = 'Reached!';
        calcGoalEl.classList.remove('text-danger');
      } else if (inc.hourlyWithMt > 0) {
        calcGoalEl.textContent = formatDurationHours(remainingNw / inc.hourlyWithMt);
        calcGoalEl.classList.remove('text-danger');
      } else {
        calcGoalEl.textContent = 'Net ≤ $0';
        calcGoalEl.classList.add('text-danger');
      }

      renderAdCampaignTable(inc);

      // Simulator (MT uncapped, BMT capped by active cap: 211 w/o Military Pass, 218 w/ it; stacks active Ad Campaign & Rush)
      const activeLmtCap = summary.activeLmtCap;
      const simMaxBtn = document.getElementById('simMaxLmtBtn');
      if (simMaxBtn) simMaxBtn.textContent = `Max BMT (${activeLmtCap})`;
      const simLmtLbl = document.getElementById('simLmtLabel');
      if (simLmtLbl) simLmtLbl.innerHTML = `<img class="mt-icon" width="18" height="18" src="${LMT_ICON_SRC}" alt="" />Simulated Big MTs (Cap: ${activeLmtCap}, +20% ea)`;
      const simLmtRangeEl = document.getElementById('simLmtRange');
      const simLmtNumEl = document.getElementById('simLmtNum');
      simLmtRangeEl.max = String(activeLmtCap);
      simLmtNumEl.max = String(activeLmtCap);

      const simMt = Math.max(0, Math.floor(Number(state.sim.mt) || 0));
      const simLmt = Math.min(activeLmtCap, Math.max(0, Math.floor(Number(state.sim.lmt) || 0)));

      const rangeMt = document.getElementById('simMtRange');
      if (simMt > Number(rangeMt.max)) {
        rangeMt.max = Math.max(1500, Math.ceil(simMt / 500) * 500 + 500);
      }
      rangeMt.value = simMt;
      document.getElementById('simMtNum').value = simMt;

      simLmtRangeEl.value = simLmt;
      simLmtNumEl.value = simLmt;

      const simBoostPct = (simMt * 0.02 + simLmt * 0.20) * 100;
      const simMult = 1 + (simMt * 0.02 + simLmt * 0.20);
      const simAdBoost = getAdBoostDetails(inc.adInfo, simMult, inc.sellable, inc.adModel, inc.demandRush);
      const simCombinedMult = simAdBoost.effectiveMtMult * simAdBoost.adMult * simAdBoost.rushMult;
      const simHourly = ((inc.baseHr + inc.workerCostHr) * simCombinedMult - inc.workerCostHr) - inc.adCostHr;
      const simNeg = simHourly <= 0;

      document.getElementById('simHeroCard').classList.toggle('is-neg', simNeg);
      document.getElementById('simMult').textContent = `MT ${simMult.toFixed(2)}x`;
      document.getElementById('simBoost').textContent = `+${simBoostPct.toFixed(0)}%`;

      const simAdPill = document.getElementById('simAdBoost');
      simAdPill.classList.toggle('hidden', !hasAd);
      simAdPill.textContent = `Ad +${(simAdBoost.adBoostRate * 100).toFixed(1)}%`;

      const simRushPill = document.getElementById('simRushMult');
      simRushPill.classList.toggle('hidden', !hasRush);
      simRushPill.textContent = `Rush +${(simAdBoost.rushBoostRate * 100).toFixed(1)}%`;

      const simCombPill = document.getElementById('simCombinedMult');
      simCombPill.classList.toggle('hidden', !hasAnyExtra);
      simCombPill.textContent = `Total ${simCombinedMult.toFixed(2)}x`;

      const simAdRow = document.getElementById('simAdCostRow');
      if (simAdRow) simAdRow.classList.toggle('hidden', inc.adCostHr <= 0);
      document.getElementById('simAdCostHr').textContent = inc.adCostHr > 0 ? `-${fmtMoney(inc.adCostHr)}` : '$0';
      document.getElementById('simHourlyLabel').textContent = hasAnyExtra
        ? `Simulated Hourly (${labelParts.join(' + ')})`
        : 'Simulated Hourly Income';

      const simHourlyEl = document.getElementById('simHourly');
      simHourlyEl.textContent = `${fmtMoney(simHourly)} / hr`;
      simHourlyEl.classList.toggle('text-danger', simNeg);
      document.getElementById('simPer5m').textContent = `${fmtMoney(simHourly / 12)} / 5 min`;

      // Delta vs tracked hourly income
      const deltaHr = Math.round(simHourly - inc.hourlyWithMt);
      const deltaEl = document.getElementById('simDeltaPill');
      deltaEl.classList.remove('pos', 'neg');
      if (Math.abs(deltaHr) < 1) {
        deltaEl.textContent = 'Matches tracked';
      } else if (deltaHr > 0) {
        deltaEl.classList.add('pos');
        deltaEl.textContent = `+${fmtMoney(deltaHr)}/hr vs tracked`;
      } else {
        deltaEl.classList.add('neg');
        deltaEl.textContent = `${fmtMoney(deltaHr)}/hr vs tracked`;
      }

      const simDailyEl = document.getElementById('simDaily');
      simDailyEl.textContent = fmtMoney(simHourly * 24);
      simDailyEl.classList.toggle('text-danger', simNeg);

      const simWeeklyEl = document.getElementById('simWeekly');
      simWeeklyEl.textContent = fmtMoney(simHourly * 168);
      simWeeklyEl.classList.toggle('text-danger', simNeg);

      const sim1BEl = document.getElementById('sim1B');
      sim1BEl.textContent = simHourly > 0
        ? formatDurationHours(1000000000 / simHourly)
        : 'Net ≤ $0';
      sim1BEl.classList.toggle('text-danger', simNeg);

      renderStoreStats();
    }

    function renderMilestones() {
      const mode = document.getElementById('msFormulaMode').value;
      const showExt = document.getElementById('msExtToggle').checked;
      const maxTier = showExt ? 15 : 10;

      const thead = document.getElementById('milestoneThead');
      const tbody = document.getElementById('milestoneTbody');
      if (!thead || !tbody) return;

      let thHtml = `<tr><th>Subcategory</th><th class="center">Rank</th><th class="num">Init MT</th>`;
      for (let t = 1; t <= maxTier; t++) {
        thHtml += `<th class="num">${t} MT</th>`;
      }
      thHtml += `</tr>`;
      thead.innerHTML = thHtml;

      tbody.innerHTML = SUBCAT_META.filter(isSubcatAccessible).map(sg => {
        let cells = `<td><strong>${sg.subcat}</strong></td><td class="center"><span class="rank-num">${sg.rankLabel}</span></td><td class="num tabular">${fmtNum(sg.initMt)}</td>`;
        for (let t = 1; t <= maxTier; t++) {
          const val = mode === 'exact'
            ? Math.round(sg.initMt * Math.pow(2.5, t - 1))
            : getMilestoneAtTier(sg.initMt, t);
          cells += `<td class="num tabular">${fmtNum(val)}</td>`;
        }
        return `<tr class="item-row">${cells}</tr>`;
      }).join('');

      updateCustomMilestoneLookup();
    }

    function updateCustomMilestoneLookup() {
      const idx = Number(document.getElementById('msLookupSubcat').value) || 0;
      const tier = Math.max(1, Math.floor(Number(document.getElementById('msLookupTier').value) || 1));
      const mode = document.getElementById('msFormulaMode').value;
      const sgCand = SUBCAT_META[idx];
      const sg = (sgCand && isSubcatAccessible(sgCand)) ? sgCand : (SUBCAT_META.find(isSubcatAccessible) || SUBCAT_META[0]);
      const val = mode === 'exact'
        ? Math.round(sg.initMt * Math.pow(2.5, tier - 1))
        : getMilestoneAtTier(sg.initMt, tier);
      document.getElementById('msLookupResult').textContent = `= ${fmtNum(val)} units for ${tier} MT (${sg.subcat})`;
    }

    function parseDockTimeSeconds(dockTime) {
      if (!dockTime || dockTime === 'N/A') return null;
      const m = String(dockTime).match(/([\d.]+)\s*(second|minute|hour)/i);
      if (!m) return null;
      const num = parseFloat(m[1]);
      if (!Number.isFinite(num)) return null;
      const unit = m[2].toLowerCase();
      if (unit.startsWith('hour')) return num * 3600;
      if (unit.startsWith('minute')) return num * 60;
      return num;
    }

    function renderVehicles() {
      const tbody = document.getElementById('vehiclesTbody');
      const chart = document.getElementById('vehicleChart');
      if (!tbody || !chart) return;

      const q = (document.getElementById('vehSearch').value || '').trim().toLowerCase();
      const filter = document.getElementById('vehFilter').value;
      const sort = document.getElementById('vehSort').value;

      const dockTh = document.getElementById('vehDockTimeTh');
      if (dockTh) {
        dockTh.textContent = sort === 'dockTimeAsc'
          ? 'Time to Dock ▲'
          : (sort === 'dockTimeDesc' ? 'Time to Dock ▼' : 'Time to Dock');
      }

      const list = VEHICLES_DATA.map((v, i) => ({
        ...v,
        idx: i,
        dockSec: parseDockTimeSeconds(v.dockTime)
      })).filter(v => {
        if (!isVehicleAccessible(v)) return false;
        const isCargo = v.cargo !== null;
        if (filter === 'CARGO' && !isCargo) return false;
        if (filter === 'NONCARGO' && isCargo) return false;
        if (q && !v.name.toLowerCase().includes(q) && !v.priceText.toLowerCase().includes(q)) return false;
        return true;
      });

      if (sort === 'capMinDesc') {
        list.sort((a, b) => (b.capMin || -1) - (a.capMin || -1));
      } else if (sort === 'speedDesc') {
        list.sort((a, b) => b.speed - a.speed);
      } else if (sort === 'dockTimeAsc' || sort === 'dockTimeDesc') {
        list.sort((a, b) => {
          const aNull = a.dockSec === null;
          const bNull = b.dockSec === null;
          if (aNull && bNull) return a.idx - b.idx;
          if (aNull) return 1;
          if (bNull) return -1;
          const diff = sort === 'dockTimeAsc' ? (a.dockSec - b.dockSec) : (b.dockSec - a.dockSec);
          if (diff !== 0) return diff;
          return (b.capMin || 0) - (a.capMin || 0) || a.idx - b.idx;
        });
      }

      tbody.innerHTML = list.map(v => `
        <tr class="item-row">
          <td><strong>${v.name}</strong>${
            v.name.includes('Cargo Helicopter')
              ? ' <span class="badge b-done" style="margin-left:4px;font-size:0.62rem;" title="Fastest dock turnaround (48s) — best overall vehicle for Delivery Drivers">Best Driver Pick</span>'
              : (v.name.includes('Cargo Airship')
                ? ' <span class="badge b-mt" style="margin-left:4px;font-size:0.62rem;" title="Highest raw cargo capacity/min (9,000 SU/min)">Max Cap/Min</span>'
                : '')
          }</td>
          <td class="num tabular">${v.priceText}</td>
          <td class="num tabular">${v.accel}</td>
          <td class="num tabular">${v.speed}</td>
          <td class="num tabular">${v.dock} Tiles</td>
          <td class="num tabular">${v.cargo ? fmtNum(v.cargo) + ' Units' : '<span class="muted">N/A</span>'}</td>
          <td class="num tabular">${v.capMin ? fmtNum(v.capMin) : '<span class="muted">N/A</span>'}</td>
          <td>${v.dockTime}</td>
        </tr>
      `).join('');

      const cargoList = VEHICLES_DATA.filter(v => isVehicleAccessible(v) && v.capMin);
      const maxCapMin = Math.max(...cargoList.map(v => v.capMin), 1);
      chart.innerHTML = cargoList.map(v => {
        const pct = (v.capMin / maxCapMin) * 100;
        return `
          <div style="margin-bottom:8px;">
            <div class="small tabular" style="display:flex;justify-content:space-between;margin-bottom:2px;">
              <span><strong>${v.name}</strong> (${v.dockTime})</span>
              <span>${fmtNum(v.capMin)} / min</span>
            </div>
            <div class="mini-progress" style="height:9px;">
              <div style="width:${pct.toFixed(1)}%;background:linear-gradient(90deg,#10b981,#38bdf8);"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // =========================================================================
    // 7. INTERACTIONS, EXPORT/IMPORT & CONFIRM DIALOG
    // =========================================================================
    const TAB_TITLES = {
      tracker: 'Retail Tycoon 2 Money Tree Tracker & Calculator (RT2)',
      sellables: 'RT2 Sellables Profit & Cargo Fit Calculator — Money Tree Tracker',
      ranking: 'Easiest to Hardest Money Trees Ranking — Retail Tycoon 2',
      income: 'RT2 Income & $1B Goal Simulator — Money Tree Tracker',
      'ad-campaigns': 'Ad Campaigns Analyzer — Retail Tycoon 2 Money Tree Tracker',
      'road-to-lb': 'Road to LB — Retail Tycoon 2 Money Tree Tracker',
      optimizer: 'Store Optimizer & Mechanics Lab — Retail Tycoon 2 Money Tree Tracker',
      milestones: 'Retail Tycoon 2 Money Tree Milestone Chart (Uncapped Tiers)',
      vehicles: 'Retail Tycoon 2 Vehicles & Dock Capacity Chart'
    };

    let activeTab = 'tracker';

    function renderActiveTab(summary, inc) {
      if (activeTab === 'tracker') {
        renderEasiestQuickStrip();
        renderTracker();
      } else if (activeTab === 'sellables') {
        renderSellables();
      } else if (activeTab === 'ranking') {
        renderRanking();
      } else if (activeTab === 'income') {
        const sum = summary || computeGlobalSummary();
        renderIncomeTab(sum, inc || computeIncomeStats(sum));
      } else if (activeTab === 'milestones') {
        renderMilestones();
      } else if (activeTab === 'vehicles') {
        renderVehicles();
      } else if (activeTab === 'ad-campaigns') {
        if (typeof window.renderAdAnalysis === 'function') window.renderAdAnalysis();
      } else if (activeTab === 'road-to-lb') {
        if (typeof window.renderRoadToLb === 'function') window.renderRoadToLb();
      } else if (activeTab === 'optimizer') {
        if (typeof window.renderStoreOptimizer === 'function') window.renderStoreOptimizer();
      }
    }

    function hydrateIcons() {
      document.querySelectorAll('img[data-mt-icon]').forEach(img => {
        const kind = img.getAttribute('data-mt-icon');
        img.src = kind === 'lmt' ? LMT_ICON_SRC : MT_ICON_SRC;
      });
    }

    function switchTab(tabId, updateHash = true) {
      const validTab = TAB_TITLES[tabId] ? tabId : 'tracker';
      activeTab = validTab;
      document.querySelectorAll('.tab-btn').forEach(b => {
        const isActive = b.dataset.tab === validTab;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-selected', String(isActive));
        if (isActive && typeof b.scrollIntoView === 'function') {
          try { b.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (e) {}
        }
      });
      document.querySelectorAll('.tab-panel').forEach(p => {
        p.classList.toggle('hidden', p.id !== `tab-${validTab}`);
      });
      document.title = TAB_TITLES[validTab];
      if (updateHash && window.location.hash !== `#${validTab}`) {
        try {
          history.replaceState(null, '', validTab === 'tracker' ? window.location.pathname : `#${validTab}`);
        } catch (e) {}
      }
      renderActiveTab();
    }

    function initHashTab() {
      const resolveHashTab = (raw) => {
        const h = (raw || '').replace('#', '').toLowerCase();
        if (h === 'analysis') return 'ad-campaigns';
        return TAB_TITLES[h] ? h : null;
      };
      const initial = resolveHashTab(window.location.hash);
      if (initial) switchTab(initial, false);
      window.addEventListener('hashchange', () => {
        switchTab(resolveHashTab(window.location.hash) || 'tracker', false);
      });
    }

    window.toggleGroupCollapse = function(grpName) {
      state.collapsedGroups[grpName] = !state.collapsedGroups[grpName];
      renderTracker();
    };

    const salesUndoStack = [];
    const salesRedoStack = [];

    function pushSalesHistoryBatch(changes, label) {
      if (!Array.isArray(changes) || changes.length === 0) return;
      salesUndoStack.push({ changes, label });
      if (salesUndoStack.length > 40) salesUndoStack.shift();
      salesRedoStack.length = 0;
      updateUndoButton();
    }

    function pushSalesUndo(idx, prevVal, nextVal, label) {
      pushSalesHistoryBatch([{ idx, prevVal, nextVal }], label);
    }

    function updateUndoButton() {
      const uBtn = document.getElementById('undoSalesBtn');
      if (uBtn) {
        uBtn.disabled = salesUndoStack.length === 0;
        const top = salesUndoStack[salesUndoStack.length - 1];
        uBtn.title = top
          ? `Undo (Ctrl+Z): ${top.label} (${salesUndoStack.length} in history)`
          : 'Undo the last sales log or edit (Ctrl+Z)';
      }
      const rBtn = document.getElementById('redoSalesBtn');
      if (rBtn) {
        rBtn.disabled = salesRedoStack.length === 0;
        const topR = salesRedoStack[salesRedoStack.length - 1];
        rBtn.title = topR
          ? `Redo (Ctrl+Y): ${topR.label} (${salesRedoStack.length} available)`
          : 'Redo the last undone sales edit (Ctrl+Y)';
      }
    }

    window.undoLastSalesAction = function() {
      const entry = salesUndoStack.pop();
      if (!entry) return;
      entry.changes.forEach(c => { state.sales[c.idx] = c.prevVal; });
      salesRedoStack.push(entry);
      if (salesRedoStack.length > 40) salesRedoStack.shift();
      saveState();
      renderAll();
      updateUndoButton();
      const detail = entry.changes.length === 1
        ? ` (${ITEMS[entry.changes[0].idx].name} → ${fmtNum(entry.changes[0].prevVal)})`
        : ` (${entry.changes.length} items restored)`;
      showToast(`Undid ${entry.label}${detail}`, 'warn', {
        actionLabel: 'Redo',
        onAction: () => window.redoLastSalesAction()
      });
    };

    window.redoLastSalesAction = function() {
      const entry = salesRedoStack.pop();
      if (!entry) return;
      entry.changes.forEach(c => { state.sales[c.idx] = c.nextVal; });
      salesUndoStack.push(entry);
      saveState();
      renderAll();
      updateUndoButton();
      const detail = entry.changes.length === 1
        ? ` (${ITEMS[entry.changes[0].idx].name} → ${fmtNum(entry.changes[0].nextVal)})`
        : ` (${entry.changes.length} items updated)`;
      showToast(`Redid ${entry.label}${detail}`, 'ok', {
        actionLabel: 'Undo',
        onAction: () => window.undoLastSalesAction()
      });
    };

    window.bulkGroupAction = function(grpName, mode) {
      const changes = [];
      for (let i = 0; i < ITEMS.length; i++) {
        const it = ITEMS[i];
        if (it.group !== grpName || !isItemAccessible(it)) continue;
        const prev = Number(state.sales[i]) || 0;
        const m = computeItemMetrics(it, prev);
        let next = prev;
        if (mode === 'next') {
          next = m.nextMilestone;
        } else if (mode === 'bmt') {
          const tier5 = getMilestoneAtTier(it.initMt, 5);
          if (prev < tier5) next = tier5;
        }
        if (next > prev) {
          changes.push({ idx: i, prevVal: prev, nextVal: next });
        }
      }
      if (changes.length === 0) {
        showToast(mode === 'bmt' ? `All items in ${grpName} are already ≥5 MT!` : `No changes needed in ${grpName}.`, 'warn');
        return;
      }
      const label = mode === 'bmt' ? `Hit 5 MT on ${grpName}` : `+1 MT All on ${grpName}`;
      pushSalesHistoryBatch(changes, label);
      changes.forEach(c => { state.sales[c.idx] = c.nextVal; });
      saveState();
      renderAll();
      showToast(`${label} (${changes.length} item${changes.length === 1 ? '' : 's'} updated)`, 'ok', {
        actionLabel: 'Undo',
        onAction: () => window.undoLastSalesAction()
      });
    };

    window.onItemSalesChange = function(idx, val) {
      const n = Math.max(0, Math.floor(Number(val) || 0));
      const prev = Number(state.sales[idx]) || 0;
      if (n !== prev) {
        pushSalesUndo(idx, prev, n, `edit on ${ITEMS[idx].name}`);
      }
      state.sales[idx] = n;
      saveState();
      renderAll();
    };

    window.onItemGoalChange = function(idx, val) {
      const n = Math.max(1, Math.floor(Number(val) || 1));
      state.goals[idx] = n;
      saveState();
      renderTracker();
    };

    window.quickAddUnits = function(idx, delta) {
      const add = Math.max(1, Math.floor(Number(delta) || 0));
      const prev = Number(state.sales[idx]) || 0;
      const next = prev + add;
      pushSalesUndo(idx, prev, next, `+${fmtNum(add)} to ${ITEMS[idx].name}`);
      state.sales[idx] = next;
      saveState();
      renderAll();
      showToast(`Added +${fmtNum(add)} units to ${ITEMS[idx].name}`, 'ok', {
        actionLabel: 'Undo',
        onAction: () => window.undoLastSalesAction()
      });
    };

    function showToast(msg, type = 'ok', opts = null) {
      const cont = document.getElementById('toastContainer');
      const el = document.createElement('div');
      el.className = `toast ${type}`;
      const span = document.createElement('span');
      span.textContent = msg;
      el.appendChild(span);

      if (opts && opts.actionLabel && typeof opts.onAction === 'function') {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'toast-undo-btn';
        btn.textContent = opts.actionLabel;
        btn.addEventListener('click', () => {
          el.remove();
          opts.onAction();
        });
        el.appendChild(btn);
      }

      cont.appendChild(el);
      setTimeout(() => {
        el.style.opacity = '0';
        setTimeout(() => el.remove(), 180);
      }, opts && opts.actionLabel ? 4500 : 2800);
    }

    let pendingConfirmCb = null;
    function openConfirm(title, bodyHtml, onOk) {
      document.getElementById('confirmModalTitle').textContent = title;
      document.getElementById('confirmModalBody').innerHTML = bodyHtml;
      pendingConfirmCb = onOk;
      document.getElementById('confirmModal').classList.add('open');
    }

    function closeConfirm() {
      pendingConfirmCb = null;
      document.getElementById('confirmModal').classList.remove('open');
    }

    // Export / Import helpers
    function generateExportJsonObject() {
      const summary = computeGlobalSummary();
      const { raw: shareCode, crc } = buildCompactPayload(state);
      return {
        app: 'Retail Tycoon 2 Money Tree Tracker',
        schemaVersion: 4,
        exportedAt: new Date().toISOString(),
        constraints: {
          mtCap: null,
          lmtCap: getActiveLmtCap(),
          maxLmtCap: LMT_CAP
        },
        summary: {
          mt: summary.currentMt,
          lmt: summary.currentLmt,
          boostPct: summary.boostPct,
          totalSales: summary.totalSales
        },
        checksum: crc,
        shareCode: `RT2V4:${shareCode}`,
        data: {
          theme: state.theme,
          saveMode: state.saveMode,
          progressMode: state.progressMode,
          paperQuirk: state.paperQuirk,
          militaryPass: Boolean(state.militaryPass),
          easiestLmtOnly: Boolean(state.easiestLmtOnly),
          sales: state.sales.slice(),
          goals: state.goals.slice(),
          income: { ...state.income, workers: cloneWorkers(state.income.workers) },
          sim: { ...state.sim },
          storeStats: state.storeStats ? { ...state.storeStats } : null,
          optimizer: window.__rt2Modules?.getOptimizer ? window.__rt2Modules.getOptimizer() : null,
          adAnalysis: window.__rt2Modules?.getAdAnalysis ? window.__rt2Modules.getAdAnalysis() : null,
          roadToLb: window.__rt2Modules?.getRoadToLb ? window.__rt2Modules.getRoadToLb() : null,
          snapshots: window.__rt2Modules?.getSnapshots ? window.__rt2Modules.getSnapshots() : []
        }
      };
    }

    function downloadFile(filename, content, mime) {
      const blob = new Blob([content], { type: mime });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 500);
    }

    let stagedImportState = null;

    function previewImportText(rawInput) {
      const previewBox = document.getElementById('importPreviewBox');
      const applyBtn = document.getElementById('applyImportBtn');
      stagedImportState = null;
      applyBtn.disabled = true;

      const trimmed = (rawInput || '').trim();
      if (!trimmed) {
        previewBox.innerHTML = `<span style="color:var(--danger)">Please paste a JSON backup or RT2V4 share code first.</span>`;
        return;
      }

      try {
        if (trimmed.startsWith('RT2V4:')) {
          const parsed = parseCompactPayload(trimmed);
          stagedImportState = parsed.state;
          const nonZero = parsed.state.sales.filter(v => v > 0).length;
          previewBox.innerHTML = `
            <div style="color:var(--accent-2);font-weight:700;">✔ Valid RT2V4 Share Code</div>
            <div>Checksum (FNV-1a): <code class="tabular">${parsed.crc}</code></div>
            <div>Items with sales &gt; 0: <strong class="tabular">${nonZero} / ${ITEMS.length}</strong></div>
            <div>Military Pass: <strong>${parsed.state.militaryPass ? 'ON' : 'OFF'}</strong> · Sim BMT: <strong class="tabular">${parsed.state.sim.lmt} / ${LMT_CAP}</strong> · Sim MT: <strong class="tabular">${parsed.state.sim.mt}</strong></div>
          `;
          applyBtn.disabled = false;
          return;
        }

        const obj = JSON.parse(trimmed);
        if (!obj || typeof obj !== 'object') throw new Error('Invalid JSON root');

        if (obj.shareCode && typeof obj.shareCode === 'string' && obj.shareCode.startsWith('RT2V4:')) {
          const parsed = parseCompactPayload(obj.shareCode);
          stagedImportState = parsed.state;
          if (obj.data && obj.data.storeStats && typeof obj.data.storeStats === 'object') {
            stagedImportState.storeStats = { ...obj.data.storeStats };
          }
          if (obj.data) {
            stagedImportState._extras = {
              optimizer: obj.data.optimizer || null,
              adAnalysis: obj.data.adAnalysis || null,
              roadToLb: obj.data.roadToLb || null,
              snapshots: obj.data.snapshots || null
            };
          }
        } else if (obj.data && Array.isArray(obj.data.sales)) {
          const next = createDefaultState();
          if (obj.data.theme === 'light' || obj.data.theme === 'dark') next.theme = obj.data.theme;
          if (['hybrid', 'cookies', 'local'].includes(obj.data.saveMode)) next.saveMode = obj.data.saveMode;
          if (obj.data.progressMode === 'cumulative' || obj.data.progressMode === 'incremental') next.progressMode = obj.data.progressMode;
          next.paperQuirk = Boolean(obj.data.paperQuirk);
          next.easiestLmtOnly = Boolean(obj.data.easiestLmtOnly);
          for (let i = 0; i < Math.min(obj.data.sales.length, ITEMS.length); i++) {
            next.sales[i] = Math.max(0, Math.floor(Number(obj.data.sales[i]) || 0));
          }
          next.militaryPass = typeof obj.data.militaryPass === 'boolean'
            ? obj.data.militaryPass
            : hasAnyMilitarySales(next.sales);
          if (Array.isArray(obj.data.goals)) {
            for (let i = 0; i < Math.min(obj.data.goals.length, ITEMS.length); i++) {
              next.goals[i] = Math.max(1, Math.floor(Number(obj.data.goals[i]) || 1));
            }
          }
          if (obj.data.income && typeof obj.data.income === 'object') {
            Object.assign(next.income, obj.data.income);
            delete next.income.mode;
            next.income.demandRush = Boolean(next.income.demandRush);
            delete next.income.basketsCarts;
            delete next.income.mobilityScooters;
            next.income.basePeriod = next.income.basePeriod === '5m' ? '5m' : 'hr';
            next.income.adCampaign = normalizeAdCampaignId(next.income.adCampaign);
            next.income.subcat = (typeof next.income.subcat === 'string' && SELLABLE_MAP.has(next.income.subcat))
              ? next.income.subcat
              : '';
            next.income.adModel = normalizeAdModel(next.income.adModel);
            next.income.workers = normalizeWorkers(obj.data.income.workers);
            const wkSum = computeWorkersSummary(next.income.workers);
            if (wkSum.totalWorkers > 0) next.income.workerCostPerMin = wkSum.totalPerMin;
          }
          if (obj.data.sim && typeof obj.data.sim === 'object') {
            next.sim.mt = Math.max(0, Math.floor(Number(obj.data.sim.mt) || 0));
            next.sim.lmt = Math.min(LMT_CAP, Math.max(0, Math.floor(Number(obj.data.sim.lmt) || 0)));
          }
          if (obj.data.storeStats && typeof obj.data.storeStats === 'object') {
            next.storeStats = { ...obj.data.storeStats };
          }
          next._extras = {
            optimizer: obj.data.optimizer || null,
            adAnalysis: obj.data.adAnalysis || null,
            roadToLb: obj.data.roadToLb || null,
            snapshots: obj.data.snapshots || null
          };
          stagedImportState = next;
        } else {
          throw new Error('Missing valid data.sales array or RT2V4 shareCode');
        }

        let diffs = 0;
        for (let i = 0; i < ITEMS.length; i++) {
          if (stagedImportState.sales[i] !== state.sales[i]) diffs++;
        }

        previewBox.innerHTML = `
          <div style="color:var(--accent-2);font-weight:700;">✔ Backup Schema Validated</div>
          <div>Items: <strong class="tabular">${ITEMS.length}</strong> · Changed items vs current: <strong class="tabular">${diffs}</strong> · Military Pass: <strong>${stagedImportState.militaryPass ? 'ON' : 'OFF'}</strong></div>
          <div>Sim BMT clamped to ≤ ${LMT_CAP}: <strong class="tabular">${stagedImportState.sim.lmt}</strong></div>
        `;
        applyBtn.disabled = false;
      } catch (err) {
        previewBox.innerHTML = `<span style="color:var(--danger);font-weight:700;">✖ Import Error:</span> ${err.message}`;
        applyBtn.disabled = true;
      }
    }

    function refreshDataModalDiagnostics() {
      const { crc } = buildCompactPayload(state);
      document.getElementById('saveModeSelect').value = state.saveMode;
      document.getElementById('cookieDiagStatus').textContent = storageDiag.cookiesWritable ? 'Writable & Verified' : 'Fallback / Inactive';
      document.getElementById('cookieDiagChunks').textContent = String(storageDiag.cookieChunks);
      document.getElementById('cookieDiagBytes').textContent = `${storageDiag.cookieBytes} bytes`;
      document.getElementById('cookieDiagCrc').textContent = crc;
      document.getElementById('shareCodeTextarea').value = `RT2V4:${buildCompactPayload(state).raw}`;
    }

    // =========================================================================
    // 8. INITIALIZATION & EVENT BINDING
    // =========================================================================
    function populateSelects() {
      const accItems = ITEMS.filter(isItemAccessible);
      const groups = [...new Set(accItems.map(i => i.group))];
      const grpSel = document.getElementById('groupFilter');
      const prevGrp = grpSel.value || 'ALL';
      grpSel.innerHTML = `<option value="ALL">All Groups (${groups.length})</option>`;
      groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g;
        opt.textContent = g;
        grpSel.appendChild(opt);
      });
      grpSel.value = groups.includes(prevGrp) ? prevGrp : 'ALL';

      const fitSubSel = document.getElementById('fitSubcatSelect');
      const msSubSel = document.getElementById('msLookupSubcat');
      const prevFitSub = fitSubSel.value;
      const prevMsSub = msSubSel.value;
      fitSubSel.innerHTML = '';
      msSubSel.innerHTML = '';
      const validFitSubs = [];
      const validMsSubs = [];

      SUBCAT_META.forEach((sg, idx) => {
        if (!isSubcatAccessible(sg)) return;
        const opt1 = document.createElement('option');
        opt1.value = sg.subcat;
        opt1.textContent = `${sg.subcat} (${sg.rankLabel})`;
        fitSubSel.appendChild(opt1);
        validFitSubs.push(sg.subcat);

        const opt2 = document.createElement('option');
        opt2.value = String(idx);
        opt2.textContent = `${sg.subcat} (${sg.rankLabel} · Init ${fmtNum(sg.initMt)})`;
        msSubSel.appendChild(opt2);
        validMsSubs.push(String(idx));
      });
      if (validFitSubs.includes(prevFitSub)) fitSubSel.value = prevFitSub;
      if (validMsSubs.includes(prevMsSub)) msSubSel.value = prevMsSub;

      const fitVehSel = document.getElementById('fitVehicleSelect');
      const prevVeh = fitVehSel.value;
      fitVehSel.innerHTML = '';
      const validVehs = [];
      VEHICLES_DATA.forEach((v, idx) => {
        if (!isVehicleAccessible(v)) return;
        const opt = document.createElement('option');
        opt.value = String(idx);
        opt.textContent = `${v.name} (${v.cargo ? fmtNum(v.cargo) + ' cap' : 'No Cargo'})`;
        fitVehSel.appendChild(opt);
        validVehs.push(String(idx));
      });
      if (validVehs.includes(prevVeh)) fitVehSel.value = prevVeh;

      const incSubSel = document.getElementById('incomeSubcatSelect');
      if (incSubSel) {
        const accSellables = SELLABLES_DATA.filter(isSubcatAccessible);
        const groupedSellables = new Map();
        accSellables.forEach(s => {
          if (!groupedSellables.has(s.group)) groupedSellables.set(s.group, []);
          groupedSellables.get(s.group).push(s);
        });
        let html = '<option value="">Generic (No Subcategory — Approx.)</option>';
        for (const [grp, list] of groupedSellables.entries()) {
          html += `<optgroup label="${grp}">`;
          list.forEach(s => {
            html += `<option value="${s.subcat}">${s.subcat} (Buy ${fmtMoney(s.buy)} → Sell ${fmtMoney(s.sell)})</option>`;
          });
          html += '</optgroup>';
        }
        incSubSel.innerHTML = html;
        incSubSel.value = getIncomeSellable(state.income.subcat) ? state.income.subcat : '';
      }

      const fixSel = document.getElementById('sellablesFixtureFilter');
      if (fixSel) {
        const prevFix = fixSel.value || 'ALL';
        const fixList = [
          ['ALL', 'All Fixtures'],
          ['Standard Shelf', 'Standard Shelf'],
          ['Floor Display', 'Floor Display'],
          ['Spinning Display', 'Spinning Display'],
          ['Wall Rack', 'Wall Rack'],
          ['Electronics Display Table', 'Display Table (Electronics)'],
          ['Freezer', 'Freezer / Refrigerated'],
          ['Produce Bin', 'Produce Bin'],
          ['Clothing Rack', 'Clothing / Hat Rack'],
          ['Cabinet', 'Cabinet / Armored Cabinet'],
          ['Display Case', 'Display Case (Jewelry)'],
          ['Specialty', 'Specialty / Pets / Seasonal']
        ];
        fixSel.innerHTML = fixList.map(([v, lbl]) => `<option value="${v}">${lbl}</option>`).join('');
        fixSel.value = fixList.some(([v]) => v === prevFix) ? prevFix : 'ALL';
      }
    }

    function applyTheme() {
      document.documentElement.setAttribute('data-theme', state.theme === 'light' ? 'light' : 'dark');
      document.getElementById('themeToggleBtn').textContent = state.theme === 'light' ? '🌙 Dark' : '☀️ Light';
    }

    function bindEvents() {
      document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', () => switchTab(btn.dataset.tab));
      });

      document.getElementById('themeToggleBtn').addEventListener('click', () => {
        state.theme = state.theme === 'light' ? 'dark' : 'light';
        applyTheme();
        saveState();
      });

      document.getElementById('militaryPassToggleBtn').addEventListener('click', () => {
        state.militaryPass = !state.militaryPass;
        populateSelects();
        saveState();
        renderAll();
        const c = getAccessibleCounts();
        showToast(
          state.militaryPass
            ? `Military Gamepass ON — ${c.items} items & BMT cap ${c.lmtCap} unlocked`
            : `Military Gamepass OFF — Military hidden (sales saved), BMT cap ${c.lmtCap}`,
          state.militaryPass ? 'ok' : 'warn'
        );
      });

      // Easiest Next Trees — Big Tree (BMT) toggle
      document.getElementById('easiestLmtToggleBtn').addEventListener('click', () => {
        state.easiestLmtOnly = !state.easiestLmtOnly;
        saveState();
        renderEasiestQuickStrip();
      });

      // Easiest MT triggers
      document.getElementById('openEasiestPopupBtn').addEventListener('click', openEasiestPopup);
      document.getElementById('openEasiestPopupFromStrip').addEventListener('click', openEasiestPopup);
      document.getElementById('openEasiestPopupFromRankTab').addEventListener('click', openEasiestPopup);
      document.getElementById('closeEasiestModalBtn').addEventListener('click', closeEasiestPopup);
      document.getElementById('closeEasiestModalFooterBtn').addEventListener('click', closeEasiestPopup);
      document.getElementById('easiestModal').addEventListener('click', e => {
        if (e.target.id === 'easiestModal') closeEasiestPopup();
      });

      document.getElementById('popupRankDirection').addEventListener('change', e => {
        state.popupDirection = e.target.value;
        renderEasiestPopup();
      });
      document.getElementById('popupTierFilter').addEventListener('change', e => {
        state.popupTierFilter = e.target.value;
        renderEasiestPopup();
      });
      document.getElementById('popupSearchInput').addEventListener('input', renderEasiestPopup);

      // Tracker filters
      ['searchInput', 'groupFilter', 'statusFilter', 'trackerSortSelect'].forEach(id => {
        document.getElementById(id).addEventListener('input', renderTracker);
        document.getElementById(id).addEventListener('change', renderTracker);
      });

      document.getElementById('progressModeSelect').addEventListener('change', e => {
        state.progressMode = e.target.value;
        saveState();
        renderTracker();
      });

      document.getElementById('expandAllBtn').addEventListener('click', () => {
        state.collapsedGroups = {};
        renderTracker();
      });
      document.getElementById('collapseAllBtn').addEventListener('click', () => {
        ITEMS.forEach(it => { state.collapsedGroups[it.group] = true; });
        renderTracker();
      });

      // Undo & Redo Sales buttons
      document.getElementById('undoSalesBtn').addEventListener('click', () => window.undoLastSalesAction());
      document.getElementById('redoSalesBtn').addEventListener('click', () => window.redoLastSalesAction());

      // Sellables & Fit (Search, Fixture Filter & Clickable Column Sort)
      document.getElementById('sellablesSearch').addEventListener('input', renderSellables);
      const sellThead = document.getElementById('sellablesThead');
      if (sellThead) {
        sellThead.addEventListener('click', e => {
          const th = e.target.closest('th[data-sell-sort]');
          if (!th) return;
          const k = th.getAttribute('data-sell-sort');
          const textCols = new Set(['subcat', 'rank', 'fixture']);
          if (sellablesSort.key === k) {
            sellablesSort.dir = sellablesSort.dir === 'asc' ? 'desc' : 'asc';
          } else {
            sellablesSort.key = k;
            sellablesSort.dir = textCols.has(k) ? 'asc' : 'desc';
          }
          renderSellables();
        });
      }
      document.getElementById('sellablesFixtureFilter').addEventListener('change', renderSellables);
      document.getElementById('paperQuirkToggle').addEventListener('change', e => {
        state.paperQuirk = e.target.checked;
        saveState();
        renderSellables();
      });
      ['fitSubcatSelect', 'fitQtyInput', 'fitVehicleSelect', 'fitFleetInput'].forEach(id => {
        document.getElementById(id).addEventListener('input', updateFitCalculator);
        document.getElementById(id).addEventListener('change', updateFitCalculator);
      });

      // Ranking resort
      document.getElementById('rankingSortSelect').addEventListener('change', e => {
        state.rankingSort = e.target.value;
        renderRanking();
      });

      // Income & Simulator
      document.getElementById('workerCostTriggerBtn').addEventListener('click', openWorkerModal);
      document.getElementById('closeWorkerModalBtn').addEventListener('click', closeWorkerModal);
      document.getElementById('closeWorkerModalFooterBtn').addEventListener('click', closeWorkerModal);
      document.getElementById('workerModal').addEventListener('click', e => {
        if (e.target.id === 'workerModal') closeWorkerModal();
      });
      document.getElementById('resetWorkersBtn').addEventListener('click', () => {
        state.income.workers = createDefaultWorkers();
        state.income.workerCostPerMin = 0;
        saveState();
        renderAll();
        renderWorkerModal();
        showToast('Reset all workers to 0 ($0/min)', 'warn');
      });
      document.getElementById('loadMetaWorkersBtn').addEventListener('click', () => {
        const curCashier = normalizeWorkers(state.income.workers).cashier;
        state.income.workers = normalizeWorkers({
          cashier: { awake: curCashier.awake, sleeping: curCashier.sleeping },
          restocker: { awake: 6, sleeping: 0 },
          janitor: { awake: 4, sleeping: 0 },
          manager: { awake: 1, sleeping: 0 },
          guard: { awake: 1, sleeping: 0 },
          deliveryDriver: { awake: 2, sleeping: 0 },
          financeRep: { awake: 4, sleeping: 0 }
        });
        const newCost = computeWorkersSummary(state.income.workers).totalPerMin;
        state.income.workerCostPerMin = newCost;
        saveState();
        renderAll();
        renderWorkerModal();
        showToast(`Loaded v1.9 Meta staffing (6 Restockers, Cashiers kept · ${fmtMoney(newCost)}/min)`, 'ok');
      });
      document.getElementById('incomeSubcatSelect').addEventListener('change', e => {
        state.income.subcat = getIncomeSellable(e.target.value) ? e.target.value : '';
        saveState();
        renderAll();
      });
      document.getElementById('adCampaignSelect').addEventListener('change', e => {
        state.income.adCampaign = normalizeAdCampaignId(e.target.value);
        saveState();
        renderAll();
      });
      document.getElementById('incomeAdModelSelect').addEventListener('change', e => {
        state.income.adModel = normalizeAdModel(e.target.value);
        saveState();
        renderAll();
      });
      document.getElementById('modDemandRushChk').addEventListener('change', e => {
        state.income.demandRush = Boolean(e.target.checked);
        saveState();
        renderAll();
      });
      document.getElementById('incPeriodHrBtn').addEventListener('click', () => {
        if (state.income.basePeriod === 'hr') return;
        state.income.basePeriod = 'hr';
        saveState();
        renderAll();
      });
      document.getElementById('incPeriod5mBtn').addEventListener('click', () => {
        if (state.income.basePeriod === '5m') return;
        state.income.basePeriod = '5m';
        saveState();
        renderAll();
      });
      document.getElementById('baseIncomeInput').addEventListener('change', e => {
        const entered = Math.max(0, Number(e.target.value) || 0);
        state.income.baseIncomeHr = state.income.basePeriod === '5m' ? (entered * 12) : entered;
        saveState();
        renderAll();
      });
      document.getElementById('currNetWorthInput').addEventListener('change', e => {
        state.income.currNetWorth = Math.max(0, (Number(e.target.value) || 0) * (nwUnitScale.curr || 1));
        saveState();
        renderAll();
      });
      document.getElementById('goalNetWorthInput').addEventListener('change', e => {
        state.income.goalNetWorth = Math.max(0, (Number(e.target.value) || 0) * (nwUnitScale.goal || 1));
        saveState();
        renderAll();
      });
      document.querySelectorAll('.unit-btn-group[data-nw-group]').forEach(group => {
        const which = group.dataset.nwGroup;
        const inputId = which === 'goal' ? 'goalNetWorthInput' : 'currNetWorthInput';
        group.querySelectorAll('.unit-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const newScale = Number(btn.dataset.unit) || 1;
            const inputEl = document.getElementById(inputId);
            const entered = Math.max(0, Number(inputEl.value) || 0);
            nwUnitScale[which] = newScale;
            if (which === 'goal') {
              state.income.goalNetWorth = entered * newScale;
            } else {
              state.income.currNetWorth = entered * newScale;
            }
            group.querySelectorAll('.unit-btn').forEach(b => b.classList.toggle('active', b === btn));
            saveState();
            renderAll();
          });
        });
      });

      document.getElementById('simMtRange').addEventListener('input', e => {
        state.sim.mt = Math.max(0, Math.floor(Number(e.target.value) || 0));
        saveState();
        renderAll();
      });
      document.getElementById('simMtNum').addEventListener('change', e => {
        state.sim.mt = Math.max(0, Math.floor(Number(e.target.value) || 0));
        saveState();
        renderAll();
      });
      document.getElementById('simLmtRange').addEventListener('input', e => {
        const cap = getActiveLmtCap();
        state.sim.lmt = Math.min(cap, Math.max(0, Math.floor(Number(e.target.value) || 0)));
        saveState();
        renderAll();
      });
      document.getElementById('simLmtNum').addEventListener('change', e => {
        const cap = getActiveLmtCap();
        const raw = Math.max(0, Math.floor(Number(e.target.value) || 0));
        if (raw > cap) {
          showToast(
            state.militaryPass
              ? `Big MTs are capped at ${cap}`
              : `Big MTs are capped at ${cap} without Military Pass (218 with it)`,
            'warn'
          );
        }
        state.sim.lmt = Math.min(cap, raw);
        saveState();
        renderAll();
      });

      document.getElementById('simUseTrackedBtn').addEventListener('click', () => {
        const sum = computeGlobalSummary();
        state.sim.mt = sum.currentMt;
        state.sim.lmt = Math.min(sum.activeLmtCap, sum.currentLmt);
        saveState();
        renderAll();
      });
      document.getElementById('simMaxLmtBtn').addEventListener('click', () => {
        const cap = getActiveLmtCap();
        state.sim.lmt = cap;
        saveState();
        renderAll();
        showToast(`Simulated BMT set to max cap (${cap})`, 'ok');
      });
      document.getElementById('simAdd100MtBtn').addEventListener('click', () => {
        state.sim.mt = (Number(state.sim.mt) || 0) + 100;
        saveState();
        renderAll();
      });
      document.getElementById('simResetBtn').addEventListener('click', () => {
        state.sim.mt = 0;
        state.sim.lmt = 0;
        saveState();
        renderAll();
      });
      document.querySelectorAll('[data-sim-per-item]').forEach(btn => {
        btn.addEventListener('click', () => {
          const perItem = Math.max(0, Math.floor(Number(btn.dataset.simPerItem) || 0));
          const c = getAccessibleCounts();
          const singleSubcats = c.subcats - c.multiSubcats;
          if (perItem >= 5) {
            state.sim.mt = c.items * (perItem - 1) + singleSubcats;
            state.sim.lmt = c.lmtCap;
          } else {
            state.sim.mt = c.items * perItem;
            state.sim.lmt = 0;
          }
          saveState();
          renderAll();
          showToast(`Simulated ${perItem} MT per item (${fmtNum(state.sim.mt)} MT, ${state.sim.lmt} BMT)`, 'ok');
        });
      });

      // Milestones
      ['msFormulaMode', 'msExtToggle', 'msLookupSubcat', 'msLookupTier'].forEach(id => {
        document.getElementById(id).addEventListener('input', renderMilestones);
        document.getElementById(id).addEventListener('change', renderMilestones);
      });

      // Vehicles
      ['vehSearch', 'vehFilter', 'vehSort'].forEach(id => {
        document.getElementById(id).addEventListener('input', renderVehicles);
        document.getElementById(id).addEventListener('change', renderVehicles);
      });
      document.getElementById('vehDockTimeTh').addEventListener('click', () => {
        const sel = document.getElementById('vehSort');
        sel.value = sel.value === 'dockTimeAsc' ? 'dockTimeDesc' : 'dockTimeAsc';
        renderVehicles();
      });

      // Data Modal
      document.getElementById('openDataModalBtn').addEventListener('click', () => {
        refreshDataModalDiagnostics();
        document.getElementById('dataModal').classList.add('open');
      });
      document.getElementById('closeDataModalBtn').addEventListener('click', () => {
        document.getElementById('dataModal').classList.remove('open');
      });
      document.getElementById('closeDataModalFooterBtn').addEventListener('click', () => {
        document.getElementById('dataModal').classList.remove('open');
      });
      document.getElementById('dataModal').addEventListener('click', e => {
        if (e.target.id === 'dataModal') e.target.classList.remove('open');
      });

      document.getElementById('saveModeSelect').addEventListener('change', e => {
        state.saveMode = e.target.value;
        saveState();
        refreshDataModalDiagnostics();
        showToast(`Persistence mode set to ${e.target.value}`, 'ok');
      });

      document.getElementById('forceSaveNowBtn').addEventListener('click', () => {
        saveState();
        refreshDataModalDiagnostics();
        showToast('Saved progress to cookies & storage', 'ok');
      });

      document.getElementById('resetAllDataBtn').addEventListener('click', () => {
        openConfirm(
          'Reset All Progress?',
          '<p>This will clear all item sales, goals, income settings, and cookies/storage.</p>',
          () => {
            clearAllCookies();
            localStorage.removeItem(STORAGE_KEY_V4);
            salesUndoStack.length = 0;
            salesRedoStack.length = 0;
            if (window.__rt2Modules) {
              if (window.__rt2Modules.resetOptimizer) window.__rt2Modules.resetOptimizer();
              if (window.__rt2Modules.resetAdAnalysis) window.__rt2Modules.resetAdAnalysis();
              if (window.__rt2Modules.resetRoadToLb) window.__rt2Modules.resetRoadToLb();
              if (window.__rt2Modules.resetSnapshots) window.__rt2Modules.resetSnapshots();
            }
            state = createDefaultState();
            populateSelects();
            applyTheme();
            saveState();
            renderAll();
            updateUndoButton();
            refreshDataModalDiagnostics();
            showToast('All data (tracker, optimizer, ads, road to LB & history) reset', 'warn');
          }
        );
      });

      document.getElementById('exportJsonBtn').addEventListener('click', () => {
        const obj = generateExportJsonObject();
        downloadFile(`rt2-money-trees-v4-${new Date().toISOString().slice(0,10)}.json`, JSON.stringify(obj, null, 2), 'application/json');
        showToast('Exported JSON backup', 'ok');
      });

      document.getElementById('exportTrackerCsvBtn').addEventListener('click', () => {
        const lines = ['ID,Group,Subcategory,GivenRank,Item,Sales,NextMT,UnitsLeft,MT,BMT,EMT,Goal'];
        ITEMS.forEach((it, idx) => {
          const m = computeItemMetrics(it, state.sales[idx]);
          lines.push([
            it.id,
            `"${it.group}"`,
            `"${it.subcat}"`,
            it.rankLabel,
            `"${it.name}"`,
            m.sales,
            m.nextMilestone,
            m.unitsToSell,
            m.mtLevel,
            m.lmtEligible,
            m.bmtBonus,
            state.goals[idx] || 1
          ].join(','));
        });
        downloadFile('rt2-tracker-export.csv', lines.join('\n'), 'text/csv');
        showToast('Exported Tracker CSV', 'ok');
      });

      document.getElementById('exportSellablesCsvBtn').addEventListener('click', () => {
        const lines = ['Subcategory,Group,GivenRank,Buy,Sell,Profit,UnitSize,Demand,InitialMT'];
        SELLABLES_DATA.forEach(s => {
          lines.push([
            `"${s.subcat}"`,
            `"${s.group}"`,
            getRankBadgeLabel(s.subcat),
            s.buy,
            s.sell,
            s.sell - s.buy,
            s.unitSize,
            `"${s.demand}"`,
            s.initMt
          ].join(','));
        });
        downloadFile('rt2-sellables-export.csv', lines.join('\n'), 'text/csv');
        showToast('Exported Sellables CSV', 'ok');
      });

      document.getElementById('copyShareCodeBtn').addEventListener('click', async () => {
        const code = `RT2V4:${buildCompactPayload(state).raw}`;
        document.getElementById('shareCodeTextarea').value = code;
        try {
          await navigator.clipboard.writeText(code);
          showToast('Copied RT2V4 share code to clipboard', 'ok');
        } catch {
          showToast('Share code ready in box', 'ok');
        }
      });

      // File upload & dropzone
      const dropzone = document.getElementById('fileDropzone');
      const fileInput = document.getElementById('importFileInput');
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', e => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        const file = e.dataTransfer.files && e.dataTransfer.files[0];
        if (file) readFileIntoImport(file);
      });
      fileInput.addEventListener('change', e => {
        const file = e.target.files && e.target.files[0];
        if (file) readFileIntoImport(file);
      });

      function readFileIntoImport(file) {
        const reader = new FileReader();
        reader.onload = () => {
          document.getElementById('importTextArea').value = String(reader.result || '');
          previewImportText(document.getElementById('importTextArea').value);
        };
        reader.readAsText(file);
      }

      document.getElementById('previewImportBtn').addEventListener('click', () => {
        previewImportText(document.getElementById('importTextArea').value);
      });

      document.getElementById('applyImportBtn').addEventListener('click', () => {
        if (!stagedImportState) return;
        const strat = document.getElementById('importStrategySelect').value;
        if (strat === 'merge') {
          for (let i = 0; i < ITEMS.length; i++) {
            state.sales[i] = Math.max(Number(state.sales[i]) || 0, Number(stagedImportState.sales[i]) || 0);
            state.goals[i] = Math.max(Number(state.goals[i]) || 1, Number(stagedImportState.goals[i]) || 1);
          }
        } else {
          state.sales = stagedImportState.sales.slice();
          state.goals = stagedImportState.goals.slice();
          state.income = { ...stagedImportState.income, workers: cloneWorkers(stagedImportState.income.workers) };
          state.sim = { ...stagedImportState.sim };
          state.progressMode = stagedImportState.progressMode;
          state.paperQuirk = stagedImportState.paperQuirk;
          state.militaryPass = Boolean(stagedImportState.militaryPass);
          state.easiestLmtOnly = Boolean(stagedImportState.easiestLmtOnly);
          state.storeStats = stagedImportState.storeStats ? { ...stagedImportState.storeStats } : null;
          if (stagedImportState._extras && window.__rt2Modules) {
            const ex = stagedImportState._extras;
            if (ex.optimizer && window.__rt2Modules.setOptimizer) window.__rt2Modules.setOptimizer(ex.optimizer);
            if (ex.adAnalysis && window.__rt2Modules.setAdAnalysis) window.__rt2Modules.setAdAnalysis(ex.adAnalysis);
            if (ex.roadToLb && window.__rt2Modules.setRoadToLb) window.__rt2Modules.setRoadToLb(ex.roadToLb);
            if (ex.snapshots && window.__rt2Modules.setSnapshots) window.__rt2Modules.setSnapshots(ex.snapshots);
          }
        }
        populateSelects();
        saveState();
        renderAll();
        refreshDataModalDiagnostics();
        showToast(`Imported data using "${strat}" strategy`, 'ok');
      });

      // Confirm modal
      document.getElementById('closeConfirmBtn').addEventListener('click', closeConfirm);
      document.getElementById('cancelConfirmBtn').addEventListener('click', closeConfirm);
      document.getElementById('okConfirmBtn').addEventListener('click', () => {
        if (typeof pendingConfirmCb === 'function') pendingConfirmCb();
        closeConfirm();
      });

      // Global Keyboard Shortcuts: Escape, Ctrl+K (Quick Jump), Ctrl+Z (Undo), Ctrl+Y / Cmd+Shift+Z (Redo)
      document.addEventListener('keydown', e => {
        const mod = e.ctrlKey || e.metaKey;
        const keyLow = (e.key || '').toLowerCase();

        if (e.key === 'Escape') {
          closeConfirm();
          closeEasiestPopup();
          closeWorkerModal();
          closeScreenshotModal();
          if (typeof window.closeFlexCardModal === 'function') window.closeFlexCardModal();
          if (typeof window.closeQuickJumpModal === 'function') window.closeQuickJumpModal();
          document.getElementById('dataModal').classList.remove('open');
          return;
        }

        if (mod && keyLow === 'k') {
          e.preventDefault();
          if (typeof window.openQuickJumpModal === 'function') window.openQuickJumpModal();
          return;
        }

        // Skip Undo/Redo shortcuts when typing inside text/number fields
        const activeEl = document.activeElement;
        const tag = activeEl ? activeEl.tagName : '';
        const inpType = (activeEl && activeEl.type) ? String(activeEl.type).toLowerCase() : '';
        const isTyping = tag === 'TEXTAREA' || (tag === 'INPUT' && !['checkbox', 'radio', 'range', 'button', 'submit'].includes(inpType));
        if (isTyping) return;

        if (mod && !e.shiftKey && keyLow === 'z') {
          if (salesUndoStack.length > 0) {
            e.preventDefault();
            window.undoLastSalesAction();
          }
        } else if (mod && (keyLow === 'y' || (e.shiftKey && keyLow === 'z'))) {
          if (salesRedoStack.length > 0) {
            e.preventDefault();
            window.redoLastSalesAction();
          }
        }
      });
    }


    // =========================================================================
    // 8B. STORE LIFETIME STATS DISPLAY
    // =========================================================================
    function renderStoreStats() {
      const grid = document.getElementById('storeStatsGrid');
      const meta = document.getElementById('storeStatsMeta');
      const useBtn = document.getElementById('useStoreAvgHrBtn');
      const clrBtn = document.getElementById('clearStoreStatsBtn');
      if (!grid || !meta || !useBtn || !clrBtn) return;

      const st = state.storeStats;
      if (!st || (st.cashEarned == null && st.timePlayedHours == null && st.customersServed == null)) {
        meta.textContent = '';
        useBtn.disabled = true;
        clrBtn.disabled = true;
        grid.innerHTML = `<div class="muted small" style="grid-column:1/-1;">No in-game stats screenshot imported yet. Click <strong>Import from Screenshot</strong> above to capture Time Played, Cash Earned, Customers Served, and Item Sales directly from RT2&apos;s Game Settings &gt; Stats menu.</div>`;
        return;
      }

      const metaParts = [];
      if (st.gameVersion) metaParts.push(`v${st.gameVersion}`);
      if (st.capturedAt) metaParts.push(`Imported ${new Date(st.capturedAt).toLocaleDateString()}`);
      meta.textContent = metaParts.length ? `(${metaParts.join(' · ')})` : '';

      const avgHr = (st.cashEarned != null && st.timePlayedHours > 0) ? (st.cashEarned / st.timePlayedHours) : null;
      const netCash = (st.cashEarned != null) ? (st.cashEarned - (st.cashSpent || 0) - (st.cashStolen || 0)) : null;

      useBtn.disabled = !(avgHr && avgHr > 0);
      clrBtn.disabled = false;

      const tiles = [];
      if (st.timePlayedHours != null) tiles.push(['Time Played', `${Number(st.timePlayedHours).toLocaleString('en-US', { maximumFractionDigits: 2 })} h`]);
      if (st.cashEarned != null) tiles.push(['Cash Earned', fmtMoney(st.cashEarned)]);
      if (st.cashSpent != null) tiles.push(['Cash Spent', fmtMoney(st.cashSpent)]);
      if (netCash != null) tiles.push(['Net Cash (Lifetime)', fmtMoney(netCash)]);
      if (avgHr != null) tiles.push(['Lifetime Avg / HR', fmtMoney(avgHr)]);
      if (st.cashStolen != null) tiles.push(['Cash Stolen', fmtMoney(st.cashStolen)]);
      if (st.itemsStolen != null) tiles.push(['Items Stolen', fmtNum(st.itemsStolen)]);
      if (st.customersServed != null) tiles.push(['Customers Served', fmtNum(st.customersServed)]);
      if (st.robbersArrested != null) tiles.push(['Robbers Arrested', fmtNum(st.robbersArrested)]);
      if (st.distanceDrivenKm != null) tiles.push(['Distance Driven', `${fmtNum(st.distanceDrivenKm)} km`]);

      grid.innerHTML = tiles.map(([lbl, val]) => `
        <div class="store-stat-tile">
          <div class="lbl">${lbl}</div>
          <div class="val">${val}</div>
        </div>
      `).join('');
    }

    // =========================================================================
    // 8C. IN-GAME STATS SCREENSHOT IMPORT SYSTEM (RT2 v1.9+ CV + OCR + FALLBACK)
    // =========================================================================
    const PARENT_ONLY_HEADERS = new Set([
      'holiday', 'food', 'electronics', 'appliances', 'home goods',
      'instruments', 'tools and equipment', 'tools & equipment',
      'furniture', 'transportation', 'vehicles', 'pets', 'military',
      'items sold', 'stats', 'game settings'
    ]);

    const SUBCAT_ALIASES = {
      'christmas': 'Christmas Tree',
      'christmas tree': 'Christmas Tree',
      'christmas trees': 'Christmas Tree',
      'valentine': 'Valentines Day',
      'valentines': 'Valentines Day',
      'valentines day': 'Valentines Day',
      "valentine's": 'Valentines Day',
      "valentine's day": 'Valentines Day',
      'halloween': 'Halloween',
      'excercise equipment': 'Exercise Equipment',
      'exercise equipment': 'Exercise Equipment',
      'pc peripheral': 'PC Peripherals',
      'pc peripherals': 'PC Peripherals',
      'video games': 'Videogames',
      'videogames': 'Videogames',
      'videogame': 'Videogames',
      'small outdoor': 'Small Outdoor Equipment',
      'large outdoor': 'Large Outdoor Equipment',
      'small power tool': 'Small Power Tools',
      'large power tool': 'Large Power Tools',
      'garden tool': 'Garden Tools',
      'paint supply': 'Paint Supplies',
      'paint': 'Paint Supplies',
      'personal': 'Personal Care',
      'school': 'School Supplies',
      'paper': 'Paper Goods',
      'baked': 'Baked Goods',
      'cold': 'Cold Food',
      'canned': 'Canned Food',
      'boxed': 'Boxed Food',
      'military vehicle': 'Military Vehicles',
      'armored vehicle': 'Armored Vehicles'
    };

    function normalizeTextKey(str) {
      return String(str || '')
        .toLowerCase()
        .replace(/[^a-z0-9&'\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    }

    function levenshtein(a, b) {
      const m = a.length, n = b.length;
      if (!m) return n;
      if (!n) return m;
      const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
      for (let i = 0; i <= m; i++) dp[i][0] = i;
      for (let j = 0; j <= n; j++) dp[0][j] = j;
      for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
          const cost = a[i - 1] === b[j - 1] ? 0 : 1;
          dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        }
      }
      return dp[m][n];
    }

    function matchSubcategoryName(rawText) {
      const key = normalizeTextKey(rawText);
      if (!key || key.length < 2) return { subcat: null, score: 0 };
      if (PARENT_ONLY_HEADERS.has(key)) return { subcat: null, score: 0, isIgnoredHeader: true };
      if (SUBCAT_ALIASES[key]) return { subcat: SUBCAT_ALIASES[key], score: 1.0 };

      let bestSubcat = null;
      let bestScore = 0;
      for (const sg of SUBCAT_META) {
        const target = normalizeTextKey(sg.subcat);
        if (key === target) return { subcat: sg.subcat, score: 1.0 };
        if (key.includes(target) && target.length >= 4) {
          const sc = Math.max(0.86, target.length / key.length);
          if (sc > bestScore) { bestScore = sc; bestSubcat = sg.subcat; }
        }
        const dist = levenshtein(key, target);
        const maxLen = Math.max(key.length, target.length);
        const sim = 1 - dist / maxLen;
        if (sim > bestScore) { bestScore = sim; bestSubcat = sg.subcat; }
      }
      return bestScore >= 0.56 ? { subcat: bestSubcat, score: bestScore } : { subcat: null, score: bestScore };
    }

    function getValidMilestonesForSubcat(subcatName, maxTier = 20) {
      const sg = SUBCAT_META.find(s => s.subcat === subcatName);
      if (!sg) return [];
      const set = [];
      let stepFloor = sg.initMt;
      for (let t = 1; t <= maxTier; t++) {
        const powFloor = Math.floor(sg.initMt * Math.pow(2.5, t - 1));
        const powRound = Math.round(sg.initMt * Math.pow(2.5, t - 1));
        if (t === 1) stepFloor = sg.initMt;
        else stepFloor = Math.floor(stepFloor * 2.5);
        set.push({ tier: t, value: powRound, alts: [powFloor, powRound, stepFloor] });
      }
      return set;
    }

    function validateRowMilestone(subcatName, sales, nextMt, barFillPct, clipped) {
      const sg = SUBCAT_META.find(s => s.subcat === subcatName);
      if (clipped) {
        return { level: 'clipped', label: '⚠ Clipped', reason: 'Row is partially cut off at the top/bottom edge.', suggestNext: null };
      }
      if (sales == null || Number.isNaN(sales)) {
        return { level: 'clipped', label: '✖ Unread', reason: 'Enter or verify the sales count.', suggestNext: null };
      }
      if (!sg) {
        return { level: 'warn', label: '⚠ No Subcat', reason: 'Assign a subcategory to validate milestone.', suggestNext: null };
      }
      const msList = getValidMilestonesForSubcat(subcatName, 20);
      if (nextMt == null || nextMt <= 0) {
        // Infer next milestone from sales
        let inferred = msList[0].value;
        for (const m of msList) {
          if (sales < m.value) { inferred = m.value; break; }
        }
        return { level: 'warn', label: '⚠ Check Next', reason: `Next milestone missing. Suggested: ${fmtNum(inferred)}`, suggestNext: inferred };
      }

      // Check exact/near match against milestone table (±3 tolerance for FLOOR/ROUND variants)
      let matched = msList.find(m => m.alts.some(a => Math.abs(a - nextMt) <= 3));
      if (!matched) {
        // Find nearest milestone for 1-click fix
        let closest = msList[0];
        let bestDiff = Infinity;
        for (const m of msList) {
          const relDiff = Math.abs(m.value - nextMt) / Math.max(1, m.value);
          const editDiff = levenshtein(String(nextMt), String(m.value));
          const metric = Math.min(relDiff, editDiff * 0.12);
          if (metric < bestDiff) { bestDiff = metric; closest = m; }
        }
        if (bestDiff <= 0.25) {
          return {
            level: 'warn',
            label: '⚠ Check Next',
            reason: `Denominator ${fmtNum(nextMt)} does not match ${subcatName} milestones. Closest: ${fmtNum(closest.value)} (${closest.tier} MT).`,
            suggestNext: closest.value
          };
        }
        return {
          level: 'warn',
          label: '⚠ Unusual Next',
          reason: `Denominator ${fmtNum(nextMt)} doesn't match ${subcatName} (Init ${fmtNum(sg.initMt)}).`,
          suggestNext: null
        };
      }

      const prevVal = matched.tier === 1 ? 0 : Math.floor(sg.initMt * Math.pow(2.5, matched.tier - 2));
      if (sales >= matched.alts[1] + 5) {
        return {
          level: 'warn',
          label: '⚠ Sales ≥ Next',
          reason: `Sales (${fmtNum(sales)}) is at or above next milestone (${fmtNum(matched.value)}). Check digits.`,
          suggestNext: null
        };
      }
      if (matched.tier > 1 && sales < prevVal - 5) {
        return {
          level: 'warn',
          label: '⚠ Sales < Prev',
          reason: `For ${fmtNum(matched.value)} (${matched.tier} MT), sales should be at least ${fmtNum(prevVal)}.`,
          suggestNext: null
        };
      }

      // Cross-check visual progress bar fill ratio if measured
      if (barFillPct != null && barFillPct > 0.02 && matched.value > 0) {
        const expected = sales / matched.value;
        if (Math.abs(expected - barFillPct) > 0.16) {
          return {
            level: 'warn',
            label: '⚠ Bar Mismatch',
            reason: `OCR gives ${(expected * 100).toFixed(1)}% progress, but green bar looks ~${(barFillPct * 100).toFixed(1)}%.`,
            suggestNext: null
          };
        }
      }

      return {
        level: 'ok',
        label: `✔ Valid (${matched.tier} MT target)`,
        reason: `Exact milestone match for ${subcatName}.`,
        suggestNext: null
      };
    }

    function cleanOcrInteger(str) {
      if (!str) return null;
      let s = String(str)
        .replace(/[OoQD]/g, '0')
        .replace(/[Il|!]/g, '1')
        .replace(/[Ss]/g, '5')
        .replace(/[Bb]/g, '8')
        .replace(/[^0-9]/g, '');
      if (!s) return null;
      const n = parseInt(s, 10);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }

    function cleanOcrFloat(str) {
      if (!str) return null;
      let s = String(str)
        .replace(/[Oo]/g, '0')
        .replace(/[Il|]/g, '1')
        .replace(/[^0-9.]/g, '');
      const parts = s.split('.');
      if (parts.length > 2) s = parts[0] + '.' + parts.slice(1).join('');
      const n = parseFloat(s);
      return Number.isFinite(n) && n >= 0 ? n : null;
    }

    // Tesseract.js v5 Lazy Loader (jsDelivr primary -> unpkg fallback)
    let tesseractWorker = null;
    let tesseractLoadPromise = null;
    let ocrEngineState = 'idle'; // idle | loading | ready | offline

    function setOcrStatus(stateName, text, progress = '') {
      ocrEngineState = stateName;
      const dot = document.getElementById('ssOcrDot');
      const txt = document.getElementById('ssOcrStatusText');
      const prog = document.getElementById('ssOcrProgressText');
      if (dot) {
        dot.className = 'storage-dot ' + (stateName === 'ready' ? '' : (stateName === 'offline' ? 'err' : 'warn'));
      }
      if (txt) txt.textContent = text;
      if (prog) prog.textContent = progress;
    }

    function loadScriptUrl(url) {
      return new Promise((resolve, reject) => {
        const el = document.createElement('script');
        el.src = url;
        el.async = true;
        const timer = setTimeout(() => reject(new Error('Script load timeout')), 12000);
        el.onload = () => { clearTimeout(timer); resolve(); };
        el.onerror = () => { clearTimeout(timer); reject(new Error('Failed to load ' + url)); };
        document.head.appendChild(el);
      });
    }

    async function ensureTesseractWorker(forceRetry = false) {
      if (tesseractWorker && !forceRetry) return tesseractWorker;
      if (tesseractLoadPromise && !forceRetry) return tesseractLoadPromise;

      tesseractLoadPromise = (async () => {
        setOcrStatus('loading', 'OCR Engine: Loading Tesseract.js…', 'Downloading script…');
        if (typeof window.Tesseract === 'undefined') {
          try {
            await loadScriptUrl('https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js');
          } catch {
            await loadScriptUrl('https://unpkg.com/tesseract.js@5/dist/tesseract.min.js');
          }
        }
        if (typeof window.Tesseract === 'undefined' || !window.Tesseract.createWorker) {
          throw new Error('Tesseract.js unavailable');
        }
        setOcrStatus('loading', 'OCR Engine: Initializing English model…', 'First run downloads ~10 MB');
        const worker = await window.Tesseract.createWorker('eng', 1, {
          logger: m => {
            if (m && m.status) {
              const pct = typeof m.progress === 'number' ? ` ${Math.round(m.progress * 100)}%` : '';
              setOcrStatus('loading', `OCR Engine: ${m.status}${pct}`, '');
            }
          }
        });
        tesseractWorker = worker;
        setOcrStatus('ready', 'OCR Engine: Ready (Tesseract.js v5)', 'Client-side local processing');
        return worker;
      })();

      try {
        return await tesseractLoadPromise;
      } catch (err) {
        tesseractLoadPromise = null;
        tesseractWorker = null;
        setOcrStatus('offline', 'OCR Engine: Offline / Blocked', 'Visual crop & Paste Raw OCR Text active');
        throw err;
      }
    }

    // Screenshot Queue State
    const ssState = {
      queue: [], // { id, name, file, imgEl, width, height, url, status, overlayData, summaryText, sections }
      selectedShotId: null,
      showOverlay: false,
      showMask: false,
      nextSectionUid: 1,
      nextRowUid: 1,
      nextShotUid: 1,
      summary: {
        timePlayedHours: null,
        cashEarned: null,
        cashSpent: null,
        cashStolen: null,
        itemsStolen: null,
        customersServed: null,
        robbersArrested: null,
        distanceDrivenKm: null,
        gameVersion: ''
      },
      hasSummary: false,
      sections: [] // { uid, shotName, headerCropUrl, headerMaskUrl, rawHeaderText, subcat, startOffset, matchScore, rows: [...] }
    };

    // Pure-JS Canvas Segmenter tuned to Retail Tycoon 2 v1.9+ Stats UI
    function detectStatsPanelBounds(imgData, autoCrop = true) {
      const { data, width: W, height: H } = imgData;
      if (!autoCrop) return { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };

      const rowHits = new Float32Array(H);
      for (let y = 0; y < H; y++) {
        let cnt = 0;
        const rowBase = y * W * 4;
        for (let x = 0; x < W; x++) {
          const i = rowBase + x * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r < 48 && g < 88 && b < 54) cnt++;
        }
        rowHits[y] = cnt / W;
      }

      const longestRun = (arr, thresh) => {
        let best = { a: 0, b: arr.length - 1, len: 0 };
        let start = -1;
        for (let i = 0; i < arr.length; i++) {
          if (arr[i] > thresh) {
            if (start < 0) start = i;
          } else if (start >= 0) {
            if (i - start > best.len) best = { a: start, b: i - 1, len: i - start };
            start = -1;
          }
        }
        if (start >= 0 && arr.length - start > best.len) {
          best = { a: start, b: arr.length - 1, len: arr.length - start };
        }
        return best;
      };

      const yRun = longestRun(rowHits, 0.52);
      if (yRun.len < H * 0.30) return { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };

      const colHits = new Float32Array(W);
      const ySpan = Math.max(1, yRun.b - yRun.a + 1);
      for (let x = 0; x < W; x++) {
        let cnt = 0;
        for (let y = yRun.a; y <= yRun.b; y++) {
          const i = (y * W + x) * 4;
          const r = data[i], g = data[i + 1], b = data[i + 2];
          if (r < 48 && g < 88 && b < 54) cnt++;
        }
        colHits[x] = cnt / ySpan;
      }

      const xRun = longestRun(colHits, 0.52);
      if (xRun.len < W * 0.35) return { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };

      return { x0: xRun.a, y0: yRun.a, x1: xRun.b, y1: yRun.b };
    }

    function segmentRt2Panel(imgEl, autoCrop = true) {
      const fullCanvas = document.createElement('canvas');
      fullCanvas.width = imgEl.naturalWidth || imgEl.width;
      fullCanvas.height = imgEl.naturalHeight || imgEl.height;
      const fctx = fullCanvas.getContext('2d', { willReadFrequently: true });
      fctx.drawImage(imgEl, 0, 0);
      const fullData = fctx.getImageData(0, 0, fullCanvas.width, fullCanvas.height);
      const bounds = detectStatsPanelBounds(fullData, autoCrop);

      const pw = bounds.x1 - bounds.x0 + 1;
      const ph = bounds.y1 - bounds.y0 + 1;

      const panelCanvas = document.createElement('canvas');
      panelCanvas.width = pw;
      panelCanvas.height = ph;
      const pctx = panelCanvas.getContext('2d', { willReadFrequently: true });
      pctx.drawImage(fullCanvas, bounds.x0, bounds.y0, pw, ph, 0, 0, pw, ph);
      const pd = pctx.getImageData(0, 0, pw, ph).data;

      // Classify each scanline inside panel (ignoring outer 2% border & right scrollbar)
      const xL = Math.floor(pw * 0.02);
      const xR = Math.floor(pw * 0.96);
      const spanX = Math.max(1, xR - xL);
      const classes = new Array(ph);

      for (let y = 0; y < ph; y++) {
        let grayBg = 0, barBg = 0, wTxt = 0, gTxt = 0;
        const rowOff = y * pw * 4;
        for (let x = xL; x < xR; x++) {
          const i = rowOff + x * 4;
          const r = pd[i], g = pd[i + 1], b = pd[i + 2];
          if (r >= 16 && r <= 46 && g >= 16 && g <= 46 && b >= 16 && b <= 46 && Math.abs(r - g) < 12 && Math.abs(g - b) < 12) grayBg++;
          if (g - r >= 15 && g >= 30 && g <= 125 && r < 35) barBg++;
          if (r > 160 && g > 160 && b > 160) wTxt++;
          if (g > 130 && g - r > 50 && g - b > 18) gTxt++;
        }
        const fGray = grayBg / spanX;
        const fBar = barBg / spanX;
        const fWT = wTxt / spanX;
        const fGT = gTxt / spanX;

        if (fGray > 0.68 && fBar < 0.05) classes[y] = 'H';
        else if (fBar > 0.06) classes[y] = 'I';
        else if (fWT > 0.012 || fGT > 0.010) classes[y] = 'T';
        else classes[y] = '.';
      }

      // Group contiguous runs
      const rawRuns = [];
      let i = 0;
      while (i < ph) {
        const c = classes[i];
        let j = i;
        while (j + 1 < ph && classes[j + 1] === c) j++;
        rawRuns.push({ type: c, y0: i, y1: j, h: j - i + 1 });
        i = j + 1;
      }

      // Merge adjacent 'H' bands separated by <= 2px noise
      const merged = [];
      for (const r of rawRuns) {
        const prev = merged[merged.length - 1];
        if (prev && r.type === 'H' && prev.type === 'H' && r.y0 - prev.y1 <= 3) {
          prev.y1 = r.y1; prev.h = prev.y1 - prev.y0 + 1;
        } else {
          merged.push({ ...r });
        }
      }

      // Keep meaningful H (>= 16px) and I (>= 10px) and T (>= 6px) bands
      const bands = merged.filter(b =>
        (b.type === 'H' && b.h >= 16) ||
        (b.type === 'I' && b.h >= 10) ||
        (b.type === 'T' && b.h >= 7)
      );

      // Determine where "Items Sold" begins (first H band, or T band containing white+green paired text below a title gap)
      const firstHeaderIdx = bands.findIndex(b => b.type === 'H');
      const firstItemIdx = bands.findIndex(b => b.type === 'I');
      const splitIdx = firstHeaderIdx >= 0 ? firstHeaderIdx : (firstItemIdx >= 0 ? firstItemIdx : bands.length);

      const summaryBands = bands.slice(0, splitIdx).filter(b => b.type === 'T');
      const itemsBands = bands.slice(splitIdx);

      // Split touching I-blocks into individual item rows by vertical text density in [7.5%..72%] width
      const txtX0 = Math.floor(pw * 0.075);
      const txtX1 = Math.floor(pw * 0.72);
      const txtW = Math.max(1, txtX1 - txtX0);

      const elements = []; // ordered list of { kind: 'header'|'row', y0, y1, clipped, barFillPct }

      for (const band of itemsBands) {
        if (band.type === 'H') {
          elements.push({ kind: 'header', y0: band.y0, y1: band.y1 });
        } else if (band.type === 'I') {
          const density = new Float32Array(band.h);
          for (let ry = 0; ry < band.h; ry++) {
            let cnt = 0;
            const rowOff = (band.y0 + ry) * pw * 4;
            for (let x = txtX0; x < txtX1; x++) {
              const p = rowOff + x * 4;
              const r = pd[p], g = pd[p + 1], b = pd[p + 2];
              if ((r > 155 && g > 155 && b > 155) || (g > 130 && g - r > 50 && g - b > 18)) cnt++;
            }
            density[ry] = cnt / txtW;
          }
          const tRuns = [];
          let ry = 0;
          while (ry < band.h) {
            if (density[ry] > 0.008) {
              let rj = ry;
              while (rj + 1 < band.h && density[rj + 1] > 0.008) rj++;
              if (rj - ry + 1 >= 6) tRuns.push({ a: ry, b: rj, th: rj - ry + 1 });
              ry = rj + 1;
            } else {
              ry++;
            }
          }
          if (tRuns.length === 0) {
            elements.push({ kind: 'row', y0: band.y0, y1: band.y1, textH: band.h, clipped: band.h < 18, barFillPct: null });
          } else {
            for (let k = 0; k < tRuns.length; k++) {
              const tr = tRuns[k];
              const topE = k === 0 ? band.y0 : band.y0 + Math.floor((tRuns[k - 1].b + tr.a) / 2);
              const botE = k === tRuns.length - 1 ? band.y1 : band.y0 + Math.floor((tr.b + tRuns[k + 1].a) / 2);
              const touchesBot = (botE - (band.y0 + tr.b)) < 4;
              const barPct = measureRowBarFillPct(pd, pw, topE, botE);
              elements.push({ kind: 'row', y0: topE, y1: botE, textH: tr.th, clipped: touchesBot, barFillPct: barPct });
            }
          }
        } else if (band.type === 'T') {
          // Could be an unfilled item row (0 / 10,000) under a subcategory header
          elements.push({ kind: 'row', y0: band.y0, y1: band.y1, textH: band.h, clipped: false, barFillPct: 0 });
        }
      }

      // Refine clipped detection using median text height across rows
      const rowTextHeights = elements.filter(e => e.kind === 'row' && !e.clipped).map(e => e.textH);
      const medTextH = rowTextHeights.length ? rowTextHeights.sort((a, b) => a - b)[Math.floor(rowTextHeights.length / 2)] : 0;
      if (medTextH > 10) {
        for (const e of elements) {
          if (e.kind === 'row' && e.textH < medTextH * 0.78) {
            e.clipped = true;
          }
        }
      }

      // Footer crop for game version (right below panel.y1)
      let footerCanvas = null;
      if (bounds.y1 + 10 < fullCanvas.height) {
        const fy0 = bounds.y1 + 1;
        const fy1 = Math.min(fullCanvas.height - 1, bounds.y1 + Math.max(24, Math.floor(ph * 0.08)));
        footerCanvas = document.createElement('canvas');
        footerCanvas.width = Math.floor(pw * 0.5);
        footerCanvas.height = fy1 - fy0 + 1;
        footerCanvas.getContext('2d').drawImage(
          fullCanvas,
          bounds.x0 + Math.floor(pw * 0.25), fy0,
          footerCanvas.width, footerCanvas.height,
          0, 0,
          footerCanvas.width, footerCanvas.height
        );
      }

      // Summary stats crop canvas (from top of panel to bottom of last summary band)
      let summaryCanvas = null;
      if (summaryBands.length > 0) {
        const sy0 = Math.max(0, summaryBands[0].y0 - 4);
        const sy1 = Math.min(ph - 1, summaryBands[summaryBands.length - 1].y1 + 6);
        // Stop before "Items Sold" if last summary band is far below others
        let endY = sy1;
        if (summaryBands.length >= 2) {
          const last = summaryBands[summaryBands.length - 1];
          const prev = summaryBands[summaryBands.length - 2];
          if (last.y0 - prev.y1 > 28 && last.h > prev.h * 1.15) {
            endY = prev.y1 + 6;
          }
        }
        if (endY > sy0 + 20) {
          summaryCanvas = makeCleanTextMask(panelCanvas, 0, sy0, Math.floor(pw * 0.85), endY - sy0 + 1, 'both', 2.5);
        }
      }

      return {
        fullCanvas,
        panelCanvas,
        bounds,
        pw,
        ph,
        elements,
        summaryCanvas,
        footerCanvas
      };
    }

    function measureRowBarFillPct(pd, pw, y0, y1) {
      const h = y1 - y0 + 1;
      const sampleYs = [];
      for (const dy of [1, 2]) {
        if (y0 + dy <= y1) sampleYs.push(y0 + dy);
      }
      if (h > 26 && y1 - 2 >= y0) sampleYs.push(y1 - 2);
      const maxX = Math.floor(pw * 0.845);
      let bestLen = 0;

      for (const sy of sampleYs) {
        const rowOff = sy * pw * 4;
        let start = -1;
        for (let x = 0; x < Math.min(25, maxX); x++) {
          const i = rowOff + x * 4;
          const r = pd[i], g = pd[i + 1];
          if (g - r >= 15 && g >= 30 && g <= 125 && r < 35) { start = x; break; }
        }
        if (start >= 0) {
          let end = start;
          while (end + 1 < maxX) {
            const i = rowOff + (end + 1) * 4;
            const r = pd[i], g = pd[i + 1];
            if (g - r >= 15 && g >= 30 && g <= 125 && r < 35) end++;
            else break;
          }
          if (end - start + 1 > bestLen) bestLen = end - start + 1;
        }
      }

      if (bestLen <= 0) return 0;
      const trackWidth = pw * 0.827;
      return Math.min(1, bestLen / trackWidth);
    }

    function makeCleanTextMask(srcCanvas, sx, sy, sw, sh, channel = 'both', scale = 3, pad = 10) {
      const tmp = document.createElement('canvas');
      tmp.width = Math.max(1, sw);
      tmp.height = Math.max(1, sh);
      const tctx = tmp.getContext('2d', { willReadFrequently: true });
      tctx.drawImage(srcCanvas, sx, sy, sw, sh, 0, 0, sw, sh);
      const id = tctx.getImageData(0, 0, sw, sh);
      const d = id.data;

      for (let i = 0; i < d.length; i += 4) {
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const isWhite = (r > 155 && g > 155 && b > 155 && Math.abs(r - g) < 35 && Math.abs(g - b) < 35);
        const isGreen = (g > 135 && (g - r) > 50 && (g - b) > 15);
        const hit = channel === 'white' ? isWhite : (channel === 'green' ? isGreen : (isWhite || isGreen));
        // Crisp black text on pure white background for Tesseract
        const v = hit ? 0 : 255;
        d[i] = v; d[i + 1] = v; d[i + 2] = v; d[i + 3] = 255;
      }
      tctx.putImageData(id, 0, 0);

      const out = document.createElement('canvas');
      out.width = Math.round(sw * scale) + pad * 2;
      out.height = Math.round(sh * scale) + pad * 2;
      const octx = out.getContext('2d');
      octx.fillStyle = '#FFFFFF';
      octx.fillRect(0, 0, out.width, out.height);
      octx.imageSmoothingEnabled = false;
      octx.drawImage(tmp, pad, pad, Math.round(sw * scale), Math.round(sh * scale));
      return out;
    }

    // Isolate white sales crop (removing diagonal '/' slash) & green next milestone crop separately!
    function buildDualChannelRowCrops(panelCanvas, y0, y1) {
      const pw = panelCanvas.width;
      const rh = Math.max(1, y1 - y0 + 1);
      const xStart = Math.floor(pw * 0.068);
      const xEnd = Math.floor(pw * 0.76);
      const cw = Math.max(1, xEnd - xStart);

      const rawCanvas = document.createElement('canvas');
      rawCanvas.width = Math.floor(pw * 0.74);
      rawCanvas.height = rh;
      rawCanvas.getContext('2d').drawImage(panelCanvas, 0, y0, rawCanvas.width, rh, 0, 0, rawCanvas.width, rh);

      const work = document.createElement('canvas');
      work.width = cw;
      work.height = rh;
      const wctx = work.getContext('2d', { willReadFrequently: true });
      wctx.drawImage(panelCanvas, xStart, y0, cw, rh, 0, 0, cw, rh);
      const d = wctx.getImageData(0, 0, cw, rh).data;

      // Locate white and green column occupancy
      const whiteCol = new Uint8Array(cw);
      const greenCol = new Uint8Array(cw);
      for (let y = 0; y < rh; y++) {
        const ro = y * cw * 4;
        for (let x = 0; x < cw; x++) {
          const i = ro + x * 4;
          const r = d[i], g = d[i + 1], b = d[i + 2];
          if (r > 155 && g > 155 && b > 155 && Math.abs(r - g) < 35 && Math.abs(g - b) < 35) whiteCol[x] = 1;
          if (g > 135 && (g - r) > 50 && (g - b) > 15) greenCol[x] = 1;
        }
      }

      let greenFirst = -1, greenLast = -1;
      for (let x = 0; x < cw; x++) {
        if (greenCol[x]) { if (greenFirst < 0) greenFirst = x; greenLast = x; }
      }

      // Limit white search strictly to the left of greenFirst (if green text was detected)
      const whiteMaxX = greenFirst > 12 ? greenFirst - 2 : cw - 1;
      const whiteRuns = [];
      let wx = 0;
      while (wx <= whiteMaxX) {
        if (whiteCol[wx]) {
          let wj = wx;
          while (wj + 1 <= whiteMaxX && whiteCol[wj + 1]) wj++;
          whiteRuns.push({ a: wx, b: wj });
          wx = wj + 1;
        } else wx++;
      }

      // Detect and strip trailing diagonal '/' slash glyph from white runs
      let salesEndX = whiteRuns.length ? whiteRuns[whiteRuns.length - 1].b : Math.floor(cw * 0.48);
      if (whiteRuns.length >= 2) {
        const last = whiteRuns[whiteRuns.length - 1];
        const prev = whiteRuns[whiteRuns.length - 2];
        const gap = last.a - prev.b;
        const lastW = last.b - last.a + 1;
        if (gap >= 3 && lastW >= 5 && lastW <= Math.max(18, rh * 0.65)) {
          // Check diagonal '/' signature: top-right & bottom-left filled, top-left & bottom-right mostly empty
          let tl = 0, tr = 0, bl = 0, br = 0, n = 0;
          let minY = rh, maxY = -1;
          for (let y = 0; y < rh; y++) {
            for (let x = last.a; x <= last.b; x++) {
              const i = (y * cw + x) * 4;
              if (d[i] > 155 && d[i + 1] > 155 && d[i + 2] > 155) {
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          const midY = (minY + maxY) / 2;
          const midX = (last.a + last.b) / 2;
          for (let y = minY; y <= maxY; y++) {
            for (let x = last.a; x <= last.b; x++) {
              const i = (y * cw + x) * 4;
              if (d[i] > 155 && d[i + 1] > 155 && d[i + 2] > 155) {
                n++;
                if (y < midY && x < midX) tl++;
                else if (y < midY && x >= midX) tr++;
                else if (y >= midY && x < midX) bl++;
                else br++;
              }
            }
          }
          if (n > 0 && ((tr + bl) / n > 0.65 || (greenFirst >= 0 && greenFirst - last.b < Math.max(20, rh * 0.7)))) {
            salesEndX = prev.b + 2;
          }
        }
      }

      const salesCrop = makeCleanTextMask(work, 0, 0, Math.min(cw, Math.max(8, salesEndX + 2)), rh, 'white', 3.5, 10);
      const nextCrop = greenFirst >= 0 && greenLast > greenFirst
        ? makeCleanTextMask(work, Math.max(0, greenFirst - 3), 0, Math.min(cw - Math.max(0, greenFirst - 3), (greenLast - greenFirst) + 8), rh, 'green', 3.5, 10)
        : null;
      const combinedMask = makeCleanTextMask(work, 0, 0, cw, rh, 'both', 2.5, 8);

      return {
        rawCropUrl: rawCanvas.toDataURL('image/png'),
        maskCropUrl: combinedMask.toDataURL('image/png'),
        salesCrop,
        nextCrop,
        combinedMask
      };
    }

    function drawOverlayPreview(shot) {
      const wrap = document.getElementById('ssOverlayWrap');
      const canvas = document.getElementById('ssOverlayCanvas');
      if (!wrap || !canvas || !shot || !shot.overlayData) {
        if (wrap) wrap.classList.add('hidden');
        return;
      }
      if (!ssState.showOverlay) {
        wrap.classList.add('hidden');
        return;
      }
      const { fullCanvas, bounds, elements } = shot.overlayData;
      canvas.width = fullCanvas.width;
      canvas.height = fullCanvas.height;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(fullCanvas, 0, 0);

      // Panel box (cyan)
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.strokeRect(bounds.x0, bounds.y0, bounds.x1 - bounds.x0 + 1, bounds.y1 - bounds.y0 + 1);

      for (const el of elements) {
        if (el.kind === 'header') {
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 2;
          ctx.strokeRect(bounds.x0 + 4, bounds.y0 + el.y0, (bounds.x1 - bounds.x0) - 8, el.y1 - el.y0 + 1);
        } else {
          ctx.strokeStyle = el.clipped ? '#f87171' : '#34d399';
          ctx.setLineDash(el.clipped ? [6, 4] : []);
          ctx.lineWidth = 2;
          ctx.strokeRect(bounds.x0 + 4, bounds.y0 + el.y0, (bounds.x1 - bounds.x0) - 8, el.y1 - el.y0 + 1);
          ctx.setLineDash([]);
        }
      }
      wrap.classList.remove('hidden');
    }

    function parseSummaryStatsText(text) {
      const found = {};
      const lines = String(text || '').split(/\r?\n/);
      const grabNum = (line) => {
        const m = line.match(/[:$]\s*([0-9][0-9,.\s]*)/) || line.match(/([0-9][0-9,.]+)\s*(?:h|km)?\s*$/i);
        return m ? cleanOcrInteger(m[1]) : null;
      };
      const grabFloat = (line) => {
        const m = line.match(/[:]\s*([0-9][0-9,.]*)/) || line.match(/([0-9]+\.[0-9]+)\s*h/i);
        return m ? cleanOcrFloat(m[1]) : null;
      };
      for (const line of lines) {
        const low = line.toLowerCase();
        if (low.includes('time') && (low.includes('play') || low.includes('store'))) {
          const v = grabFloat(line);
          if (v != null && v > 0) found.timePlayedHours = v;
        } else if (low.includes('cash') && low.includes('earn')) {
          const v = grabNum(line);
          if (v != null) found.cashEarned = v;
        } else if (low.includes('cash') && low.includes('spent')) {
          const v = grabNum(line);
          if (v != null) found.cashSpent = v;
        } else if (low.includes('cash') && low.includes('stol')) {
          const v = grabNum(line);
          if (v != null) found.cashStolen = v;
        } else if (low.includes('item') && low.includes('stol')) {
          const v = grabNum(line);
          if (v != null) found.itemsStolen = v;
        } else if (low.includes('customer') || low.includes('serv')) {
          const v = grabNum(line);
          if (v != null) found.customersServed = v;
        } else if (low.includes('robber') || low.includes('arrest')) {
          const v = grabNum(line);
          if (v != null) found.robbersArrested = v;
        } else if (low.includes('dist') || low.includes('driv') || /\bkm\b/i.test(low)) {
          const v = grabNum(line);
          if (v != null) found.distanceDrivenKm = v;
        }
        const verM = line.match(/\b(\d+\.\d+\.\d+(?:\.\d+)?)\b/);
        if (verM && !found.gameVersion) found.gameVersion = verM[1];
      }
      return found;
    }

    async function processQueuedScreenshots() {
      const scanMode = document.getElementById('ssScanModeSelect').value;
      const autoCrop = document.getElementById('ssAutoCropChk').checked;
      const carrySubcat = document.getElementById('ssCarrySubcatChk').checked;

      let worker = null;
      if (scanMode === 'auto') {
        try {
          worker = await ensureTesseractWorker(false);
        } catch {
          showToast('OCR CDN unreachable — continuing with visual crop & bar estimator. You can also Paste Raw OCR Text.', 'warn');
        }
      }

      ssState.sections = [];
      let lastKnownSubcat = null;
      let lastKnownItemCount = 0;

      for (let sIdx = 0; sIdx < ssState.queue.length; sIdx++) {
        const shot = ssState.queue[sIdx];
        shot.status = 'Segmenting…';
        renderShotQueue();

        const seg = segmentRt2Panel(shot.imgEl, autoCrop);
        shot.overlayData = seg;

        // 1. Summary stats OCR
        if (worker && seg.summaryCanvas) {
          shot.status = 'Reading Stats…';
          renderShotQueue();
          try {
            await worker.setParameters({
              tessedit_pageseg_mode: Tesseract.PSM.SINGLE_BLOCK,
              tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789$:.,()% -'
            });
            const res = await worker.recognize(seg.summaryCanvas);
            const parsedSum = parseSummaryStatsText(res.data.text);
            if (Object.keys(parsedSum).length > 0) {
              Object.assign(ssState.summary, parsedSum);
              ssState.hasSummary = true;
            }
          } catch {}
        }

        // 2. Footer version OCR
        if (worker && seg.footerCanvas && !ssState.summary.gameVersion) {
          try {
            await worker.setParameters({
              tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
              tessedit_char_whitelist: '0123456789.'
            });
            const fRes = await worker.recognize(seg.footerCanvas);
            const vm = (fRes.data.text || '').match(/\b\d+\.\d+\.\d+(?:\.\d+)?\b/);
            if (vm) {
              ssState.summary.gameVersion = vm[0];
              ssState.hasSummary = true;
            }
          } catch {}
        }

        // 3. Elements: Headers & Item rows
        let currentSection = null;
        let rowCountInShot = 0;
        for (let eIdx = 0; eIdx < seg.elements.length; eIdx++) {
          const el = seg.elements[eIdx];
          if (el.kind === 'header') {
            const hRaw = document.createElement('canvas');
            hRaw.width = Math.floor(seg.pw * 0.7);
            hRaw.height = el.y1 - el.y0 + 1;
            hRaw.getContext('2d').drawImage(seg.panelCanvas, 0, el.y0, hRaw.width, hRaw.height, 0, 0, hRaw.width, hRaw.height);
            const hMask = makeCleanTextMask(seg.panelCanvas, 0, el.y0, Math.floor(seg.pw * 0.65), el.y1 - el.y0 + 1, 'white', 3, 8);

            let rawHeaderText = '';
            let match = { subcat: null, score: 0 };
            if (worker) {
              shot.status = `Reading Header (${eIdx + 1}/${seg.elements.length})…`;
              renderShotQueue();
              try {
                await worker.setParameters({
                  tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
                  tessedit_char_whitelist: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&\'- '
                });
                const hRes = await worker.recognize(hMask);
                rawHeaderText = (hRes.data.text || '').trim();
                match = matchSubcategoryName(rawHeaderText);
              } catch {}
            }

            currentSection = {
              uid: ssState.nextSectionUid++,
              shotName: shot.name,
              headerCropUrl: hRaw.toDataURL('image/png'),
              headerMaskUrl: hMask.toDataURL('image/png'),
              rawHeaderText,
              subcat: match.subcat || '',
              matchScore: match.score,
              startOffset: 0,
              rows: []
            };
            ssState.sections.push(currentSection);
            if (match.subcat) {
              lastKnownSubcat = match.subcat;
              lastKnownItemCount = 0;
            }
          } else {
            // Item row
            if (!currentSection) {
              const carried = (carrySubcat && lastKnownSubcat) ? lastKnownSubcat : '';
              const carriedOffset = (carrySubcat && lastKnownSubcat) ? lastKnownItemCount : 0;
              currentSection = {
                uid: ssState.nextSectionUid++,
                shotName: shot.name,
                headerCropUrl: null,
                headerMaskUrl: null,
                rawHeaderText: carried ? `(continued from ${carried})` : '(no header visible)',
                subcat: carried,
                matchScore: carried ? 0.9 : 0,
                startOffset: carriedOffset,
                rows: []
              };
              ssState.sections.push(currentSection);
            }

            const crops = buildDualChannelRowCrops(seg.panelCanvas, el.y0, el.y1);
            let salesVal = null;
            let nextVal = null;

            if (worker && !el.clipped) {
              shot.status = `Reading Row ${rowCountInShot + 1}…`;
              renderShotQueue();
              try {
                await worker.setParameters({
                  tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
                  tessedit_char_whitelist: '0123456789,'
                });
                const sr = await worker.recognize(crops.salesCrop);
                salesVal = cleanOcrInteger(sr.data.text);
                if (crops.nextCrop) {
                  const nr = await worker.recognize(crops.nextCrop);
                  nextVal = cleanOcrInteger(nr.data.text);
                }
                // Fallback combined pass if either failed
                if (salesVal == null || nextVal == null) {
                  await worker.setParameters({
                    tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
                    tessedit_char_whitelist: '0123456789,/'
                  });
                  const cr = await worker.recognize(crops.combinedMask);
                  const pair = (cr.data.text || '').split('/');
                  if (pair.length >= 2) {
                    if (salesVal == null) salesVal = cleanOcrInteger(pair[0]);
                    if (nextVal == null) nextVal = cleanOcrInteger(pair[1]);
                  }
                }
              } catch {}
            } else if (worker && el.clipped) {
              // Still try reading clipped row lightly as a hint while keeping it unchecked!
              try {
                await worker.setParameters({
                  tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE,
                  tessedit_char_whitelist: '0123456789,'
                });
                const sr = await worker.recognize(crops.salesCrop);
                salesVal = cleanOcrInteger(sr.data.text);
                if (crops.nextCrop) {
                  const nr = await worker.recognize(crops.nextCrop);
                  nextVal = cleanOcrInteger(nr.data.text);
                }
              } catch {}
            }

            const sg = SUBCAT_META.find(s => s.subcat === currentSection.subcat);
            const itemPos = currentSection.startOffset + currentSection.rows.length;
            const assignedItemId = sg && itemPos < sg.itemCount ? (sg.startId + itemPos) : -1;

            const vInfo = validateRowMilestone(currentSection.subcat, salesVal, nextVal, el.barFillPct, el.clipped);
            currentSection.rows.push({
              uid: ssState.nextRowUid++,
              checked: !el.clipped && salesVal != null && assignedItemId >= 0,
              clipped: el.clipped,
              barFillPct: el.barFillPct,
              rawCropUrl: crops.rawCropUrl,
              maskCropUrl: crops.maskCropUrl,
              itemId: assignedItemId,
              sales: salesVal,
              nextMt: nextVal,
              validation: vInfo
            });
            rowCountInShot++;
            if (currentSection.subcat) lastKnownItemCount++;
          }
        }

        shot.status = `${rowCountInShot} row${rowCountInShot === 1 ? '' : 's'}`;
        renderShotQueue();
      }

      if (ssState.queue.length > 0 && !ssState.selectedShotId) {
        ssState.selectedShotId = ssState.queue[0].id;
      }
      const activeShot = ssState.queue.find(s => s.id === ssState.selectedShotId) || ssState.queue[0];
      if (activeShot) drawOverlayPreview(activeShot);

      syncSummaryInputsFromSsState();
      renderSsSections();
      updateSsApplySummary();
    }

    function parseRawOcrIntoReview(rawText) {
      const text = String(rawText || '').trim();
      if (!text) {
        showToast('Paste some OCR text first.', 'warn');
        return;
      }
      const parsedSum = parseSummaryStatsText(text);
      if (Object.keys(parsedSum).length > 0) {
        Object.assign(ssState.summary, parsedSum);
        ssState.hasSummary = true;
      }

      const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
      let currentSection = null;
      let addedRows = 0;

      for (const line of lines) {
        const pairMatch = line.match(/(\d[\d,.\s]*)\s*\/\s*(\d[\d,.\s]*)/);
        if (pairMatch) {
          const sVal = cleanOcrInteger(pairMatch[1]);
          const nVal = cleanOcrInteger(pairMatch[2]);
          if (sVal == null && nVal == null) continue;
          if (!currentSection) {
            currentSection = {
              uid: ssState.nextSectionUid++,
              shotName: 'Pasted Text',
              headerCropUrl: null,
              headerMaskUrl: null,
              rawHeaderText: '(pasted rows)',
              subcat: '',
              matchScore: 0,
              startOffset: 0,
              rows: []
            };
            ssState.sections.push(currentSection);
          }
          const sg = SUBCAT_META.find(s => s.subcat === currentSection.subcat);
          const pos = currentSection.startOffset + currentSection.rows.length;
          const assignedItemId = sg && pos < sg.itemCount ? (sg.startId + pos) : -1;
          currentSection.rows.push({
            uid: ssState.nextRowUid++,
            checked: sVal != null && assignedItemId >= 0,
            clipped: false,
            barFillPct: null,
            rawCropUrl: null,
            maskCropUrl: null,
            itemId: assignedItemId,
            sales: sVal,
            nextMt: nVal,
            validation: validateRowMilestone(currentSection.subcat, sVal, nVal, null, false)
          });
          addedRows++;
        } else {
          // Ignore obvious summary lines when matching subcategory headers
          const low = line.toLowerCase();
          if (low.includes(':') || low.includes('$') || /\d{3,}/.test(low)) continue;
          const match = matchSubcategoryName(line);
          if (match.subcat && !match.isIgnoredHeader && match.score >= 0.65) {
            currentSection = {
              uid: ssState.nextSectionUid++,
              shotName: 'Pasted Text',
              headerCropUrl: null,
              headerMaskUrl: null,
              rawHeaderText: line,
              subcat: match.subcat,
              matchScore: match.score,
              startOffset: 0,
              rows: []
            };
            ssState.sections.push(currentSection);
          }
        }
      }

      syncSummaryInputsFromSsState();
      renderSsSections();
      updateSsApplySummary();
      showToast(`Parsed ${addedRows} item row(s)${Object.keys(parsedSum).length ? ' + summary stats' : ''}.`, 'ok');
    }

    function syncSummaryInputsFromSsState() {
      const card = document.getElementById('ssSummaryStatsCard');
      if (!card) return;
      card.classList.toggle('hidden', !ssState.hasSummary);
      const s = ssState.summary;
      document.getElementById('ssStatTime').value = s.timePlayedHours ?? '';
      document.getElementById('ssStatEarned').value = s.cashEarned ?? '';
      document.getElementById('ssStatSpent').value = s.cashSpent ?? '';
      document.getElementById('ssStatCashStolen').value = s.cashStolen ?? '';
      document.getElementById('ssStatItemsStolen').value = s.itemsStolen ?? '';
      document.getElementById('ssStatCustomers').value = s.customersServed ?? '';
      document.getElementById('ssStatRobbers').value = s.robbersArrested ?? '';
      document.getElementById('ssStatDistance').value = s.distanceDrivenKm ?? '';
      document.getElementById('ssStatVersion').value = s.gameVersion ?? '';
      document.getElementById('ssSummarySourceNote').textContent = s.gameVersion ? `Detected RT2 v${s.gameVersion}` : 'Verify values before importing';
    }

    function renderShotQueue() {
      const strip = document.getElementById('ssQueueStrip');
      const scanBtn = document.getElementById('ssScanAllBtn');
      const ovBtn = document.getElementById('ssToggleOverlayBtn');
      const clrBtn = document.getElementById('ssClearQueueBtn');

      const hasShots = ssState.queue.length > 0;
      strip.classList.toggle('hidden', !hasShots);
      scanBtn.disabled = !hasShots;
      ovBtn.disabled = !hasShots;
      clrBtn.disabled = !hasShots;

      strip.innerHTML = ssState.queue.map(shot => `
        <div class="shot-card ${shot.id === ssState.selectedShotId ? 'active' : ''}" onclick="selectQueuedShot(${shot.id})">
          <img src="${shot.url}" alt="${shot.name}" />
          <div class="shot-card-title" title="${shot.name}">${shot.name}</div>
          <div class="shot-card-meta">
            <span>${shot.width}×${shot.height}</span>
            <span class="badge ${shot.status.includes('row') ? 'b-done' : 'b-mid'}" style="padding:1px 5px;font-size:0.65rem;">${shot.status}</span>
          </div>
        </div>
      `).join('');
    }

    window.selectQueuedShot = function(shotId) {
      ssState.selectedShotId = shotId;
      renderShotQueue();
      const shot = ssState.queue.find(s => s.id === shotId);
      if (shot && shot.overlayData && ssState.showOverlay) drawOverlayPreview(shot);
    };

    function buildAllItemsOptionsHtml(selectedId) {
      let html = `<option value="-1">— Unassigned / Skip —</option>`;
      for (const sg of SUBCAT_META) {
        const milNote = (isMilitarySubcat(sg) && !state.militaryPass) ? ' — Pass OFF' : '';
        html += `<optgroup label="${sg.subcat} (${sg.group}${milNote})">`;
        for (let id = sg.startId; id <= sg.endId; id++) {
          html += `<option value="${id}" ${id === selectedId ? 'selected' : ''}>${ITEMS[id].name}</option>`;
        }
        html += `</optgroup>`;
      }
      return html;
    }

    function renderSsSections() {
      const container = document.getElementById('ssSectionsContainer');
      const hdr = document.getElementById('ssResultsHeader');
      if (!container || !hdr) return;

      const milPrompt = document.getElementById('ssMilitaryPrompt');
      if (ssState.sections.length === 0) {
        hdr.classList.add('hidden');
        if (milPrompt) milPrompt.classList.add('hidden');
        container.innerHTML = `<div class="small muted" style="padding:18px;text-align:center;border:1px dashed var(--border);border-radius:var(--radius-sm);">Drop or paste an RT2 Stats screenshot above (or click <strong>Paste Raw OCR Text</strong>) to segment subcategories, isolate white/green numbers cleanly off the progress bar, and review diffs before applying.</div>`;
        return;
      }

      if (milPrompt) {
        const hasMilDetected = !state.militaryPass && ssState.sections.some(sec => {
          const sg = SUBCAT_META.find(s => s.subcat === sec.subcat);
          if (sg && isMilitarySubcat(sg)) return true;
          return sec.rows.some(r => r.itemId >= 0 && isMilitaryItem(ITEMS[r.itemId]));
        });
        milPrompt.classList.toggle('hidden', !hasMilDetected);
        if (hasMilDetected) {
          milPrompt.innerHTML = `
            <span>🪖 <strong>Military Gamepass items detected!</strong> Military Pass is currently OFF, so imported Military sales will be hidden until enabled.</span>
            <button type="button" class="mini-btn emerald" id="ssEnableMilitaryBtn">Enable Military Pass ON</button>
          `;
          const enBtn = document.getElementById('ssEnableMilitaryBtn');
          if (enBtn) {
            enBtn.addEventListener('click', () => {
              state.militaryPass = true;
              populateSelects();
              saveState();
              renderAll();
              renderSsSections();
              showToast('Enabled Military Gamepass ON (218 BMT cap)', 'ok');
            });
          }
        }
      }

      hdr.classList.remove('hidden');
      const subcatOpts = (sel) =>
        `<option value="">— Select Subcategory —</option>` +
        SUBCAT_META.map(sg => `<option value="${sg.subcat}" ${sg.subcat === sel ? 'selected' : ''}>${sg.subcat} (${sg.itemCount} item${sg.itemCount > 1 ? 's' : ''})</option>`).join('');

      container.innerHTML = ssState.sections.map(sec => {
        const sg = SUBCAT_META.find(s => s.subcat === sec.subcat);
        const maxOff = sg ? Math.max(0, sg.itemCount - 1) : 0;
        const offOpts = sg
          ? Array.from({ length: maxOff + 1 }, (_, k) => `<option value="${k}" ${k === sec.startOffset ? 'selected' : ''}>#${k + 1} (${ITEMS[sg.startId + k].name})</option>`).join('')
          : `<option value="0">#1</option>`;

        const headerPreview = sec.headerCropUrl
          ? `<img class="ss-crop-img hdr ${ssState.showMask ? 'mask' : ''}" src="${ssState.showMask && sec.headerMaskUrl ? sec.headerMaskUrl : sec.headerCropUrl}" alt="Header crop" />`
          : `<span class="small muted">${sec.rawHeaderText || sec.shotName}</span>`;

        const rowsHtml = sec.rows.map(row => {
          const v = validateRowMilestone(sec.subcat, row.sales, row.nextMt, row.barFillPct, row.clipped);
          row.validation = v;
          const rowCls = v.level === 'clipped' ? 'ss-row-clipped' : (v.level === 'warn' ? 'ss-row-warn' : '');
          const badgeCls = v.level === 'ok' ? 'b-done' : (v.level === 'clipped' ? 'b-zero' : 'b-mid');

          const cropHtml = row.rawCropUrl
            ? `<img class="ss-crop-img ${ssState.showMask ? 'mask' : ''}" src="${ssState.showMask && row.maskCropUrl ? row.maskCropUrl : row.rawCropUrl}" alt="Row crop" />`
            : `<span class="small muted">Text entry</span>`;

          let diffHtml = '<span class="muted">—</span>';
          if (row.itemId >= 0 && row.sales != null) {
            const cur = state.sales[row.itemId] || 0;
            const curM = computeItemMetrics(ITEMS[row.itemId], cur);
            const newM = computeItemMetrics(ITEMS[row.itemId], row.sales);
            const delta = row.sales - cur;
            const dColor = delta > 0 ? 'var(--accent-2)' : (delta < 0 ? 'var(--danger)' : 'var(--text-muted)');
            diffHtml = `<div class="tabular small">${fmtNum(cur)} → <strong style="color:${dColor}">${fmtNum(row.sales)}</strong></div>`
              + `<div class="tabular small muted">MT: ${curM.mtLevel} → ${newM.mtLevel}</div>`;
          }

          const fixBtn = v.suggestNext != null
            ? `<button class="mini-btn primary" style="margin-top:3px;" onclick="fixSsRowNext(${sec.uid}, ${row.uid}, ${v.suggestNext})">Fix → ${fmtNum(v.suggestNext)}</button>`
            : '';

          return `
            <tr class="${rowCls}">
              <td class="center">
                <input type="checkbox" ${row.checked ? 'checked' : ''} onchange="toggleSsRowCheck(${sec.uid}, ${row.uid}, this.checked)" />
              </td>
              <td>${cropHtml}</td>
              <td>
                <select style="max-width:165px;" onchange="changeSsRowItem(${sec.uid}, ${row.uid}, this.value)">
                  ${buildAllItemsOptionsHtml(row.itemId)}
                </select>
              </td>
              <td class="num">
                <input type="number" inputmode="numeric" min="0" class="sales-input" value="${row.sales ?? ''}" placeholder="Sales"
                  onchange="editSsRowVal(${sec.uid}, ${row.uid}, 'sales', this.value)" />
              </td>
              <td class="num">
                <input type="number" inputmode="numeric" min="0" class="sales-input" value="${row.nextMt ?? ''}" placeholder="Next MT"
                  onchange="editSsRowVal(${sec.uid}, ${row.uid}, 'nextMt', this.value)" />
              </td>
              <td class="center tabular small">${row.barFillPct != null ? `~${Math.round(row.barFillPct * 100)}%` : '—'}</td>
              <td style="white-space:normal;min-width:170px;">
                <span class="badge ${badgeCls}" title="${v.reason}">${v.label}</span>
                ${v.level !== 'ok' ? `<div class="small" style="font-size:0.68rem;margin-top:2px;">${v.reason}</div>` : ''}
                ${fixBtn}
              </td>
              <td>${diffHtml}</td>
              <td class="center"><button class="mini-btn danger" onclick="deleteSsRow(${sec.uid}, ${row.uid})">✕</button></td>
            </tr>
          `;
        }).join('');

        return `
          <div class="ss-section-block">
            <div class="ss-section-head">
              <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
                ${headerPreview}
                <select onchange="changeSsSectionSubcat(${sec.uid}, this.value)">${subcatOpts(sec.subcat)}</select>
                <label class="small" style="display:inline-flex;align-items:center;gap:4px;">
                  Start at:
                  <select onchange="changeSsSectionOffset(${sec.uid}, this.value)">${offOpts}</select>
                </label>
                <span class="small muted">${sec.shotName}</span>
              </div>
              <div style="display:flex;gap:6px;">
                <button class="mini-btn" onclick="addSsRowToSection(${sec.uid})">+ Row</button>
                <button class="mini-btn danger" onclick="deleteSsSection(${sec.uid})">Remove</button>
              </div>
            </div>
            <div class="table-wrap" style="border:none;border-radius:0;">
              <table>
                <thead>
                  <tr>
                    <th class="center">Use</th>
                    <th>Screenshot Crop</th>
                    <th>Mapped Item</th>
                    <th class="num">Sales (White)</th>
                    <th class="num">Next MT (Green)</th>
                    <th class="center">Bar %</th>
                    <th>Validation</th>
                    <th>Diff Preview</th>
                    <th class="center">Del</th>
                  </tr>
                </thead>
                <tbody>${rowsHtml || '<tr><td colspan="9" class="center muted small">No item rows in this section.</td></tr>'}</tbody>
              </table>
            </div>
          </div>
        `;
      }).join('');
    }

    function updateSsApplySummary() {
      const strat = document.getElementById('ssApplyStrategy').value;
      let checked = 0, updates = 0;
      for (const sec of ssState.sections) {
        for (const r of sec.rows) {
          if (r.checked && r.itemId >= 0 && r.sales != null) {
            checked++;
            const cur = state.sales[r.itemId] || 0;
            if ((strat === 'merge' && r.sales > cur) || (strat === 'replace' && r.sales !== cur)) updates++;
          }
        }
      }
      const incSum = ssState.hasSummary && document.getElementById('ssImportSummaryChk').checked;
      const btn = document.getElementById('ssApplyBtn');
      const lbl = document.getElementById('ssApplySummaryText');
      if (lbl) lbl.textContent = `${checked} row(s) checked · ${updates} will change${incSum ? ' + Store Stats' : ''}`;
      if (btn) btn.disabled = (checked === 0 && !incSum);
    }

    function remapSectionItems(sec) {
      const sg = SUBCAT_META.find(s => s.subcat === sec.subcat);
      sec.rows.forEach((r, idx) => {
        if (sg && (sec.startOffset + idx) < sg.itemCount) {
          r.itemId = sg.startId + sec.startOffset + idx;
        } else {
          r.itemId = -1;
        }
        if (!r.clipped && r.sales != null && r.itemId >= 0) r.checked = true;
      });
    }

    window.changeSsSectionSubcat = function(secUid, subcatName) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      if (!sec) return;
      sec.subcat = subcatName;
      sec.startOffset = 0;
      remapSectionItems(sec);
      renderSsSections();
      updateSsApplySummary();
    };

    window.changeSsSectionOffset = function(secUid, offVal) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      if (!sec) return;
      sec.startOffset = Math.max(0, parseInt(offVal, 10) || 0);
      remapSectionItems(sec);
      renderSsSections();
      updateSsApplySummary();
    };

    window.changeSsRowItem = function(secUid, rowUid, itemIdStr) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      const row = sec && sec.rows.find(r => r.uid === rowUid);
      if (!row) return;
      row.itemId = parseInt(itemIdStr, 10);
      if (row.itemId >= 0 && row.sales != null && !row.clipped) row.checked = true;
      renderSsSections();
      updateSsApplySummary();
    };

    window.toggleSsRowCheck = function(secUid, rowUid, checked) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      const row = sec && sec.rows.find(r => r.uid === rowUid);
      if (row) row.checked = Boolean(checked);
      updateSsApplySummary();
    };

    window.editSsRowVal = function(secUid, rowUid, field, val) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      const row = sec && sec.rows.find(r => r.uid === rowUid);
      if (!row) return;
      row[field] = val === '' ? null : Math.max(0, Math.floor(Number(val) || 0));
      if (field === 'sales' && row.sales != null && row.itemId >= 0) row.checked = true;
      renderSsSections();
      updateSsApplySummary();
    };

    window.fixSsRowNext = function(secUid, rowUid, suggestedVal) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      const row = sec && sec.rows.find(r => r.uid === rowUid);
      if (!row) return;
      row.nextMt = suggestedVal;
      renderSsSections();
      updateSsApplySummary();
    };

    window.deleteSsRow = function(secUid, rowUid) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      if (!sec) return;
      sec.rows = sec.rows.filter(r => r.uid !== rowUid);
      renderSsSections();
      updateSsApplySummary();
    };

    window.addSsRowToSection = function(secUid) {
      const sec = ssState.sections.find(s => s.uid === secUid);
      if (!sec) return;
      const sg = SUBCAT_META.find(s => s.subcat === sec.subcat);
      const pos = sec.startOffset + sec.rows.length;
      const itemId = sg && pos < sg.itemCount ? sg.startId + pos : -1;
      sec.rows.push({
        uid: ssState.nextRowUid++,
        checked: false,
        clipped: false,
        barFillPct: null,
        rawCropUrl: null,
        maskCropUrl: null,
        itemId,
        sales: null,
        nextMt: sg ? sg.initMt : null,
        validation: { level: 'warn', label: '⚠ Manual', reason: 'Enter sales value.', suggestNext: null }
      });
      renderSsSections();
      updateSsApplySummary();
    };

    window.deleteSsSection = function(secUid) {
      ssState.sections = ssState.sections.filter(s => s.uid !== secUid);
      renderSsSections();
      updateSsApplySummary();
    };

    function addFilesToScreenshotQueue(fileList) {
      const files = Array.from(fileList || []).filter(f => f && f.type && f.type.startsWith('image/'));
      if (!files.length) {
        showToast('No valid image files detected (use PNG, JPG, or WebP).', 'warn');
        return;
      }

      let loaded = 0;
      files.forEach(file => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
          const shot = {
            id: ssState.nextShotUid++,
            name: file.name || `screenshot-${ssState.nextShotUid}.png`,
            file,
            imgEl: img,
            width: img.naturalWidth,
            height: img.naturalHeight,
            url,
            status: 'Queued',
            overlayData: null
          };
          ssState.queue.push(shot);
          if (!ssState.selectedShotId) ssState.selectedShotId = shot.id;
          loaded++;
          renderShotQueue();
          if (loaded === files.length) {
            processQueuedScreenshots();
          }
        };
        img.onerror = () => {
          URL.revokeObjectURL(url);
          showToast(`Failed to read image: ${file.name}`, 'err');
        };
        img.src = url;
      });
    }

    function openScreenshotModal() {
      document.getElementById('screenshotModal').classList.add('open');
      renderShotQueue();
      renderSsSections();
      updateSsApplySummary();
    }

    function closeScreenshotModal() {
      document.getElementById('screenshotModal').classList.remove('open');
    }

    function applyScreenshotImports() {
      const strat = document.getElementById('ssApplyStrategy').value;
      let appliedCount = 0;
      let skippedLower = 0;
      const ocrChanges = [];

      for (const sec of ssState.sections) {
        for (const r of sec.rows) {
          if (!r.checked || r.itemId < 0 || r.sales == null) continue;
          const cur = Number(state.sales[r.itemId]) || 0;
          if (strat === 'merge' && r.sales < cur) {
            skippedLower++;
            continue;
          }
          const nextVal = Math.max(0, Math.floor(r.sales));
          if (cur !== nextVal) {
            ocrChanges.push({ idx: r.itemId, prevVal: cur, nextVal });
            state.sales[r.itemId] = nextVal;
            appliedCount++;
          }
        }
      }
      if (ocrChanges.length > 0) {
        pushSalesHistoryBatch(ocrChanges, `OCR import (${ocrChanges.length} item${ocrChanges.length === 1 ? '' : 's'})`);
      }

      let importedSummary = false;
      if (ssState.hasSummary && document.getElementById('ssImportSummaryChk').checked) {
        const readNum = (id) => {
          const v = document.getElementById(id).value;
          return v === '' ? null : Math.max(0, Number(v));
        };
        state.storeStats = {
          timePlayedHours: readNum('ssStatTime'),
          cashEarned: readNum('ssStatEarned'),
          cashSpent: readNum('ssStatSpent'),
          cashStolen: readNum('ssStatCashStolen'),
          itemsStolen: readNum('ssStatItemsStolen'),
          customersServed: readNum('ssStatCustomers'),
          robbersArrested: readNum('ssStatRobbers'),
          distanceDrivenKm: readNum('ssStatDistance'),
          gameVersion: (document.getElementById('ssStatVersion').value || '').trim(),
          capturedAt: new Date().toISOString()
        };
        importedSummary = true;
      }

      saveState();
      if ((appliedCount > 0 || importedSummary) && typeof window.maybeAutoLogSnapshot === 'function') {
        window.maybeAutoLogSnapshot(`OCR import (${appliedCount} item${appliedCount === 1 ? '' : 's'})`);
      }
      renderAll();
      renderSsSections();
      updateSsApplySummary();

      const msgParts = [];
      if (appliedCount > 0) msgParts.push(`updated ${appliedCount} item(s)`);
      if (importedSummary) msgParts.push('saved store lifetime stats');
      if (skippedLower > 0) msgParts.push(`kept higher existing sales for ${skippedLower} item(s)`);
      showToast(msgParts.length ? `Screenshot import: ${msgParts.join(', ')}.` : 'No changes applied.', appliedCount || importedSummary ? 'ok' : 'warn');
    }

    function bindScreenshotEvents() {
      document.getElementById('openScreenshotModalBtn').addEventListener('click', openScreenshotModal);
      document.getElementById('openScreenshotFromDataBtn').addEventListener('click', () => {
        document.getElementById('dataModal').classList.remove('open');
        openScreenshotModal();
      });
      document.getElementById('importStatsFromIncomeBtn').addEventListener('click', openScreenshotModal);
      document.getElementById('closeScreenshotModalBtn').addEventListener('click', closeScreenshotModal);
      document.getElementById('closeScreenshotModalFooterBtn').addEventListener('click', closeScreenshotModal);
      document.getElementById('screenshotModal').addEventListener('click', e => {
        if (e.target.id === 'screenshotModal') closeScreenshotModal();
      });

      const dropzone = document.getElementById('ssDropzone');
      const fileInput = document.getElementById('ssFileInput');
      dropzone.addEventListener('click', () => fileInput.click());
      dropzone.addEventListener('dragover', e => { e.preventDefault(); dropzone.classList.add('dragover'); });
      dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
      dropzone.addEventListener('drop', e => {
        e.preventDefault();
        dropzone.classList.remove('dragover');
        if (e.dataTransfer && e.dataTransfer.files) addFilesToScreenshotQueue(e.dataTransfer.files);
      });
      fileInput.addEventListener('change', e => {
        if (e.target.files) addFilesToScreenshotQueue(e.target.files);
        e.target.value = '';
      });

      // Global paste listener (active whenever Screenshot Modal is open)
      document.addEventListener('paste', e => {
        const modal = document.getElementById('screenshotModal');
        if (!modal || !modal.classList.contains('open')) return;
        const tag = (document.activeElement?.tagName || '').toLowerCase();
        if (tag === 'textarea' || tag === 'input') return; // let normal text paste work
        const items = e.clipboardData && e.clipboardData.items;
        if (!items) return;
        const imgs = [];
        for (const it of items) {
          if (it.type && it.type.startsWith('image/')) {
            const f = it.getAsFile();
            if (f) imgs.push(f);
          }
        }
        if (imgs.length) {
          e.preventDefault();
          addFilesToScreenshotQueue(imgs);
          showToast(`Pasted ${imgs.length} image(s) from clipboard`, 'ok');
        }
      });

      document.getElementById('ssScanAllBtn').addEventListener('click', processQueuedScreenshots);
      document.getElementById('ssRetryOcrBtn').addEventListener('click', async () => {
        try {
          await ensureTesseractWorker(true);
          showToast('Tesseract.js OCR engine ready!', 'ok');
        } catch {
          showToast('Could not load OCR CDN — check internet/adblocker or use Paste Raw OCR Text.', 'warn');
        }
      });

      document.getElementById('ssToggleOverlayBtn').addEventListener('click', () => {
        ssState.showOverlay = !ssState.showOverlay;
        document.getElementById('ssToggleOverlayBtn').textContent = ssState.showOverlay ? '🔍 Hide Detection Overlay' : '🔍 Show Detection Overlay';
        const shot = ssState.queue.find(s => s.id === ssState.selectedShotId) || ssState.queue[0];
        drawOverlayPreview(shot);
      });

      document.getElementById('ssToggleMaskBtn').addEventListener('click', () => {
        ssState.showMask = !ssState.showMask;
        document.getElementById('ssToggleMaskBtn').textContent = ssState.showMask ? '◑ Preview: Clean OCR Mask' : '◑ Preview: Original Crop';
        renderSsSections();
      });

      document.getElementById('ssTogglePasteTextBtn').addEventListener('click', () => {
        document.getElementById('ssPasteTextPanel').classList.toggle('hidden');
      });

      document.getElementById('ssParseRawTextBtn').addEventListener('click', () => {
        parseRawOcrIntoReview(document.getElementById('ssRawTextInput').value);
      });

      document.getElementById('ssClearQueueBtn').addEventListener('click', () => {
        for (const s of ssState.queue) URL.revokeObjectURL(s.url);
        ssState.queue = [];
        ssState.sections = [];
        ssState.selectedShotId = null;
        ssState.hasSummary = false;
        ssState.summary = {
          timePlayedHours: null, cashEarned: null, cashSpent: null, cashStolen: null,
          itemsStolen: null, customersServed: null, robbersArrested: null, distanceDrivenKm: null, gameVersion: ''
        };
        document.getElementById('ssOverlayWrap').classList.add('hidden');
        document.getElementById('ssSummaryStatsCard').classList.add('hidden');
        renderShotQueue();
        renderSsSections();
        updateSsApplySummary();
      });

      document.getElementById('ssSelectValidBtn').addEventListener('click', () => {
        for (const sec of ssState.sections) {
          for (const r of sec.rows) {
            r.checked = (r.validation && r.validation.level === 'ok' && r.itemId >= 0 && r.sales != null);
          }
        }
        renderSsSections();
        updateSsApplySummary();
      });

      document.getElementById('ssSelectNoneBtn').addEventListener('click', () => {
        for (const sec of ssState.sections) {
          for (const r of sec.rows) r.checked = false;
        }
        renderSsSections();
        updateSsApplySummary();
      });

      document.getElementById('ssAddManualSectionBtn').addEventListener('click', () => {
        ssState.sections.push({
          uid: ssState.nextSectionUid++,
          shotName: 'Manual Entry',
          headerCropUrl: null,
          headerMaskUrl: null,
          rawHeaderText: '(manual section)',
          subcat: 'Halloween',
          matchScore: 1,
          startOffset: 0,
          rows: []
        });
        renderSsSections();
        updateSsApplySummary();
      });

      document.getElementById('ssApplyStrategy').addEventListener('change', updateSsApplySummary);
      document.getElementById('ssImportSummaryChk').addEventListener('change', updateSsApplySummary);
      document.getElementById('ssApplyBtn').addEventListener('click', applyScreenshotImports);

      // Income tab Store Stats buttons
      document.getElementById('useStoreAvgHrBtn').addEventListener('click', () => {
        const st = state.storeStats;
        if (!st || !st.cashEarned || !st.timePlayedHours) return;
        const netTotal = st.cashSpent != null ? Math.max(0, st.cashEarned - st.cashSpent) : st.cashEarned;
        const avgNetHr = netTotal / st.timePlayedHours;
        const mtMult = Math.max(1, computeGlobalSummary().multiplier);
        const estBaseHr = Math.round(avgNetHr / mtMult);
        state.income.baseIncomeHr = estBaseHr;
        saveState();
        renderAll();
        showToast(
          `Estimated Base Income/HR: ${fmtMoney(estBaseHr)}/hr (${st.cashSpent != null ? 'net ' : 'gross '}${fmtMoney(avgNetHr)}/hr ÷ ${mtMult.toFixed(2)}x MT)`,
          'ok'
        );
      });

      document.getElementById('clearStoreStatsBtn').addEventListener('click', () => {
        state.storeStats = null;
        saveState();
        renderStoreStats();
        showToast('Cleared imported store stats', 'warn');
      });
    }

    // Boot
    hydrateIcons();
    state = loadInitialState();
    populateSelects();
    document.getElementById('rankingSortSelect').value = state.rankingSort || 'mtRankAsc';
    document.getElementById('popupRankDirection').value = state.popupDirection || 'mtRankAsc';
    document.getElementById('popupTierFilter').value = state.popupTierFilter || 'ALL';
    applyTheme();
    bindEvents();
    bindScreenshotEvents();
    saveState();
    renderAll();
    initHashTab();

    // =========================================================================
    // 9. AD CAMPAIGNS ANALYZER (Isolated module — leaves RT2V4 cookies untouched)
    // =========================================================================
    (function initAdCampaignsAnalyzer() {
      try {
        if (!document.getElementById('tab-ad-campaigns')) return;

        const AD_AN_KEY = 'rt2_ad_analysis_v1';
        const AD_SPECS = [
          { id: 'none',   name: 'None',               cost: 0,      hours: 0,    dur: '—',      v: 0,    p: 0 },
          { id: 'small',  name: 'Small Ad Campaign',  cost: 1000,   hours: 0.25, dur: '15 min', v: 0.10, p: 0.10 },
          { id: 'medium', name: 'Medium Ad Campaign', cost: 20000,  hours: 1,    dur: '1 hr',   v: 0.15, p: 0.15 },
          { id: 'large',  name: 'Large Ad Campaign',  cost: 500000, hours: 3,    dur: '3 hr',   v: 0.20, p: 0.20 }
        ];

        const anState = { subcat: '', period: '5m', amount: 0, model: 'mult', demandRush: false };
        function loadAnStateFromObj(parsed) {
          if (!parsed || typeof parsed !== 'object') return;
          if (typeof parsed.subcat === 'string' && (parsed.subcat === '' || SELLABLE_MAP.has(parsed.subcat))) anState.subcat = parsed.subcat;
          if (parsed.period === 'hr' || parsed.period === '5m') anState.period = parsed.period;
          if (Number.isFinite(Number(parsed.amount)) && Number(parsed.amount) >= 0) anState.amount = Number(parsed.amount);
          if (['mult', 'add', 'price'].includes(parsed.model)) anState.model = parsed.model;
          if (typeof parsed.demandRush === 'boolean') anState.demandRush = parsed.demandRush;
        }
        try {
          const raw = localStorage.getItem(AD_AN_KEY);
          if (raw) loadAnStateFromObj(JSON.parse(raw));
        } catch (e) {}

        function saveAnState() {
          try { localStorage.setItem(AD_AN_KEY, JSON.stringify(anState)); } catch (e) {}
        }

        function getAdPriceWithMt(buy, sell, mtMult, adBonus = 0, rush = false) {
          const effMult = rush ? (mtMult + 1) : mtMult;
          return Math.floor((buy + (sell - buy) * effMult) * (1 + adBonus));
        }

        function getSelectedSellable() {
          if (!anState.subcat) return null;
          const s = SELLABLE_MAP.get(anState.subcat);
          if (!s || !isSubcatAccessible(s)) return null;
          const baseProfit = s.sell - s.buy;
          if (baseProfit <= 0) return null;

          const mtMult = computeGlobalSummary().multiplier;
          const rush = Boolean(anState.demandRush);
          const plainMtPrice = getAdPriceWithMt(s.buy, s.sell, mtMult, 0, false);
          const plainMtProfit = plainMtPrice - s.buy;
          const mtPrice = getAdPriceWithMt(s.buy, s.sell, mtMult, 0, rush);
          const mtProfit = mtPrice - s.buy;
          if (mtProfit <= 0 || plainMtProfit <= 0) return null;

          const rushRevenueMult = rush ? ((mtProfit / plainMtProfit) * 1.50) : 1;
          return {
            ...s,
            baseProfit,
            mtMult,
            rush,
            plainMtPrice,
            plainMtProfit,
            mtPrice,
            mtProfit,
            rushRevenueMult,
            leverage: mtPrice / mtProfit
          };
        }

        // Ad campaigns multiply the full MT-boosted (and Rush-boosted if active) price by (1 + p), rounded down.
        // Effective profit-per-unit boost = (newProfit - mtProfit) / mtProfit.
        function getPriceProfitBoost(spec, sellable) {
          if (spec.id === 'none' || !sellable) return 0;
          const newSell = getAdPriceWithMt(sellable.buy, sellable.sell, sellable.mtMult, spec.p, sellable.rush);
          const newProfit = newSell - sellable.buy;
          return (newProfit - sellable.mtProfit) / sellable.mtProfit;
        }

        function getProfitBoostRate(spec, model, sellable) {
          if (spec.id === 'none' || !sellable) return 0;
          const priceProfitBoost = getPriceProfitBoost(spec, sellable);
          if (model === 'add') return spec.v + priceProfitBoost;
          if (model === 'price') return priceProfitBoost;
          return (1 + spec.v) * (1 + priceProfitBoost) - 1;
        }

        function fmtSigned(n) {
          const r = Math.round(Number(n) || 0);
          return r > 0 ? `+${fmtMoney(r)}` : fmtMoney(r);
        }

        function fmtBoostPct(rate) {
          if (rate <= 0) return '0%';
          const pct = rate * 100;
          const rounded = Math.round(pct * 100) / 100;
          return `+${Number.isInteger(rounded) ? rounded : rounded.toFixed(2).replace(/0$/, '')}%`;
        }

        function evalCampaigns(hourlyRev, model, sellable) {
          return AD_SPECS.map(spec => {
            const costHr = spec.hours > 0 ? spec.cost / spec.hours : 0;
            const priceBoost = spec.p;
            const newSell = sellable
              ? getAdPriceWithMt(sellable.buy, sellable.sell, sellable.mtMult, spec.p, sellable.rush)
              : 0;
            const newProfit = sellable ? (newSell - sellable.buy) : 0;
            const unitProfitBoost = getPriceProfitBoost(spec, sellable);
            const boost = getProfitBoostRate(spec, model, sellable);
            const breakEvenHr = boost > 0 ? costHr / boost : 0;
            const extraRevHr = hourlyRev * boost;
            const netHr = extraRevHr - costHr;
            const netRun = spec.hours > 0 ? netHr * spec.hours : 0;
            const roiPct = costHr > 0 ? (netHr / costHr) * 100 : null;
            return { ...spec, costHr, priceBoost, newSell, newProfit, unitProfitBoost, boost, breakEvenHr, extraRevHr, netHr, netRun, roiPct };
          });
        }

        function buildThresholds(model, sellable) {
          const byId = Object.fromEntries(AD_SPECS.map(s => [s.id, s]));
          const bS = getProfitBoostRate(byId.small, model, sellable);
          const bM = getProfitBoostRate(byId.medium, model, sellable);
          const bL = getProfitBoostRate(byId.large, model, sellable);
          const cS = byId.small.cost / byId.small.hours;
          const cM = byId.medium.cost / byId.medium.hours;
          const cL = byId.large.cost / byId.large.hours;
          return [
            { label: 'Small breaks even (vs. None)',      hr: cS / bS },
            { label: 'Medium breaks even (vs. None)',     hr: cM / bM },
            { label: 'Medium beats re-buying Small',      hr: (cM - cS) / (bM - bS) },
            { label: 'Large breaks even (vs. None)',      hr: cL / bL },
            { label: 'Large beats re-buying Medium',      hr: (cL - cM) / (bL - bM) }
          ];
        }

        const subcatEl = document.getElementById('adAnSubcatSelect');
        const subcatInfoEl = document.getElementById('adAnSubcatInfo');
        const p5Btn = document.getElementById('adPeriod5mBtn');
        const pHrBtn = document.getElementById('adPeriodHrBtn');
        const inputEl = document.getElementById('adAnEarningsInput');
        const modelEl = document.getElementById('adAnModelSelect');
        const lblEl = document.getElementById('adAnInputLabel');
        const equivEl = document.getElementById('adAnEquivText');
        const verdictEl = document.getElementById('adAnVerdictBox');
        const cardsEl = document.getElementById('adAnCardsGrid');
        const chartEl = document.getElementById('adAnChartWrap');
        const threshEl = document.getElementById('adAnThresholdTbody');
        const compareEl = document.getElementById('adAnCompareTbody');

        function populateAdSubcatSelect() {
          const acc = SELLABLES_DATA.filter(isSubcatAccessible);
          const validNames = new Set(acc.map(s => s.subcat));
          if (anState.subcat && !validNames.has(anState.subcat)) {
            anState.subcat = '';
            saveAnState();
          }

          let html = '<option value="">— Select Subcategory —</option>';
          const grouped = new Map();
          acc.forEach(s => {
            if (!grouped.has(s.group)) grouped.set(s.group, []);
            grouped.get(s.group).push(s);
          });
          for (const [grp, list] of grouped.entries()) {
            html += `<optgroup label="${grp}">`;
            list.forEach(s => {
              const prof = s.sell - s.buy;
              const lev = (s.sell / prof).toFixed(2);
              html += `<option value="${s.subcat}" ${s.subcat === anState.subcat ? 'selected' : ''}>${s.subcat} (Buy ${fmtMoney(s.buy)} → Sell ${fmtMoney(s.sell)} · ${lev}×)</option>`;
            });
            html += '</optgroup>';
          }
          subcatEl.innerHTML = html;
          subcatEl.value = anState.subcat;
        }

        function updateModelOptionLabels(sellable) {
          const opts = modelEl.options;
          if (!sellable) {
            opts[0].textContent = 'Multiplicative (Visitors × Price Boost)';
            opts[1].textContent = 'Additive (Visitors + Price Boost)';
            opts[2].textContent = 'Prices Only — Max Cap (No Visitor Boost)';
            return;
          }
          const byId = Object.fromEntries(AD_SPECS.map(s => [s.id, s]));
          const fmtTriplet = (m) =>
            `${fmtBoostPct(getProfitBoostRate(byId.small, m, sellable))} / ${fmtBoostPct(getProfitBoostRate(byId.medium, m, sellable))} / ${fmtBoostPct(getProfitBoostRate(byId.large, m, sellable))}`;
          opts[0].textContent = `Multiplicative (${fmtTriplet('mult')})`;
          opts[1].textContent = `Additive (${fmtTriplet('add')})`;
          opts[2].textContent = `Prices Only — Max Cap (${fmtTriplet('price')})`;
        }

        function renderAdAnalysis() {
          populateAdSubcatSelect();
          const sellable = getSelectedSellable();
          updateModelOptionLabels(sellable);

          const is5m = anState.period === '5m';
          p5Btn.classList.toggle('active', is5m);
          p5Btn.setAttribute('aria-pressed', String(is5m));
          pHrBtn.classList.toggle('active', !is5m);
          pHrBtn.setAttribute('aria-pressed', String(!is5m));
          lblEl.textContent = is5m ? 'Earnings / 5 min ($)' : 'Earnings / hr ($)';
          modelEl.value = anState.model;
          subcatEl.classList.toggle('ad-an-select-needed', !sellable);

          if (document.activeElement !== inputEl) {
            inputEl.value = anState.amount === 0 ? '0' : String(Number(anState.amount.toPrecision(12)));
          }

          const rushChk = document.getElementById('adAnRushChk');
          const rushLbl = document.getElementById('adAnRushLabel');
          if (rushChk) rushChk.checked = Boolean(anState.demandRush);
          if (rushLbl) rushLbl.classList.toggle('active-rush', Boolean(anState.demandRush));

          const baseHourlyRev = is5m ? anState.amount * 12 : anState.amount;
          const rushMult = (sellable && sellable.rush) ? sellable.rushRevenueMult : 1;
          const hourlyRev = baseHourlyRev * rushMult;
          const per5m = hourlyRev / 12;
          equivEl.textContent = (sellable && sellable.rush)
            ? `Demand Rush active (${rushMult.toFixed(2)}× baseline · +50% demand): ${fmtMoney(per5m)} / 5 min · ${fmtMoney(hourlyRev)} / hr (base ${fmtMoney(baseHourlyRev)}/hr)`
            : `Equivalent baseline profit (before ads): ${fmtMoney(per5m)} / 5 min · ${fmtMoney(hourlyRev)} / hr · ${fmtMoney(hourlyRev * 24)} / day`;

          // Require subcategory selection before calculating boosts
          if (!sellable) {
            subcatInfoEl.innerHTML = `<span style="color:var(--warning);font-weight:700;">⚠ Select the subcategory you&apos;re selling above.</span><span>Ad campaigns boost <strong>sell price</strong> (+10% / +15% / +20%), while buy cost stays fixed — so your actual profit boost depends on the item&apos;s Buy/Sell margin.</span>`;
            verdictEl.classList.add('hold');
            verdictEl.innerHTML = `
              <div class="ad-an-verdict-title">
                <span>Select a Subcategory to Calculate Boosts</span>
                <span class="badge b-mid">SUBCATEGORY REQUIRED</span>
              </div>
              <div class="small">Choose the subcategory you are selling in the dropdown above. For example, a +20% sell price boost gives <strong>+30% floored (+36% unfloored) profit/unit</strong> on Beverages ($8 → $18 → $21) vs. <strong>+150% profit/unit</strong> on Economy Cars ($13,000 → $15,000).</div>
            `;
            cardsEl.innerHTML = '';
            chartEl.innerHTML = '<div class="small muted" style="padding:12px 2px;">Select a subcategory above to compare net extra profit per hour.</div>';
            threshEl.innerHTML = '<tr><td colspan="4" class="center muted small" style="padding:16px;">Select a subcategory above to calculate break-even thresholds.</td></tr>';
            compareEl.innerHTML = '<tr><td colspan="10" class="center muted small" style="padding:16px;">Select a subcategory above to view the campaign breakdown.</td></tr>';
            return;
          }

          const byId = Object.fromEntries(AD_SPECS.map(s => [s.id, s]));
          const pS = fmtBoostPct(getPriceProfitBoost(byId.small, sellable));
          const pM = fmtBoostPct(getPriceProfitBoost(byId.medium, sellable));
          const pL = fmtBoostPct(getPriceProfitBoost(byId.large, sellable));
          subcatInfoEl.innerHTML = `
            <span><strong>${sellable.subcat}</strong> (${sellable.group})</span>
            <span>Buy: <strong>${fmtMoney(sellable.buy)}</strong></span>
            <span>Sell (Base → w/ ${sellable.mtMult.toFixed(2)}× MT): <strong>${fmtMoney(sellable.sell)} → ${fmtMoney(sellable.mtPrice)}</strong></span>
            <span>Profit w/ MT: <strong style="color:var(--accent-mint);">${fmtMoney(sellable.mtProfit)}</strong></span>
            <span>Price→Profit Leverage: <strong>${sellable.leverage.toFixed(2)}×</strong> <span class="muted">(+10%/+15%/+20% price → ${pS} / ${pM} / ${pL} profit/unit)</span></span>
          `;

          const rows = evalCampaigns(hourlyRev, anState.model, sellable);
          const best = rows.reduce((acc, r) => (r.netHr > acc.netHr ? r : acc), rows[0]);
          const thresholds = buildThresholds(anState.model, sellable);
          const activeInIncome = normalizeAdCampaignId(state.income.adCampaign);

          // Verdict Banner
          verdictEl.classList.toggle('hold', best.id === 'none');
          let nextNote = '';
          if (best.id === 'none') {
            const smallBe = thresholds[0].hr;
            nextNote = `Selling <strong>${sellable.subcat}</strong> at ${fmtMoney(hourlyRev)}/hr, every paid campaign loses money. You need at least <strong>${fmtMoney(smallBe)}/hr</strong> (${fmtMoney(smallBe / 12)}/5 min) for Small to break even.`;
          } else {
            const sortedOthers = rows.filter(r => r.id !== best.id).sort((a, b) => b.netHr - a.netHr);
            const runnerUp = sortedOthers[0];
            nextNote = `Selling <strong>${sellable.subcat}</strong>, ${best.name} (+${Math.round(best.priceBoost * 100)}% price → ${fmtBoostPct(best.boost)} profit boost) generates <strong>${fmtSigned(best.netHr)}/hr</strong> extra net profit (${fmtSigned(best.netRun)} per ${best.dur} run), beating ${runnerUp.name} by <strong>${fmtMoney(best.netHr - runnerUp.netHr)}/hr</strong>.`;
            if (best.id === 'small') {
              const up = thresholds[2].hr;
              nextNote += ` Medium takes over at <strong>${fmtMoney(up)}/hr</strong> (${fmtMoney(up / 12)}/5 min).`;
              const med = rows.find(r => r.id === 'medium');
              if (med && med.netHr > 0) {
                nextNote += ` <em>AFK tip:</em> Medium still nets ${fmtSigned(med.netHr)}/hr vs. nothing if you aren&apos;t re-buying Small every 15 min.`;
              }
            } else if (best.id === 'medium') {
              const up = thresholds[4].hr;
              nextNote += ` Large takes over at <strong>${fmtMoney(up)}/hr</strong> (${fmtMoney(up / 12)}/5 min).`;
              const lg = rows.find(r => r.id === 'large');
              if (lg && lg.netHr > 0) {
                nextNote += ` <em>AFK tip:</em> Large still nets ${fmtSigned(lg.netHr)}/hr vs. nothing if you want a 3-hour run.`;
              }
            }
          }
          verdictEl.innerHTML = `
            <div class="ad-an-verdict-title">
              <span>${best.id === 'none' ? 'Best Pick: None (Hold Off)' : `Best Pick: ${best.name}`}</span>
              <span class="badge ${best.id === 'none' ? 'b-mid' : 'b-done'}">${best.id === 'none' ? 'NO AD' : `${fmtBoostPct(best.boost)} PROFIT`}</span>
            </div>
            <div class="small">${nextNote}</div>
          `;

          // 4 Campaign Cards
          cardsEl.innerHTML = rows.map(r => {
            const isBest = r.id === best.id;
            const isApplied = activeInIncome === r.id;
            const netCls = r.netHr > 0 ? 'pos' : (r.netHr < 0 ? 'neg' : '');
            const newSell = r.newSell;
            const newProfit = r.newProfit;
            return `
              <div class="ad-an-card ${isBest ? 'is-best' : ''}">
                <div class="ad-an-card-head">
                  <span>${r.name.replace(' Ad Campaign', '')}</span>
                  ${isBest ? '<span class="badge b-done">BEST</span>' : (r.netHr > 0 ? '<span class="badge b-mt">PROFIT</span>' : (r.id === 'none' ? '<span class="badge b-zero">BASE</span>' : '<span class="badge" style="background:var(--danger);color:#fff;">LOSS</span>'))}
                </div>
                <div class="ad-an-card-net ${netCls}">${fmtSigned(r.netHr)}<span class="small" style="font-weight:600;color:var(--text-muted);">/hr</span></div>
                <div class="ad-an-card-meta"><span>Cost / Duration</span><strong class="tabular">${r.cost > 0 ? `${fmtMoney(r.cost)} / ${r.dur}` : '$0'}</strong></div>
                <div class="ad-an-card-meta"><span>Price → Profit/Unit</span><strong class="tabular">${fmtMoney(newSell)} (${fmtMoney(newProfit)})</strong></div>
                <div class="ad-an-card-meta"><span>Effective Profit Boost</span><strong class="tabular">${fmtBoostPct(r.boost)}</strong></div>
                <div class="ad-an-card-meta"><span>Net per Run</span><strong class="tabular">${r.hours > 0 ? fmtSigned(r.netRun) : '$0'}</strong></div>
                <div class="ad-an-card-meta"><span>Break-Even</span><strong class="tabular">${r.cost > 0 ? `${fmtMoney(r.breakEvenHr)}/hr` : '—'}</strong></div>
                <button type="button" class="mini-btn ${isApplied ? 'emerald' : 'primary'}" data-apply-ad="${r.id}" style="margin-top:4px;justify-content:center;">
                  ${isApplied ? '✔ Active in Income Tab' : 'Apply to Income Tab'}
                </button>
              </div>
            `;
          }).join('');

          // Net Profit Bar Chart
          const maxAbs = Math.max(...rows.map(r => Math.abs(r.netHr)), 1);
          chartEl.innerHTML = rows.map(r => {
            const pct = Math.min(100, (Math.abs(r.netHr) / maxAbs) * 100);
            const cls = r.netHr > 0 ? 'pos' : (r.netHr < 0 ? 'neg' : 'zero');
            return `
              <div class="ad-an-bar-row">
                <div class="small tabular" style="display:flex;justify-content:space-between;gap:8px;">
                  <span><strong>${r.name}</strong>${r.id === best.id ? ' <span class="badge b-done" style="padding:1px 5px;font-size:0.62rem;">BEST</span>' : ''}</span>
                  <strong style="color:${r.netHr > 0 ? 'var(--accent-mint)' : (r.netHr < 0 ? 'var(--danger)' : 'var(--text-muted)')};">${fmtSigned(r.netHr)}/hr</strong>
                </div>
                <div class="ad-an-bar-track">
                  <div class="ad-an-bar-fill ${cls}" style="width:${r.id === 'none' ? 2 : Math.max(2, pct).toFixed(1)}%;"></div>
                </div>
              </div>
            `;
          }).join('');

          // Threshold Table
          threshEl.innerHTML = thresholds.map(t => {
            const cleared = hourlyRev >= t.hr;
            return `
              <tr class="item-row">
                <td><strong>${t.label}</strong></td>
                <td class="num tabular">${fmtMoney(t.hr / 12)}</td>
                <td class="num tabular">${fmtMoney(t.hr)}</td>
                <td class="center"><span class="badge ${cleared ? 'b-done' : 'b-zero'}">${cleared ? 'CLEARED' : 'NOT YET'}</span></td>
              </tr>
            `;
          }).join('');

          // Full Comparison Table
          compareEl.innerHTML = rows.map(r => {
            const roiStr = r.roiPct === null ? '—' : `${r.roiPct > 0 ? '+' : ''}${Math.round(r.roiPct).toLocaleString('en-US')}%`;
            return `
              <tr class="item-row ${r.id === best.id ? 'ad-row-active' : ''}">
                <td><strong>${r.name}</strong>${r.id === best.id ? ' <span class="badge b-done" style="padding:1px 5px;font-size:0.62rem;">BEST</span>' : ''}</td>
                <td class="num tabular">${fmtMoney(r.cost)}</td>
                <td class="center">${r.dur}</td>
                <td class="num tabular">${fmtMoney(r.costHr)}</td>
                <td class="num tabular">${fmtBoostPct(r.boost)}</td>
                <td class="num tabular">${r.cost > 0 ? fmtMoney(r.breakEvenHr) : '—'}</td>
                <td class="num tabular">${fmtSigned(r.extraRevHr)}</td>
                <td class="num tabular" style="color:${r.netHr > 0 ? 'var(--accent-mint)' : (r.netHr < 0 ? 'var(--danger)' : 'inherit')};"><strong>${fmtSigned(r.netHr)}</strong></td>
                <td class="num tabular">${r.hours > 0 ? fmtSigned(r.netRun) : '$0'}</td>
                <td class="num tabular">${roiStr}</td>
              </tr>
            `;
          }).join('');
        }

        function switchPeriod(target) {
          if (anState.period === target) return;
          const prevHr = anState.period === '5m' ? anState.amount * 12 : anState.amount;
          anState.period = target;
          anState.amount = target === '5m' ? Math.round((prevHr / 12) * 100) / 100 : Math.round(prevHr * 100) / 100;
          inputEl.value = anState.amount === 0 ? '0' : String(anState.amount);
          saveAnState();
          renderAdAnalysis();
        }

        subcatEl.addEventListener('change', () => {
          anState.subcat = subcatEl.value;
          saveAnState();
          renderAdAnalysis();
        });
        p5Btn.addEventListener('click', () => switchPeriod('5m'));
        pHrBtn.addEventListener('click', () => switchPeriod('hr'));
        inputEl.addEventListener('input', () => {
          anState.amount = Math.max(0, Number(inputEl.value) || 0);
          saveAnState();
          renderAdAnalysis();
        });
        modelEl.addEventListener('change', () => {
          anState.model = modelEl.value;
          saveAnState();
          renderAdAnalysis();
        });
        document.getElementById('adAnRushChk').addEventListener('change', e => {
          anState.demandRush = Boolean(e.target.checked);
          saveAnState();
          renderAdAnalysis();
        });
        document.getElementById('adAnPullIncomeBtn').addEventListener('click', () => {
          const inc = computeIncomeStats(computeGlobalSummary());
          const hr = Math.max(0, Number(inc.hourlyBeforeAds) || 0);
          if (state.income.subcat && SELLABLE_MAP.has(state.income.subcat)) {
            anState.subcat = state.income.subcat;
          }
          anState.model = normalizeAdModel(state.income.adModel);
          anState.demandRush = Boolean(state.income.demandRush);
          anState.amount = anState.period === '5m' ? Math.round((hr / 12) * 100) / 100 : Math.round(hr);
          inputEl.value = String(anState.amount);
          saveAnState();
          renderAdAnalysis();
          showToast(`Pulled ${fmtMoney(hr)}/hr${anState.demandRush ? ' + Demand Rush' : ''} from Income tab`, 'ok');
        });
        document.getElementById('adAnResetBtn').addEventListener('click', () => {
          anState.subcat = '';
          anState.period = '5m';
          anState.amount = 0;
          anState.model = 'mult';
          anState.demandRush = false;
          inputEl.value = '0';
          saveAnState();
          renderAdAnalysis();
        });
        cardsEl.addEventListener('click', e => {
          const btn = e.target.closest('[data-apply-ad]');
          if (!btn) return;
          const id = normalizeAdCampaignId(btn.getAttribute('data-apply-ad'));
          state.income.adCampaign = id;
          if (anState.subcat && SELLABLE_MAP.has(anState.subcat)) {
            state.income.subcat = anState.subcat;
          }
          state.income.adModel = normalizeAdModel(anState.model);
          state.income.demandRush = Boolean(anState.demandRush);
          saveState();
          renderAll();
          renderAdAnalysis();
          const spec = AD_SPECS.find(s => s.id === id);
          showToast(id === 'none' ? 'Cleared active ad campaign in Income tab' : `Applied ${spec.name} to Income tab`, 'ok');
        });

        const tabBtn = document.getElementById('tabBtnAdCampaigns');
        if (tabBtn) tabBtn.addEventListener('click', renderAdAnalysis);

        window.__rt2Modules = window.__rt2Modules || {};
        window.__rt2Modules.getAdAnalysis = () => ({ ...anState });
        window.__rt2Modules.setAdAnalysis = (obj) => {
          loadAnStateFromObj(obj);
          saveAnState();
          renderAdAnalysis();
        };
        window.__rt2Modules.resetAdAnalysis = () => {
          localStorage.removeItem(AD_AN_KEY);
          anState.subcat = ''; anState.period = '5m'; anState.amount = 0; anState.model = 'mult'; anState.demandRush = false;
          renderAdAnalysis();
        };

        window.renderAdAnalysis = renderAdAnalysis;
        renderAdAnalysis();
      } catch (err) {
        console.error('Ad Campaigns tab init error:', err);
      }
    })();

    // =========================================================================
    // 10. ROAD TO LB (Isolated module — leaves RT2V4 cookies untouched)
    // =========================================================================
    (function initRoadToLb() {
      try {
        if (!document.getElementById('tab-road-to-lb')) return;

        const RLB_KEY = 'rt2_road_to_lb_v1';
        const GOALS = {
          '1b': {
            id: '1b',
            name: '1 Billion',
            targetMt: 2,
            targetLabel: '2 MT',
            unitHeader: '2 MT Target',
            badgeCls: 'b-bmt'
          },
          'lb': {
            id: 'lb',
            name: 'Leaderboard',
            targetMt: 5,
            targetLabel: '5 MT (BMT)',
            unitHeader: '5 MT (BMT) Target',
            badgeCls: 'b-lmt'
          }
        };

        const rlbState = {
          goal: '1b',
          scope: 'ALL',
          sort: 'mtLeftRank',
          hideDone: true,
          query: ''
        };

        try {
          const raw = localStorage.getItem(RLB_KEY);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed.goal === '1b' || parsed.goal === 'lb') rlbState.goal = parsed.goal;
            if (['ALL', 'STANDARD', 'SEASONAL'].includes(parsed.scope)) rlbState.scope = parsed.scope;
            if (parsed.v >= 2 && ['mtLeftRank', 'rank', 'mtRankAsc', 'unitsAsc', 'pctDesc', 'sheet'].includes(parsed.sort)) {
              rlbState.sort = parsed.sort;
            }
            if (typeof parsed.hideDone === 'boolean') rlbState.hideDone = parsed.hideDone;
          }
        } catch (e) {}

        function saveRlbState() {
          try {
            localStorage.setItem(RLB_KEY, JSON.stringify({
              v: 2,
              goal: rlbState.goal,
              scope: rlbState.scope,
              sort: rlbState.sort,
              hideDone: rlbState.hideDone
            }));
          } catch (e) {}
        }

        const btn1b = document.getElementById('rlbGoal1bBtn');
        const btnLb = document.getElementById('rlbGoalLbBtn');
        const subtitleEl = document.getElementById('rlbGoalSubtitle');
        const summaryGridEl = document.getElementById('rlbSummaryGrid');
        const doneBannerEl = document.getElementById('rlbDoneBanner');
        const listTitleEl = document.getElementById('rlbListTitle');
        const listCountEl = document.getElementById('rlbListCount');
        const targetUnitsThEl = document.getElementById('rlbTargetUnitsTh');
        const searchEl = document.getElementById('rlbSearchInput');
        const scopeEl = document.getElementById('rlbScopeFilter');
        const sortEl = document.getElementById('rlbSortSelect');
        const hideDoneEl = document.getElementById('rlbHideDoneChk');
        const tbodyEl = document.getElementById('rlbTbody');

        scopeEl.value = rlbState.scope;
        sortEl.value = rlbState.sort;
        hideDoneEl.checked = rlbState.hideDone;

        function renderRoadToLb() {
          const cfg = GOALS[rlbState.goal] || GOALS['1b'];
          const counts = getAccessibleCounts();
          const singleSubcats = counts.subcats - counts.multiSubcats;

          const is1b = cfg.id === '1b';
          btn1b.classList.toggle('active', is1b);
          btn1b.setAttribute('aria-pressed', String(is1b));
          btnLb.classList.toggle('active', !is1b);
          btnLb.setAttribute('aria-pressed', String(!is1b));

          subtitleEl.textContent = `${cfg.name} Goal · Target: ${cfg.targetLabel} on all ${counts.items} accessible items`;
          listTitleEl.textContent = `Items to Sell — ${cfg.name} Goal (${cfg.targetLabel} / Item)`;
          targetUnitsThEl.textContent = cfg.unitHeader;

          let completedItems = 0;
          let earnedGoalTrees = 0;
          let totalUnitsLeft = 0;

          const allRows = ITEMS.filter(isItemAccessible).map(it => {
            const m = computeItemMetrics(it, state.sales[it.id]);
            const targetUnits = getMilestoneAtTier(it.initMt, cfg.targetMt);
            const unitsLeft = Math.max(0, targetUnits - m.sales);
            const mtLeft = Math.max(0, cfg.targetMt - m.mtLevel);
            const done = m.mtLevel >= cfg.targetMt;
            const pct = targetUnits > 0 ? Math.min(100, (m.sales / targetUnits) * 100) : 100;
            const cappedTrees = Math.min(m.mtLevel, cfg.targetMt);

            if (done) completedItems++;
            earnedGoalTrees += cappedTrees;
            totalUnitsLeft += unitsLeft;

            return { item: it, m, targetUnits, unitsLeft, mtLeft, done, pct };
          });

          const totalItems = allRows.length;
          const remainingItems = totalItems - completedItems;
          const totalGoalTrees = totalItems * cfg.targetMt;
          const itemsPct = totalItems > 0 ? (completedItems / totalItems) * 100 : 100;
          const treesPct = totalGoalTrees > 0 ? (earnedGoalTrees / totalGoalTrees) * 100 : 100;

          let rewardText = '';
          if (cfg.id === '1b') {
            const rewardMt = totalItems * 2;
            rewardText = `${fmtNum(rewardMt)} MT (+${fmtNum(rewardMt * 2)}%)`;
          } else {
            const rewardMt = totalItems * 4 + singleSubcats;
            const rewardLmt = counts.lmtCap;
            const boostPct = rewardMt * 2 + rewardLmt * 20;
            rewardText = `${fmtNum(rewardMt)} MT + ${rewardLmt} BMT (+${fmtNum(boostPct)}%)`;
          }

          summaryGridEl.innerHTML = `
            <div class="store-stat-tile">
              <div class="lbl">Items at ${cfg.targetLabel}</div>
              <div class="val">${completedItems} / ${totalItems} <span class="small muted">(${itemsPct.toFixed(1)}%)</span></div>
              <div class="mini-progress"><div style="width:${itemsPct.toFixed(1)}%"></div></div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Items Left to Sell</div>
              <div class="val" style="color:${remainingItems === 0 ? 'var(--accent-mint)' : 'var(--warning)'};">${fmtNum(remainingItems)}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Goal Tree Progress</div>
              <div class="val">${fmtNum(earnedGoalTrees)} / ${fmtNum(totalGoalTrees)} MT</div>
              <div class="mini-progress"><div style="width:${treesPct.toFixed(1)}%;background:${cfg.id === 'lb' ? 'var(--accent-purple)' : 'var(--accent-2)'};"></div></div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Total Units Remaining</div>
              <div class="val">${fmtNum(totalUnitsLeft)}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Boost Upon Completion</div>
              <div class="val" style="font-size:0.9rem;">${rewardText}</div>
            </div>
          `;

          if (remainingItems === 0 && totalItems > 0) {
            doneBannerEl.classList.remove('hidden');
            doneBannerEl.innerHTML = `
              <div>
                <strong>🎉 ${cfg.name} Goal Complete!</strong>
                <div class="small">All ${totalItems} accessible items have reached at least ${cfg.targetLabel}.</div>
              </div>
              ${cfg.id === '1b' ? '<button type="button" class="mini-btn lmt-btn" id="rlbSwitchToLbBtn">Next: Switch to Leaderboard (5 MT) →</button>' : ''}
            `;
            const swBtn = document.getElementById('rlbSwitchToLbBtn');
            if (swBtn) {
              swBtn.addEventListener('click', () => {
                rlbState.goal = 'lb';
                saveRlbState();
                renderRoadToLb();
              });
            }
          } else {
            doneBannerEl.classList.add('hidden');
          }

          const q = (rlbState.query || '').trim().toLowerCase();
          const filtered = allRows.filter(r => {
            if (rlbState.hideDone && r.done) return false;
            if (rlbState.scope === 'STANDARD' && r.item.givenRank < 1) return false;
            if (rlbState.scope === 'SEASONAL' && r.item.givenRank !== 0) return false;
            if (q) {
              const hit = r.item.name.toLowerCase().includes(q)
                || r.item.subcat.toLowerCase().includes(q)
                || r.item.group.toLowerCase().includes(q);
              if (!hit) return false;
            }
            return true;
          });

          filtered.sort((a, b) => {
            if (rlbState.sort === 'rank') {
              return (a.item.givenRank - b.item.givenRank) || (a.mtLeft - b.mtLeft) || (a.unitsLeft - b.unitsLeft) || (a.item.id - b.item.id);
            }
            if (rlbState.sort === 'mtRankAsc') {
              return (a.m.mtLevel - b.m.mtLevel) || (a.item.givenRank - b.item.givenRank) || (a.unitsLeft - b.unitsLeft) || (a.item.id - b.item.id);
            }
            if (rlbState.sort === 'unitsAsc') {
              return (a.unitsLeft - b.unitsLeft) || (a.item.givenRank - b.item.givenRank) || (a.item.id - b.item.id);
            }
            if (rlbState.sort === 'pctDesc') {
              return (b.pct - a.pct) || (a.unitsLeft - b.unitsLeft) || (a.item.givenRank - b.item.givenRank);
            }
            if (rlbState.sort === 'sheet') {
              return a.item.id - b.item.id;
            }
            // Default ('mtLeftRank'): Least MT left to goal first, then easiest rank
            return (a.mtLeft - b.mtLeft) || (a.item.givenRank - b.item.givenRank) || (a.unitsLeft - b.unitsLeft) || (a.item.id - b.item.id);
          });

          listCountEl.textContent = `Showing ${filtered.length} of ${totalItems} items (${remainingItems} remaining)`;

          if (filtered.length === 0) {
            tbodyEl.innerHTML = `<tr><td colspan="9" class="center muted" style="padding:20px;">${
              remainingItems === 0
                ? `All items have reached ${cfg.targetLabel}! Uncheck "Hide completed items" to review them.`
                : 'No items match your current filter.'
            }</td></tr>`;
            return;
          }

          tbodyEl.innerHTML = filtered.map(r => {
            const it = r.item;
            const rankCls = it.givenRank === 0 ? 'rank-num seasonal' : (it.givenRank <= 3 ? 'rank-num top-3' : 'rank-num');
            const statusBadge = r.done
              ? `<span class="badge b-done">✔ ${r.m.mtLevel} MT</span>`
              : `<span class="badge ${getMtBadgeClass(r.m.mtLevel)}">${r.m.mtLevel} / ${cfg.targetMt} MT</span>`;
            const lbBonusTag = (cfg.id === 'lb' && !r.done)
              ? (it.isSingle
                ? '<span class="badge b-bmt" style="margin-left:4px;font-size:0.64rem;" title="Extra Money Tree">+EMT</span>'
                : '<span class="badge b-lmt" style="margin-left:4px;font-size:0.64rem;" title="Big Money Tree">BMT</span>')
              : '';
            const needsMultiSteps = !r.done && r.m.mtLevel < cfg.targetMt - 1;
            const finishBtnCls = cfg.id === 'lb' ? 'lmt-btn' : 'emerald';

            return `
              <tr class="item-row">
                <td class="center"><span class="${rankCls}">${it.rankLabel}</span></td>
                <td><strong>${it.name}</strong>${lbBonusTag}</td>
                <td>
                  <span class="small">${it.subcat}</span>
                  <span class="small muted">(${it.group})</span>
                </td>
                <td class="num">
                  <input type="number" inputmode="numeric" min="0" class="sales-input" value="${r.m.sales}"
                    onchange="onItemSalesChange(${it.id}, this.value)" aria-label="Sales for ${it.name}" />
                </td>
                <td class="center">${statusBadge}</td>
                <td class="num tabular">${fmtNum(r.targetUnits)}</td>
                <td class="num tabular"><strong>${fmtNum(r.unitsLeft)}</strong></td>
                <td class="prog-cell">
                  <div class="small tabular" style="display:flex;justify-content:space-between;">
                    <span>${r.pct.toFixed(1)}%</span>
                  </div>
                  <div class="prog-bar"><div style="width:${r.pct.toFixed(1)}%;${cfg.id === 'lb' && !r.done ? 'background:var(--accent-purple);' : ''}"></div></div>
                </td>
                <td class="center">
                  ${r.done
                    ? `<button type="button" class="mini-btn" onclick="jumpToSubcatInTracker('${it.subcat.replace(/'/g, "\'")}')">View</button>`
                    : `${needsMultiSteps ? `<button type="button" class="mini-btn primary" onclick="quickAddUnits(${it.id}, ${Math.max(1, r.m.unitsToSell)})">+Next MT</button> ` : ''}<button type="button" class="mini-btn ${finishBtnCls}" onclick="quickAddUnits(${it.id}, ${r.unitsLeft})">+Hit ${cfg.targetMt} MT</button>`
                  }
                </td>
              </tr>
            `;
          }).join('');
        }

        function setGoal(goalId) {
          if (goalId !== '1b' && goalId !== 'lb') return;
          rlbState.goal = goalId;
          saveRlbState();
          renderRoadToLb();
        }

        btn1b.addEventListener('click', () => setGoal('1b'));
        btnLb.addEventListener('click', () => setGoal('lb'));
        searchEl.addEventListener('input', e => { rlbState.query = e.target.value; renderRoadToLb(); });
        scopeEl.addEventListener('change', e => { rlbState.scope = e.target.value; saveRlbState(); renderRoadToLb(); });
        sortEl.addEventListener('change', e => { rlbState.sort = e.target.value; saveRlbState(); renderRoadToLb(); });
        hideDoneEl.addEventListener('change', e => { rlbState.hideDone = e.target.checked; saveRlbState(); renderRoadToLb(); });

        const tabBtn = document.getElementById('tabBtnRoadToLb');
        if (tabBtn) tabBtn.addEventListener('click', renderRoadToLb);

        window.__rt2Modules = window.__rt2Modules || {};
        window.__rt2Modules.getRoadToLb = () => ({
          goal: rlbState.goal,
          scope: rlbState.scope,
          sort: rlbState.sort,
          hideDone: rlbState.hideDone
        });
        window.__rt2Modules.setRoadToLb = (p) => {
          if (!p || typeof p !== 'object') return;
          if (p.goal === '1b' || p.goal === 'lb') rlbState.goal = p.goal;
          if (['ALL', 'STANDARD', 'SEASONAL'].includes(p.scope)) rlbState.scope = p.scope;
          if (['mtLeftRank', 'rank', 'mtRankAsc', 'unitsAsc', 'pctDesc', 'sheet'].includes(p.sort)) rlbState.sort = p.sort;
          if (typeof p.hideDone === 'boolean') rlbState.hideDone = p.hideDone;
          scopeEl.value = rlbState.scope;
          sortEl.value = rlbState.sort;
          hideDoneEl.checked = rlbState.hideDone;
          saveRlbState();
          renderRoadToLb();
        };
        window.__rt2Modules.resetRoadToLb = () => {
          localStorage.removeItem(RLB_KEY);
          rlbState.goal = '1b'; rlbState.scope = 'ALL'; rlbState.sort = 'mtLeftRank'; rlbState.hideDone = true; rlbState.query = '';
          searchEl.value = ''; scopeEl.value = 'ALL'; sortEl.value = 'mtLeftRank'; hideDoneEl.checked = true;
          renderRoadToLb();
        };

        window.renderRoadToLb = renderRoadToLb;
        renderRoadToLb();
      } catch (err) {
        console.error('Road to LB tab init error:', err);
      }
    })();

    // =========================================================================
    // 10B. STORE OPTIMIZER & MECHANICS LAB (Isolated module — NEW)
    // =========================================================================
    (function initStoreOptimizer() {
      try {
        if (!document.getElementById('tab-optimizer')) return;

        const OPT_KEY = 'rt2_store_optimizer_v1';
        const AMENITY_ITEMS = [
          { id: 'glassAwning',   name: 'Awnings (6 types · 1 tile)',cost: 250,   pts: 10, tiles: 0,  delay: false, note: 'No placement limit; 4× cheaper/pt than Rooftop AC; zero floor loss' },
          { id: 'rooftopAc',     name: 'Rooftop A/C Unit (2 tiles)',cost: 2000,  pts: 20, tiles: 0,  delay: false, note: 'No placement limit; place over customer zones for green heatmap' },
          { id: 'smallBath',     name: 'Small Bathroom (2×2)',      cost: 4000,  pts: 40, tiles: 4,  delay: true,  note: '2 Small = 1 Large (+80) for less cash & half tiles; +10–15s trip' },
          { id: 'largeBath',     name: 'Large Bathroom (5×3)',      cost: 10000, pts: 80, tiles: 15, delay: true,  note: '$0 revenue; adds 10–15s customer delay; hidden from trash heatmap' },
          { id: 'samsRound',     name: 'Food Stall (Sam’s / Round)',cost: 6500,  pts: 80, tiles: 9,  delay: false, note: 'Infinite stock, flat $12/order (no MT scaling); needs Cashier + seats' },
          { id: 'mamaRocky',     name: 'Food Stall (Mama / Rocky)', cost: 4500,  pts: 55, tiles: 6,  delay: false, note: 'Infinite stock, flat $12/order (no MT scaling); needs Cashier + seats' },
          { id: 'booth',         name: 'Food Court Booth / Table',  cost: 500,   pts: 10, tiles: 4,  delay: false, note: 'Required for Food Court stalls' }
        ];

        const HIDDEN_QUIRKS = [
          {
            tag: 'Demand Rush',
            cls: 'warn',
            title: 'Demand Rush (2 Subcategories · 3 Hours) + Ads',
            body: 'Boosts 2 random subcategories for 3 hours (+50% demand). Price adds +1× base profit while Ads scale the overall sell price (e.g., a top player’s Tank goes from $1,657,680 to $1,675,680, +$18,000 with Large Ad), rather than doubling MT-boosted profit.'
          },
          {
            tag: 'v1.9 Meta',
            cls: 'good',
            title: '$1.5M/hr F2P Economy Car Dealership',
            body: '18×13 core (+9 tiles sides), all 4 Economy Cars (Floor + Spinning Display each), 16-car storage, 1 Tram + 2 Bus Stops + 22 Parking (10 EV / 12 Std), 100 Signage, Rooftop ACs, 1 Cashier, 4 Restockers, 4 Janitors, 1 Manager (200%, Instant Delivery OFF), 1 Guard, 2 Cargo Helicopters, 4 Finance Reps (Loan: ANY), Large Ad Campaign.'
          },
          {
            tag: 'Money Trees',
            cls: 'good',
            title: 'Condiments Beat Candy for Big Money Trees',
            body: 'Candy (1 item) only yields 1 BMT + 1 EMT (+22%) at 5 MT. Condiments (2 high-demand items) yield 3 BMTs (+60%)—equivalent to 30 Normal MTs from just 2 items.'
          },
          {
            tag: 'Workforce',
            cls: 'good',
            title: '1-Tile Restocker & Guard Statue Trick',
            body: 'Assigning a Restocker to a 1-tile zone right beside a high-turnover shelf refills it nearly instantaneously with zero walk waste. Multiple employees can also stack on the exact same single tile.'
          },
          {
            tag: 'Robots',
            cls: 'warn',
            title: 'Robot Workers: Always 1,000× Hire Cost (All Roles)',
            body: 'Every human worker role can be replaced by a Level-5-speed Robot Worker for 1,000× the human hire cost with $0/min wages forever: $200k (Cashier/Restocker/Janitor), $300k (Guard/Delivery Driver), or $400k (Manager/Finance Rep) — ~166.7h break-even.'
          },
          {
            tag: 'Payroll',
            cls: 'good',
            title: 'Closed Store $0 Payroll & Half-Pay Breaks',
            body: 'Closing your store immediately drops human wages to $0 even while workers finish tasks—always close during renovations. Sleeping workers on break cost 50% of normal wages.'
          },
          {
            tag: 'Layout',
            cls: 'danger',
            title: 'Avoid Escalators, 1-Tile Aisles & Multi-Floor Farms',
            body: 'Escalators are slower and pricier than Stairs. 1-tile aisles deadlock NPCs (use 2+ tiles, 3+ for main paths). Optimal endgame cash farms stay on 1 floor to keep Server Load low.'
          },
          {
            tag: 'Amenities',
            cls: 'warn',
            title: 'Amenities Heatmap & Unlimited Awnings / Rooftop A/C',
            body: 'Floor tiles turn red → green as amenities rise, and rating is scored where customers walk/stand. None of the 6 Awning types ($25/pt) or Rooftop A/Cs ($100/pt) have placement caps — place them over shopping zones to skip bathrooms (+10–15s delay).'
          },
          {
            tag: 'Delivery',
            cls: 'danger',
            title: 'Instant Delivery (+25%) Negative-Margin Traps',
            body: 'At 1.00x MT, Instant Delivery loses money on Economy Cars (-$1,250, clears at 1.63x), Military Vehicles (-$12,500, clears at 2.25x), and Armored Vehicles (-$106,250, clears at 8.08x). Use 2× Cargo Helicopters (48s dock) instead.'
          },
          {
            tag: 'Transit',
            cls: 'good',
            title: 'Tram ($5M · 10×3), Bus (9×2 + 9×3) & Shared Parking',
            body: 'Underground Tram ($5M, 10×3, center 4×3 usable, max 1) brings zero robbers. Bus Stations ($500k, max 2) take 9×2 plus 9×3 unusable clearance in front (2 overhang spots for plants/awnings). Normal & EV parking share the +$1k escalator (+$5k surcharge/EV, max 10 EV).'
          },
          {
            tag: 'Plot & Floors',
            cls: 'good',
            title: 'Plot Grid (56×40 vs 64×56) & BMT Roof Clipping',
            body: 'Standard plots are 56×40 (140 BMTs/layer, 3 floors + roof); More Land is 64×56 (224 BMTs/layer, fits full 211/218 cap on 1 roof); Extra Floor gives 4 floors + roof. BMTs take 2×2 base + 4×4 top, the 12 tiles between trunks stay usable, and roof canopies clip freely above the roof.'
          }
        ];

        function createDefaultOptState() {
          return {
            moreLand: false,
            extraFloor: false,
            shopFloors: 1,
            mtTarget: 0,
            mtTouched: false,
            bmtTarget: 0,
            bmtTouched: false,
            stdPark: 12,
            evPark: 10,
            busStops: 2,
            floorTiles: 300,
            hasTram: true,
            storageRacks: 16,
            rackSubcat: 'Economy Cars',
            rackQty: 16,
            amenities: { glassAwning: 20, rooftopAc: 0, smallBath: 0, largeBath: 0, samsRound: 0, mamaRocky: 0, booth: 0 },
            quirkQuery: ''
          };
        }

        const optState = createDefaultOptState();

        function applyOptStateObj(p) {
          if (!p || typeof p !== 'object') return;
          if (typeof p.moreLand === 'boolean') optState.moreLand = p.moreLand;
          if (typeof p.extraFloor === 'boolean') optState.extraFloor = p.extraFloor;
          if ([1, 2, 3, 4].includes(Number(p.shopFloors))) optState.shopFloors = Number(p.shopFloors);
          if (Number.isFinite(Number(p.mtTarget))) { optState.mtTarget = Math.max(0, Math.floor(Number(p.mtTarget))); optState.mtTouched = Boolean(p.mtTouched); }
          if (Number.isFinite(Number(p.bmtTarget))) { optState.bmtTarget = Math.max(0, Math.floor(Number(p.bmtTarget))); optState.bmtTouched = p.bmtTouched !== undefined ? Boolean(p.bmtTouched) : true; }
          if (Number.isFinite(Number(p.stdPark))) optState.stdPark = Math.max(0, Math.floor(Number(p.stdPark)));
          if (Number.isFinite(Number(p.evPark))) optState.evPark = Math.min(10, Math.max(0, Math.floor(Number(p.evPark))));
          if (Number.isFinite(Number(p.busStops))) optState.busStops = Math.min(2, Math.max(0, Math.floor(Number(p.busStops))));
          if (Number.isFinite(Number(p.floorTiles))) optState.floorTiles = Math.max(0, Math.floor(Number(p.floorTiles)));
          if (typeof p.hasTram === 'boolean') optState.hasTram = p.hasTram;
          if (Number.isFinite(Number(p.storageRacks))) optState.storageRacks = Math.min(500, Math.max(0, Math.floor(Number(p.storageRacks))));
          if (typeof p.rackSubcat === 'string' && SELLABLE_MAP.has(p.rackSubcat)) optState.rackSubcat = p.rackSubcat;
          if (Number.isFinite(Number(p.rackQty))) optState.rackQty = Math.max(1, Math.floor(Number(p.rackQty)));
          if (p.amenities && typeof p.amenities === 'object') {
            AMENITY_ITEMS.forEach(a => {
              if (Number.isFinite(Number(p.amenities[a.id]))) {
                optState.amenities[a.id] = Math.max(0, Math.floor(Number(p.amenities[a.id])));
              }
            });
          }
        }

        try {
          const raw = localStorage.getItem(OPT_KEY);
          if (raw) applyOptStateObj(JSON.parse(raw));
        } catch (e) {}

        function saveOptState() {
          try { localStorage.setItem(OPT_KEY, JSON.stringify(optState)); } catch (e) {}
        }

        // Shared parking escalator: Standard & EV share +$1,000/spot (Spot 1 = $1k, Spot 2 = $2k, ..., Spot N = $Nk)
        // plus an extra +$5,000 surcharge per EV spot (capped at 10 EV spots).
        function calcSharedParkingCost(stdCount, evCount) {
          const s = Math.max(0, Math.floor(Number(stdCount) || 0));
          const e = Math.min(10, Math.max(0, Math.floor(Number(evCount) || 0)));
          const total = s + e;
          const sharedBase = total > 0 ? 1000 * ((total * (total + 1)) / 2) : 0;
          const evExtra = e * 5000;
          return {
            std: s,
            ev: e,
            total,
            sharedBase,
            evExtra,
            parkingTotal: sharedBase + evExtra,
            nextStdPrice: (total + 1) * 1000,
            nextEvPrice: e >= 10 ? null : ((total + 1) * 1000 + 5000)
          };
        }

        function getPlotSpecs() {
          const width = optState.moreLand ? 64 : 56;
          const depth = optState.moreLand ? 56 : 40;
          const areaPerFloor = width * depth; // 2,240 standard | 3,584 More Land
          const interiorFloors = optState.extraFloor ? 4 : 3;
          const totalSurfaces = interiorFloors + 1; // + Roof layer
          const bmtCols = Math.floor(width / 4);  // 14 standard | 16 More Land
          const bmtRows = Math.floor(depth / 4);  // 10 standard | 14 More Land
          const maxBmtPerLayer = bmtCols * bmtRows; // 140 standard | 224 More Land
          return {
            width,
            depth,
            areaPerFloor,
            interiorFloors,
            totalSurfaces,
            totalInteriorArea: areaPerFloor * interiorFloors,
            bmtCols,
            bmtRows,
            maxBmtPerLayer
          };
        }

        // Exact 2×2 Normal MT slot generator for a W×D floor with optional centered BMT trunks/canopies.
        // Returns array of { x, z } top-left tile coordinates for every non-overlapping 2×2 Normal MT slot.
        function getNormalMtSlots2x2(plot, role, bmtCount) {
          const W = plot.width;
          const D = plot.depth;
          const slots = [];

          if (role === 'open' || (role === 'bmt-base' && bmtCount <= 0)) {
            for (let z = 0; z + 1 < D; z += 2) {
              for (let x = 0; x + 1 < W; x += 2) slots.push({ x, z });
            }
            return slots;
          }

          if (role === 'bmt-canopy') {
            for (let idx = bmtCount; idx < plot.maxBmtPerLayer; idx++) {
              const c = idx % plot.bmtCols;
              const r = Math.floor(idx / plot.bmtCols);
              const x0 = c * 4, z0 = r * 4;
              slots.push({ x: x0, z: z0 }, { x: x0 + 2, z: z0 }, { x: x0, z: z0 + 2 }, { x: x0 + 2, z: z0 + 2 });
            }
            return slots;
          }

          // role === 'bmt-base' with bmtCount > 0:
          // BMT trunks occupy 2×2 at (4c+1, 4r+1) inside each 4×4 cell.
          const occ = new Uint8Array(W * D);
          const count = Math.min(bmtCount, plot.maxBmtPerLayer);
          for (let i = 0; i < count; i++) {
            const c = i % plot.bmtCols;
            const r = Math.floor(i / plot.bmtCols);
            const tx = c * 4 + 1, tz = r * 4 + 1;
            occ[tz * W + tx] = 1;
            occ[tz * W + tx + 1] = 1;
            occ[(tz + 1) * W + tx] = 1;
            occ[(tz + 1) * W + tx + 1] = 1;
          }

          const usedBmtRows = Math.ceil(count / plot.bmtCols);
          const bmtZoneZEnd = usedBmtRows * 4;

          // Pass 1: Shifted odd 2×2 lattice in BMT rows — fits cleanly into every 2×2 gap between BMT trunks
          for (let z = 1; z + 1 < bmtZoneZEnd; z += 2) {
            for (let x = 1; x + 1 < W; x += 2) {
              if (!occ[z * W + x] && !occ[z * W + x + 1] && !occ[(z + 1) * W + x] && !occ[(z + 1) * W + x + 1]) {
                occ[z * W + x] = occ[z * W + x + 1] = occ[(z + 1) * W + x] = occ[(z + 1) * W + x + 1] = 1;
                slots.push({ x, z });
              }
            }
          }

          // Pass 2: Regular even 2×2 lattice in remaining open rows below BMT zone
          for (let z = bmtZoneZEnd; z + 1 < D; z += 2) {
            for (let x = 0; x + 1 < W; x += 2) {
              if (!occ[z * W + x] && !occ[z * W + x + 1] && !occ[(z + 1) * W + x] && !occ[(z + 1) * W + x + 1]) {
                occ[z * W + x] = occ[z * W + x + 1] = occ[(z + 1) * W + x] = occ[(z + 1) * W + x + 1] = 1;
                slots.push({ x, z });
              }
            }
          }
          return slots;
        }

        // Exact combined placement solver for Big MTs (2×2 trunk + 4×4 canopy, 2 stories)
        // and Normal MTs (2×2 = 4 tiles, 1 story — packed into exact non-overlapping 2×2 slots).
        function computeTreePlacement(plot, shopFloors, mtN, bmtN) {
          const freeInteriorFloors = Math.max(0, plot.interiorFloors - shopFloors);
          const availInteriorBmtLayers = Math.floor(freeInteriorFloors / 2);
          const availBmtLayers = availInteriorBmtLayers + 1; // + Roof layer

          // 1. Place BMTs: Roof first, then 2-story interior layers above shopFloors
          const roofBmt = Math.min(bmtN, plot.maxBmtPerLayer);
          let remBmt = Math.max(0, bmtN - roofBmt);
          const interiorBmtLayers = []; // { baseFloor, topFloor, count }
          for (let l = 0; l < availInteriorBmtLayers; l++) {
            const take = Math.min(remBmt, plot.maxBmtPerLayer);
            interiorBmtLayers.push({
              baseFloor: shopFloors + l * 2,
              topFloor: shopFloors + l * 2 + 1,
              count: take
            });
            remBmt -= take;
          }
          const bmtOverflow = remBmt;

          // Build per-floor Normal MT 2×2 slots above shopFloors
          const openSlots = getNormalMtSlots2x2(plot, 'open', 0);
          const floorMap = new Map();
          for (let f = shopFloors; f < plot.interiorFloors; f++) {
            floorMap.set(f, {
              floorIdx: f,
              role: 'open',
              bmtCount: 0,
              mtSlots: openSlots,
              mtCap: openSlots.length,
              mtPlaced: 0
            });
          }
          interiorBmtLayers.forEach(layer => {
            if (layer.count > 0) {
              const baseEntry = floorMap.get(layer.baseFloor);
              if (baseEntry) {
                baseEntry.role = 'bmt-base';
                baseEntry.bmtCount = layer.count;
                baseEntry.mtSlots = getNormalMtSlots2x2(plot, 'bmt-base', layer.count);
                baseEntry.mtCap = baseEntry.mtSlots.length;
              }
              const topEntry = floorMap.get(layer.topFloor);
              if (topEntry) {
                topEntry.role = 'bmt-canopy';
                topEntry.bmtCount = layer.count;
                topEntry.mtSlots = getNormalMtSlots2x2(plot, 'bmt-canopy', layer.count);
                topEntry.mtCap = topEntry.mtSlots.length;
              }
            }
          });

          // Roof Normal MT 2×2 slots
          const roofMtSlots = getNormalMtSlots2x2(plot, roofBmt > 0 ? 'bmt-base' : 'open', roofBmt);
          const roofMtCap = roofMtSlots.length;
          const roofMt = Math.min(mtN, roofMtCap);
          let remMt = Math.max(0, mtN - roofMt);

          // Fill free interior floors top-down (closest to roof first)
          const interiorFloorsMt = [];
          let interiorMtTotal = 0;
          let interiorMtCapTotal = 0;
          for (let f = plot.interiorFloors - 1; f >= shopFloors; f--) {
            const entry = floorMap.get(f);
            interiorMtCapTotal += entry.mtCap;
            const take = Math.min(remMt, entry.mtCap);
            entry.mtPlaced = take;
            remMt -= take;
            interiorMtTotal += take;
            interiorFloorsMt.push(entry);
          }
          const mtOverflow = remMt;
          const totalMtCapacity = roofMtCap + interiorMtCapTotal;
          const bmtLayersNeeded = bmtN === 0 ? 0 : Math.ceil(bmtN / plot.maxBmtPerLayer);
          const maxBmtFit = availBmtLayers * plot.maxBmtPerLayer;

          return {
            freeInteriorFloors,
            availBmtLayers,
            maxBmtFit,
            bmtLayersNeeded,
            roofBmt,
            interiorBmtLayers,
            interiorBmtTotal: interiorBmtLayers.reduce((s, l) => s + l.count, 0),
            bmtOverflow,
            bmtFits: bmtOverflow === 0,
            roofMtSlots,
            roofMtCap,
            roofMt,
            interiorFloorsMt,
            interiorMtTotal,
            interiorMtCapTotal,
            totalMtCapacity,
            mtOverflow,
            mtFits: mtOverflow === 0
          };
        }

        function renderStoreOptimizer() {
          const sum = computeGlobalSummary();
          const cap = sum.activeLmtCap;
          const plot = getPlotSpecs();

          // Sync Plot & Floor toggles
          document.getElementById('optMoreLandChk').checked = optState.moreLand;
          document.getElementById('optMoreLandLabel').classList.toggle('active', optState.moreLand);
          document.getElementById('optExtraFloorChk').checked = optState.extraFloor;
          document.getElementById('optExtraFloorLabel').classList.toggle('active', optState.extraFloor);

          const shopSel = document.getElementById('optShopFloorsSelect');
          const maxShop = plot.interiorFloors;
          if (optState.shopFloors > maxShop) optState.shopFloors = maxShop;
          shopSel.innerHTML = Array.from({ length: maxShop }, (_, i) => {
            const f = i + 1;
            const suffix = f === 1 ? ' (1-Floor Meta)' : '';
            return `<option value="${f}" ${f === optState.shopFloors ? 'selected' : ''}>${f} Floor${f > 1 ? 's' : ''}${suffix}</option>`;
          }).join('');

          document.getElementById('optPlotSummaryText').textContent =
            `${plot.width}×${plot.depth} (${fmtNum(plot.areaPerFloor)} tiles/floor) · ${plot.interiorFloors} Floors + Roof (${fmtNum(plot.totalInteriorArea)} interior + ${fmtNum(plot.areaPerFloor)} roof) · ${plot.maxBmtPerLayer} BMT/layer`;

          if (!optState.mtTouched) optState.mtTarget = sum.currentMt;
          if (!optState.bmtTouched) optState.bmtTarget = sum.currentLmt;
          const mtN = Math.max(0, Math.floor(Number(optState.mtTarget) || 0));
          const bmtN = Math.min(cap, Math.max(0, Math.floor(Number(optState.bmtTarget) || 0)));

          const mtInput = document.getElementById('optMtCountInput');
          const mtRange = document.getElementById('optMtCountRange');
          if (mtRange && mtN > Number(mtRange.max)) {
            mtRange.max = String(Math.ceil(mtN / 500) * 500 + 500);
          }
          if (mtInput) mtInput.value = String(mtN);
          if (mtRange) mtRange.value = String(mtN);

          const bmtInput = document.getElementById('optBmtCountInput');
          const bmtRange = document.getElementById('optBmtCountRange');
          const bmtMaxBtn = document.getElementById('optBmtUseMaxBtn');
          bmtInput.max = String(cap);
          bmtRange.max = String(cap);
          bmtInput.value = String(bmtN);
          bmtRange.value = String(bmtN);
          if (bmtMaxBtn) bmtMaxBtn.textContent = `Max BMT (${cap})`;

          const plan = computeTreePlacement(plot, optState.shopFloors, mtN, bmtN);
          const mtBaseTiles = mtN * 4;
          const bmtBaseTiles = bmtN * 4;
          const totalBaseUsed = mtBaseTiles + bmtBaseTiles;
          const roofPct = (bmtN / plot.maxBmtPerLayer) * 100;
          const mtPct = plan.totalMtCapacity > 0 ? (mtN / plan.totalMtCapacity) * 100 : (mtN > 0 ? 999 : 0);
          const combinedBoostPct = mtN * 2 + bmtN * 20;
          const combinedMult = 1 + combinedBoostPct / 100;

          document.getElementById('optBmtFootprintGrid').innerHTML = `
            <div class="store-stat-tile" title="Normal MTs take 2×2 (4 tiles) each: ${fmtNum(plan.roofMtCap)} slots on roof + ${fmtNum(plan.interiorMtCapTotal)} on free interior floors">
              <div class="lbl">Normal MTs (2×2)</div>
              <div class="val" style="font-size:0.88rem;color:${plan.mtFits ? 'var(--accent-mint)' : 'var(--danger)'};">${fmtNum(mtN)} / ${fmtNum(plan.totalMtCapacity)} <span class="small muted">(${Math.min(999, mtPct).toFixed(0)}%)</span></div>
              <div class="small muted">Roof: ${fmtNum(plan.roofMt)}/${fmtNum(plan.roofMtCap)} · Int: ${fmtNum(plan.interiorMtTotal)}</div>
            </div>
            <div class="store-stat-tile" title="${fmtNum(bmtBaseTiles)} trunk tiles (2×2 ea) + 4×4 canopies">
              <div class="lbl">Big MTs (Roof ${plot.bmtCols}×${plot.bmtRows})</div>
              <div class="val" style="font-size:0.88rem;color:${!plan.bmtFits ? 'var(--danger)' : (roofPct <= 100 ? 'var(--accent-mint)' : 'var(--warning)')};">${bmtN} / ${plot.maxBmtPerLayer} <span class="small muted">(${roofPct.toFixed(0)}%)</span></div>
              <div class="small muted">Layers: ${plan.bmtLayersNeeded} / ${plan.availBmtLayers} avail</div>
            </div>
            <div class="store-stat-tile" title="${fmtNum(mtBaseTiles)} Normal MT tiles (2×2) + ${fmtNum(bmtBaseTiles)} BMT trunk tiles (2×2)">
              <div class="lbl">Base Tiles Used</div>
              <div class="val" style="font-size:0.88rem;">${fmtNum(totalBaseUsed)} tiles</div>
              <div class="small muted">${fmtNum(mtBaseTiles)} MT + ${fmtNum(bmtBaseTiles)} BMT</div>
            </div>
            <div class="store-stat-tile" title="Normal MTs: +${fmtNum(mtN * 2)}% · Big MTs: +${fmtNum(bmtN * 20)}%">
              <div class="lbl">Combined Tree Boost</div>
              <div class="val">+${fmtNum(combinedBoostPct)}%</div>
              <div class="small muted">${combinedMult.toFixed(2)}x multiplier</div>
            </div>
          `;

          const verdictEl = document.getElementById('optBmtFitVerdict');
          if (verdictEl) {
            const parts = [];
            // BMT fit summary
            if (bmtN === 0) {
              parts.push(`<span><strong>Big MTs:</strong> Roof holds up to <strong>${plot.maxBmtPerLayer}</strong> (<strong>${fmtNum(plan.maxBmtFit)}</strong> across ${plan.availBmtLayers} layer${plan.availBmtLayers === 1 ? '' : 's'}).</span>`);
            } else if (plan.bmtLayersNeeded === 1) {
              const spareBmt = plot.maxBmtPerLayer - bmtN;
              parts.push(`<span style="color:var(--accent-mint);font-weight:700;">✔ All ${bmtN} BMTs fit on Roof</span><span>(${spareBmt} roof BMT slots spare, ${fmtNum(plan.roofMtCap)} 2×2 Normal MT slots open on roof).</span>`);
            } else if (plan.bmtFits) {
              parts.push(`<span style="color:var(--warning);font-weight:700;">⚠ BMTs need ${plan.bmtLayersNeeded} layers</span><span>(${plan.roofBmt} roof + ${plan.interiorBmtTotal} interior; <strong>More Land</strong> fits 224 on roof alone).</span>`);
            } else {
              parts.push(`<span style="color:var(--danger);font-weight:700;">✖ ${plan.bmtOverflow} BMT overflow</span><span>(max ${plan.maxBmtFit} with ${optState.shopFloors}-floor shop; reduce shop floors or add More Land / Extra Floor).</span>`);
            }

            // Normal MT fit summary
            if (mtN === 0) {
              parts.push(`<span><strong>Normal MTs (2×2):</strong> Up to <strong>${fmtNum(plan.roofMtCap)}</strong> fit on the roof (<strong>${fmtNum(plan.totalMtCapacity)}</strong> total above your ${optState.shopFloors}-floor shop).</span>`);
            } else if (plan.interiorMtTotal === 0 && plan.mtFits) {
              const spareRoofMt = plan.roofMtCap - plan.roofMt;
              parts.push(`<span style="color:var(--accent-mint);font-weight:700;">✔ All ${fmtNum(mtN)} Normal MTs fit on Roof!</span><span>(${fmtNum(spareRoofMt)} 2×2 roof slots still open${bmtN > 0 ? ' between BMT trunks' : ''}).</span>`);
            } else if (plan.mtFits) {
              const spareTotalMt = plan.totalMtCapacity - mtN;
              parts.push(`<span style="color:var(--accent);font-weight:700;">✔ All ${fmtNum(mtN)} Normal MTs fit!</span><span>${fmtNum(plan.roofMt)} on roof + <strong>${fmtNum(plan.interiorMtTotal)}</strong> on upper interior floor(s) (${fmtNum(spareTotalMt)} 2×2 slots spare).</span>`);
            } else {
              parts.push(`<span style="color:var(--danger);font-weight:700;">✖ ${fmtNum(plan.mtOverflow)} Normal MT overflow!</span><span>Exceeds ${fmtNum(plan.totalMtCapacity)} non-shop 2×2 slots — add <strong>More Land</strong>, <strong>Extra Floor</strong>, or tuck extras onto shop floor corners.</span>`);
            }

            verdictEl.innerHTML = parts.join(' ');
          }

          // Parking & Transit Escalator (Shared parking escalator, EV max 10, Bus 9×2 + 9×3 clearance = 45t, Tram $5M 10×3)
          optState.evPark = Math.min(10, Math.max(0, optState.evPark));
          optState.busStops = Math.min(2, Math.max(0, optState.busStops));
          document.getElementById('optStdParkInput').value = optState.stdPark;
          document.getElementById('optEvParkInput').value = optState.evPark;
          document.getElementById('optBusStopInput').value = optState.busStops;
          document.getElementById('optFloorTilesInput').value = optState.floorTiles;
          document.getElementById('optTramChk').checked = optState.hasTram;

          const park = calcSharedParkingCost(optState.stdPark, optState.evPark);
          const busCost = optState.busStops * 500000;
          const tramCost = optState.hasTram ? 5000000 : 0;
          const totalTransitCost = park.parkingTotal + busCost + tramCost;

          // Ground tiles: Parking 2×8 (16t ea), Bus Station 9×2 + 9×3 clearance (45t ea), Tram 10×3 (30t, center 4×3 usable)
          const parkTiles = park.total * 16;
          const busTiles = optState.busStops * 45;
          const tramTiles = optState.hasTram ? 30 : 0;
          const spotTiles = parkTiles + busTiles + tramTiles;
          const transitPlotPct = (spotTiles / plot.areaPerFloor) * 100;
          const remainGround = Math.max(0, plot.areaPerFloor - spotTiles);

          const nextSpotNote = park.nextEvPrice != null
            ? `Next Std: ${fmtMoney(park.nextStdPrice)} · Next EV: ${fmtMoney(park.nextEvPrice)}`
            : `Next Std: ${fmtMoney(park.nextStdPrice)} · EV at 10/10 cap`;

          document.getElementById('optParkingSummary').innerHTML = `
            <div class="store-stat-tile" title="Parking ${fmtMoney(park.parkingTotal)} + Bus ${fmtMoney(busCost)} + Tram ${fmtMoney(tramCost)}">
              <div class="lbl">Total Transit Cost</div>
              <div class="val">${fmtMoney(totalTransitCost)}</div>
              <div class="small muted">Park ${fmtMoney(park.parkingTotal)} · Bus ${fmtMoney(busCost)}${tramCost ? ' · Tram $5M' : ''}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Next Spot (Shared)</div>
              <div class="val" style="font-size:0.82rem;">${nextSpotNote}</div>
            </div>
            <div class="store-stat-tile" title="Parking: ${fmtNum(parkTiles)}t · Bus (9×5 ea): ${fmtNum(busTiles)}t · Tram (10×3): ${fmtNum(tramTiles)}t">
              <div class="lbl">Transit Ground Area</div>
              <div class="val" style="font-size:0.9rem;">${fmtNum(spotTiles)} tiles <span class="small muted">(${transitPlotPct.toFixed(1)}%)</span></div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Ground Left (${plot.width}×${plot.depth})</div>
              <div class="val">${fmtNum(remainGround)} tiles</div>
            </div>
          `;

          // Sync 3D Floor Slice selector options with Extra Floor toggle
          const sliceSel = document.getElementById('opt3dSliceSelect');
          if (sliceSel) {
            const validSlices = ['all', 'f0', 'f1', 'f2'];
            if (plot.interiorFloors >= 4) validSlices.push('f3');
            validSlices.push('roof');
            if (!validSlices.includes(cam3d.slice)) cam3d.slice = 'all';
            const optsHtml = [
              '<option value="all">Slice: All Floors</option>',
              '<option value="f0">Slice: Ground (F1)</option>',
              '<option value="f1">Slice: Floor 2</option>',
              '<option value="f2">Slice: Floor 3</option>',
              plot.interiorFloors >= 4 ? '<option value="f3">Slice: Floor 4</option>' : '',
              '<option value="roof">Slice: Roof Only</option>'
            ].join('');
            if (sliceSel.dataset.floors !== String(plot.interiorFloors)) {
              sliceSel.innerHTML = optsHtml;
              sliceSel.dataset.floors = String(plot.interiorFloors);
            }
            sliceSel.value = cam3d.slice;
          }

          // Storage Racks Planner (500 SU / $500 / 2×1 tiles each)
          const rackCount = Math.min(500, Math.max(0, Math.floor(Number(optState.storageRacks) || 0)));
          optState.storageRacks = rackCount;
          const rackInp = document.getElementById('optStorageRacksInput');
          if (rackInp && document.activeElement !== rackInp) rackInp.value = String(rackCount);

          const rackSubSel = document.getElementById('optRackSubcatSelect');
          if (rackSubSel) {
            const accSell = SELLABLES_DATA.filter(isSubcatAccessible);
            if (!accSell.some(s => s.subcat === optState.rackSubcat)) {
              optState.rackSubcat = accSell[0] ? accSell[0].subcat : 'Economy Cars';
            }
            rackSubSel.innerHTML = accSell.map(s =>
              `<option value="${s.subcat}" ${s.subcat === optState.rackSubcat ? 'selected' : ''}>${s.subcat} (${fmtNum(s.unitSize)} SU)</option>`
            ).join('');
          }
          const rackQtyEl = document.getElementById('optRackQtyInput');
          if (rackQtyEl && document.activeElement !== rackQtyEl) rackQtyEl.value = String(optState.rackQty || 16);

          const rackTotalSu = rackCount * 500;
          const rackTotalCost = rackCount * 500;
          const rackTiles = rackCount * 2;
          const rackGroundPct = remainGround > 0 ? (rackTiles / remainGround) * 100 : 0;
          const selRackSell = SELLABLE_MAP.get(optState.rackSubcat);
          const unitsFitInRacks = selRackSell && selRackSell.unitSize > 0 ? Math.floor(rackTotalSu / selRackSell.unitSize) : 0;

          const storageSumEl = document.getElementById('optStorageSummary');
          if (storageSumEl) {
            storageSumEl.innerHTML = `
              <div class="store-stat-tile">
                <div class="lbl">Total Storage Capacity</div>
                <div class="val">${fmtNum(rackTotalSu)} SU</div>
                <div class="small muted">${selRackSell ? `Holds ${fmtNum(unitsFitInRacks)}× ${selRackSell.subcat}` : '500 SU per rack'}</div>
              </div>
              <div class="store-stat-tile">
                <div class="lbl">Storage Racks Cost</div>
                <div class="val">${fmtMoney(rackTotalCost)}</div>
                <div class="small muted">${fmtNum(rackCount)} racks × $500</div>
              </div>
              <div class="store-stat-tile">
                <div class="lbl">Outdoor Storage Footprint</div>
                <div class="val">${fmtNum(rackTiles)} tiles</div>
                <div class="small muted">2×1 per rack · ${rackGroundPct.toFixed(1)}% of open ground</div>
              </div>
              <div class="store-stat-tile">
                <div class="lbl">Cargo Helicopter Waves</div>
                <div class="val">${rackTotalSu > 0 ? (rackTotalSu / 4000).toFixed(1) + ' loads' : '0 loads'}</div>
                <div class="small muted">4,000 SU per Heli · 12k Airship</div>
              </div>
            `;
          }

          // Amenities Efficiency Table
          let totalAmenCost = 0;
          let totalAmenPts = 0;
          let totalAmenTiles = 0;
          let hasBathroomDelay = false;

          document.getElementById('optAmenitiesTbody').innerHTML = AMENITY_ITEMS.map(a => {
            const qty = Math.max(0, Number(optState.amenities[a.id]) || 0);
            const subCost = qty * a.cost;
            const subPts = qty * a.pts;
            totalAmenCost += subCost;
            totalAmenPts += subPts;
            totalAmenTiles += qty * a.tiles;
            if (a.delay && qty > 0) hasBathroomDelay = true;

            return `
              <tr class="item-row">
                <td>
                  <strong>${a.name}</strong>
                  <div class="small muted">${a.note}</div>
                </td>
                <td class="num tabular">${fmtMoney(a.cost)}</td>
                <td class="num tabular">+${a.pts}</td>
                <td class="num tabular">${fmtMoney(a.cost / a.pts)}/pt</td>
                <td class="center tabular">${a.tiles === 0 ? '<span class="badge b-done">0 floor</span>' : `${a.tiles} tiles`}</td>
                <td class="center">
                  <div class="worker-stepper">
                    <button type="button" class="mini-btn" data-opt-amen="${a.id}" data-delta="-1">−</button>
                    <input type="number" inputmode="numeric" min="0" class="worker-count-input" value="${qty}" data-opt-amen-input="${a.id}" />
                    <button type="button" class="mini-btn emerald" data-opt-amen="${a.id}" data-delta="1">+</button>
                  </div>
                </td>
                <td class="num tabular">${fmtMoney(subCost)}</td>
                <td class="num tabular"><strong style="color:var(--accent-mint);">+${fmtNum(subPts)}</strong></td>
              </tr>
            `;
          }).join('');

          const avgCostPt = totalAmenPts > 0 ? (totalAmenCost / totalAmenPts) : 0;
          document.getElementById('optAmenitiesSummary').innerHTML = `
            <div class="store-stat-tile">
              <div class="lbl">Total Amenities Cost</div>
              <div class="val">${fmtMoney(totalAmenCost)}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Total Amenity Points</div>
              <div class="val">+${fmtNum(totalAmenPts)} pts</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Avg Cost / Point</div>
              <div class="val">${avgCostPt > 0 ? fmtMoney(avgCostPt) + '/pt' : '—'}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Sales Floor Used</div>
              <div class="val" style="color:${hasBathroomDelay ? 'var(--warning)' : 'var(--accent-mint)'};">${fmtNum(totalAmenTiles)} tiles${hasBathroomDelay ? ' · ⚠ +10–15s bath delay' : ' · Zero bath delay'}</div>
            </div>
          `;

          // Hidden Quirks Reference
          const q = (optState.quirkQuery || '').trim().toLowerCase();
          const quirks = HIDDEN_QUIRKS.filter(k =>
            !q || k.title.toLowerCase().includes(q) || k.body.toLowerCase().includes(q) || k.tag.toLowerCase().includes(q)
          );
          document.getElementById('optQuirksGrid').innerHTML = quirks.map(k => `
            <div class="opt-quirk-card ${k.cls}">
              <div class="opt-quirk-head">
                <span>${k.title}</span>
                <span class="badge b-mt">${k.tag}</span>
              </div>
              <div class="small">${k.body}</div>
            </div>
          `).join('') || '<div class="small muted">No matching quirks found.</div>';

          if (typeof renderStore3D === 'function') renderStore3D();
        }

        // Bind Store Optimizer events
        document.getElementById('optMoreLandChk').addEventListener('change', e => {
          optState.moreLand = Boolean(e.target.checked);
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optExtraFloorChk').addEventListener('change', e => {
          optState.extraFloor = Boolean(e.target.checked);
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optShopFloorsSelect').addEventListener('change', e => {
          optState.shopFloors = Math.max(1, Math.min(4, parseInt(e.target.value, 10) || 1));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optMtCountRange').addEventListener('input', e => {
          optState.mtTouched = true;
          optState.mtTarget = Math.max(0, Math.floor(Number(e.target.value) || 0));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optMtCountInput').addEventListener('change', e => {
          optState.mtTouched = true;
          optState.mtTarget = Math.max(0, Math.floor(Number(e.target.value) || 0));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optBmtUseMaxBtn').addEventListener('click', () => {
          optState.bmtTouched = true;
          optState.bmtTarget = computeGlobalSummary().activeLmtCap;
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optBmtCountRange').addEventListener('input', e => {
          optState.bmtTouched = true;
          optState.bmtTarget = Math.max(0, Math.floor(Number(e.target.value) || 0));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optBmtCountInput').addEventListener('change', e => {
          optState.bmtTouched = true;
          optState.bmtTarget = Math.max(0, Math.floor(Number(e.target.value) || 0));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optBmtUseTrackedBtn').addEventListener('click', () => {
          const s = computeGlobalSummary();
          optState.mtTouched = false;
          optState.bmtTouched = false;
          optState.mtTarget = s.currentMt;
          optState.bmtTarget = s.currentLmt;
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optTreesResetBtn').addEventListener('click', () => {
          optState.mtTouched = true;
          optState.bmtTouched = true;
          optState.mtTarget = 0;
          optState.bmtTarget = 0;
          saveOptState();
          renderStoreOptimizer();
        });

        [
          ['optStdParkInput', 'stdPark', 100],
          ['optEvParkInput', 'evPark', 10],
          ['optBusStopInput', 'busStops', 2],
          ['optFloorTilesInput', 'floorTiles', 10000]
        ].forEach(([id, key, maxVal]) => {
          document.getElementById(id).addEventListener('input', e => {
            const raw = Math.max(0, Math.floor(Number(e.target.value) || 0));
            optState[key] = Math.min(maxVal, raw);
            saveOptState();
            renderStoreOptimizer();
          });
        });
        document.getElementById('optTramChk').addEventListener('change', e => {
          optState.hasTram = Boolean(e.target.checked);
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optParkMetaBtn').addEventListener('click', () => {
          optState.stdPark = 12;
          optState.evPark = 10;
          optState.busStops = 2;
          optState.floorTiles = 300;
          optState.hasTram = true;
          saveOptState();
          renderStoreOptimizer();
          showToast('Loaded v1.9 $1.5M/hr Economy Car transit layout', 'ok');
        });

        const amenTbody = document.getElementById('optAmenitiesTbody');
        amenTbody.addEventListener('click', e => {
          const btn = e.target.closest('[data-opt-amen]');
          if (!btn) return;
          const id = btn.getAttribute('data-opt-amen');
          const d = Number(btn.getAttribute('data-delta')) || 0;
          optState.amenities[id] = Math.max(0, (Number(optState.amenities[id]) || 0) + d);
          saveOptState();
          renderStoreOptimizer();
        });
        amenTbody.addEventListener('change', e => {
          const inp = e.target.closest('[data-opt-amen-input]');
          if (!inp) return;
          const id = inp.getAttribute('data-opt-amen-input');
          optState.amenities[id] = Math.max(0, Math.floor(Number(inp.value) || 0));
          saveOptState();
          renderStoreOptimizer();
        });

        document.getElementById('optAmenAwningPresetBtn').addEventListener('click', () => {
          optState.amenities = { glassAwning: 40, rooftopAc: 0, smallBath: 0, largeBath: 0, samsRound: 0, mamaRocky: 0, booth: 0 };
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optAmenAcPresetBtn').addEventListener('click', () => {
          optState.amenities = { glassAwning: 0, rooftopAc: 20, smallBath: 0, largeBath: 0, samsRound: 0, mamaRocky: 0, booth: 0 };
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optAmenResetBtn').addEventListener('click', () => {
          optState.amenities = { glassAwning: 0, rooftopAc: 0, smallBath: 0, largeBath: 0, samsRound: 0, mamaRocky: 0, booth: 0 };
          saveOptState();
          renderStoreOptimizer();
        });

        document.getElementById('optQuirksSearch').addEventListener('input', e => {
          optState.quirkQuery = e.target.value;
          renderStoreOptimizer();
        });

        document.getElementById('optApplyMetaToIncomeBtn').addEventListener('click', () => {
          const curCashier = normalizeWorkers(state.income.workers).cashier;
          state.income.subcat = 'Economy Cars';
          state.income.adCampaign = 'large';
          state.income.adModel = 'mult';
          state.income.basePeriod = 'hr';
          state.income.baseIncomeHr = 550000;
          state.income.demandRush = false;
          state.income.workers = normalizeWorkers({
            cashier: { awake: curCashier.awake, sleeping: curCashier.sleeping },
            restocker: { awake: 6, sleeping: 0 },
            janitor: { awake: 4, sleeping: 0 },
            manager: { awake: 1, sleeping: 0 },
            guard: { awake: 1, sleeping: 0 },
            deliveryDriver: { awake: 2, sleeping: 0 },
            financeRep: { awake: 4, sleeping: 0 }
          });
          const newCost = computeWorkersSummary(state.income.workers).totalPerMin;
          state.income.workerCostPerMin = newCost;
          saveState();
          renderAll();
          switchTab('income');
          showToast(`Loaded v1.9 F2P Economy Car Meta (550k base, Large Ad, 6 Restockers · ${fmtMoney(newCost)}/min)`, 'ok');
        });

        // ---------------------------------------------------------------------
        // Interactive 3D Canvas Renderer for Store Optimizer (Zero-Dependency)
        // ---------------------------------------------------------------------
        document.getElementById('optStorageRacksInput').addEventListener('input', e => {
          optState.storageRacks = Math.min(500, Math.max(0, Math.floor(Number(e.target.value) || 0)));
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRackDecBtn').addEventListener('click', () => {
          optState.storageRacks = Math.max(0, (optState.storageRacks || 0) - 1);
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRackIncBtn').addEventListener('click', () => {
          optState.storageRacks = Math.min(500, (optState.storageRacks || 0) + 1);
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRackSubcatSelect').addEventListener('change', e => {
          optState.rackSubcat = e.target.value;
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRackQtyInput').addEventListener('input', e => {
          optState.rackQty = Math.max(1, Math.floor(Number(e.target.value) || 1));
          saveOptState();
        });
        document.getElementById('optRackCalcApplyBtn').addEventListener('click', () => {
          const s = SELLABLE_MAP.get(optState.rackSubcat);
          if (!s) return;
          const needed = Math.min(500, Math.ceil((optState.rackQty * s.unitSize) / 500));
          optState.storageRacks = needed;
          saveOptState();
          renderStoreOptimizer();
          showToast(`Sized to ${needed} racks (${fmtNum(needed * 500)} SU) for ${optState.rackQty}× ${s.subcat}`, 'ok');
        });
        document.getElementById('optRackMetaBtn').addEventListener('click', () => {
          optState.rackSubcat = 'Economy Cars';
          optState.rackQty = 16;
          optState.storageRacks = 48;
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRack50Btn').addEventListener('click', () => {
          optState.storageRacks = 50;
          saveOptState();
          renderStoreOptimizer();
        });
        document.getElementById('optRackResetBtn').addEventListener('click', () => {
          optState.storageRacks = 0;
          saveOptState();
          renderStoreOptimizer();
        });

        const cam3d = {
          yaw: -0.66,      // radians
          pitch: 0.62,     // radians (elevation)
          zoom: 1.0,
          slice: 'all',
          explode: false,
          showNormalMt: true,
          showTrees: true,
          showRacks: true,
          showTransit: true,
          showAmenities: true,
          dragging: false,
          lastX: 0,
          lastY: 0,
          pinchDist: 0
        };

        const stage3d = document.getElementById('opt3dStage');
        const canvas3d = document.getElementById('opt3dCanvas');
        const hud3d = document.getElementById('opt3dHud');
        const hoverPill3d = document.getElementById('opt3dHoverPill');
        let lastDrawList3d = [];

        function pointInPoly2D(px, py, pts) {
          let inside = false;
          for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const xi = pts[i].x, yi = pts[i].y;
            const xj = pts[j].x, yj = pts[j].y;
            const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / ((yj - yi) || 1e-9) + xi);
            if (intersect) inside = !inside;
          }
          return inside;
        }

        function renderStore3D() {
          if (!canvas3d || !stage3d) return;
          const rect = stage3d.getBoundingClientRect();
          const cssW = Math.max(320, Math.round(rect.width || stage3d.clientWidth || 720));
          const cssH = Math.max(260, Math.round(rect.height || stage3d.clientHeight || 410));
          const dpr = Math.min(window.devicePixelRatio || 1, 2);

          if (canvas3d.width !== Math.round(cssW * dpr) || canvas3d.height !== Math.round(cssH * dpr)) {
            canvas3d.width = Math.round(cssW * dpr);
            canvas3d.height = Math.round(cssH * dpr);
          }

          const ctx = canvas3d.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cssW, cssH);

          const plot = getPlotSpecs();
          const sum = computeGlobalSummary();
          const cap = sum.activeLmtCap;
          const mtN = Math.max(0, Math.floor(Number(optState.mtTarget) || 0));
          const bmtN = Math.min(cap, Math.max(0, Math.floor(Number(optState.bmtTarget) || 0)));
          const plan = computeTreePlacement(plot, optState.shopFloors, mtN, bmtN);
          const isLight = document.documentElement.getAttribute('data-theme') === 'light';

          // Vertical spacing per floor in tile-units (each RT2 floor ~5.2 tiles tall visually)
          const floorH = 5.2;
          const explodeGap = cam3d.explode ? 6.5 : 0;
          const floorY = (fIdx) => fIdx * (floorH + explodeGap);

          const halfW = plot.width / 2;
          const halfD = plot.depth / 2;
          const totalStackH = floorY(plot.interiorFloors) + 9;
          const centerY = totalStackH * 0.36;

          const cosY = Math.cos(cam3d.yaw);
          const sinY = Math.sin(cam3d.yaw);
          const cosP = Math.cos(cam3d.pitch);
          const sinP = Math.sin(cam3d.pitch);

          const span = Math.max(plot.width, plot.depth) * 1.18 + totalStackH * 0.45;
          const baseScale = (Math.min(cssW, cssH * 1.25) / span) * 0.92 * cam3d.zoom;
          const cx = cssW * 0.5;
          const cy = cssH * 0.54;

          function project(wx, wy, wz) {
            const x = wx - halfW;
            const z = wz - halfD;
            const y = wy - centerY;
            const rx = x * cosY - z * sinY;
            const rz = x * sinY + z * cosY;
            const ry = y * cosP - rz * sinP;
            const depth = y * sinP + rz * cosP;
            // Subtle perspective factor so close edges read naturally 3D
            const persp = 1 / (1 - Math.max(-0.35, Math.min(0.35, depth / 260)));
            return {
              x: cx + rx * baseScale * persp,
              y: cy - ry * baseScale * persp,
              depth
            };
          }

          const drawList = [];
          const slice = cam3d.slice || 'all';
          const showFloorIdx = (fIdx) => slice === 'all' || slice === `f${fIdx}`;
          const showRoof = slice === 'all' || slice === 'roof';
          const showGround = slice === 'all' || slice === 'f0';

          function pushQuad(pts3d, fill, stroke, lineW = 0.7, depthBias = 0, hoverInfo = '') {
            const proj = pts3d.map(p => project(p[0], p[1], p[2]));
            let dSum = 0;
            for (let i = 0; i < proj.length; i++) dSum += proj[i].depth;
            drawList.push({
              depth: (dSum / proj.length) + depthBias,
              proj,
              fill,
              stroke,
              lineW,
              hoverInfo
            });
          }

          function pushBox(x0, y0, z0, x1, y1, z1, colors, stroke = 'rgba(0,0,0,0.38)', lineW = 0.65, depthBias = 0, hoverInfo = '') {
            // Top face (+Y)
            pushQuad([[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], colors.top, stroke, lineW, depthBias, hoverInfo);
            const camX = sinY;
            const camZ = cosY;
            if (camZ >= 0) {
              pushQuad([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], colors.front, stroke, lineW, depthBias, hoverInfo);
            } else {
              pushQuad([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], colors.front, stroke, lineW, depthBias, hoverInfo);
            }
            if (camX >= 0) {
              pushQuad([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], colors.side, stroke, lineW, depthBias, hoverInfo);
            } else {
              pushQuad([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], colors.side, stroke, lineW, depthBias, hoverInfo);
            }
          }

          // 1. Ground Plot Base Slab
          pushBox(
            0, -1.2, 0,
            plot.width, 0, plot.depth,
            {
              top: isLight ? '#5c8f56' : '#1f3628',
              front: isLight ? '#4b5b4f' : '#17211b',
              side: isLight ? '#3d4c41' : '#111914'
            },
            'rgba(0,0,0,0.65)', 1.2, -100,
            `📐 Plot Base · ${plot.width}×${plot.depth} (${fmtNum(plot.areaPerFloor)} tiles/floor)`
          );

          // 2. Ground-Floor Transit Zone (along front +Z edge)
          const evClamped = Math.min(10, Math.max(0, optState.evPark));
          const busClamped = Math.min(2, Math.max(0, optState.busStops));
          const totalSpots = optState.stdPark + evClamped;
          const transitDepth = cam3d.showTransit && (totalSpots > 0 || optState.hasTram || busClamped > 0)
            ? Math.min(plot.depth * 0.44, (totalSpots > 18 || busClamped > 0) ? 16 : 10)
            : 0;

          if (showGround && cam3d.showTransit && transitDepth > 0) {
            pushQuad(
              [[0.5, 0.06, plot.depth - transitDepth], [plot.width - 0.5, 0.06, plot.depth - transitDepth], [plot.width - 0.5, 0.06, plot.depth - 0.4], [0.5, 0.06, plot.depth - 0.4]],
              isLight ? '#4b5563' : '#252a30',
              'rgba(255,255,255,0.14)', 0.8, -50,
              `🅿️ Transit Zone · ${totalSpots} parking + ${busClamped} bus${optState.hasTram ? ' + 1 Tram' : ''}`
            );

            let cursorX = 1.0;
            const frontZ = plot.depth - 0.8;

            // Underground Tram Station (10×3 surface footprint descending below ground into subterranean tunnel vault)
            if (optState.hasTram) {
              const tx0 = cursorX, tx1 = Math.min(plot.width - 1, cursorX + 10);
              const tz0 = Math.max(plot.depth - transitDepth + 0.5, frontZ - 3);
              const tramTip = '🚇 Underground Tram · 10×3 (30 tiles, center 4×3 usable) · Goes underground · $5,000,000 · Zero robbers';

              // A. Subterranean Station Vault & Tunnel (extends underground beneath y = -1.2 down to y = -5.4)
              // Outer dark concrete underground shaft/station chamber
              pushBox(
                tx0 - 0.3, -5.4, tz0 - 0.4,
                tx1 + 0.3, -1.2, frontZ + 0.5,
                { top: '#1e293b', front: '#1e293b', side: '#0f172a' },
                'rgba(56, 189, 248, 0.55)', 0.9, -118, tramTip
              );
              // Underground subway rail tunnel tube running along X axis under the station
              pushBox(
                Math.max(0.2, tx0 - 2.6), -5.0, tz0 + 0.45,
                Math.min(plot.width - 0.2, tx1 + 2.6), -2.4, frontZ - 0.45,
                { top: '#0f172a', front: '#0b1320', side: '#020617' },
                'rgba(56, 189, 248, 0.45)', 0.8, -122, tramTip
              );
              // Illuminated cyan underground platform strip + sleek subterranean tram car visible on the cutaway
              pushBox(
                tx0 + 0.6, -4.6, tz0 + 0.65,
                tx1 - 0.6, -2.8, frontZ - 0.65,
                { top: '#38bdf8', front: '#0284c7', side: '#0369a1' },
                'rgba(250, 204, 21, 0.85)', 0.75, -116, tramTip
              );

              // B. Ground-Level Usable 4×3 Center Plaza (flush with surface)
              pushQuad(
                [[tx0 + 3, 0.14, tz0], [tx0 + 7, 0.14, tz0], [tx0 + 7, 0.14, frontZ], [tx0 + 3, 0.14, frontZ]],
                '#335c67', 'rgba(125,211,252,0.75)', 0.8, -8, tramTip
              );

              // C. Left & Right Recessed 3×3 Stairwell / Escalator Openings Descending Underground
              const drawUndergroundEntry = (ex0, ex1) => {
                // Dark recessed stairwell pit opening flush on the ground
                pushQuad(
                  [[ex0, 0.15, tz0], [ex1, 0.15, tz0], [ex1, 0.15, frontZ], [ex0, 0.15, frontZ]],
                  '#090d14', 'rgba(148, 163, 184, 0.85)', 0.9, -7, tramTip
                );
                // Descending escalator/stair treads stepping visually downward into the dark shaft
                for (let step = 0; step < 4; step++) {
                  const szA = tz0 + 0.25 + step * 0.62;
                  const szB = szA + 0.45;
                  const shade = ['#475569', '#334155', '#1e293b', '#0f172a'][step];
                  pushQuad(
                    [[ex0 + 0.25, 0.16, szA], [ex1 - 0.25, 0.16, szA], [ex1 - 0.25, 0.16, szB], [ex0 + 0.25, 0.16, szB]],
                    shade, 'rgba(250, 204, 21, 0.45)', 0.6, -6.5 + step * 0.05, tramTip
                  );
                }
                // Low perimeter safety glass/concrete guardrail walls around the pit (only 0.48 tall, not tall above-ground buildings)
                pushBox(ex0, 0.10, tz0, ex1, 0.52, tz0 + 0.28, { top: '#cbd5e1', front: '#94a3b8', side: '#64748b' }, 'rgba(0,0,0,0.45)', 0.6, 0.4, tramTip);
                pushBox(ex0, 0.10, tz0, ex0 + 0.24, 0.52, frontZ, { top: '#cbd5e1', front: '#94a3b8', side: '#64748b' }, 'rgba(0,0,0,0.45)', 0.6, 0.4, tramTip);
                pushBox(ex1 - 0.24, 0.10, tz0, ex1, 0.52, frontZ, { top: '#cbd5e1', front: '#94a3b8', side: '#64748b' }, 'rgba(0,0,0,0.45)', 0.6, 0.4, tramTip);
                // Yellow safety entry strip at front edge
                pushQuad(
                  [[ex0 + 0.24, 0.17, frontZ - 0.28], [ex1 - 0.24, 0.17, frontZ - 0.28], [ex1 - 0.24, 0.17, frontZ], [ex0 + 0.24, 0.17, frontZ]],
                  '#facc15', 'rgba(0,0,0,0.45)', 0.5, -5.5, tramTip
                );
              };
              drawUndergroundEntry(tx0, tx0 + 3);
              drawUndergroundEntry(tx0 + 7, tx1);

              cursorX = tx1 + 1.2;
            }

            // Bus Stations (max 2 · 9×2 shelter + 9×3 front clearance = 45 tiles)
            for (let b = 0; b < busClamped; b++) {
              if (cursorX + 9 > plot.width - 1) break;
              const bx0 = cursorX, bx1 = cursorX + 9;
              const bzClear1 = frontZ;
              const bzClear0 = frontZ - 3;
              const bzSt0 = Math.max(plot.depth - transitDepth + 0.4, bzClear0 - 2);
              const busTip = `🚌 Bus Station #${b + 1} (${busClamped}/2 cap) · 9×2 shelter + 9×3 front clearance (45 tiles) · $500,000`;
              pushQuad(
                [[bx0, 0.13, bzClear0], [bx1, 0.13, bzClear0], [bx1, 0.13, bzClear1], [bx0, 0.13, bzClear1]],
                'rgba(251, 191, 36, 0.22)', 'rgba(251, 191, 36, 0.85)', 0.8, -10, busTip
              );
              pushBox(bx0, 0.08, bzSt0, bx1, 2.3, bzClear0, { top: '#fbbf24', front: '#d97706', side: '#b45309' }, 'rgba(0,0,0,0.55)', 0.85, 1, busTip);
              cursorX = bx1 + 1.2;
            }

            // Parking Stalls (EV first in cyan, max 10; then Standard in slate)
            const stallW = 2.0;
            const stallD = 6.2;
            const evCount = evClamped;
            const stdCount = Math.min(optState.stdPark, 48);
            const allStalls = [];
            for (let k = 0; k < evCount; k++) allStalls.push('ev');
            for (let k = 0; k < stdCount; k++) allStalls.push('std');

            let sx = cursorX + 0.6;
            let rowIdx = 0;
            for (let k = 0; k < allStalls.length; k++) {
              if (sx + stallW > plot.width - 1.2) {
                rowIdx++;
                sx = 1.5;
              }
              const sz1 = frontZ - 0.6 - rowIdx * (stallD + 1.4);
              const sz0 = sz1 - stallD;
              if (sz0 < plot.depth - transitDepth) break;
              const isEv = allStalls[k] === 'ev';
              const pTip = isEv
                ? `⚡ EV Parking (${evCount}/10 max) · 2×8 (16 tiles) · Shared escalator + $5,000 surcharge`
                : `🚗 Standard Parking (${optState.stdPark} spots) · 2×8 (16 tiles) · Shared +$1k/spot escalator`;
              pushQuad(
                [[sx + 0.12, 0.12, sz0], [sx + stallW - 0.12, 0.12, sz0], [sx + stallW - 0.12, 0.12, sz1], [sx + 0.12, 0.12, sz1]],
                isEv ? 'rgba(56, 189, 248, 0.42)' : 'rgba(203, 213, 225, 0.28)',
                isEv ? '#38bdf8' : 'rgba(255,255,255,0.55)', 0.7, -10, pTip
              );
              if (isEv) {
                pushBox(sx + 0.7, 0.12, sz0 + 0.15, sx + 1.3, 1.35, sz0 + 0.75, { top: '#38bdf8', front: '#0284c7', side: '#0369a1' }, 'rgba(0,0,0,0.45)', 0.5, 0.5, pTip);
              }
              sx += stallW + 0.25;
            }
          }

          // 3. Store Building Shell — Sized dynamically from optState.floorTiles!
          const rackCount3d = Math.min(500, Math.max(0, Math.floor(Number(optState.storageRacks) || 0)));
          const hasOutdoorRacks = showGround && cam3d.showRacks && rackCount3d > 0;
          const availW = plot.width - 4.0;
          const availD = Math.max(10.0, plot.depth - transitDepth - 3.0);
          const availArea = availW * availD;
          const reqArea = optState.floorTiles > 0 ? Math.min(optState.floorTiles, availArea) : availArea;
          const targetArea = Math.max(80, reqArea);
          let shopW = Math.min(availW, Math.max(10, Math.sqrt(targetArea * 1.35)));
          let shopD = Math.min(availD, Math.max(8, targetArea / shopW));
          if (shopW * shopD < targetArea && shopW < availW) {
            shopW = Math.min(availW, targetArea / shopD);
          }
          let bldX0 = (plot.width - shopW) / 2;
          let bldX1 = bldX0 + shopW;
          const bldZ1 = Math.max(11.5, plot.depth - transitDepth - 1.5);
          const bldZ0 = Math.max(1.2, bldZ1 - shopD);

          // Guarantee an exterior yard outside the store walls whenever outdoor Storage Racks are shown
          if (hasOutdoorRacks) {
            const minRightYard = 5.6;
            const maxRightX = plot.width - 1.0 - minRightYard;
            if (bldX1 > maxRightX) {
              const shiftLeft = Math.min(Math.max(0, bldX0 - 1.2), bldX1 - maxRightX);
              bldX0 -= shiftLeft;
              bldX1 -= shiftLeft;
              if (bldX1 > maxRightX) {
                bldX1 = Math.max(bldX0 + 8, maxRightX);
              }
            }
          }
          const actualShopTiles = Math.round((bldX1 - bldX0) * (bldZ1 - bldZ0));

          const roofTrees = plan.roofBmt;
          const interiorLayerCounts = plan.interiorBmtLayers.map(l => l.count);
          const overflowTrees = plan.bmtOverflow;

          // Draw interior floors (0 .. interiorFloors - 1) respecting Floor Slice Inspector
          for (let f = 0; f < plot.interiorFloors; f++) {
            if (!showFloorIdx(f)) continue;
            const yBase = floorY(f);
            const isShop = f < optState.shopFloors;
            if (isShop) {
              const shopTip = `🏪 Shop Floor F${f + 1} · ~${Math.round(bldX1 - bldX0)}×${Math.round(bldZ1 - bldZ0)} (${fmtNum(optState.floorTiles > 0 ? optState.floorTiles : actualShopTiles)} sales tiles)`;
              pushBox(
                bldX0, yBase + 0.15, bldZ0, bldX1, yBase + floorH - 0.15, bldZ1,
                {
                  top: isLight ? 'rgba(46, 163, 230, 0.34)' : 'rgba(46, 163, 230, 0.24)',
                  front: isLight ? 'rgba(29, 134, 196, 0.42)' : 'rgba(46, 163, 230, 0.30)',
                  side: isLight ? 'rgba(21, 101, 152, 0.48)' : 'rgba(29, 114, 166, 0.36)'
                },
                isLight ? 'rgba(15, 76, 129, 0.65)' : 'rgba(125, 211, 252, 0.55)',
                1.0, 0, shopTip
              );
            } else {
              pushBox(
                0.6, yBase, 0.6, plot.width - 0.6, yBase + 0.55, plot.depth - 0.6,
                {
                  top: isLight ? 'rgba(148, 163, 184, 0.35)' : 'rgba(71, 85, 105, 0.32)',
                  front: 'rgba(100, 116, 139, 0.5)',
                  side: 'rgba(71, 85, 105, 0.55)'
                },
                'rgba(148, 163, 184, 0.45)',
                0.75, 0, `🏢 Interior Deck F${f + 1} · ${plot.width}×${plot.depth} (${fmtNum(plot.areaPerFloor)} tiles)`
              );
            }
          }

          // 3B. Outdoor Storage Racks (2×1 tiles each, industrial orange shelving OUTSIDE the store)
          if (hasOutdoorRacks) {
            const drawRacks = Math.min(rackCount3d, 160);
            const rackTip = `📦 Outdoor Storage Racks · ${fmtNum(rackCount3d)} racks (${fmtNum(rackCount3d * 500)} SU · ${fmtNum(rackCount3d * 2)} tiles · ${fmtMoney(rackCount3d * 500)})`;
            const rackZones = [
              // Right exterior yard (outside right store wall)
              { x0: bldX1 + 1.1, x1: plot.width - 0.8, z0: 1.0, z1: bldZ1 },
              // Left exterior yard (outside left store wall)
              { x0: 0.8, x1: bldX0 - 1.1, z0: 1.0, z1: bldZ1 },
              // Rear exterior yard (behind back store wall)
              { x0: bldX0, x1: bldX1, z0: 1.0, z1: bldZ0 - 1.1 }
            ];

            let remRacks = drawRacks;
            const stepX = 2.15;
            const stepZ = 1.35;
            for (const zone of rackZones) {
              if (remRacks <= 0) break;
              if ((zone.x1 - zone.x0) < 2.0 || (zone.z1 - zone.z0) < 1.1) continue;

              const placed = [];
              let rx = zone.x0 + 0.35;
              let rz = zone.z0 + 0.35;
              while (remRacks > 0) {
                if (rx + 1.85 > zone.x1 - 0.25) {
                  rx = zone.x0 + 0.35;
                  rz += stepZ;
                }
                if (rz + 0.9 > zone.z1 - 0.25) break;
                placed.push({ x: rx, z: rz });
                rx += stepX;
                remRacks--;
              }

              if (placed.length > 0) {
                let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
                for (const p of placed) {
                  if (p.x < minX) minX = p.x;
                  if (p.x + 1.85 > maxX) maxX = p.x + 1.85;
                  if (p.z < minZ) minZ = p.z;
                  if (p.z + 0.9 > maxZ) maxZ = p.z + 0.9;
                }
                // Concrete outdoor storage yard pad underneath the exterior racks
                pushQuad(
                  [
                    [minX - 0.35, 0.08, minZ - 0.35],
                    [maxX + 0.35, 0.08, minZ - 0.35],
                    [maxX + 0.35, 0.08, maxZ + 0.35],
                    [minX - 0.35, 0.08, maxZ + 0.35]
                  ],
                  isLight ? 'rgba(100, 116, 139, 0.42)' : 'rgba(51, 58, 66, 0.78)',
                  'rgba(251, 146, 60, 0.72)', 0.85, -45, rackTip
                );
                for (const p of placed) {
                  pushBox(
                    p.x, 0.12, p.z, p.x + 1.85, 3.0, p.z + 0.9,
                    { top: '#fb923c', front: '#ea580c', side: '#c2410c' },
                    'rgba(0,0,0,0.52)', 0.5, 0.8, rackTip
                  );
                }
              }
            }
          }

          // Amenities inside Floor 1 & facade
          if (showGround && cam3d.showAmenities) {
            const awnN = Math.min(optState.amenities.glassAwning || 0, Math.floor(bldX1 - bldX0));
            if (awnN > 0) {
              const spanW = Math.min(bldX1 - bldX0 - 1, awnN * 1.15);
              pushBox(
                bldX0 + 0.5, floorH - 1.1, bldZ1, bldX0 + 0.5 + spanW, floorH - 0.65, Math.min(plot.depth - 0.5, bldZ1 + 1.5),
                { top: 'rgba(56, 189, 248, 0.78)', front: 'rgba(14, 165, 233, 0.85)', side: 'rgba(2, 132, 199, 0.85)' },
                'rgba(255,255,255,0.45)', 0.6, 2,
                `🪟 Awnings · ${fmtNum(optState.amenities.glassAwning)} placed · $25/pt · Unlimited cap`
              );
            }
            let ax = bldX0 + 1.0;
            const az = Math.max(bldZ0 + 1.2, bldZ1 - 3.6);
            const smBath = Math.min(optState.amenities.smallBath || 0, 8);
            for (let k = 0; k < smBath; k++) {
              if (ax + 2.4 > bldX1 - 1) break;
              pushBox(ax, 0.25, az, ax + 2, 2.8, az + 2,
                { top: '#f59e0b', front: '#d97706', side: '#b45309' }, 'rgba(0,0,0,0.45)', 0.6, 1,
                `🚻 Small Bathroom · 2×2 (4 tiles) · +40 Amenities · +10–15s customer delay`);
              ax += 2.6;
            }
            const lgBath = Math.min(optState.amenities.largeBath || 0, 4);
            for (let k = 0; k < lgBath; k++) {
              if (ax + 5.2 > bldX1 - 1) break;
              pushBox(ax, 0.25, az, ax + 5, 2.8, az + 3,
                { top: '#ef4444', front: '#dc2626', side: '#b91c1c' }, 'rgba(0,0,0,0.45)', 0.6, 1,
                `🚻 Large Bathroom · 5×3 (15 tiles) · +80 Amenities · +10–15s delay`);
              ax += 5.6;
            }
            const stalls = Math.min((optState.amenities.samsRound || 0) + (optState.amenities.mamaRocky || 0), 6);
            for (let k = 0; k < stalls; k++) {
              if (ax + 3.4 > bldX1 - 1) break;
              pushBox(ax, 0.25, az, ax + 3, 2.9, az + 3,
                { top: '#facc15', front: '#eab308', side: '#ca8a04' }, 'rgba(0,0,0,0.45)', 0.6, 1,
                `🍔 Food Court Stall · Flat $12/order (does not scale with MTs)`);
              ax += 3.6;
            }
          }

          // Roof Deck (top layer)
          const roofY = floorY(plot.interiorFloors);
          if (showRoof) {
            pushBox(
              0.3, roofY, 0.3, plot.width - 0.3, roofY + 0.7, plot.depth - 0.3,
              {
                top: isLight ? 'rgba(100, 116, 139, 0.45)' : 'rgba(55, 65, 81, 0.58)',
                front: isLight ? '#64748b' : '#374151',
                side: isLight ? '#475569' : '#1f2937'
              },
              isLight ? 'rgba(15,23,42,0.55)' : 'rgba(255,255,255,0.28)',
              1.0, 0,
              `🏠 Roof Deck (L${plot.interiorFloors + 1}) · ${plot.width}×${plot.depth} · ${roofTrees}/${plot.maxBmtPerLayer} BMTs · ${fmtNum(plan.roofMt)}/${fmtNum(plan.roofMtCap)} Normal MTs`
            );

            // Rooftop AC Units on Roof perimeter
            if (cam3d.showAmenities && (optState.amenities.rooftopAc || 0) > 0) {
              const acCount = Math.min(optState.amenities.rooftopAc, 36);
              const acTip = `❄️ Rooftop A/C Units · ${fmtNum(optState.amenities.rooftopAc)} units · $2,000 ea (+20 pts) · 0 floor tiles · Unlimited`;
              let acX = 1.2, acZ = plot.depth - 2.2;
              for (let k = 0; k < acCount; k++) {
                if (acX + 2.2 > plot.width - 1.2) {
                  acX = 1.2;
                  acZ -= 2.4;
                }
                if (acZ < 1.2) break;
                pushBox(
                  acX, roofY + 0.72, acZ, acX + 1.8, roofY + 1.9, acZ + 1.2,
                  { top: '#e2e8f0', front: '#94a3b8', side: '#64748b' },
                  'rgba(0,0,0,0.5)', 0.55, 1, acTip
                );
                acX += 2.3;
              }
            }
          }

          // Helper to push a 3D Big Money Tree (2×2 trunk + 4×4 canopy = 2 stories)
          function pushBmtTree(tx, ty, tz, palette, hoverInfo) {
            pushBox(
              tx + 1.0, ty, tz + 1.0,
              tx + 3.0, ty + 3.0, tz + 3.0,
              { top: '#9a6d37', front: '#855828', side: '#6c451e' },
              'rgba(0,0,0,0.35)', 0.45, 0.2, hoverInfo
            );
            pushBox(
              tx + 0.25, ty + 3.0, tz + 0.25,
              tx + 3.75, ty + 6.4, tz + 3.75,
              palette,
              'rgba(0,0,0,0.42)', 0.55, 0.4, hoverInfo
            );
          }

          const mtPalette    = { top: '#a3e635', front: '#65a30d', side: '#4d7c0f' };
          const mtIntPalette = { top: '#bef264', front: '#84cc16', side: '#4d7c0f' };
          const mtErrPalette = { top: '#fca5a5', front: '#ef4444', side: '#b91c1c' };

          function pushNormalMtSurface(yBase, slots, mtCount, palette, hoverInfo) {
            if (!slots || mtCount <= 0) return;
            const n = Math.min(mtCount, slots.length);
            const hTop = yBase + 2.35;

            if (n <= 120) {
              for (let i = 0; i < n; i++) {
                const s = slots[i];
                pushBox(
                  s.x + 0.18, yBase, s.z + 0.18,
                  s.x + 1.82, hTop, s.z + 1.82,
                  palette, 'rgba(0,0,0,0.38)', 0.45, 0.15, hoverInfo
                );
              }
              return;
            }

            let i = 0;
            while (i < n) {
              const start = slots[i];
              let endX = start.x + 2;
              let j = i + 1;
              while (j < n && slots[j].z === start.z && slots[j].x === endX) {
                endX += 2;
                j++;
              }
              pushBox(
                start.x + 0.10, yBase, start.z + 0.10,
                endX - 0.10, hTop, start.z + 1.90,
                palette, 'rgba(0,0,0,0.34)', 0.45, 0.12, hoverInfo
              );
              i = j;
            }
          }

          // 4A. Draw 3D Normal Money Trees
          if (cam3d.showNormalMt && mtN > 0) {
            if (showRoof && plan.roofMt > 0) {
              pushNormalMtSurface(
                roofY + 0.72, plan.roofMtSlots, plan.roofMt, mtPalette,
                `🌱 Roof Normal MTs · ${fmtNum(plan.roofMt)}/${fmtNum(plan.roofMtCap)} (2×2 ea · +${fmtNum(plan.roofMt * 2)}%)`
              );
            }
            plan.interiorFloorsMt.forEach(entry => {
              if (entry.mtPlaced > 0 && showFloorIdx(entry.floorIdx)) {
                pushNormalMtSurface(
                  floorY(entry.floorIdx) + 0.58, entry.mtSlots, entry.mtPlaced, mtIntPalette,
                  `🌱 Interior F${entry.floorIdx + 1} Normal MTs · ${fmtNum(entry.mtPlaced)}/${fmtNum(entry.mtCap)} (2×2 ea)`
                );
              }
            });
            if (slice === 'all' && plan.mtOverflow > 0) {
              const showOv = Math.min(plan.mtOverflow, 80);
              const ovCols = 4;
              const ovRows = Math.max(1, Math.ceil(showOv / ovCols));
              pushBox(
                plot.width + 3, 0.1, 2,
                plot.width + 3 + ovCols * 2, 2.35, Math.min(plot.depth - 1, 2 + ovRows * 2),
                mtErrPalette, 'rgba(0,0,0,0.55)', 0.75, 0.3,
                `⚠ Normal MT Overflow · ${fmtNum(plan.mtOverflow)} trees exceed non-shop 2×2 capacity`
              );
            }
          }

          // 4B. Draw 3D Big Money Trees
          if (cam3d.showTrees && bmtN > 0) {
            const roofPalette = { top: '#01d26a', front: '#00a351', side: '#007a3d' };
            const intPalette  = { top: '#a78bfa', front: '#7c3aed', side: '#5b21b6' };
            const errPalette  = { top: '#f87171', front: '#e53935', side: '#b91c1c' };

            if (showRoof && roofTrees > 0) {
              const roofBmtTip = `🌳 Roof Big MTs · ${roofTrees}/${plot.maxBmtPerLayer} (2×2 base / 4×4 canopy · +${fmtNum(roofTrees * 20)}%)`;
              for (let i = 0; i < roofTrees; i++) {
                const col = i % plot.bmtCols;
                const row = Math.floor(i / plot.bmtCols);
                pushBmtTree(col * 4, roofY + 0.72, row * 4, roofPalette, roofBmtTip);
              }
            }

            for (let l = 0; l < interiorLayerCounts.length; l++) {
              const cnt = interiorLayerCounts[l];
              const baseFloorIdx = optState.shopFloors + l * 2;
              if (cnt <= 0 || (!showFloorIdx(baseFloorIdx) && !showFloorIdx(baseFloorIdx + 1))) continue;
              const yStart = floorY(baseFloorIdx) + 0.58;
              const intBmtTip = `🌳 Interior F${baseFloorIdx + 1}–F${baseFloorIdx + 2} Big MTs · ${cnt}/${plot.maxBmtPerLayer} (+${fmtNum(cnt * 20)}%)`;
              for (let i = 0; i < cnt; i++) {
                const col = i % plot.bmtCols;
                const row = Math.floor(i / plot.bmtCols);
                pushBmtTree(col * 4, yStart, row * 4, intPalette, intBmtTip);
              }
            }

            if (slice === 'all' && overflowTrees > 0) {
              const showOverflow = Math.min(overflowTrees, 48);
              const ovBmtTip = `⚠ Big MT Overflow · ${overflowTrees} trees exceed available layers`;
              for (let i = 0; i < showOverflow; i++) {
                const col = i % 6;
                const row = Math.floor(i / 6);
                pushBmtTree(plot.width + 3 + col * 4, roofY + 0.72, row * 4, errPalette, ovBmtTip);
              }
            }
          }

          // Sort back-to-front (Painter's Algorithm) and cache for hover hit-testing!
          drawList.sort((a, b) => a.depth - b.depth);
          lastDrawList3d = drawList;
          for (let i = 0; i < drawList.length; i++) {
            const q = drawList[i];
            const pts = q.proj;
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let k = 1; k < pts.length; k++) ctx.lineTo(pts[k].x, pts[k].y);
            ctx.closePath();
            if (q.fill) {
              ctx.fillStyle = q.fill;
              ctx.fill();
            }
            if (q.stroke && q.lineW > 0) {
              ctx.strokeStyle = q.stroke;
              ctx.lineWidth = q.lineW;
              ctx.stroke();
            }
          }

          // Subtle 4×4 roof grid lines when viewing roof without full trees
          if (showRoof && roofTrees < plot.maxBmtPerLayer) {
            ctx.save();
            ctx.strokeStyle = isLight ? 'rgba(15, 23, 42, 0.16)' : 'rgba(255, 255, 255, 0.11)';
            ctx.lineWidth = 0.75;
            for (let gx = 0; gx <= plot.width; gx += 4) {
              const a = project(gx, roofY + 0.72, 0);
              const b = project(gx, roofY + 0.72, plot.depth);
              ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            }
            for (let gz = 0; gz <= plot.depth; gz += 4) {
              const a = project(0, roofY + 0.72, gz);
              const b = project(plot.width, roofY + 0.72, gz);
              ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
            }
            ctx.restore();
          }

          // Dimension & Floor Labels in 3D space
          ctx.save();
          ctx.font = '700 11px "Ubuntu", sans-serif';
          ctx.textAlign = 'center';
          const wLblPt = project(plot.width / 2, 0, plot.depth + 3.2);
          ctx.fillStyle = isLight ? '#0f172a' : '#e2e8f0';
          ctx.fillText(`${plot.width} tiles`, wLblPt.x, wLblPt.y);
          const dLblPt = project(-3.5, 0, plot.depth / 2);
          ctx.fillText(`${plot.depth} tiles`, dLblPt.x, dLblPt.y);

          const roofLblPt = project(-2.8, roofY + 1.2, 2);
          ctx.fillStyle = isLight ? '#0b4f2c' : '#01d26a';
          ctx.fillText(`Roof (L${plot.interiorFloors + 1})`, roofLblPt.x, roofLblPt.y);
          for (let f = 0; f < plot.interiorFloors; f++) {
            const fp = project(-2.8, floorY(f) + floorH * 0.45, 2);
            ctx.fillStyle = f < optState.shopFloors
              ? (isLight ? '#0369a1' : '#38bdf8')
              : (isLight ? '#475569' : '#94a3b8');
            ctx.fillText(`F${f + 1}`, fp.x, fp.y);
          }
          ctx.restore();

          // Update 3D HUD overlay pills
          if (hud3d) {
            const interiorTotal = plan.interiorBmtTotal;
            const ovMsgs = [];
            if (plan.mtOverflow > 0) ovMsgs.push(`${fmtNum(plan.mtOverflow)} Normal MT`);
            if (overflowTrees > 0) ovMsgs.push(`${overflowTrees} BMT`);
            const overflowHtml = ovMsgs.length > 0
              ? `<div class="opt-3d-hud-pill" style="border-color:var(--danger);color:#f87171;">⚠ Overflow: ${ovMsgs.join(' · ')}</div>`
              : '';
            hud3d.innerHTML = `
              <div class="opt-3d-hud-pill">📐 ${plot.width}×${plot.depth} · ${plot.interiorFloors} Floors + Roof</div>
              <div class="opt-3d-hud-pill">🌱 Normal MTs: ${fmtNum(plan.roofMt)} roof${plan.interiorMtTotal > 0 ? ` · ${fmtNum(plan.interiorMtTotal)} int` : ''} (${fmtNum(plan.totalMtCapacity)} cap)</div>
              <div class="opt-3d-hud-pill">🌳 Big MTs: ${roofTrees}/${plot.maxBmtPerLayer} roof${interiorTotal > 0 ? ` · ${interiorTotal} int` : ''}</div>
              ${overflowHtml}
            `;
          }
        }

        // Orbit & Zoom controls for 3D Stage
        if (stage3d) {
          const onPointerDown = (x, y) => {
            cam3d.dragging = true;
            cam3d.lastX = x;
            cam3d.lastY = y;
          };
          const onPointerMove = (x, y) => {
            if (!cam3d.dragging) return;
            const dx = x - cam3d.lastX;
            const dy = y - cam3d.lastY;
            cam3d.lastX = x;
            cam3d.lastY = y;
            cam3d.yaw += dx * 0.0085;
            cam3d.pitch = Math.max(0.18, Math.min(1.48, cam3d.pitch + dy * 0.0075));
            renderStore3D();
          };
          const onPointerUp = () => { cam3d.dragging = false; };

          stage3d.addEventListener('mousedown', e => {
            if (hoverPill3d) hoverPill3d.classList.add('hidden');
            onPointerDown(e.clientX, e.clientY);
          });
          window.addEventListener('mousemove', e => onPointerMove(e.clientX, e.clientY));
          window.addEventListener('mouseup', onPointerUp);

          stage3d.addEventListener('mousemove', e => {
            if (!hoverPill3d || cam3d.dragging || !lastDrawList3d.length) return;
            const r = canvas3d.getBoundingClientRect();
            const mx = e.clientX - r.left;
            const my = e.clientY - r.top;
            let hitText = '';
            for (let i = lastDrawList3d.length - 1; i >= 0; i--) {
              const q = lastDrawList3d[i];
              if (q.hoverInfo && pointInPoly2D(mx, my, q.proj)) {
                hitText = q.hoverInfo;
                break;
              }
            }
            if (hitText) {
              hoverPill3d.textContent = hitText;
              hoverPill3d.classList.remove('hidden');
            } else {
              hoverPill3d.classList.add('hidden');
            }
          });
          stage3d.addEventListener('mouseleave', () => {
            if (hoverPill3d) hoverPill3d.classList.add('hidden');
          });

          stage3d.addEventListener('wheel', e => {
            e.preventDefault();
            const factor = e.deltaY > 0 ? 0.92 : 1.08;
            cam3d.zoom = Math.max(0.55, Math.min(2.1, cam3d.zoom * factor));
            renderStore3D();
          }, { passive: false });

          stage3d.addEventListener('touchstart', e => {
            if (e.touches.length === 1) {
              onPointerDown(e.touches[0].clientX, e.touches[0].clientY);
            } else if (e.touches.length === 2) {
              cam3d.dragging = false;
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              cam3d.pinchDist = Math.hypot(dx, dy);
            }
          }, { passive: true });
          stage3d.addEventListener('touchmove', e => {
            if (e.touches.length === 1 && cam3d.dragging) {
              e.preventDefault();
              onPointerMove(e.touches[0].clientX, e.touches[0].clientY);
            } else if (e.touches.length === 2 && cam3d.pinchDist > 0) {
              e.preventDefault();
              const dx = e.touches[0].clientX - e.touches[1].clientX;
              const dy = e.touches[0].clientY - e.touches[1].clientY;
              const dist = Math.hypot(dx, dy);
              cam3d.zoom = Math.max(0.55, Math.min(2.1, cam3d.zoom * (dist / cam3d.pinchDist)));
              cam3d.pinchDist = dist;
              renderStore3D();
            }
          }, { passive: false });
          stage3d.addEventListener('touchend', () => { cam3d.dragging = false; cam3d.pinchDist = 0; });
        }

        document.getElementById('opt3dViewIsoBtn').addEventListener('click', () => {
          cam3d.yaw = -0.66; cam3d.pitch = 0.62; cam3d.zoom = 1.0; renderStore3D();
        });
        document.getElementById('opt3dViewTopBtn').addEventListener('click', () => {
          cam3d.yaw = 0; cam3d.pitch = 1.46; cam3d.zoom = 1.05; renderStore3D();
        });
        document.getElementById('opt3dViewSideBtn').addEventListener('click', () => {
          cam3d.yaw = -0.22; cam3d.pitch = 0.25; cam3d.zoom = 1.05; renderStore3D();
        });
        document.getElementById('opt3dZoomInBtn').addEventListener('click', () => {
          cam3d.zoom = Math.min(2.1, cam3d.zoom * 1.15); renderStore3D();
        });
        document.getElementById('opt3dZoomOutBtn').addEventListener('click', () => {
          cam3d.zoom = Math.max(0.55, cam3d.zoom / 1.15); renderStore3D();
        });
        document.getElementById('opt3dExplodeChk').addEventListener('change', e => {
          cam3d.explode = Boolean(e.target.checked);
          document.getElementById('opt3dExplodeLabel').classList.toggle('active', cam3d.explode);
          renderStore3D();
        });
        document.getElementById('opt3dNormalMtChk').addEventListener('change', e => {
          cam3d.showNormalMt = Boolean(e.target.checked);
          document.getElementById('opt3dNormalMtLabel').classList.toggle('active', cam3d.showNormalMt);
          renderStore3D();
        });
        document.getElementById('opt3dTreesChk').addEventListener('change', e => {
          cam3d.showTrees = Boolean(e.target.checked);
          document.getElementById('opt3dTreesLabel').classList.toggle('active', cam3d.showTrees);
          renderStore3D();
        });
        document.getElementById('opt3dTransitChk').addEventListener('change', e => {
          cam3d.showTransit = Boolean(e.target.checked);
          document.getElementById('opt3dTransitLabel').classList.toggle('active', cam3d.showTransit);
          renderStore3D();
        });
        document.getElementById('opt3dSliceSelect').addEventListener('change', e => {
          cam3d.slice = e.target.value || 'all';
          renderStore3D();
        });
        document.getElementById('opt3dRacksChk').addEventListener('change', e => {
          cam3d.showRacks = Boolean(e.target.checked);
          document.getElementById('opt3dRacksLabel').classList.toggle('active', cam3d.showRacks);
          renderStore3D();
        });
        document.getElementById('opt3dAmenitiesChk').addEventListener('change', e => {
          cam3d.showAmenities = Boolean(e.target.checked);
          document.getElementById('opt3dAmenitiesLabel').classList.toggle('active', cam3d.showAmenities);
          renderStore3D();
        });

        window.addEventListener('resize', () => {
          if (activeTab === 'optimizer') renderStore3D();
        }, { passive: true });
        document.getElementById('themeToggleBtn').addEventListener('click', () => {
          if (activeTab === 'optimizer') setTimeout(renderStore3D, 20);
        });

        const baseRenderOpt = renderStoreOptimizer;
        const wrappedRenderOpt = () => {
          baseRenderOpt();
          requestAnimationFrame(renderStore3D);
        };

        const tabBtn = document.getElementById('tabBtnOptimizer');
        if (tabBtn) tabBtn.addEventListener('click', wrappedRenderOpt);

        window.__rt2Modules = window.__rt2Modules || {};
        window.__rt2Modules.getOptimizer = () => ({ ...optState, amenities: { ...optState.amenities } });
        window.__rt2Modules.setOptimizer = (obj) => {
          applyOptStateObj(obj);
          saveOptState();
          wrappedRenderOpt();
        };
        window.__rt2Modules.resetOptimizer = () => {
          localStorage.removeItem(OPT_KEY);
          Object.assign(optState, createDefaultOptState());
          wrappedRenderOpt();
        };

        window.renderStoreOptimizer = wrappedRenderOpt;
        wrappedRenderOpt();
      } catch (err) {
        console.error('Store Optimizer init error:', err);
      }
    })();

    // =========================================================================
    // 10C. FIRST-ENTRY SITE INFO POPUP (Shows once on first visit + Info button)
    // =========================================================================
    (function initSiteInfoModal() {
      try {
        const modal = document.getElementById('siteInfoModal');
        if (!modal) return;

        const INFO_KEY = 'rt2_site_info_seen_v1';
        const INFO_COOKIE = 'rt2info_seen';

        function hasSeenSiteInfo() {
          try {
            if (localStorage.getItem(INFO_KEY) === '1') return true;
          } catch (e) {}
          return document.cookie.split(';').some(c => c.trim().startsWith(`${INFO_COOKIE}=1`));
        }

        function markSiteInfoSeen() {
          try { localStorage.setItem(INFO_KEY, '1'); } catch (e) {}
          try {
            document.cookie = `${INFO_COOKIE}=1; max-age=${60 * 60 * 24 * 365}; path=/; SameSite=Lax`;
          } catch (e) {}
        }

        function openSiteInfoModal() {
          modal.classList.add('open');
        }

        function closeSiteInfoModal() {
          const dontShow = document.getElementById('siteInfoDontShowChk');
          if (!dontShow || dontShow.checked) {
            markSiteInfoSeen();
          }
          modal.classList.remove('open');
        }

        const openBtn = document.getElementById('openSiteInfoBtn');
        if (openBtn) openBtn.addEventListener('click', openSiteInfoModal);
        document.getElementById('closeSiteInfoBtn').addEventListener('click', closeSiteInfoModal);
        document.getElementById('closeSiteInfoFooterBtn').addEventListener('click', closeSiteInfoModal);
        modal.addEventListener('click', e => {
          if (e.target.id === 'siteInfoModal') closeSiteInfoModal();
        });
        document.addEventListener('keydown', e => {
          if (e.key === 'Escape' && modal.classList.contains('open')) {
            closeSiteInfoModal();
          }
        });

        window.openSiteInfoModal = openSiteInfoModal;
        window.closeSiteInfoModal = closeSiteInfoModal;

        if (!hasSeenSiteInfo()) {
          setTimeout(openSiteInfoModal, 180);
        }
      } catch (err) {
        console.error('Site Info modal init error:', err);
      }
    })();

    // =========================================================================
    // 10D. PROGRESS SNAPSHOTS & GRIND HISTORY (v12)
    // =========================================================================
    (function initGrindHistory() {
      try {
        if (!document.getElementById('grindHistoryPanel')) return;
        const SNAP_KEY = 'rt2_snapshots_v1';
        let snapState = { autoOcr: true, list: [] };

        function loadSnaps(obj) {
          if (!obj) return;
          if (Array.isArray(obj)) {
            snapState.list = obj.filter(x => x && Number.isFinite(Number(x.ts))).slice(-100);
          } else if (typeof obj === 'object') {
            if (typeof obj.autoOcr === 'boolean') snapState.autoOcr = obj.autoOcr;
            if (Array.isArray(obj.list)) snapState.list = obj.list.filter(x => x && Number.isFinite(Number(x.ts))).slice(-100);
          }
        }
        try {
          const raw = localStorage.getItem(SNAP_KEY);
          if (raw) loadSnaps(JSON.parse(raw));
        } catch (e) {}

        function saveSnaps() {
          try { localStorage.setItem(SNAP_KEY, JSON.stringify(snapState)); } catch (e) {}
        }

        function logSnapshot(note = 'Manual snapshot') {
          const sum = computeGlobalSummary();
          const inc = computeIncomeStats(sum);
          const entry = {
            ts: Date.now(),
            mt: sum.currentMt,
            lmt: sum.currentLmt,
            ebmt: sum.completedMultiSubcats,
            totalSales: sum.totalSales,
            mult: Number(sum.multiplier.toFixed(2)),
            hourly: Math.round(inc.hourlyWithMt),
            note: String(note || '').slice(0, 60)
          };
          snapState.list.push(entry);
          if (snapState.list.length > 100) snapState.list = snapState.list.slice(-100);
          saveSnaps();
          renderGrindHistory();
          return entry;
        }

        function drawGrindSparkline() {
          const wrap = document.getElementById('grindChartWrap');
          const canvas = document.getElementById('grindSparklineCanvas');
          if (!wrap || !canvas) return;
          if (snapState.list.length < 2) {
            wrap.classList.add('hidden');
            return;
          }
          wrap.classList.remove('hidden');
          const rect = wrap.getBoundingClientRect();
          const cssW = Math.max(280, Math.round((rect.width || 600) - 20));
          const cssH = 150;
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          canvas.width = Math.round(cssW * dpr);
          canvas.height = Math.round(cssH * dpr);
          const ctx = canvas.getContext('2d');
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, cssW, cssH);

          const isLight = document.documentElement.getAttribute('data-theme') === 'light';
          const pad = { l: 44, r: 42, t: 18, b: 22 };
          const w = cssW - pad.l - pad.r;
          const h = cssH - pad.t - pad.b;

          const pts = snapState.list;
          const maxMt = Math.max(10, ...pts.map(p => p.mt));
          const minMt = Math.min(...pts.map(p => p.mt));
          const spanMt = Math.max(1, maxMt - minMt);
          const maxLmt = Math.max(5, ...pts.map(p => p.lmt));
          const minLmt = Math.min(...pts.map(p => p.lmt));
          const spanLmt = Math.max(1, maxLmt - minLmt);

          // Grid lines
          ctx.strokeStyle = isLight ? 'rgba(15,23,42,0.12)' : 'rgba(255,255,255,0.10)';
          ctx.lineWidth = 1;
          for (let g = 0; g <= 3; g++) {
            const gy = pad.t + (h * g) / 3;
            ctx.beginPath(); ctx.moveTo(pad.l, gy); ctx.lineTo(pad.l + w, gy); ctx.stroke();
          }

          const xAt = (i) => pad.l + (pts.length <= 1 ? 0 : (w * i) / (pts.length - 1));
          const yMt = (v) => pad.t + h - ((v - minMt) / spanMt) * h;
          const yLmt = (v) => pad.t + h - ((v - minLmt) / spanLmt) * h;

          // Normal MT line (sky blue)
          ctx.strokeStyle = '#2ea3e6';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          pts.forEach((p, i) => {
            const x = xAt(i), y = yMt(p.mt);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.stroke();

          // Big MT line (purple)
          ctx.strokeStyle = '#a78bfa';
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          pts.forEach((p, i) => {
            const x = xAt(i), y = yLmt(p.lmt);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.stroke();

          // Dots
          pts.forEach((p, i) => {
            const x = xAt(i);
            ctx.fillStyle = '#2ea3e6';
            ctx.beginPath(); ctx.arc(x, yMt(p.mt), 3, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#a78bfa';
            ctx.beginPath(); ctx.arc(x, yLmt(p.lmt), 3, 0, Math.PI * 2); ctx.fill();
          });

          // Axis labels & legend
          ctx.font = '700 10px "Ubuntu", sans-serif';
          ctx.fillStyle = '#2ea3e6';
          ctx.textAlign = 'left';
          ctx.fillText(`● Normal MT (${fmtNum(minMt)}→${fmtNum(maxMt)})`, pad.l, 12);
          ctx.fillStyle = '#a78bfa';
          ctx.textAlign = 'right';
          ctx.fillText(`● Big MT (${minLmt}→${maxLmt})`, pad.l + w, 12);

          ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
          ctx.textAlign = 'left';
          ctx.fillText(new Date(pts[0].ts).toLocaleDateString(), pad.l, cssH - 6);
          ctx.textAlign = 'right';
          ctx.fillText(new Date(pts[pts.length - 1].ts).toLocaleDateString(), pad.l + w, cssH - 6);
        }

        function renderGrindHistory() {
          const sumGrid = document.getElementById('grindSummaryGrid');
          const tbody = document.getElementById('grindHistoryTbody');
          const clrBtn = document.getElementById('clearSnapshotsBtn');
          const autoChk = document.getElementById('snapAutoOcrChk');
          if (!sumGrid || !tbody) return;
          if (autoChk) autoChk.checked = Boolean(snapState.autoOcr);
          if (clrBtn) clrBtn.disabled = snapState.list.length === 0;

          const n = snapState.list.length;
          let mtGain = 0, lmtGain = 0, unitsPerDay = null;
          if (n >= 2) {
            const first = snapState.list[0];
            const last = snapState.list[n - 1];
            mtGain = last.mt - first.mt;
            lmtGain = last.lmt - first.lmt;
            const days = Math.max(0.01, (last.ts - first.ts) / (1000 * 60 * 60 * 24));
            if (last.ts - first.ts >= 60 * 1000) {
              unitsPerDay = (last.totalSales - first.totalSales) / days;
            }
          }

          sumGrid.innerHTML = `
            <div class="store-stat-tile">
              <div class="lbl">Snapshots Logged</div>
              <div class="val">${n}</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Normal MT Growth</div>
              <div class="val">${mtGain >= 0 ? '+' : ''}${fmtNum(mtGain)} MT</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Big MT Growth</div>
              <div class="val" style="color:var(--accent-purple);">${lmtGain >= 0 ? '+' : ''}${fmtNum(lmtGain)} BMT</div>
            </div>
            <div class="store-stat-tile">
              <div class="lbl">Avg Grind Pace</div>
              <div class="val">${unitsPerDay != null ? `${fmtNum(unitsPerDay)} u/day` : 'Log 2+ pts'}</div>
            </div>
          `;

          if (n === 0) {
            tbody.innerHTML = `<tr><td colspan="8" class="center muted small" style="padding:14px;">No snapshots yet. Click <strong>Log Snapshot</strong> above (or import an OCR screenshot) to chart your MT &amp; BMT growth over time.</td></tr>`;
          } else {
            tbody.innerHTML = snapState.list.slice().reverse().map((p, revIdx) => {
              const origIdx = n - 1 - revIdx;
              const dt = new Date(p.ts);
              const dtStr = `${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
              return `
                <tr class="item-row">
                  <td class="tabular small">${dtStr}</td>
                  <td class="num tabular"><strong>${fmtNum(p.mt)}</strong></td>
                  <td class="num tabular" style="color:var(--accent-purple);"><strong>${fmtNum(p.lmt)}</strong></td>
                  <td class="num tabular">${Number(p.mult).toFixed(2)}x</td>
                  <td class="num tabular">${fmtNum(p.totalSales)}</td>
                  <td class="num tabular">${fmtMoney(p.hourly)}</td>
                  <td class="small">${p.note || '—'}</td>
                  <td class="center"><button type="button" class="mini-btn danger" data-del-snap="${origIdx}">✕</button></td>
                </tr>
              `;
            }).join('');
          }

          requestAnimationFrame(drawGrindSparkline);
        }

        document.getElementById('logSnapshotBtn').addEventListener('click', () => {
          logSnapshot('Manual snapshot');
          showToast('Logged progress snapshot!', 'ok');
        });
        document.getElementById('snapAutoOcrChk').addEventListener('change', e => {
          snapState.autoOcr = Boolean(e.target.checked);
          saveSnaps();
        });
        document.getElementById('clearSnapshotsBtn').addEventListener('click', () => {
          openConfirm('Clear Grind History?', '<p>Delete all saved progress snapshots?</p>', () => {
            snapState.list = [];
            saveSnaps();
            renderGrindHistory();
            showToast('Cleared grind history', 'warn');
          });
        });
        document.getElementById('grindHistoryTbody').addEventListener('click', e => {
          const btn = e.target.closest('[data-del-snap]');
          if (!btn) return;
          const idx = parseInt(btn.getAttribute('data-del-snap'), 10);
          if (idx >= 0 && idx < snapState.list.length) {
            snapState.list.splice(idx, 1);
            saveSnaps();
            renderGrindHistory();
          }
        });

        window.maybeAutoLogSnapshot = (note) => {
          if (snapState.autoOcr) logSnapshot(note || 'OCR import');
        };
        window.renderGrindHistory = renderGrindHistory;

        window.__rt2Modules = window.__rt2Modules || {};
        window.__rt2Modules.getSnapshots = () => ({ ...snapState, list: snapState.list.slice() });
        window.__rt2Modules.setSnapshots = (obj) => {
          loadSnaps(obj);
          saveSnaps();
          renderGrindHistory();
        };
        window.__rt2Modules.resetSnapshots = () => {
          localStorage.removeItem(SNAP_KEY);
          snapState = { autoOcr: true, list: [] };
          renderGrindHistory();
        };

        document.querySelectorAll('[data-tab="income"]').forEach(b => {
          b.addEventListener('click', () => setTimeout(renderGrindHistory, 30));
        });
        window.addEventListener('resize', () => {
          if (activeTab === 'income') drawGrindSparkline();
        }, { passive: true });
        renderGrindHistory();
      } catch (err) {
        console.error('Grind history init error:', err);
      }
    })();

    // =========================================================================
    // 10E. BUILT-IN "SHARE MY STATS" DISCORD FLEX CARD GENERATOR (v12)
    // =========================================================================
    (function initFlexCardModal() {
      try {
        const modal = document.getElementById('flexCardModal');
        const canvas = document.getElementById('flexCardCanvas');
        const nameInp = document.getElementById('flexStoreNameInput');
        const themeSel = document.getElementById('flexThemeSelect');
        if (!modal || !canvas) return;

        const FLEX_NAME_KEY = 'rt2_flex_store_name_v1';
        try {
          const savedName = localStorage.getItem(FLEX_NAME_KEY);
          if (savedName) nameInp.value = savedName;
        } catch (e) {}

        const mtImg = new Image(); mtImg.src = MT_ICON_SRC;
        const lmtImg = new Image(); lmtImg.src = LMT_ICON_SRC;

        function roundRectPath(ctx, x, y, w, h, r) {
          ctx.beginPath();
          ctx.moveTo(x + r, y);
          ctx.arcTo(x + w, y, x + w, y + h, r);
          ctx.arcTo(x + w, y + h, x, y + h, r);
          ctx.arcTo(x, y + h, x, y, r);
          ctx.arcTo(x, y, x + w, y, r);
          ctx.closePath();
        }

        function renderFlexCard() {
          const ctx = canvas.getContext('2d');
          const W = 900, H = 470;
          const isLight = themeSel.value === 'light';
          const sum = computeGlobalSummary();
          const inc = computeIncomeStats(sum);
          const counts = sum.counts;
          const storeTitle = (nameInp.value || '').trim() || 'My Retail Tycoon 2 Store';

          let done2 = 0, done5 = 0;
          ITEMS.forEach(it => {
            if (!isItemAccessible(it)) return;
            const lv = sum.itemMetrics[it.id].mtLevel;
            if (lv >= 2) done2++;
            if (lv >= 5) done5++;
          });
          const pct1b = counts.items > 0 ? (done2 / counts.items) * 100 : 0;
          const pctLb = counts.items > 0 ? (done5 / counts.items) * 100 : 0;

          const bg = ctx.createLinearGradient(0, 0, W, H);
          if (isLight) {
            bg.addColorStop(0, '#9bd0e4'); bg.addColorStop(0.5, '#c6dae3'); bg.addColorStop(1, '#a9b8c2');
          } else {
            bg.addColorStop(0, '#182633'); bg.addColorStop(0.5, '#0f151d'); bg.addColorStop(1, '#070a0f');
          }
          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, W, H);

          roundRectPath(ctx, 18, 18, W - 36, H - 36, 18);
          ctx.fillStyle = isLight ? 'rgba(225,232,238,0.88)' : 'rgba(34,39,46,0.92)';
          ctx.fill();
          ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.12)';
          ctx.lineWidth = 2;
          ctx.stroke();

          roundRectPath(ctx, 30, 30, W - 60, H - 60, 14);
          ctx.fillStyle = isLight ? '#f4f6f8' : '#07080a';
          ctx.fill();
          ctx.strokeStyle = '#000000';
          ctx.lineWidth = 3;
          ctx.stroke();

          ctx.fillStyle = '#2ea3e6';
          ctx.beginPath(); ctx.arc(70, 72, 22, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = 'rgba(255,255,255,0.4)'; ctx.lineWidth = 2; ctx.stroke();
          if (mtImg.complete) ctx.drawImage(mtImg, 54, 56, 32, 32);

          ctx.fillStyle = isLight ? '#0f1419' : '#ffffff';
          ctx.font = '800 24px "Ubuntu", sans-serif';
          ctx.textAlign = 'left';
          ctx.fillText(storeTitle, 106, 72, W - 344);

          ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
          ctx.font = '700 13px "Ubuntu", sans-serif';
          ctx.fillText(`Retail Tycoon 2 · ${fmtNum(sum.totalSales)} total units sold · Military Pass ${state.militaryPass ? 'ON' : 'OFF'}`, 106, 92, W - 344);

          roundRectPath(ctx, W - 224, 48, 176, 48, 10);
          ctx.fillStyle = isLight ? '#e1f7eb' : 'rgba(0,185,92,0.18)';
          ctx.fill();
          ctx.strokeStyle = '#00b95c'; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = isLight ? '#007a3d' : '#01d26a';
          ctx.font = '800 26px "Ubuntu", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`${sum.multiplier.toFixed(2)}x`, W - 136, 76);
          ctx.fillStyle = isLight ? '#3a424b' : '#cfd5db';
          ctx.font = '700 11px "Ubuntu", sans-serif';
          ctx.fillText('MT MULTIPLIER', W - 136, 91);

          const tiles = [
            { lbl: 'NORMAL MONEY TREES', val: fmtNum(sum.currentMt), sub: `+${(sum.currentMt * 0.02).toFixed(2)}x · EMT +${sum.sumBmtBonus}`, color: '#01d26a', icon: mtImg },
            { lbl: 'BIG MONEY TREES', val: `${sum.currentLmt} / ${sum.activeLmtCap}`, sub: `+${(sum.currentLmt * 0.20).toFixed(2)}x · ${sum.completedMultiSubcats}/${counts.multiSubcats} EBMT`, color: '#a78bfa', icon: lmtImg },
            { lbl: 'NET HOURLY INCOME', val: fmtMoney(inc.hourlyWithMt), sub: `Daily: ${fmtMoney(inc.daily)}`, color: inc.hourlyWithMt > 0 ? '#01d26a' : '#e53935', icon: null },
            { lbl: 'ACTIVE BOOSTS', val: inc.adInfo.id !== 'none' ? inc.adInfo.name.replace(' Ad Campaign', ' Ad') : 'No Ad', sub: `${inc.demandRush ? '⚡ Demand Rush ON' : (inc.sellable ? inc.sellable.subcat : 'Standard Rate')}`, color: '#2ea3e6', icon: null }
          ];

          // Exact symmetrical 4-column grid inside 48..852 (4*192 + 3*12 = 804 = W - 96)
          const cardW = 192, cardH = 110, gap = 12, startX = 48, startY = 116;
          tiles.forEach((t, i) => {
            const x = startX + i * (cardW + gap);
            roundRectPath(ctx, x, startY, cardW, cardH, 10);
            ctx.fillStyle = isLight ? '#e3e7ec' : '#161a1f';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#9aa5b1' : '#2d333b';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.fillStyle = isLight ? '#475569' : '#94a3b8';
            ctx.font = '800 10.5px "Ubuntu", sans-serif';
            ctx.fillText(t.lbl, x + 12, startY + 22);

            if (t.icon && t.icon.complete) ctx.drawImage(t.icon, x + cardW - 32, startY + 10, 22, 22);

            ctx.fillStyle = isLight && t.color === '#01d26a' ? '#008a44' : (isLight && t.color === '#a78bfa' ? '#6d28d9' : t.color);
            ctx.font = '800 24px "Ubuntu", sans-serif';
            ctx.fillText(t.val, x + 12, startY + 64, cardW - 22);

            ctx.fillStyle = isLight ? '#3a424b' : '#cfd5db';
            ctx.font = '600 11.5px "Ubuntu", sans-serif';
            ctx.fillText(t.sub, x + 12, startY + 92, cardW - 22);
          });

          const bars = [
            { title: `🏁 Road to 1 Billion (2 MT / item) — ${done2}/${counts.items} items`, pct: pct1b, color: '#00b95c', y: 250 },
            { title: `👑 Road to Leaderboard (5 MT / BMT) — ${done5}/${counts.items} items · ${sum.completedMultiSubcats}/${counts.multiSubcats} EBMT`, pct: pctLb, color: '#7c3aed', y: 316 }
          ];
          bars.forEach(b => {
            roundRectPath(ctx, 48, b.y, W - 96, 54, 9);
            ctx.fillStyle = isLight ? '#e3e7ec' : '#14181d';
            ctx.fill();
            ctx.strokeStyle = isLight ? '#9aa5b1' : '#2a3038';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            ctx.textAlign = 'left';
            ctx.fillStyle = isLight ? '#0f1419' : '#ffffff';
            ctx.font = '700 13px "Ubuntu", sans-serif';
            ctx.fillText(b.title, 62, b.y + 21);

            ctx.textAlign = 'right';
            ctx.fillStyle = isLight ? '#0f1419' : '#01d26a';
            ctx.font = '800 13px "Ubuntu", sans-serif';
            ctx.fillText(`${b.pct.toFixed(1)}%`, W - 62, b.y + 21);

            roundRectPath(ctx, 62, b.y + 31, W - 124, 13, 6);
            ctx.fillStyle = isLight ? '#cbd5e1' : '#0b0e12';
            ctx.fill();
            const fillW = Math.max(0, ((W - 124) * Math.min(100, b.pct)) / 100);
            if (fillW > 2) {
              roundRectPath(ctx, 62, b.y + 31, fillW, 13, 6);
              ctx.fillStyle = b.color;
              ctx.fill();
            }
          });

          ctx.textAlign = 'left';
          ctx.fillStyle = isLight ? '#475569' : '#8b949e';
          ctx.font = '700 12px "Ubuntu", sans-serif';
          ctx.fillText('🌳 rt2mt.github.io  ·  Retail Tycoon 2 Money Tree Tracker & Calculator', 48, H - 48);
          ctx.textAlign = 'right';
          ctx.fillText(new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }), W - 48, H - 48);
        }

        function openFlexCardModal() {
          themeSel.value = state.theme === 'light' ? 'light' : 'dark';
          renderFlexCard();
          modal.classList.add('open');
        }
        function closeFlexCardModal() { modal.classList.remove('open'); }

        document.getElementById('openFlexCardBtn')?.addEventListener('click', openFlexCardModal);
        document.getElementById('openFlexCardFromIncomeBtn')?.addEventListener('click', openFlexCardModal);
        document.getElementById('closeFlexCardBtn').addEventListener('click', closeFlexCardModal);
        document.getElementById('closeFlexCardFooterBtn').addEventListener('click', closeFlexCardModal);
        modal.addEventListener('click', e => { if (e.target.id === 'flexCardModal') closeFlexCardModal(); });

        nameInp.addEventListener('input', () => {
          try { localStorage.setItem(FLEX_NAME_KEY, nameInp.value); } catch (e) {}
          renderFlexCard();
        });
        themeSel.addEventListener('change', renderFlexCard);

        document.getElementById('downloadFlexCardBtn').addEventListener('click', () => {
          renderFlexCard();
          const a = document.createElement('a');
          a.download = `rt2-stats-card-${new Date().toISOString().slice(0, 10)}.png`;
          a.href = canvas.toDataURL('image/png');
          a.click();
          showToast('Downloaded 900×470 Flex Card PNG!', 'ok');
        });

        document.getElementById('copyFlexCardBtn').addEventListener('click', async () => {
          renderFlexCard();
          try {
            const blob = await new Promise(res => canvas.toBlob(res, 'image/png'));
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            showToast('Copied Flex Card image! Paste straight into Discord (Ctrl+V).', 'ok');
          } catch (err) {
            showToast('Clipboard image copy blocked by browser — use Download PNG instead.', 'warn');
          }
        });

        window.openFlexCardModal = openFlexCardModal;
        window.closeFlexCardModal = closeFlexCardModal;
      } catch (err) {
        console.error('Flex Card init error:', err);
      }
    })();

    // =========================================================================
    // 10F. QUICK JUMP SEARCH MODAL (Ctrl+K / Cmd+K) (v12)
    // =========================================================================
    (function initQuickJump() {
      try {
        const modal = document.getElementById('quickJumpModal');
        const input = document.getElementById('quickJumpInput');
        const listEl = document.getElementById('quickJumpList');
        if (!modal || !input || !listEl) return;

        let activeIdx = 0;
        let currentResults = [];

        function buildEntries() {
          const out = [
            { kind: 'Tab', title: '📋 Tracker', sub: 'Track all items & Money Trees', run: () => switchTab('tracker') },
            { kind: 'Tab', title: '💰 Sellables & Fit', sub: 'Compare margins, fixtures & cargo fit', run: () => switchTab('sellables') },
            { kind: 'Tab', title: '🏆 MT Ranking', sub: 'Easiest to hardest subcategories', run: () => switchTab('ranking') },
            { kind: 'Tab', title: '📈 Income & Goal', sub: 'Hourly calculator, What-If & Grind History', run: () => switchTab('income') },
            { kind: 'Tab', title: '📣 Ad Campaigns', sub: 'Break-even & Demand Rush analyzer', run: () => switchTab('ad-campaigns') },
            { kind: 'Tab', title: '🏁 Road to LB', sub: '1 Billion (2 MT) & Leaderboard (5 MT) checklist', run: () => switchTab('road-to-lb') },
            { kind: 'Tab', title: '🏗️ Store Optimizer', sub: '3D Plot, BMT/MT Footprint, Storage Racks & Quirks', run: () => switchTab('optimizer') },
            { kind: 'Tab', title: '🎯 Milestone Ref', sub: 'Uncapped MT tier milestone lookup', run: () => switchTab('milestones') },
            { kind: 'Tab', title: '🚚 Vehicles', sub: 'Cargo fleet capacity & dock times', run: () => switchTab('vehicles') },
            { kind: 'Action', title: '🎴 Share My Stats (Flex Card)', sub: 'Generate PNG stats card for Discord', run: () => window.openFlexCardModal && window.openFlexCardModal() },
            { kind: 'Action', title: '🏆 Open Easiest MT', sub: 'Open ranked easiest Money Trees modal', run: () => openEasiestPopup() },
            { kind: 'Action', title: '📷 Import Screenshot (OCR)', sub: 'Scan RT2 Stats screenshots locally', run: () => openScreenshotModal() },
            { kind: 'Action', title: '🍪 Save & Export/Import', sub: 'Cookies, JSON backup, CSV & RT2V4 share code', run: () => { refreshDataModalDiagnostics(); document.getElementById('dataModal').classList.add('open'); } },
            { kind: 'Action', title: '👷 Worker Cost Selector', sub: 'Edit human workers & Robot ROI', run: () => openWorkerModal() },
            { kind: 'Action', title: '🪖 Toggle Military Pass', sub: `Currently ${state.militaryPass ? 'ON (218 cap)' : 'OFF (211 cap)'}`, run: () => document.getElementById('militaryPassToggleBtn').click() },
            { kind: 'Action', title: '🌓 Toggle Light / Dark Theme', sub: `Currently ${state.theme} mode`, run: () => document.getElementById('themeToggleBtn').click() }
          ];

          SUBCAT_META.filter(isSubcatAccessible).forEach(sg => {
            out.push({
              kind: 'Subcat',
              title: `${sg.subcat}`,
              sub: `${sg.group} · ${sg.rankLabel} · Init ${fmtNum(sg.initMt)}`,
              run: () => jumpToSubcatInTracker(sg.subcat)
            });
          });

          ITEMS.filter(isItemAccessible).forEach(it => {
            const m = computeItemMetrics(it, state.sales[it.id]);
            out.push({
              kind: 'Item',
              title: it.name,
              sub: `${it.subcat} · ${m.mtLevel} MT (${fmtNum(m.sales)} sold)`,
              run: () => {
                switchTab('tracker');
                const s = document.getElementById('searchInput');
                if (s) { s.value = it.name; renderTracker(); }
              }
            });
          });

          return out;
        }

        function renderList() {
          const q = (input.value || '').trim().toLowerCase();
          const all = buildEntries();
          currentResults = (q
            ? all.filter(e => e.title.toLowerCase().includes(q) || e.sub.toLowerCase().includes(q) || e.kind.toLowerCase().includes(q))
            : all.slice(0, 16)
          ).slice(0, 24);

          if (activeIdx >= currentResults.length) activeIdx = 0;

          if (currentResults.length === 0) {
            listEl.innerHTML = `<div class="small muted" style="padding:14px;text-align:center;">No matching tabs, subcategories, or items.</div>`;
            return;
          }

          listEl.innerHTML = currentResults.map((e, i) => `
            <button type="button" class="qj-item ${i === activeIdx ? 'active' : ''}" data-qj-idx="${i}">
              <span class="qj-item-main">
                <span class="badge ${e.kind === 'Tab' ? 'b-mt' : (e.kind === 'Action' ? 'b-lmt' : (e.kind === 'Subcat' ? 'b-bmt' : 'b-zero'))}">${e.kind}</span>
                <span>${e.title}</span>
              </span>
              <span class="qj-item-meta">${e.sub}</span>
            </button>
          `).join('');
        }

        function runSelected(idx) {
          const item = currentResults[idx];
          if (!item) return;
          closeQuickJumpModal();
          item.run();
        }

        function openQuickJumpModal() {
          input.value = '';
          activeIdx = 0;
          modal.classList.add('open');
          renderList();
          setTimeout(() => input.focus(), 20);
        }

        function closeQuickJumpModal() {
          modal.classList.remove('open');
        }

        document.getElementById('openQuickJumpBtn')?.addEventListener('click', openQuickJumpModal);
        document.getElementById('closeQuickJumpBtn').addEventListener('click', closeQuickJumpModal);
        document.getElementById('closeQuickJumpFooterBtn').addEventListener('click', closeQuickJumpModal);
        modal.addEventListener('click', e => { if (e.target.id === 'quickJumpModal') closeQuickJumpModal(); });

        input.addEventListener('input', () => { activeIdx = 0; renderList(); });
        input.addEventListener('keydown', e => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            if (currentResults.length) { activeIdx = (activeIdx + 1) % currentResults.length; renderList(); }
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            if (currentResults.length) { activeIdx = (activeIdx - 1 + currentResults.length) % currentResults.length; renderList(); }
          } else if (e.key === 'Enter') {
            e.preventDefault();
            runSelected(activeIdx);
          }
        });
        listEl.addEventListener('click', e => {
          const btn = e.target.closest('[data-qj-idx]');
          if (!btn) return;
          runSelected(parseInt(btn.getAttribute('data-qj-idx'), 10));
        });

        window.openQuickJumpModal = openQuickJumpModal;
        window.closeQuickJumpModal = closeQuickJumpModal;
      } catch (err) {
        console.error('Quick Jump init error:', err);
      }
    })();

    // =========================================================================
    // 10G. PWA SERVICE WORKER REGISTRATION (GitHub Pages / HTTPS)
    // =========================================================================
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }

    // =========================================================================
    // 11. MOBILE UX ENHANCEMENTS (Collapsible Tools Drawer + Scroll Shadows)
    // =========================================================================
    (function initMobileEnhancements() {
      try {
        const toggleBtn = document.getElementById('mobileMenuToggleBtn');
        const drawer = document.getElementById('headerActionsDrawer');
        if (toggleBtn && drawer) {
          const setMenuOpen = (open) => {
            drawer.classList.toggle('open', open);
            toggleBtn.classList.toggle('open', open);
            toggleBtn.setAttribute('aria-expanded', String(open));
            toggleBtn.textContent = open ? '✕ Close' : '☰ Tools';
          };

          toggleBtn.addEventListener('click', () => {
            setMenuOpen(!drawer.classList.contains('open'));
          });

          // Auto-close mobile drawer after clicking a modal-opening action
          drawer.addEventListener('click', e => {
            const el = e.target.closest('button, a');
            if (!el || window.innerWidth > 768) return;
            if (el.id === 'openEasiestPopupBtn' || el.id === 'openScreenshotModalBtn' || el.id === 'openDataModalBtn' || el.id === 'openSiteInfoBtn' || el.id === 'discordServerBtn' || el.id === 'openFlexCardBtn' || el.id === 'openQuickJumpBtn') {
              setMenuOpen(false);
            }
          });
        }

        // Visual right-edge scroll indicator on horizontally scrollable tables
        function updateTableScrollHints() {
          document.querySelectorAll('.table-wrap').forEach(wrap => {
            const canScroll = wrap.scrollWidth - wrap.clientWidth > 6;
            const atRight = wrap.scrollLeft + wrap.clientWidth >= wrap.scrollWidth - 4;
            wrap.classList.toggle('can-scroll-right', canScroll && !atRight);
          });
        }

        document.querySelectorAll('.table-wrap').forEach(wrap => {
          wrap.addEventListener('scroll', updateTableScrollHints, { passive: true });
        });
        window.addEventListener('resize', updateTableScrollHints, { passive: true });
        document.querySelectorAll('.tab-btn').forEach(b => {
          b.addEventListener('click', () => setTimeout(updateTableScrollHints, 30));
        });
        setTimeout(updateTableScrollHints, 60);
      } catch (err) {
        console.error('Mobile UX init error:', err);
      }
    })();
