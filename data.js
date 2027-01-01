    // =========================================================================
    // 1. CONSTANTS & GIVEN EASIEST-TO-HARDEST RANK ORDER
    // =========================================================================
    const LMT_CAP = 218; // Absolute schema max (with Military Gamepass)
    const MT_ICON_SRC = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjAgMTIwIiB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCI+IDxlbGxpcHNlIGN4PSI2MCIgY3k9IjExMSIgcng9IjIyIiByeT0iNCIgZmlsbD0icmdiYSgwLDAsMCwwLjI4KSIvPiA8cGF0aCBkPSJNNDAgODYgTDQzIDEwNSBDNDQgMTEwIDUxIDExMiA2MCAxMTIgQzY5IDExMiA3NiAxMTAgNzcgMTA1IEw4MCA4NiBaIiBmaWxsPSIjOGU5MjliIi8+IDxwYXRoIGQ9Ik00MCA4NiBMNDMgMTA1IEM0NCAxMDkgNDkgMTExIDU1IDExMSBMNTMgODggWiIgZmlsbD0iIzc3N2I4NCIvPiA8ZWxsaXBzZSBjeD0iNjAiIGN5PSI4NiIgcng9IjIwIiByeT0iNi41IiBmaWxsPSIjYTJhNmFmIi8+IDxlbGxpcHNlIGN4PSI2MCIgY3k9Ijg2LjUiIHJ4PSIxNi41IiByeT0iNC44IiBmaWxsPSIjNTkzNTE4Ii8+IDxwYXRoIGQ9Ik01MSA4NyBMNTUgNTggTDY2IDU4IEw3MCA4NyBRNjAgOTAgNTEgODcgWiIgZmlsbD0iI2IzODI0OCIvPiA8cGF0aCBkPSJNNTEgODcgTDU1IDU4IEw2MCA1OCBMNTkgODggUTU0IDg4IDUxIDg3IFoiIGZpbGw9IiM5YTZkMzciLz4gPHBhdGggZD0iTTU4IDYzIEw3MiA2MCBMNzQgNjMgTDU5IDY3IFoiIGZpbGw9IiM4ZjYzMmYiLz4gPHBvbHlnb24gcG9pbnRzPSI2MCwxMiA4MywxOSA5NiwzOCA5Miw2MiA3Miw3MiA0NCw3MiAyNiw1NiAyNiwzMyA0MSwxNyIgZmlsbD0iIzQ2NzIzYiIvPiA8cG9seWdvbiBwb2ludHM9IjYwLDEyIDgzLDE5IDczLDM0IDQ5LDMxIDQxLDE3IiBmaWxsPSIjNTM4NDQ2Ii8+IDxwb2x5Z29uIHBvaW50cz0iMjYsMzMgNDEsMTcgNDksMzEgMzksNTAgMjYsNTYiIGZpbGw9IiMzYzYzMzIiLz4gPHBvbHlnb24gcG9pbnRzPSI0OSwzMSA3MywzNCA4MCw1NSA0NCw1OCAzOSw1MCIgZmlsbD0iIzQ5NzczZCIvPiA8cG9seWdvbiBwb2ludHM9IjgzLDE5IDk2LDM4IDkyLDYyIDgwLDU1IDczLDM0IiBmaWxsPSIjM2Q2NTMzIi8+IDxwb2x5Z29uIHBvaW50cz0iMzksNTAgNDQsNTggODAsNTUgNzIsNzIgNDQsNzIgMjYsNTYiIGZpbGw9IiMzNDU2MmIiLz4gPGcgZmlsbD0iIzJmYjM0NCIgc3Ryb2tlPSIjMWU3ZDJjIiBzdHJva2Utd2lkdGg9IjAuNiI+IDxyZWN0IHg9IjM0IiB5PSIyMSIgd2lkdGg9IjkiIGhlaWdodD0iNSIgcng9IjAuOCIgdHJhbnNmb3JtPSJyb3RhdGUoLTE4IDM4IDIzKSIvPiA8cmVjdCB4PSI1NyIgeT0iMTYiIHdpZHRoPSI5IiBoZWlnaHQ9IjQuNSIgcng9IjAuOCIgdHJhbnNmb3JtPSJyb3RhdGUoOCA2MSAxOCkiLz4gPHJlY3QgeD0iNzUiIHk9IjI2IiB3aWR0aD0iOS41IiBoZWlnaHQ9IjUiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKDI0IDc5IDI4KSIvPiA8cmVjdCB4PSIyOCIgeT0iMzkiIHdpZHRoPSI4LjUiIGhlaWdodD0iNC41IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgtOCAzMiA0MSkiLz4gPHJlY3QgeD0iNDciIHk9IjM4IiB3aWR0aD0iOSIgaGVpZ2h0PSI1IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgxNCA1MSA0MCkiLz4gPHJlY3QgeD0iNjYiIHk9IjM2IiB3aWR0aD0iMTAiIGhlaWdodD0iNC44IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgtMTIgNzEgMzgpIi8+IDxyZWN0IHg9Ijg1IiB5PSI0NSIgd2lkdGg9IjkiIGhlaWdodD0iNC41IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgxOCA4OSA0NykiLz4gPHJlY3QgeD0iMzUiIHk9IjU3IiB3aWR0aD0iOSIgaGVpZ2h0PSI0LjUiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKDI2IDM5IDU5KSIvPiA8cmVjdCB4PSI1NiIgeT0iNTMiIHdpZHRoPSI5LjUiIGhlaWdodD0iNC44IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgtMTUgNjAgNTUpIi8+IDxyZWN0IHg9IjcyIiB5PSI1NiIgd2lkdGg9IjkiIGhlaWdodD0iNC41IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgxMCA3NiA1OCkiLz4gPHJlY3QgeD0iNTEiIHk9IjY1IiB3aWR0aD0iOC41IiBoZWlnaHQ9IjQiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKC02IDU1IDY3KSIvPiA8L2c+IDwvc3ZnPg==';
    const LMT_ICON_SRC = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjAgMTIwIiB3aWR0aD0iMTIwIiBoZWlnaHQ9IjEyMCI+IDxlbGxpcHNlIGN4PSI2MCIgY3k9IjExMiIgcng9IjI2IiByeT0iNCIgZmlsbD0icmdiYSgwLDAsMCwwLjI4KSIvPiA8cGF0aCBkPSJNNTQgODMgUTM5IDc4IDM2IDYyIEw0MyA2MCBRNDUgNzMgNTcgNzYgWiIgZmlsbD0iIzljNzAzYyIvPiA8cGF0aCBkPSJNNjYgODQgUTg0IDc5IDg4IDY0IEw4MSA2MiBRNzggNzQgNjQgNzcgWiIgZmlsbD0iIzhmNjUzNCIvPiA8cGF0aCBkPSJNNDQgMTA5IEw1MiA5NiBMNTMgNTYgTDY4IDU2IEw3MCA5NiBMNzkgMTA5IEw2OSAxMTMgTDUzIDExMyBaIiBmaWxsPSIjYjM4MjQ4Ii8+IDxwYXRoIGQ9Ik00NCAxMDkgTDUyIDk2IEw1MyA1NiBMNjAgNTYgTDU5IDk4IEw1MyAxMTMgWiIgZmlsbD0iIzk4NmIzNiIvPiA8cGF0aCBkPSJNNjAgNTYgTDY4IDU2IEw3MCA5NiBMNzkgMTA5IEw2OSAxMTMgTDY0IDk4IFoiIGZpbGw9IiNiYzhiNTIiLz4gPHBvbHlnb24gcG9pbnRzPSI0NCwxMDkgNTMsMTEzIDY5LDExMyA3OSwxMDkgNzAsMTA0IDUyLDEwNCIgZmlsbD0iI2M3OTY1YyIvPiA8cG9seWdvbiBwb2ludHM9IjIyLDYwIDM2LDUyIDU0LDU4IDU1LDc1IDQwLDgxIDI0LDczIiBmaWxsPSIjM2E2MDMwIi8+IDxwb2x5Z29uIHBvaW50cz0iMjIsNjAgMzYsNTIgNDQsNjQgMjQsNzMiIGZpbGw9IiM0NjcyM2IiLz4gPHBvbHlnb24gcG9pbnRzPSI2NSw2MSA4MSw1MyA5Nyw2MiA5NCw3OCA3OCw4MyA2NCw3NCIgZmlsbD0iIzNhNjAzMCIvPiA8cG9seWdvbiBwb2ludHM9IjY1LDYxIDgxLDUzIDg0LDY3IDY0LDc0IiBmaWxsPSIjNDY3MjNiIi8+IDxwb2x5Z29uIHBvaW50cz0iNjAsOCA4NSwxNSAxMDAsMzQgOTUsNTggNzYsNjggNDIsNjggMjEsNTQgMjEsMzAgMzcsMTMiIGZpbGw9IiM0NjcyM2IiLz4gPHBvbHlnb24gcG9pbnRzPSI2MCw4IDg1LDE1IDc0LDMxIDQ2LDI4IDM3LDEzIiBmaWxsPSIjNTY4OTQ5Ii8+IDxwb2x5Z29uIHBvaW50cz0iMjEsMzAgMzcsMTMgNDYsMjggMzYsNDcgMjEsNTQiIGZpbGw9IiMzYjYxMzEiLz4gPHBvbHlnb24gcG9pbnRzPSI0NiwyOCA3NCwzMSA4Miw1MiA0Myw1NCAzNiw0NyIgZmlsbD0iIzQ5NzczZCIvPiA8cG9seWdvbiBwb2ludHM9Ijg1LDE1IDEwMCwzNCA5NSw1OCA4Miw1MiA3NCwzMSIgZmlsbD0iIzNkNjUzMyIvPiA8cG9seWdvbiBwb2ludHM9IjM2LDQ3IDQzLDU0IDgyLDUyIDc2LDY4IDQyLDY4IDIxLDU0IiBmaWxsPSIjMzM1NTJhIi8+IDxnIGZpbGw9IiM1Y2ZmNmUiIHN0cm9rZT0iIzFmOWUzNCIgc3Ryb2tlLXdpZHRoPSIwLjYiPiA8cmVjdCB4PSIzMyIgeT0iMTciIHdpZHRoPSI5LjUiIGhlaWdodD0iNSIgcng9IjAuOCIgdHJhbnNmb3JtPSJyb3RhdGUoLTE2IDM3IDE5KSIvPiA8cmVjdCB4PSI1NiIgeT0iMTEiIHdpZHRoPSI5LjUiIGhlaWdodD0iNC44IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSg2IDYwIDEzKSIvPiA8cmVjdCB4PSI3OCIgeT0iMjEiIHdpZHRoPSIxMCIgaGVpZ2h0PSI1IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgyNCA4MyAyMykiLz4gPHJlY3QgeD0iMjYiIHk9IjM0IiB3aWR0aD0iOSIgaGVpZ2h0PSI0LjgiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKC0xMiAzMCAzNikiLz4gPHJlY3QgeD0iNDYiIHk9IjMzIiB3aWR0aD0iOS41IiBoZWlnaHQ9IjUiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKDE0IDUwIDM1KSIvPiA8cmVjdCB4PSI2OCIgeT0iMzEiIHdpZHRoPSIxMCIgaGVpZ2h0PSI0LjgiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKC0xMCA3MyAzMykiLz4gPHJlY3QgeD0iODYiIHk9IjQyIiB3aWR0aD0iOS41IiBoZWlnaHQ9IjQuOCIgcng9IjAuOCIgdHJhbnNmb3JtPSJyb3RhdGUoMjAgOTAgNDQpIi8+IDxyZWN0IHg9IjMyIiB5PSI1NCIgd2lkdGg9IjkiIGhlaWdodD0iNC41IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgyMiAzNiA1NikiLz4gPHJlY3QgeD0iNTciIHk9IjQ5IiB3aWR0aD0iMTAiIGhlaWdodD0iNC44IiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgtMTQgNjIgNTEpIi8+IDxyZWN0IHg9Ijc0IiB5PSI1MiIgd2lkdGg9IjkuNSIgaGVpZ2h0PSI0LjUiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKDEyIDc4IDU0KSIvPiA8cmVjdCB4PSIyOSIgeT0iNjciIHdpZHRoPSI4LjUiIGhlaWdodD0iNC4yIiByeD0iMC44IiB0cmFuc2Zvcm09InJvdGF0ZSgtMTggMzMgNjkpIi8+IDxyZWN0IHg9Ijc3IiB5PSI2OSIgd2lkdGg9IjguNSIgaGVpZ2h0PSI0LjIiIHJ4PSIwLjgiIHRyYW5zZm9ybT0icm90YXRlKDE1IDgxIDcxKSIvPiA8L2c+IDwvc3ZnPg==';
    const MILITARY_GROUP = 'Military';
    const STORAGE_KEY_V4 = 'rt2_mt_tracker_v4';
    const STORAGE_KEY_V3 = 'rt2_mt_tracker_v3';
    const STORAGE_KEY_V2 = 'rt2_mt_tracker_v2';
    const STORAGE_KEY_V1 = 'rt2_mt_tracker_v1';
    const COOKIE_PREFIX = 'rt2mt4_';
    const COOKIE_MAX_CHUNK_BYTES = 3200;

    // In-game Ad Campaign definitions (cost, duration, visitor & sell price boosts)
    const AD_CAMPAIGNS = [
      { id: 'none',   code: 0, name: 'None',               cost: 0,      durationHours: 0,    durationLabel: '—',      visitorBoost: 0,    priceBoost: 0 },
      { id: 'small',  code: 1, name: 'Small Ad Campaign',  cost: 1000,   durationHours: 0.25, durationLabel: '15 min', visitorBoost: 0.10, priceBoost: 0.10 },
      { id: 'medium', code: 2, name: 'Medium Ad Campaign', cost: 20000,  durationHours: 1,    durationLabel: '1 hr',   visitorBoost: 0.15, priceBoost: 0.15 },
      { id: 'large',  code: 3, name: 'Large Ad Campaign',  cost: 500000, durationHours: 3,    durationLabel: '3 hr',   visitorBoost: 0.20, priceBoost: 0.20 }
    ];
    const AD_CAMPAIGN_BY_ID = new Map(AD_CAMPAIGNS.map(c => [c.id, c]));
    const AD_CAMPAIGN_BY_CODE = new Map(AD_CAMPAIGNS.map(c => [c.code, c]));
    const AD_MODELS = ['mult', 'add', 'price'];

    function normalizeAdCampaignId(val) {
      if (typeof val === 'number' && AD_CAMPAIGN_BY_CODE.has(val)) return AD_CAMPAIGN_BY_CODE.get(val).id;
      const key = String(val || 'none').toLowerCase();
      return AD_CAMPAIGN_BY_ID.has(key) ? key : 'none';
    }

    function normalizeAdModel(val) {
      if (typeof val === 'number') return AD_MODELS[val] || 'mult';
      return AD_MODELS.includes(val) ? val : 'mult';
    }

    function getAdModelCode(val) {
      const idx = AD_MODELS.indexOf(normalizeAdModel(val));
      return idx >= 0 ? idx : 0;
    }

    function getAdCampaignInfo(id) {
      const c = AD_CAMPAIGN_BY_ID.get(normalizeAdCampaignId(id)) || AD_CAMPAIGNS[0];
      const costPerHr = c.durationHours > 0 ? (c.cost / c.durationHours) : 0;
      return { ...c, costPerHr };
    }

    function getIncomeSellable(subcatName) {
      if (!subcatName) return null;
      const s = SELLABLE_MAP.get(subcatName);
      if (!s || !isSubcatAccessible(s)) return null;
      return (s.sell - s.buy) > 0 ? s : null;
    }

    // Computes effective profit multipliers from Money Trees, Ad Campaigns, and Demand Rushes.
    // Exact RT2 formulas when a subcategory is selected:
    //   MT price:          floor(buy + baseProfit * mtMult)
    //   Ad price:          floor((buy + baseProfit * mtMult) * (1 + adPriceBoost))
    //   Demand Rush quirk: adds +1× base profit (scaled by Ad %) after MT/Ad calculation:
    //                      floor((buy + baseProfit * (mtMult + 1)) * (1 + adPriceBoost))
    //                      plus +50% demand velocity (× 1.50).
    function getAdBoostDetails(adInfo, mtMult, sellable, model = 'mult', demandRush = false) {
      const safeMtMult = Math.max(1, Number(mtMult) || 1);
      const safeModel = normalizeAdModel(model);
      const hasSubcat = Boolean(sellable && (sellable.sell - sellable.buy) > 0);
      const baseProfit = hasSubcat ? (sellable.sell - sellable.buy) : 0;
      const mtPrice = hasSubcat ? Math.floor(sellable.buy + baseProfit * safeMtMult) : null;
      const mtProfit = hasSubcat ? (mtPrice - sellable.buy) : null;
      const effectiveMtMult = (hasSubcat && baseProfit > 0 && mtProfit > 0)
        ? (mtProfit / baseProfit)
        : safeMtMult;

      const hasAd = Boolean(adInfo && adInfo.id !== 'none');
      const v = hasAd ? (adInfo.visitorBoost || 0) : 0;
      const p = hasAd ? (adInfo.priceBoost || 0) : 0;

      let priceProfitBoost = hasAd ? p : 0;
      let adPrice = mtPrice;
      let adProfit = mtProfit;
      let isExactSubcat = false;

      if (hasSubcat && mtProfit > 0) {
        adPrice = hasAd ? Math.floor((sellable.buy + baseProfit * safeMtMult) * (1 + p)) : mtPrice;
        adProfit = adPrice - sellable.buy;
        priceProfitBoost = hasAd ? ((adProfit - mtProfit) / mtProfit) : 0;
        isExactSubcat = true;
      }

      let adBoostRate = 0;
      if (hasAd) {
        if (safeModel === 'add') adBoostRate = v + priceProfitBoost;
        else if (safeModel === 'price') adBoostRate = priceProfitBoost;
        else adBoostRate = (1 + v) * (1 + priceProfitBoost) - 1;
      }

      // Demand Rush Quirk: price adds baseProfit * (1 + p) after MT & Ad (NOT doubling MT profit), +50% demand
      let rushPrice = adPrice;
      let rushProfit = adProfit;
      let rushPriceDelta = 0;
      let rushUnitRatio = 1;
      let rushDemandMult = 1;
      let rushMult = 1;

      if (demandRush) {
        rushDemandMult = 1.50;
        if (hasSubcat && adProfit > 0) {
          rushPrice = Math.floor((sellable.buy + baseProfit * (safeMtMult + 1)) * (1 + p));
          rushProfit = rushPrice - sellable.buy;
          rushPriceDelta = rushPrice - adPrice;
          rushUnitRatio = rushProfit / adProfit;
        } else {
          // Generic fallback: adding +1.0x base profit onto current MT multiplier
          rushUnitRatio = (safeMtMult + 1) / safeMtMult;
        }
        rushMult = rushUnitRatio * rushDemandMult;
      }

      return {
        effectiveMtMult,
        adMult: 1 + adBoostRate,
        adBoostRate,
        priceProfitBoost,
        visitorBoost: v,
        mtPrice,
        adPrice,
        mtProfit,
        adProfit,
        rushPrice,
        rushProfit,
        rushPriceDelta,
        rushUnitRatio,
        rushDemandMult,
        rushMult,
        rushBoostRate: rushMult - 1,
        isExactSubcat
      };
    }

    // Compatible Display Fixture map per subcategory (RT2 v1.9+)
    const SUBCAT_FIXTURES = {
      'Halloween': 'Specialty / Shelf',
      'Christmas Tree': 'Floor Display / Specialty',
      'Valentines Day': 'Specialty / Shelf',
      'Toys': 'Standard Shelf',
      'Clothing': 'Clothing Rack',
      'Shoes': 'Standard Shelf',
      'Hats': 'Hat Rack',
      'Candy': 'Standard Shelf / Register',
      'Snacks': 'Standard Shelf / Register',
      'Canned Food': 'Standard Shelf',
      'Boxed Food': 'Standard Shelf',
      'Cold Food': 'Freezer / Refrigerated Shelf',
      'Baked Goods': 'Standard / Refrigerated Shelf',
      'Fruit': 'Produce Bin',
      'Vegetables': 'Produce Bin / Refrigerated',
      'Condiments': 'Standard Shelf',
      'Beverages': 'Standard / Refrigerated Shelf',
      'Small Electronics': 'Electronics Display Table',
      'Large Electronics': 'Standard Shelf / Wall Rack',
      'PC Electronics': 'Electronics Display Table',
      'PC Peripherals': 'Electronics Display Table',
      'Office Electronics': 'Standard Shelf / Display Table',
      'Game Consoles': 'Standard Shelf',
      'Videogames': 'Cabinet',
      'Small Appliances': 'Standard Shelf',
      'Large Appliances': 'Floor Display',
      'Kitchenware': 'Standard Shelf',
      'Paper Goods': 'Standard Shelf',
      'Luggage': 'Standard Shelf',
      'Vacuum Cleaners': 'Standard Shelf',
      'Personal Care': 'Standard Shelf',
      'School Supplies': 'Standard Shelf',
      'Brass Instruments': 'Wall Rack',
      'String Instruments': 'Wall Rack',
      'Pianos': 'Floor Display',
      'Small Outdoor Equipment': 'Wall Rack',
      'Large Outdoor Equipment': 'Floor Display / Wall Rack',
      'Small Power Tools': 'Wall Rack',
      'Large Power Tools': 'Wall Rack',
      'Garden Tools': 'Wall Rack',
      'Paint Supplies': 'Standard Shelf',
      'Lumber': 'Wall Rack',
      'Small Furniture': 'Floor Display',
      'Large Furniture': 'Floor Display',
      'Exercise Equipment': 'Floor Display',
      'Game Tables': 'Floor Display',
      'Personal Transport': 'Wall Rack',
      'Car Parts': 'Standard Shelf / Wall Rack',
      'Economy Cars': 'Floor / Spinning Display',
      'Jewelry': 'Display Case',
      'Small Pets': 'Specialty (Pet Tank)',
      'Large Pets': 'Specialty (Pet Enclosure)',
      'Pet Food': 'Standard Shelf',
      'Guns': 'Armored Cabinet',
      'Ammo': 'Standard Shelf',
      'Military Vehicles': 'Floor Display',
      'Armored Vehicles': 'Spinning Display'
    };

    const ROBOT_COSTS = {
      cashier: 200000,
      restocker: 200000,
      janitor: 200000,
      manager: 400000,
      guard: 300000,
      deliveryDriver: 300000,
      financeRep: 400000
    };

    // Human Worker wage definitions (robot workers are unpaid; sleeping workers cost half wage)
    const WORKER_TYPES = [
      { id: 'cashier',        name: 'Cashier',         icon: '🧾', rate: 20 },
      { id: 'restocker',      name: 'Restocker',       icon: '📦', rate: 20 },
      { id: 'janitor',        name: 'Janitor',         icon: '🧹', rate: 20 },
      { id: 'manager',        name: 'Manager',         icon: '💼', rate: 40 },
      { id: 'guard',          name: 'Guard',           icon: '🛡️', rate: 30 },
      { id: 'deliveryDriver', name: 'Delivery Driver', icon: '🚚', rate: 30 },
      { id: 'financeRep',     name: 'Finance Rep',     icon: '💰', rate: 40 }
    ];

    function createDefaultWorkers() {
      const obj = {};
      WORKER_TYPES.forEach(w => {
        obj[w.id] = { awake: 0, sleeping: 0 };
      });
      return obj;
    }

    function normalizeWorkers(raw) {
      const out = createDefaultWorkers();
      if (!raw || typeof raw !== 'object') return out;
      WORKER_TYPES.forEach(w => {
        const entry = raw[w.id];
        if (entry && typeof entry === 'object') {
          out[w.id].awake = Math.max(0, Math.floor(Number(entry.awake) || 0));
          out[w.id].sleeping = Math.max(0, Math.floor(Number(entry.sleeping) || 0));
        }
      });
      return out;
    }

    function cloneWorkers(raw) {
      return normalizeWorkers(raw);
    }

    function encodeWorkersCompact(raw) {
      const norm = normalizeWorkers(raw);
      const arr = [];
      let anyNonZero = false;
      WORKER_TYPES.forEach(w => {
        const a = norm[w.id].awake;
        const s = norm[w.id].sleeping;
        if (a > 0 || s > 0) anyNonZero = true;
        arr.push(a, s);
      });
      return anyNonZero ? arr : null;
    }

    function decodeWorkersCompact(arr) {
      const out = createDefaultWorkers();
      if (!Array.isArray(arr)) return out;
      WORKER_TYPES.forEach((w, idx) => {
        out[w.id].awake = Math.max(0, Math.floor(Number(arr[idx * 2]) || 0));
        out[w.id].sleeping = Math.max(0, Math.floor(Number(arr[idx * 2 + 1]) || 0));
      });
      return out;
    }

    function computeWorkersSummary(raw) {
      const norm = normalizeWorkers(raw);
      let totalPerMin = 0;
      let totalAwake = 0;
      let totalSleeping = 0;
      WORKER_TYPES.forEach(w => {
        const a = norm[w.id].awake;
        const s = norm[w.id].sleeping;
        totalAwake += a;
        totalSleeping += s;
        totalPerMin += a * w.rate + s * (w.rate / 2);
      });
      return {
        workers: norm,
        totalAwake,
        totalSleeping,
        totalWorkers: totalAwake + totalSleeping,
        totalPerMin,
        totalPerHr: totalPerMin * 60
      };
    }

    // Given rank order from "EASIEST TO HARDEST MONEY TREES" sheet (#1 to #54 standard + Seasonal priority)
    const GIVEN_RANK_ORDER = [
      "Candy",                  // #1
      "Beverages",              // #2
      "Boxed Food",             // #3
      "Snacks",                 // #4
      "Personal Care",          // #5
      "Condiments",             // #6
      "Paper Goods",            // #7
      "School Supplies",        // #8
      "Canned Food",            // #9
      "Baked Goods",            // #10
      "Toys",                   // #11
      "Clothing",               // #12
      "Pet Food",               // #13
      "Lumber",                 // #14
      "Paint Supplies",         // #15
      "Videogames",             // #16
      "Shoes",                  // #17
      "Hats",                   // #18
      "Office Electronics",     // #19
      "Kitchenware",            // #20
      "Military Vehicles",      // #21
      "Armored Vehicles",       // #22
      "Ammo",                   // #23
      "Small Pets",             // #24
      "Vegetables",             // #25
      "Cold Food",              // #26
      "Fruit",                  // #27
      "Garden Tools",           // #28
      "Car Parts",              // #29
      "Small Power Tools",      // #30
      "Luggage",                // #31
      "PC Peripherals",         // #32
      "Vacuum Cleaners",        // #33
      "Large Power Tools",      // #34
      "Small Outdoor Equipment",// #35
      "Game Tables",            // #36
      "Small Appliances",       // #37
      "Small Furniture",        // #38
      "Economy Cars",           // #39
      "Game Consoles",          // #40
      "Small Electronics",      // #41
      "PC Electronics",         // #42
      "Personal Transport",     // #43
      "Large Furniture",        // #44
      "Large Pets",             // #45
      "String Instruments",     // #46
      "Brass Instruments",      // #47
      "Large Outdoor Equipment",// #48
      "Large Electronics",      // #49
      "Pianos",                 // #50
      "Exercise Equipment",     // #51
      "Guns",                   // #52
      "Large Appliances",       // #53
      "Jewelry"                 // #54
    ];

    const RANK_LOOKUP = new Map(GIVEN_RANK_ORDER.map((name, idx) => [name, idx + 1]));

    function getGivenRank(subcat) {
      if (RANK_LOOKUP.has(subcat)) return RANK_LOOKUP.get(subcat);
      if (subcat === 'Halloween' || subcat === 'Christmas Tree' || subcat === 'Valentines Day') {
        return 0; // Seasonal priority
      }
      return 999;
    }

    function getRankBadgeLabel(subcat) {
      if (subcat === 'Halloween') return 'S1 (Seasonal)';
      if (subcat === 'Christmas Tree') return 'S2 (Seasonal)';
      if (subcat === 'Valentines Day') return 'S3 (Seasonal)';
      const r = RANK_LOOKUP.get(subcat);
      return r ? `#${r}` : '—';
    }

    // =========================================================================
    // 2. SPREADSHEET DATASET (172 ITEMS, 57 SUBCATEGORIES, 17 VEHICLES)
    // =========================================================================
    const RAW_SUBCAT_GROUPS = [
      { group: 'Halloween', subcat: 'Halloween', initMt: 8000, items: ['Jack-O-Lantern', 'Candy Bucket', 'Lantern'] },
      { group: 'Christmas Tree', subcat: 'Christmas Tree', initMt: 3000, items: ['Christmas Tree'] },
      { group: 'Valentines Day', subcat: 'Valentines Day', initMt: 8000, items: ['Teddy Bear', 'Heart Chocolates', 'Candy Bouquet'] },
      { group: 'Toys', subcat: 'Toys', initMt: 8000, items: ['RC Trucks', 'Quadcopters', 'Toy Rockets'] },
      { group: 'Clothing', subcat: 'Clothing', initMt: 8000, items: ['Shirts', 'T-Shirts', 'Pants', 'Shorts'] },
      { group: 'Shoes', subcat: 'Shoes', initMt: 8000, items: ['Sneakers'] },
      { group: 'Hats', subcat: 'Hats', initMt: 7000, items: ['Hats'] },
      { group: 'Candy', subcat: 'Candy', initMt: 10000, items: ['Chocolate'] },
      { group: 'Food', subcat: 'Snacks', initMt: 10000, items: ['Chips', 'Canned Chips'] },
      { group: 'Food', subcat: 'Canned Food', initMt: 10000, items: ['Beans', 'Soup', 'Canned Fruit', 'Canned Veggies'] },
      { group: 'Food', subcat: 'Boxed Food', initMt: 10000, items: ['Cereal'] },
      { group: 'Food', subcat: 'Cold Food', initMt: 10000, items: ['Ice Cream', 'Steaks', 'Ham', 'Turkey', 'Milk', 'Eggs'] },
      { group: 'Food', subcat: 'Baked Goods', initMt: 10000, items: ['Bread', 'Donuts', 'Apple Pie', 'Pumpkin Pie'] },
      { group: 'Food', subcat: 'Fruit', initMt: 10000, items: ['Apples', 'Pears', 'Tomatoes', 'Watermelons', 'Grapes', 'Oranges', 'Bananas', 'Pineapples'] },
      { group: 'Food', subcat: 'Vegetables', initMt: 10000, items: ['Potatoes', 'Onions', 'Corn', 'Pumpkins', 'Lettuce', 'Carrots'] },
      { group: 'Condiments', subcat: 'Condiments', initMt: 10000, items: ['Peanut Butter', 'Jelly'] },
      { group: 'Beverages', subcat: 'Beverages', initMt: 10000, items: ['Soda'] },
      { group: 'Electronics', subcat: 'Small Electronics', initMt: 600, items: ['Laptop', 'Smartphone', 'Tablet'] },
      { group: 'Electronics', subcat: 'Large Electronics', initMt: 400, items: ['Television', 'Speakers'] },
      { group: 'Electronics', subcat: 'PC Electronics', initMt: 600, items: ['PC', 'Monitor', 'Printer'] },
      { group: 'Electronics', subcat: 'PC Peripherals', initMt: 3000, items: ['Keyboard', 'Headphones', 'Microphone'] },
      { group: 'Electronics', subcat: 'Office Electronics', initMt: 3000, items: ['Shredder', 'Laminator'] },
      { group: 'Electronics', subcat: 'Game Consoles', initMt: 600, items: ['Playbox', 'Robox'] },
      { group: 'Electronics', subcat: 'Videogames', initMt: 8000, items: ['Playbox Games', 'Robox Games'] },
      { group: 'Appliances', subcat: 'Small Appliances', initMt: 1400, items: ['Toaster', 'Coffee Maker', 'Toaster Oven', 'Microwave', 'Blender'] },
      { group: 'Appliances', subcat: 'Large Appliances', initMt: 400, items: ['Refrigerator', 'Oven', 'Washing Machine', 'Dishwasher'] },
      { group: 'Home Goods', subcat: 'Kitchenware', initMt: 7000, items: ['Pots', 'Pans', 'Kitchen Knives', 'Cutting Boards'] },
      { group: 'Home Goods', subcat: 'Paper Goods', initMt: 10000, items: ['Tissues', 'Paper Towels', 'Toilet Paper'] },
      { group: 'Home Goods', subcat: 'Luggage', initMt: 3000, items: ['Suitcase', 'Backpack', 'Duffel Bag'] },
      { group: 'Home Goods', subcat: 'Vacuum Cleaners', initMt: 2500, items: ['Upright Vacuum', 'Stick Vacuum', 'Canister Vacuum'] },
      { group: 'Home Goods', subcat: 'Personal Care', initMt: 9000, items: ['Philips OneBlade'] },
      { group: 'School Supplies', subcat: 'School Supplies', initMt: 10000, items: ['Notebook', 'Binder', 'Looseleaf'] },
      { group: 'Instruments', subcat: 'Brass Instruments', initMt: 500, items: ['French Horn', 'Trumpet', 'Saxophone', 'Tuba'] },
      { group: 'Instruments', subcat: 'String Instruments', initMt: 500, items: ['Guitar', 'Electric Guitar', 'Banjo'] },
      { group: 'Instruments', subcat: 'Pianos', initMt: 400, items: ['Keyboard', 'Upright Piano', 'Grand Piano'] },
      { group: 'Tools and Equipment', subcat: 'Small Outdoor Equipment', initMt: 2000, items: ['Chainsaw', 'Leaf Blower', 'Hedge Trimmer', 'Weedwhacker'] },
      { group: 'Tools and Equipment', subcat: 'Large Outdoor Equipment', initMt: 500, items: ['Generator', 'Snowblower', 'Lawnmower', 'Grill'] },
      { group: 'Tools and Equipment', subcat: 'Small Power Tools', initMt: 4000, items: ['Belt Sander', 'Drill', 'Sawzall'] },
      { group: 'Tools and Equipment', subcat: 'Large Power Tools', initMt: 2000, items: ['Miter Saw', 'ShopVac', 'Air Compressor'] },
      { group: 'Tools and Equipment', subcat: 'Garden Tools', initMt: 7000, items: ['Rake', 'Shovel', 'Pitchfork', 'Hoe', 'Wheelbarrow'] },
      { group: 'Tools and Equipment', subcat: 'Paint Supplies', initMt: 9000, items: ['Paint Rollers', 'Paint Brushes', 'Paint Cans', 'Spraypaint'] },
      { group: 'Tools and Equipment', subcat: 'Lumber', initMt: 9000, items: ['2x4', 'Plywood'] },
      { group: 'Furniture', subcat: 'Small Furniture', initMt: 1200, items: ['Armchair', 'Ottoman', 'Coffee Table', 'Dresser', 'Nightstand'] },
      { group: 'Furniture', subcat: 'Large Furniture', initMt: 500, items: ['Couch', 'Bed', 'Dining Set'] },
      { group: 'Furniture', subcat: 'Exercise Equipment', initMt: 400, items: ['Treadmill', 'Weight Machine', 'Elliptical', 'Exercise Bike'] },
      { group: 'Furniture', subcat: 'Game Tables', initMt: 1400, items: ['Pool Table', 'Air Hockey Table', 'Ping Pong Table', 'Foosball Table'] },
      { group: 'Transportation', subcat: 'Personal Transport', initMt: 600, items: ['Bike', 'Electric Scooter', 'OneWheel', 'Skateboard'] },
      { group: 'Vehicles', subcat: 'Car Parts', initMt: 4000, items: ['Car Battery', 'Motor Oil', 'Tire'] },
      { group: 'Vehicles', subcat: 'Economy Cars', initMt: 150, items: ['Sedan', 'Pickup Truck', 'SUV', 'Minivan'] },
      { group: 'Jewelry', subcat: 'Jewelry', initMt: 500, items: ['Ring', 'Necklace', 'Bracelet', 'Earrings'] },
      { group: 'Pets', subcat: 'Small Pets', initMt: 2000, items: ['Fish'] },
      { group: 'Pets', subcat: 'Large Pets', initMt: 500, items: ['Snake', 'Cat', 'Dog'] },
      { group: 'Pets', subcat: 'Pet Food', initMt: 9000, items: ['Bagged Pet Food', 'Canned Pet Food'] },
      { group: 'Military', subcat: 'Guns', initMt: 300, items: ['Handgun', 'Assault Rifle', 'Sniper Rifle'] },
      { group: 'Military', subcat: 'Ammo', initMt: 3000, items: ['Ammo'] },
      { group: 'Military', subcat: 'Military Vehicles', initMt: 50, items: ['Military Truck'] },
      { group: 'Military', subcat: 'Armored Vehicles', initMt: 50, items: ['Bradley'] }
    ];

    const SELLABLES_DATA = [
      { subcat: 'Halloween', group: 'Halloween', buy: 20, sell: 45, unitSize: 5, demand: 'Great', initMt: 8000 },
      { subcat: 'Christmas Tree', group: 'Christmas Tree', buy: 65, sell: 150, unitSize: 100, demand: 'Good', initMt: 3000 },
      { subcat: 'Valentines Day', group: 'Valentines Day', buy: 20, sell: 45, unitSize: 5, demand: 'Great', initMt: 8000 },
      { subcat: 'Toys', group: 'Toys', buy: 20, sell: 45, unitSize: 8, demand: 'Great', initMt: 8000 },
      { subcat: 'Clothing', group: 'Clothing', buy: 30, sell: 55, unitSize: 2, demand: 'Great', initMt: 8000 },
      { subcat: 'Shoes', group: 'Shoes', buy: 40, sell: 75, unitSize: 4, demand: 'Great', initMt: 8000 },
      { subcat: 'Hats', group: 'Hats', buy: 50, sell: 95, unitSize: 6, demand: 'Great', initMt: 7000 },
      { subcat: 'Candy', group: 'Candy', buy: 8, sell: 15, unitSize: 1, demand: 'Best', initMt: 10000 },
      { subcat: 'Snacks', group: 'Food', buy: 7, sell: 15, unitSize: 2, demand: 'Best', initMt: 10000 },
      { subcat: 'Canned Food', group: 'Food', buy: 10, sell: 20, unitSize: 2, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Boxed Food', group: 'Food', buy: 12, sell: 24, unitSize: 3, demand: 'Best', initMt: 10000 },
      { subcat: 'Cold Food', group: 'Food', buy: 15, sell: 30, unitSize: 2, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Baked Goods', group: 'Food', buy: 12, sell: 25, unitSize: 4, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Fruit', group: 'Food', buy: 10, sell: 22, unitSize: 3, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Vegetables', group: 'Food', buy: 10, sell: 22, unitSize: 3, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Condiments', group: 'Condiments', buy: 10, sell: 20, unitSize: 2, demand: 'Best', initMt: 10000 },
      { subcat: 'Beverages', group: 'Beverages', buy: 8, sell: 18, unitSize: 4, demand: 'Best', initMt: 10000 },
      { subcat: 'Small Electronics', group: 'Electronics', buy: 400, sell: 700, unitSize: 600, demand: 'Terrible', initMt: 600 },
      { subcat: 'Large Electronics', group: 'Electronics', buy: 700, sell: 1100, unitSize: 400, demand: 'Terrible', initMt: 400 },
      { subcat: 'PC Electronics', group: 'Electronics', buy: 450, sell: 800, unitSize: 10, demand: 'Terrible', initMt: 600 },
      { subcat: 'PC Peripherals', group: 'Electronics', buy: 85, sell: 160, unitSize: 6, demand: 'Good', initMt: 3000 },
      { subcat: 'Office Electronics', group: 'Electronics', buy: 45, sell: 85, unitSize: 8, demand: 'Good', initMt: 3000 },
      { subcat: 'Game Consoles', group: 'Electronics', buy: 290, sell: 500, unitSize: 15, demand: 'Terrible', initMt: 600 },
      { subcat: 'Videogames', group: 'Electronics', buy: 35, sell: 60, unitSize: 1, demand: 'Great', initMt: 8000 },
      { subcat: 'Small Appliances', group: 'Appliances', buy: 200, sell: 350, unitSize: 15, demand: 'Okay', initMt: 1400 },
      { subcat: 'Large Appliances', group: 'Appliances', buy: 1000, sell: 1500, unitSize: 100, demand: 'Terrible', initMt: 400 },
      { subcat: 'Kitchenware', group: 'Home Goods', buy: 40, sell: 80, unitSize: 12, demand: 'Amazing', initMt: 7000 },
      { subcat: 'Paper Goods', group: 'Home Goods', buy: 12, sell: 25, unitSize: 10, demand: 'Best', initMt: 10000 },
      { subcat: 'Luggage', group: 'Home Goods', buy: 70, sell: 150, unitSize: 20, demand: 'Good', initMt: 3000 },
      { subcat: 'Vacuum Cleaners', group: 'Home Goods', buy: 100, sell: 200, unitSize: 15, demand: 'Okay', initMt: 2500 },
      { subcat: 'Personal Care', group: 'Home Goods', buy: 18, sell: 38, unitSize: 2, demand: 'Best', initMt: 9000 },
      { subcat: 'School Supplies', group: 'School Supplies', buy: 15, sell: 30, unitSize: 2, demand: 'Amazing', initMt: 10000 },
      { subcat: 'Brass Instruments', group: 'Instruments', buy: 500, sell: 850, unitSize: 20, demand: 'Terrible', initMt: 500 },
      { subcat: 'String Instruments', group: 'Instruments', buy: 500, sell: 850, unitSize: 20, demand: 'Terrible', initMt: 500 },
      { subcat: 'Pianos', group: 'Instruments', buy: 650, sell: 1100, unitSize: 90, demand: 'Terrible', initMt: 400 },
      { subcat: 'Small Outdoor Equipment', group: 'Tools and Equipment', buy: 130, sell: 250, unitSize: 30, demand: 'Okay', initMt: 2000 },
      { subcat: 'Large Outdoor Equipment', group: 'Tools and Equipment', buy: 500, sell: 900, unitSize: 80, demand: 'Terrible', initMt: 500 },
      { subcat: 'Small Power Tools', group: 'Tools and Equipment', buy: 65, sell: 120, unitSize: 8, demand: 'Good', initMt: 4000 },
      { subcat: 'Large Power Tools', group: 'Tools and Equipment', buy: 115, sell: 250, unitSize: 80, demand: 'Good', initMt: 2000 },
      { subcat: 'Garden Tools', group: 'Tools and Equipment', buy: 40, sell: 80, unitSize: 30, demand: 'Amazing', initMt: 7000 },
      { subcat: 'Paint Supplies', group: 'Tools and Equipment', buy: 18, sell: 40, unitSize: 6, demand: 'Amazing', initMt: 9000 },
      { subcat: 'Lumber', group: 'Tools and Equipment', buy: 20, sell: 40, unitSize: 10, demand: 'Amazing', initMt: 9000 },
      { subcat: 'Small Furniture', group: 'Furniture', buy: 180, sell: 400, unitSize: 80, demand: 'Okay', initMt: 1200 },
      { subcat: 'Large Furniture', group: 'Furniture', buy: 450, sell: 1000, unitSize: 200, demand: 'Good', initMt: 500 },
      { subcat: 'Exercise Equipment', group: 'Furniture', buy: 560, sell: 1200, unitSize: 200, demand: 'Good', initMt: 400 },
      { subcat: 'Game Tables', group: 'Furniture', buy: 155, sell: 350, unitSize: 150, demand: 'Okay', initMt: 1400 },
      { subcat: 'Personal Transport', group: 'Transportation', buy: 425, sell: 800, unitSize: 50, demand: 'Terrible', initMt: 600 },
      { subcat: 'Car Parts', group: 'Vehicles', buy: 50, sell: 100, unitSize: 12, demand: 'Good', initMt: 4000 },
      { subcat: 'Economy Cars', group: 'Vehicles', buy: 13000, sell: 15000, unitSize: 1500, demand: 'Terrible', initMt: 150 },
      { subcat: 'Jewelry', group: 'Jewelry', buy: 850, sell: 1200, unitSize: 1, demand: 'Terrible', initMt: 500 },
      { subcat: 'Small Pets', group: 'Pets', buy: 65, sell: 140, unitSize: 40, demand: 'Okay', initMt: 2000 },
      { subcat: 'Large Pets', group: 'Pets', buy: 600, sell: 1200, unitSize: 150, demand: 'Terrible', initMt: 500 },
      { subcat: 'Pet Food', group: 'Pets', buy: 20, sell: 40, unitSize: 8, demand: 'Amazing', initMt: 9000 },
      { subcat: 'Guns', group: 'Military', buy: 850, sell: 1500, unitSize: 15, demand: 'Terrible', initMt: 300 },
      { subcat: 'Ammo', group: 'Military', buy: 70, sell: 150, unitSize: 5, demand: 'Good', initMt: 3000 },
      { subcat: 'Military Vehicles', group: 'Military', buy: 90000, sell: 100000, unitSize: 3000, demand: 'Great', initMt: 50 },
      { subcat: 'Armored Vehicles', group: 'Military', buy: 485000, sell: 500000, unitSize: 4000, demand: 'Great', initMt: 50 }
    ];

    const VEHICLES_DATA = [
      { name: '🛻 Pickup Truck', price: 5000, priceText: '$5,000', accel: 60, speed: 95, dock: 6, cargo: 300, capMin: 150, dockTime: '2 Minutes/Capacity' },
      { name: '🚐 Van', price: 7500, priceText: '$7,500', accel: 60, speed: 95, dock: 6, cargo: 600, capMin: 300, dockTime: '2 Minutes/Capacity' },
      { name: '🚐 Sprinter Van', price: 10000, priceText: '$10,000', accel: 55, speed: 95, dock: 6, cargo: 900, capMin: 450, dockTime: '2 Minutes/Capacity' },
      { name: '🚛 Small Box Truck', price: 17500, priceText: '$17,500', accel: 50, speed: 95, dock: 7, cargo: 1200, capMin: 600, dockTime: '2 Minutes/Capacity' },
      { name: '🚛 Large Box Truck', price: 30000, priceText: '$30,000', accel: 40, speed: 95, dock: 9, cargo: 2500, capMin: 1200, dockTime: '2.1 Minutes/Capacity' },
      { name: '🪫 Electric Box Truck', price: 50000, priceText: '$50,000', accel: 85, speed: 140, dock: 9, cargo: 2500, capMin: 1800, dockTime: '1.4 Minutes/Capacity' },
      { name: '🚚 Semi', price: 60000, priceText: '$60,000', accel: 30, speed: 95, dock: 14, cargo: 6000, capMin: 3000, dockTime: '2 Minutes/Capacity' },
      { name: '🪫 Electric Semi', price: 90000, priceText: '$90,000 (R$299)', accel: 85, speed: 140, dock: 15, cargo: 6000, capMin: 4500, dockTime: '1.3 Minutes/Capacity' },
      { name: '🎈 Cargo Airship', price: 850000, priceText: '$850,000', accel: 30, speed: 60, dock: 23, cargo: 12000, capMin: 9000, dockTime: '1.3 Minutes/Capacity' },
      { name: '🚁 Cargo Helicopter', price: 500000, priceText: '$500,000', accel: 50, speed: 130, dock: 18, cargo: 4000, capMin: 5000, dockTime: '48 Seconds/Capacity' },
      { name: '⛷️ Snowmobile', price: 10000, priceText: '$10,000', accel: 60, speed: 95, dock: 3, cargo: null, capMin: null, dockTime: 'N/A' },
      { name: '🏎️ Gokart', price: 10000, priceText: '$10,000', accel: 60, speed: 115, dock: 3, cargo: null, capMin: null, dockTime: 'N/A' },
      { name: '✈️ Bush Plane', price: 250000, priceText: '$250,000', accel: 60, speed: 200, dock: 8, cargo: null, capMin: null, dockTime: 'N/A' },
      { name: '🚘 Camaro', price: 50000, priceText: '$50,000', accel: 85, speed: 190, dock: 7, cargo: null, capMin: null, dockTime: 'N/A' },
      { name: '🏎️ Lambo', price: 450000, priceText: '$450,000', accel: 100, speed: 240, dock: 7, cargo: null, capMin: null, dockTime: 'N/A' },
      { name: '🪖 Military Truck', price: 40000, priceText: '$40,000 (R$499)', accel: 60, speed: 95, dock: 9, cargo: 3000, capMin: 1500, dockTime: '2 Minutes/Capacity', militaryPass: true },
      { name: '☢️ Bradley', price: 500000, priceText: '$500,000 (R$499)', accel: 70, speed: 75, dock: 8, cargo: null, capMin: null, dockTime: 'N/A', militaryPass: true }
    ];

    // Flatten into 172 items with unique IDs 0..171 and given rank metadata
    const ITEMS = [];
    const SUBCAT_META = [];
    RAW_SUBCAT_GROUPS.forEach((sg, sgIdx) => {
      const givenRank = getGivenRank(sg.subcat);
      const rankLabel = getRankBadgeLabel(sg.subcat);
      const isSingle = sg.items.length === 1;
      const startIdx = ITEMS.length;

      sg.items.forEach((itemName, i) => {
        ITEMS.push({
          id: ITEMS.length,
          group: sg.group,
          subcat: sg.subcat,
          name: itemName,
          initMt: sg.initMt,
          givenRank,
          rankLabel,
          isSingle
        });
      });

      SUBCAT_META.push({
        index: sgIdx,
        group: sg.group,
        subcat: sg.subcat,
        initMt: sg.initMt,
        givenRank,
        rankLabel,
        isSingle,
        itemCount: sg.items.length,
        startId: startIdx,
        endId: startIdx + sg.items.length - 1
      });
    });

    const SELLABLE_MAP = new Map(SELLABLES_DATA.map(s => [s.subcat, s]));

    function isMilitaryItem(item) {
      return Boolean(item && item.group === MILITARY_GROUP);
    }

    function isMilitarySubcat(sg) {
      return Boolean(sg && sg.group === MILITARY_GROUP);
    }

    function isMilitaryVehicle(v) {
      return Boolean(v && v.militaryPass);
    }

    function isItemAccessible(item) {
      return Boolean(state.militaryPass) || !isMilitaryItem(item);
    }

    function isSubcatAccessible(sg) {
      return Boolean(state.militaryPass) || !isMilitarySubcat(sg);
    }

    function isVehicleAccessible(v) {
      return Boolean(state.militaryPass) || !isMilitaryVehicle(v);
    }

    function hasAnyMilitarySales(salesArr) {
      if (!Array.isArray(salesArr)) return false;
      for (let i = 0; i < Math.min(salesArr.length, ITEMS.length); i++) {
        if (isMilitaryItem(ITEMS[i]) && (Number(salesArr[i]) || 0) > 0) return true;
      }
      return false;
    }

    function getAccessibleCounts() {
      const accItems = ITEMS.filter(isItemAccessible);
      const accSubcats = SUBCAT_META.filter(isSubcatAccessible);
      const accMulti = accSubcats.filter(sg => !sg.isSingle).length;
      const accStd = accSubcats.filter(sg => sg.givenRank >= 1).length;
      const accGroups = new Set(accItems.map(it => it.group)).size;
      const accVehicles = VEHICLES_DATA.filter(isVehicleAccessible).length;
      return {
        items: accItems.length,
        subcats: accSubcats.length,
        multiSubcats: accMulti,
        stdSubcats: accStd,
        groups: accGroups,
        vehicles: accVehicles,
        lmtCap: accItems.length + accMulti
      };
    }

    function getActiveLmtCap() {
      return getAccessibleCounts().lmtCap;
    }

    function getSubcatBonusStatus(sg, itemMetrics) {
      if (!sg) return { met: false, type: null, cls: '', badgeHtml: '' };
      let allEligible = true;
      for (let id = sg.startId; id <= sg.endId; id++) {
        const m = itemMetrics ? itemMetrics[id] : computeItemMetrics(ITEMS[id], state.sales[id]);
        if (!m.lmtEligible) {
          allEligible = false;
          break;
        }
      }
      if (!allEligible) return { met: false, type: null, cls: '', badgeHtml: '' };
      if (sg.isSingle) {
        return {
          met: true,
          type: 'bmt',
          cls: 'subcat-bmt-met',
          badgeHtml: `<span class="badge badge-bmt-met" style="margin-left:6px;" title="Extra Money Tree Met"><img class="mt-icon sm" width="14" height="14" src="${MT_ICON_SRC}" alt="" />EMT Met</span>`
        };
      }
      return {
        met: true,
        type: 'lmt',
        cls: 'subcat-lmt-met',
        badgeHtml: `<span class="badge badge-lmt-met" style="margin-left:6px;" title="Extra Big Money Tree (EBMT) Met"><img class="mt-icon sm" width="14" height="14" src="${LMT_ICON_SRC}" alt="" />+1 EBMT Met</span>`
      };
    }
