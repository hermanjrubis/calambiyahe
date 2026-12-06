// =============================================
// CALZADA PLANNER — REBUILT ROUTING ENGINE (INTER-CITY ONLY)
// =============================================

const isSheetLayout = () => window.innerWidth < 1024;
window.isSheetLayout = isSheetLayout;

function t(key, context) {
    let str = window.t ? window.t(key, context) : key;
    if (context && typeof context === 'object') {
        Object.entries(context).forEach(([k, v]) => {
            str = String(str).replace(new RegExp(`\\{${k}\\}`, 'g'), v);
        });
    }
    return str;
}

function formatStepInstruction(step, mode, extra) {
    if (!step) return '';
    mode = mode || step.mode || 'foot';
    const rawName = (step.name || '').trim();
    const hasName = Boolean(rawName);
    const maneuverType = step.maneuver?.type || '';
    const mod = step.maneuver?.modifier || '';

    // Steps from the Calzada walk graph (js/walk-router.js): footbridge and road crossing
    if (step.walk === 'footbridge') {
        return hasName ? t('planner.step.footbridge_name', { name: rawName }) : t('planner.step.footbridge');
    }
    if (step.walk === 'cross') {
        const where = step.crossing === 's' ? 'signal' : (step.crossing === 'z' ? 'lane' : '');
        const key = `planner.step.cross${where ? '_' + where : ''}${hasName ? '_name' : ''}`;
        return t(key, { name: rawName });
    }

    let isLastStep = undefined;
    let nextMode = undefined;
    let stopName = '';
    let getOffStop = '';
    let prevName = '';
    let prevText = '';
    let steps = null;
    let stepIndex = -1;
    let skipPrevCheck = false;

    if (typeof extra === 'boolean') {
        isLastStep = extra;
        nextMode = arguments[3] || undefined;
        stopName = (arguments[4] || '').trim();
    } else if (extra && typeof extra === 'object') {
        if (extra.isLastStep !== undefined) isLastStep = Boolean(extra.isLastStep);
        if (extra.nextMode !== undefined) nextMode = extra.nextMode;
        if (extra.stopName !== undefined) stopName = (extra.stopName || '').trim();
        if (extra.getOffStop !== undefined) getOffStop = (extra.getOffStop || '').trim();
        if (extra.prevName !== undefined) prevName = (extra.prevName || '').trim();
        if (extra.prevText !== undefined) prevText = (extra.prevText || '').trim();
        if (extra.steps && Array.isArray(extra.steps)) steps = extra.steps;
        if (extra.index !== undefined) stepIndex = extra.index;
        if (extra._skipPrevCheck !== undefined) skipPrevCheck = Boolean(extra._skipPrevCheck);
    }

    if (step.isLastStep !== undefined && isLastStep === undefined) isLastStep = Boolean(step.isLastStep);
    if (step.nextMode !== undefined && nextMode === undefined) nextMode = step.nextMode;
    if (step.stopName !== undefined && !stopName) stopName = (step.stopName || '').trim();
    if (step.getOffStop !== undefined && !getOffStop) getOffStop = (step.getOffStop || '').trim();
    if (step.prevName !== undefined && !prevName) prevName = (step.prevName || '').trim();
    if (step.prevText !== undefined && !prevText) prevText = (step.prevText || '').trim();

    if (!steps && window.activeRouteSteps && window.activeRouteSteps.length > 0) {
        steps = window.activeRouteSteps;
    }

    if (steps && steps.length > 0) {
        if (stepIndex === -1) {
            stepIndex = steps.indexOf(step);
        }
        if (stepIndex !== -1) {
            if (isLastStep === undefined) {
                isLastStep = (stepIndex === steps.length - 1);
            }
            if (nextMode === undefined && stepIndex + 1 < steps.length) {
                nextMode = steps[stepIndex + 1].mode;
            }
            if (!prevName && stepIndex > 0) {
                prevName = (steps[stepIndex - 1].name || '').trim();
            }
            if (!prevText && stepIndex > 0 && !skipPrevCheck) {
                const prevStep = steps[stepIndex - 1];
                prevText = formatStepInstruction(prevStep, prevStep.mode, {
                    steps,
                    index: stepIndex - 1,
                    isLastStep: (stepIndex - 1 === steps.length - 1),
                    _skipPrevCheck: true
                });
            }
        }
    }

    if (isLastStep === undefined) isLastStep = true;
    if (!stopName && rawName) stopName = rawName;

    // Alighting point calculation for jeepney legs
    if ((mode === 'driving' || mode === 'jeepney') && !getOffStop) {
        if (steps && steps.length > 0) {
            const startIdx = stepIndex !== -1 ? stepIndex : 0;
            let legEndIdx = startIdx;
            while (legEndIdx + 1 < steps.length && (steps[legEndIdx + 1].mode === 'driving' || steps[legEndIdx + 1].mode === 'jeepney')) {
                legEndIdx++;
            }
            for (let i = legEndIdx; i >= startIdx; i--) {
                const cand = (steps[i].stopName || steps[i].name || '').trim();
                if (cand && (!rawName || cand.toLowerCase() !== rawName.toLowerCase())) {
                    getOffStop = cand;
                    break;
                }
            }
        }
    }

    // Never use the street the user is boarding on as getOffStop
    if (getOffStop && rawName && getOffStop.trim().toLowerCase() === rawName.trim().toLowerCase()) {
        getOffStop = '';
    }

    if (maneuverType === 'depart') {
        if (mode === 'foot') {
            return hasName
                ? t('planner.step.depart_foot_name', { name: rawName, stop: rawName })
                : t('planner.step.depart_foot');
        } else {
            return getOffStop
                ? t('planner.step.ride_jeepney_towards', { getOffStop, name: getOffStop })
                : t('planner.step.ride_jeepney_stay');
        }
    }

    if (maneuverType === 'arrive') {
        // If the step belongs to a jeepney leg: always alight, never "You have arrived"
        if (mode === 'driving' || mode === 'jeepney') {
            return stopName
                ? t('planner.step.alight_jeepney_stop', { stop: stopName, name: stopName })
                : t('planner.step.alight_jeepney');
        }

        // If the step belongs to a walking leg:
        if (isLastStep) {
            return t('planner.step.arrive');
        }

        // Walking leg ending before a transit leg:
        return stopName
            ? t('planner.step.board_jeepney_stop', { stop: stopName, name: stopName })
            : t('planner.step.board_jeepney');
    }

    if (maneuverType === 'end of road') {
        const includeName = hasName && (!prevName || rawName.toLowerCase() !== prevName.toLowerCase());
        let res = '';
        if (mod.includes('right')) {
            res = includeName
                ? t('planner.step.end_of_road_right_name', { name: rawName, stop: rawName })
                : t('planner.step.end_of_road_right');
        } else if (mod.includes('left')) {
            res = includeName
                ? t('planner.step.end_of_road_left_name', { name: rawName, stop: rawName })
                : t('planner.step.end_of_road_left');
        } else {
            res = includeName
                ? t('planner.step.end_of_road_name', { name: rawName, stop: rawName })
                : t('planner.step.end_of_road');
        }

        // Deduplication against consecutive identical text
        if (prevText && res.trim().toLowerCase() === prevText.trim().toLowerCase()) {
            if (mod.includes('right')) {
                res = t('planner.step.end_of_road_right');
            } else if (mod.includes('left')) {
                res = t('planner.step.end_of_road_left');
            } else {
                res = t('planner.step.end_of_road');
            }
        }
        return res;
    }

    let result = '';
    let unnamedFallback = '';

    if (mod.includes('uturn')) {
        unnamedFallback = t('planner.step.uturn');
        result = hasName
            ? t('planner.step.uturn_name', { name: rawName, stop: rawName })
            : unnamedFallback;
    } else if (mod.includes('slight')) {
        if (mod.includes('right')) {
            unnamedFallback = t('planner.step.slight_right');
            result = hasName
                ? t('planner.step.slight_right_name', { name: rawName, stop: rawName })
                : unnamedFallback;
        } else if (mod.includes('left')) {
            unnamedFallback = t('planner.step.slight_left');
            result = hasName
                ? t('planner.step.slight_left_name', { name: rawName, stop: rawName })
                : unnamedFallback;
        }
    }

    if (!result && (maneuverType === 'turn' || mod.includes('right') || mod.includes('left'))) {
        if (mod.includes('right')) {
            unnamedFallback = t('planner.step.turn_right');
            result = hasName
                ? t('planner.step.turn_right_name', { name: rawName, stop: rawName })
                : unnamedFallback;
        } else if (mod.includes('left')) {
            unnamedFallback = t('planner.step.turn_left');
            result = hasName
                ? t('planner.step.turn_left_name', { name: rawName, stop: rawName })
                : unnamedFallback;
        }
    }

    if (!result) {
        unnamedFallback = t('planner.step.continue');
        result = hasName
            ? t('planner.step.continue_name', { name: rawName, stop: rawName })
            : unnamedFallback;
    }

    // General deduplication: never show two consecutive steps with identical text.
    // If that would happen, drop the "onto {name}" part of the second one.
    if (prevText && result.trim().toLowerCase() === prevText.trim().toLowerCase()) {
        if (unnamedFallback && unnamedFallback.trim().toLowerCase() !== prevText.trim().toLowerCase()) {
            result = unnamedFallback;
        } else {
            result = result.replace(/\s+(onto|towards|on)\s+.*$/i, '')
                           .replace(/\s+(sa|papunta\s+sa)\s+.*$/i, '')
                           .trim();
        }
    }

    return result;
}
window.formatStepInstruction = formatStepInstruction;

function resolvePlaceImageUrl(path) {
    if (!path || typeof path !== 'string') return '../assets/hero-places-bg.png';
    const trimmed = path.trim();
    if (!trimmed) return '../assets/hero-places-bg.png';
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
        return trimmed;
    }
    if (trimmed.startsWith('../assets/')) {
        return trimmed;
    }
    if (trimmed.startsWith('/assets/')) {
        return '..' + trimmed;
    }
    if (trimmed.startsWith('assets/')) {
        return '../' + trimmed;
    }
    if (trimmed.startsWith('/public/assets/')) {
        return '..' + trimmed.slice('/public'.length);
    }
    if (trimmed.startsWith('public/assets/')) {
        return '../' + trimmed.slice('public'.length);
    }
    if (trimmed.startsWith('./assets/')) {
        return '.' + trimmed;
    }
    return trimmed;
}
window.resolvePlaceImageUrl = resolvePlaceImageUrl;

document.addEventListener('DOMContentLoaded', () => {
    setTimeout(() => {

        // ── VIEWPORT FIX: --vh accounts for mobile browser chrome ────────────────
        const setVh = () => {
            document.documentElement.style.setProperty('--vh', `${window.innerHeight * 0.01}px`);
        };
        setVh();
        window.addEventListener('resize', setVh);
        // On iOS, also listen for orientationchange which fires before resize
        window.addEventListener('orientationchange', () => setTimeout(setVh, 100));


        // =============================================
        // MAP ENGINE (MapLibre GL JS + OpenFreeMap Liberty)
        // =============================================
        // NOTE ON BASEMAP VS. DATABASE LABELING:
        // OpenFreeMap Liberty provides vector basemap tiles with general road, highway,
        // neighborhood, and major OpenStreetMap landmark labeling. It does NOT automatically
        // render Calzada's own establishment database as basemap labels. Calzada's establishments
        // continue to be surfaced via the application's own custom marker pins and interactive
        // popups sourced from the database/API.

        // Coordinate Converters: MapLibre uses [lng, lat], standard LatLng uses [lat, lng]
        const toLngLat = (pt) => {
            if (!pt) return null;
            if (Array.isArray(pt)) {
                return [Number(pt[1]), Number(pt[0])];
            }
            if (typeof pt === 'object') {
                const lat = pt.lat !== undefined ? pt.lat : pt[1];
                const lng = pt.lng !== undefined ? pt.lng : (pt.lon !== undefined ? pt.lon : pt[0]);
                return [Number(lng), Number(lat)];
            }
            return null;
        };

        const toLatLng = (pt) => {
            if (!pt) return null;
            if (Array.isArray(pt)) {
                return [Number(pt[0]), Number(pt[1])];
            }
            if (typeof pt === 'object') {
                const lat = pt.lat !== undefined ? pt.lat : pt[0];
                const lng = pt.lng !== undefined ? pt.lng : (pt.lon !== undefined ? pt.lon : pt[1]);
                return [Number(lat), Number(lng)];
            }
            return null;
        };

        try { localStorage.removeItem('calzada_mapstyle'); } catch (_) {}

        const map = new maplibregl.Map({
            container: 'map',
            style: 'https://tiles.openfreemap.org/styles/liberty',
            center: [121.1618, 14.1981], // middle of Brgy. Uno, Real and Halang [lng, lat]; framed exactly on load
            zoom: 13,
            minZoom: 10, // outside the 3 barangays the map can be browsed too (scope.js sets the limits)
            dragRotate: true,
            touchPitch: false,
            pitchWithRotate: false,
            maxPitch: 65,
            preserveDrawingBuffer: true,
            canvasContextAttributes: {
                preserveDrawingBuffer: true
            },
            // Attribution is added below as a compact control at the bottom-left
            attributionControl: false,
            locale: {
                'NavigationControl.ResetBearing': (window.t ? window.t('planner.reset_north') : 'Reset map to north')
            }
        });
        window._calzadaMap = map;
        window.calzadaMap = map;
        window.map = map;
        if (window.CalzadaScope && typeof window.CalzadaScope.addFog === 'function') {
            window.CalzadaScope.addFog(map);
        }
        map.touchZoomRotate.enableRotation();
        map.keyboard.enable();

        // Gracefully supply 1x1 transparent placeholder for icons missing from OpenFreeMap sprite
        map.on('styleimagemissing', (e) => {
            if (map.hasImage(e.id)) return;
            map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) });
        });

        // Zoom buttons (desktop only). The compass lives in the map buttons card with the locate button.
        const navControl = new maplibregl.NavigationControl({
            showZoom: true,
            showCompass: false,
            visualizePitch: false
        });
        map.addControl(navControl, 'bottom-right');

        // Attribution: a small round "i" at the bottom-left; tapping it opens the credits. The map style
        // credits OpenStreetMap; walking routes come from the FOSSGIS routing server, whose usage policy
        // also asks for a link that lets people report and fix map errors. The OSMF attribution guidelines
        // let the credits collapse after five seconds or on map interaction, so they show briefly when the
        // map opens, then fold into the "i" and only come back when the user taps it.
        const BASE_CUSTOM_ATTRIBUTION = 'Coverage: Calzada · <a href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noopener">Report a map error</a>';
        const attributionControl = new maplibregl.AttributionControl({
            compact: true,
            customAttribution: BASE_CUSTOM_ATTRIBUTION
        });
        map.addControl(attributionControl, 'bottom-left');
        const attribEl = () => document.querySelector('.maplibregl-ctrl-bottom-left .maplibregl-ctrl-attrib');
        let attribTimer = null;
        const collapseAttribution = () => {
            clearTimeout(attribTimer);
            const el = attribEl();
            if (el && el.classList.contains('maplibregl-compact-show')) {
                el.classList.remove('maplibregl-compact-show');
                el.removeAttribute('open');
            }
        };
        map.once('load', () => {
            const el = attribEl();
            if (!el) return;
            el.classList.add('maplibregl-compact-show');
            el.setAttribute('open', '');
            attribTimer = setTimeout(collapseAttribution, 5000);
            // Once the user works the "i" themselves, the timer no longer closes it for them
            const btn = el.querySelector('.maplibregl-ctrl-attrib-button');
            if (btn) btn.addEventListener('click', () => clearTimeout(attribTimer));
        });
        // Any real map interaction (pan, zoom, rotate, tap) folds the credits away, including after the user opened them
        map.on('movestart', (e) => { if (e && e.originalEvent) collapseAttribution(); });
        map.on('click', collapseAttribution);

        window.addEventListener('resize', () => map.resize());
        setTimeout(() => map.resize(), 0);
        setTimeout(() => map.resize(), 200);
        map.on('load', () => {
            map.resize();
            if (window.CalzadaScope && typeof window.CalzadaScope.addFog === 'function') {
                window.CalzadaScope.addFog(map);
            }
        });

        // GeoJSON Route line layers setup
        const getRouteInsertionBeforeId = () => {
            if (!map || !map.isStyleLoaded()) return undefined;
            const layers = map.getStyle().layers;
            if (!layers) return undefined;
            let maxGroundIdx = -1;
            for (let i = 0; i < layers.length; i++) {
                const l = layers[i];
                if (l.id === 'building-3d' || l.id === 'building' || l.type === 'fill-extrusion' ||
                    l.id.startsWith('bridge_') || l.id.startsWith('boundary_')) {
                    maxGroundIdx = Math.max(maxGroundIdx, i);
                }
            }
            for (let i = maxGroundIdx + 1; i < layers.length; i++) {
                if (layers[i].type === 'symbol') {
                    return layers[i].id;
                }
            }
            return undefined;
        };

        // ── Traffic layer helpers (TomTom raster flow tiles) ──
        const isTrafficLayerActive = () => {
            try {
                return localStorage.getItem('calzada_traffic_layer') === '1';
            } catch (_) {
                return false;
            }
        };

        const setTrafficLayerActive = (active) => {
            try {
                localStorage.setItem('calzada_traffic_layer', active ? '1' : '0');
            } catch (_) {}
        };

        const setTomTomAttribution = (show) => {
            if (attributionControl) {
                attributionControl.options.customAttribution = BASE_CUSTOM_ATTRIBUTION + (show ? ' · © TomTom' : '');
                if (typeof attributionControl._updateAttributions === 'function') {
                    attributionControl._updateAttributions();
                }
            }
            const el = document.querySelector('.maplibregl-ctrl-attrib-inner');
            if (el) {
                let span = document.getElementById('czTomTomAttrib');
                if (show) {
                    if (!span && !el.textContent.includes('© TomTom')) {
                        span = document.createElement('span');
                        span.id = 'czTomTomAttrib';
                        span.textContent = ' · © TomTom';
                        el.appendChild(span);
                    }
                } else {
                    if (span) span.remove();
                }
            }
        };

        let trafficTileRefreshTimer = null;
        const startTrafficTileRefresh = () => {
            stopTrafficTileRefresh();
            trafficTileRefreshTimer = setInterval(() => {
                if (!map || !isTrafficLayerActive()) return;
                const s = map.getSource('calzada-traffic');
                if (!s) return;
                // Same URL for everyone in the same minute, so the CDN shares the tile (one TomTom call)
                const freshUrl = `/api/traffic/tile/{z}/{x}/{y}.png?t=${Math.floor(Date.now() / 60000)}`;
                if (typeof s.setTiles === 'function') {
                    s.setTiles([freshUrl]);
                } else if (s.tiles) {
                    s.tiles = [freshUrl];
                    if (map.style && map.style.sourceCaches && map.style.sourceCaches['calzada-traffic']) {
                        map.style.sourceCaches['calzada-traffic'].clearTiles();
                        map.style.sourceCaches['calzada-traffic'].update(map.transform);
                    }
                }
            }, 60 * 1000);
        };

        const stopTrafficTileRefresh = () => {
            if (trafficTileRefreshTimer) {
                clearInterval(trafficTileRefreshTimer);
                trafficTileRefreshTimer = null;
            }
        };

        const computeTrafficBounds = () => {
            // Coverage bbox padded by 2 km (matching server PADDED_BBOX at ~14.2° N)
            const coveragePaddedBbox = [
                121.140022 - 0.018525,
                14.186224 - 0.018087,
                121.183498 + 0.018525,
                14.209970 + 0.018087
            ];
            const T = window.CalzadaTransit;
            if (!T || typeof T.routesBbox !== 'function') {
                console.warn('[traffic] CalzadaTransit.routesBbox missing or not ready, falling back to padded coverage bbox');
                return coveragePaddedBbox;
            }
            try {
                const b = T.routesBbox(1.5);
                if (b && Array.isArray(b) && b.length === 4) return b;
            } catch (err) {
                console.warn('[traffic] Failed to compute routesBbox, falling back to padded coverage bbox:', err);
            }
            return coveragePaddedBbox;
        };

        const ROUTE_LAYER_IDS = [
            'completed-route-layer',
            'next-transit-route-casing',
            'next-transit-route-layer',
            'transit-route-casing',
            'transit-route-layer',
            'walk-route-casing',
            'walk-route-layer',
            'route-connector-casing',
            'route-connector-layer',
            'transit-route-halo',
            'next-transit-route-halo',
            'tl-cur-a', 'tl-cur-b', 'tl-cur-closed',
            'tl-next-a', 'tl-next-b', 'tl-next-closed',
            'transit-route-chev',
            'next-transit-route-chev'
        ];

        // The style's layer list exists once the style has loaded, even while a GeoJSON source is still
        // updating (isStyleLoaded() is false then, which used to drop the heatmap on top of the route).
        const styleLayersReady = () => {
            try { return !!(map && map.getStyle() && Array.isArray(map.getStyle().layers)); } catch (_) { return false; }
        };

        const getTrafficInsertionBeforeId = () => {
            if (!styleLayersReady()) return undefined;
            const layers = map.getStyle().layers;
            if (!layers) return undefined;
            // Insert before the lowest existing route/walk layer
            for (let i = 0; i < layers.length; i++) {
                if (ROUTE_LAYER_IDS.includes(layers[i].id)) {
                    return layers[i].id;
                }
            }
            // If none exist yet, use getRouteInsertionBeforeId()
            return getRouteInsertionBeforeId();
        };

        const ensureTrafficBelowRouteLayers = () => {
            if (!styleLayersReady() || !map.getLayer('calzada-traffic-layer')) return;
            const layers = map.getStyle().layers;
            if (!layers) return;
            let trafficIdx = -1;
            let lowestRouteIdx = Infinity;
            let lowestRouteId = null;
            for (let i = 0; i < layers.length; i++) {
                if (layers[i].id === 'calzada-traffic-layer') {
                    trafficIdx = i;
                } else if (ROUTE_LAYER_IDS.includes(layers[i].id)) {
                    if (i < lowestRouteIdx) {
                        lowestRouteIdx = i;
                        lowestRouteId = layers[i].id;
                    }
                }
            }
            if (trafficIdx !== -1 && lowestRouteIdx !== Infinity && trafficIdx > lowestRouteIdx) {
                map.moveLayer('calzada-traffic-layer', lowestRouteId);
            }
        };

        let isInitializingTraffic = false;
        const initTrafficMapLayer = async () => {
            if (!styleLayersReady() || map.getSource('calzada-traffic') || isInitializingTraffic) return;
            isInitializingTraffic = true;
            try {
                const T = window.CalzadaTransit;
                if (T && typeof T.load === 'function' && !T.isReady()) {
                    try {
                        await T.load();
                    } catch (_) { /* fallback handled in computeTrafficBounds */ }
                }
                if (!styleLayersReady() || map.getSource('calzada-traffic')) return;
                const bounds = computeTrafficBounds();
                map.addSource('calzada-traffic', {
                    type: 'raster',
                    tiles: ['/api/traffic/tile/{z}/{x}/{y}.png'],
                    tileSize: 256,
                    bounds,
                    minzoom: 12,
                    maxzoom: 18,
                    attribution: '© TomTom'
                });

                const beforeId = getTrafficInsertionBeforeId();
                map.addLayer({
                    id: 'calzada-traffic-layer',
                    type: 'raster',
                    source: 'calzada-traffic',
                    layout: {
                        visibility: isTrafficLayerActive() ? 'visible' : 'none'
                    },
                    paint: {
                        'raster-opacity': 0.85
                    }
                }, beforeId);

                ensureTrafficBelowRouteLayers();

                if (isTrafficLayerActive()) {
                    setTomTomAttribution(true);
                    startTrafficTileRefresh();
                }
            } finally {
                isInitializingTraffic = false;
            }
        };

        let routeLayersInitialized = false;
        // Walk line: dots 6 px across every 14.4 px (dash lengths are in line widths), on white dots
        // 9 px across at the same spacing, so each dot has a white edge on any map background.
        const WALK_DOTS_PAINT = { 'line-color': '#475569', 'line-width': 6, 'line-dasharray': [0, 2.4], 'line-opacity': 1 };
        const WALK_DOTS_CASING_PAINT = { 'line-color': '#FFFFFF', 'line-width': 9, 'line-dasharray': [0, 1.6], 'line-opacity': 0.95 };
        const initRouteLayers = () => {
            if (routeLayersInitialized || !map || !map.isStyleLoaded()) return;

            initTrafficMapLayer();

            const beforeId = getRouteInsertionBeforeId();

            if (!map.getSource('completed-route')) {
                map.addSource('completed-route', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] }
                });
                map.addLayer({
                    id: 'completed-route-layer',
                    type: 'line',
                    source: 'completed-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: {
                        'line-color': '#9ca3af',
                        'line-width': 6,
                        'line-opacity': 0.85
                    }
                }, beforeId);
            }

            // The next jeep of a trip with a transfer: solid, lighter blue (walks are the dotted lines)
            if (!map.getSource('next-transit-route')) {
                map.addSource('next-transit-route', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] }
                });
                // White edge under the line so it reads on top of roads and buildings
                map.addLayer({
                    id: 'next-transit-route-casing',
                    type: 'line',
                    source: 'next-transit-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: {
                        'line-color': '#FFFFFF',
                        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 5, 14, 7, 17, 10, 19, 14],
                        'line-opacity': 0.95
                    }
                }, beforeId);
                map.addLayer({
                    id: 'next-transit-route-layer',
                    type: 'line',
                    source: 'next-transit-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: {
                        'line-color': '#8DB8E8',
                        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 4.5, 17, 7, 19, 10],
                        'line-opacity': 1
                    }
                }, beforeId);
            }

            if (!map.getSource('transit-route')) {
                map.addSource('transit-route', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] }
                });
                // White edge under the jeepney line; both get thicker as the map zooms in
                map.addLayer({
                    id: 'transit-route-casing',
                    type: 'line',
                    source: 'transit-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: {
                        'line-color': '#FFFFFF',
                        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 6, 14, 8.5, 17, 12, 19, 16],
                        'line-opacity': 0.95
                    }
                }, beforeId);
                map.addLayer({
                    id: 'transit-route-layer',
                    type: 'line',
                    source: 'transit-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: {
                        'line-color': '#378ADD',
                        'line-width': ['interpolate', ['linear'], ['zoom'], 11, 4, 14, 6, 17, 9, 19, 12],
                        'line-opacity': 1
                    }
                }, beforeId);
            }

            // Traffic colours on the jeep lines (halo, coloured overlay, closed dashes, direction chevrons)
            try { initTrafficLineLayers(beforeId); } catch (e) { console.warn('[traffic-line] layers not added:', e); }

            if (!map.getSource('walk-route')) {
                map.addSource('walk-route', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] }
                });
                // Walking is always drawn the same way, in walking and jeepney trips alike: round dots with a
                // white edge (the itinerary's walk legs are dotted too). Jeepney rides are the solid lines.
                map.addLayer({
                    id: 'walk-route-casing',
                    type: 'line',
                    source: 'walk-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: WALK_DOTS_CASING_PAINT
                }, beforeId);
                map.addLayer({
                    id: 'walk-route-layer',
                    type: 'line',
                    source: 'walk-route',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: WALK_DOTS_PAINT
                }, beforeId);
            }

            if (!map.getSource('route-connector')) {
                map.addSource('route-connector', {
                    type: 'geojson',
                    data: { type: 'FeatureCollection', features: [] }
                });
                // The few metres between a place and the road are part of the walk: same dots
                map.addLayer({
                    id: 'route-connector-casing',
                    type: 'line',
                    source: 'route-connector',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: WALK_DOTS_CASING_PAINT
                }, beforeId);
                map.addLayer({
                    id: 'route-connector-layer',
                    type: 'line',
                    source: 'route-connector',
                    layout: { 'line-join': 'round', 'line-cap': 'round', 'visibility': 'visible' },
                    paint: WALK_DOTS_PAINT
                }, beforeId);
            }

            routeLayersInitialized = true;
            ensureTrafficBelowRouteLayers();

            // Replay route lines that were drawn before the style finished loading
            Object.keys(pendingRouteData).forEach(id => {
                const data = pendingRouteData[id];
                delete pendingRouteData[id];
                if (id === 'route-connector') updateRouteConnectors(data);
                else updateRouteSource(id, data);
            });
        };

        // A route can arrive before the map style has loaded (e.g. a route opened from URL parameters),
        // when the route sources do not exist yet. Its line data is kept here until initRouteLayers creates them.
        const pendingRouteData = {};

        map.on('load', initRouteLayers);
        map.on('style.load', () => {
            routeLayersInitialized = false;
            initRouteLayers();
            ensureTrafficBelowRouteLayers();
        });

        const updateRouteSource = (sourceId, coordsLngLat) => {
            initRouteLayers();
            if (TRAFFIC_OVERLAYS[sourceId]) {
                // Only a plain [lng,lat] line can carry traffic colours
                trafficOverlayData[sourceId] = (Array.isArray(coordsLngLat) && coordsLngLat.length >= 2 && Array.isArray(coordsLngLat[0]) && typeof coordsLngLat[0][0] === 'number')
                    ? coordsLngLat : null;
            }
            if (sourceId === 'walk-route' && (!coordsLngLat || coordsLngLat.length === 0)) clearCrossingMarkers();
            const src = map.getSource(sourceId);
            if (!src) {
                pendingRouteData[sourceId] = coordsLngLat;
                return;
            }
            if (!coordsLngLat || coordsLngLat.length === 0) {
                src.setData({ type: 'FeatureCollection', features: [] });
            } else if (coordsLngLat.type === 'FeatureCollection' || coordsLngLat.type === 'Feature') {
                src.setData(coordsLngLat);
            } else if (Array.isArray(coordsLngLat) && Array.isArray(coordsLngLat[0]) && Array.isArray(coordsLngLat[0][0])) {
                src.setData({
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'MultiLineString',
                        coordinates: coordsLngLat
                    }
                });
            } else if (coordsLngLat.length < 2) {
                src.setData({ type: 'FeatureCollection', features: [] });
            } else {
                src.setData({
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'LineString',
                        coordinates: coordsLngLat
                    }
                });
            }
            if (TRAFFIC_OVERLAYS[sourceId]) syncTrafficOverlay(sourceId);
        };

        const updateRouteConnectors = (features) => {
            initRouteLayers();
            const src = map.getSource('route-connector');
            if (!src) {
                pendingRouteData['route-connector'] = features;
                return;
            }
            src.setData({
                type: 'FeatureCollection',
                features: features || []
            });
            window._calzadaRouteConnectors = features || [];
        };

        // ── Traffic-coloured jeep line (js/traffic-colors.js, GET /api/traffic/leg-colors) ──
        // Each jeep line (transit-route = the jeep now, next-transit-route = the next jeep of a
        // transfer) gets an overlay with the same geometry, coloured per stretch with line-gradient.
        // No data, a failed call or a line that is not one of the planned jeep legs: the overlay is
        // hidden and the plain jeep line shows. Walk lines are never coloured.
        const TRAFFIC_OVERLAYS = {
            'transit-route': {
                id: 'tl-cur', normal: '#378ADD', jam: true,
                width: ['interpolate', ['linear'], ['zoom'], 11, 4, 14, 6, 17, 9, 19, 12]
            },
            'next-transit-route': {
                id: 'tl-next', normal: '#8DB8E8', jam: false,
                width: ['interpolate', ['linear'], ['zoom'], 11, 3, 14, 4.5, 17, 7, 19, 10]
            }
        };
        const TL_JAM_MIN_ZOOM = 14;

        const tlText = (key, en, params) => {
            let s = (typeof t === 'function') ? t(key, params) : null;
            if (!s || s === key) {
                s = en;
                Object.entries(params || {}).forEach(([k, v]) => { s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), v); });
            }
            return s;
        };
        // Distance in metres between two [lng, lat]
        const tlDistM = (a, b) => {
            const R = 6371000, toR = Math.PI / 180;
            const dLat = (b[1] - a[1]) * toR, dLng = (b[0] - a[0]) * toR;
            const s = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * toR) * Math.cos(b[1] * toR) * Math.sin(dLng / 2) ** 2;
            return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
        };
        const tlLineLength = (coords) => {
            let m = 0;
            for (let i = 1; i < coords.length; i++) m += tlDistM(coords[i - 1], coords[i]);
            return m;
        };
        // Part of a [lng,lat] line between travel metres sA..sB, the line starting at travel metre w0
        const tlSliceLine = (coords, w0, sA, sB) => {
            const out = [];
            let acc = w0;
            for (let i = 1; i < coords.length; i++) {
                const a = coords[i - 1], b = coords[i];
                const d = tlDistM(a, b);
                const lo = Math.max(sA, acc), hi = Math.min(sB, acc + d);
                if (hi > lo && d > 0) {
                    const p = (s) => [a[0] + ((s - acc) / d) * (b[0] - a[0]), a[1] + ((s - acc) / d) * (b[1] - a[1])];
                    if (!out.length) out.push(p(lo));
                    out.push(p(hi));
                }
                acc += d;
            }
            return out.length >= 2 ? out : null;
        };

        // Planned jeep legs of the shown option: { routeId, boardPos, alightPos, dir, L, fromM, toM, endLngLat, travel, updated }
        let trafficLegCtxs = [];
        let trafficLegsToken = 0;
        const trafficOverlayData = {};     // sourceId -> last drawn [lng,lat] line (or null)
        const trafficOverlayActive = {};   // overlay id -> 'a' | 'b'
        let trafficJamMarker = null;
        let trafficJamZoomBound = false;
        const legColorsCache = new Map();  // key -> { data, expiresAt }

        const TL_GRADIENT_FLAT = (c) => ['interpolate', ['linear'], ['line-progress'], 0, c, 1, c];

        const ensureChevronImage = () => {
            if (!map || map.hasImage('cz-chevron')) return;
            const size = 32;
            const cv = document.createElement('canvas');
            cv.width = size; cv.height = size;
            const cx = cv.getContext('2d');
            cx.strokeStyle = '#FFFFFF';
            cx.lineWidth = 4;
            cx.lineCap = 'round';
            cx.lineJoin = 'round';
            cx.beginPath();
            cx.moveTo(12, 9); cx.lineTo(20, 16); cx.lineTo(12, 23);
            cx.stroke();
            // A plain white image (an SDF image would need a distance field, not this alpha shape)
            map.addImage('cz-chevron', cx.getImageData(0, 0, size, size), { pixelRatio: 2 });
        };

        // Halo under each jeep line, the traffic overlays above it, chevrons on top (called by initRouteLayers)
        const initTrafficLineLayers = (beforeId) => {
            ensureChevronImage();
            Object.entries(TRAFFIC_OVERLAYS).forEach(([srcId, ov]) => {
                const casingId = srcId === 'transit-route' ? 'transit-route-casing' : 'next-transit-route-casing';
                if (!map.getLayer(`${srcId}-halo`) && map.getLayer(casingId)) {
                    map.addLayer({
                        id: `${srcId}-halo`,
                        type: 'line',
                        source: srcId,
                        layout: { 'line-join': 'round', 'line-cap': 'round' },
                        paint: {
                            'line-color': 'rgba(15, 23, 42, 0.22)',
                            'line-width': srcId === 'transit-route'
                                ? ['interpolate', ['linear'], ['zoom'], 11, 8.5, 14, 11, 17, 14.5, 19, 18.5]
                                : ['interpolate', ['linear'], ['zoom'], 11, 7.5, 14, 9.5, 17, 12.5, 19, 16.5]
                        }
                    }, casingId);
                }
                if (!map.getSource(ov.id)) {
                    map.addSource(ov.id, { type: 'geojson', lineMetrics: true, data: { type: 'FeatureCollection', features: [] } });
                    ['a', 'b'].forEach((k) => {
                        map.addLayer({
                            id: `${ov.id}-${k}`,
                            type: 'line',
                            source: ov.id,
                            layout: { 'line-join': 'round', 'line-cap': 'round' },
                            paint: {
                                'line-width': ov.width,
                                'line-gradient': TL_GRADIENT_FLAT(ov.normal),
                                'line-opacity': 0,
                                'line-opacity-transition': { duration: 300, delay: 0 }
                            }
                        }, beforeId);
                    });
                }
                if (!map.getSource(`${ov.id}-closed`)) {
                    map.addSource(`${ov.id}-closed`, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
                    map.addLayer({
                        id: `${ov.id}-closed`,
                        type: 'line',
                        source: `${ov.id}-closed`,
                        layout: { 'line-join': 'round', 'line-cap': 'butt' },
                        paint: {
                            'line-color': '#FFFFFF',
                            'line-width': ['interpolate', ['linear'], ['zoom'], 11, 1, 14, 1.6, 17, 2.4, 19, 3.2],
                            'line-dasharray': [2, 2]
                        }
                    }, beforeId);
                }
                if (!map.getLayer(`${srcId}-chev`)) {
                    map.addLayer({
                        id: `${srcId}-chev`,
                        type: 'symbol',
                        source: srcId,
                        minzoom: TL_JAM_MIN_ZOOM,
                        layout: {
                            'symbol-placement': 'line',
                            'symbol-spacing': 80,
                            'icon-image': 'cz-chevron',
                            'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.7, 17, 0.9, 19, 1.1],
                            'icon-rotation-alignment': 'map',
                            'icon-allow-overlap': true,
                            'icon-ignore-placement': true
                        },
                        paint: { 'icon-opacity': 0.95 }
                    }, beforeId);
                }
            });
            // Data drawn before a style reload
            Object.keys(TRAFFIC_OVERLAYS).forEach((srcId) => syncTrafficOverlay(srcId));
            ensureTrafficBelowRouteLayers();
        };

        const hideTrafficOverlay = (srcId) => {
            const ov = TRAFFIC_OVERLAYS[srcId];
            if (!ov || !map) return;
            ['a', 'b'].forEach((k) => { if (map.getLayer(`${ov.id}-${k}`)) map.setPaintProperty(`${ov.id}-${k}`, 'line-opacity', 0); });
            const cs = map.getSource(`${ov.id}-closed`);
            if (cs) cs.setData({ type: 'FeatureCollection', features: [] });
            if (ov.jam) removeTrafficJamMarker();
            updateRouteColorsLegend();
        };

        const removeTrafficJamMarker = () => {
            if (trafficJamMarker) { trafficJamMarker.remove(); trafficJamMarker = null; }
        };

        const syncJamMarkerZoom = () => {
            if (!trafficJamMarker || !map) return;
            const el = trafficJamMarker.getElement();
            el.style.display = map.getZoom() >= TL_JAM_MIN_ZOOM ? '' : 'none';
        };

        const showTrafficJamMarker = (lngLat, jam) => {
            removeTrafficJamMarker();
            const el = document.createElement('div');
            el.className = 'cz-jam-label';
            const sw = document.createElement('span');
            sw.className = 'cz-jam-swatch';
            sw.style.background = window.CalzadaTrafficLine.COLORS[jam.cls] || window.CalzadaTrafficLine.COLORS.heavy;
            const txt = document.createElement('span');
            txt.className = 'cz-jam-text';
            const b = document.createElement('b');
            b.textContent = jam.cls === 'stopped'
                ? tlText('planner.tl.stopped', 'Nearly stopped')
                : tlText('planner.tl.heavy', 'Heavy traffic');
            b.style.color = jam.cls === 'stopped' ? '#B42318' : '#C2410C';
            const sub = document.createElement('span');
            sub.textContent = tlText('planner.tl.of_ride', '{m} m of the ride', { m: window.CalzadaTrafficLine.roundM(jam.lengthM) });
            txt.append(b, sub);
            el.append(sw, txt);
            trafficJamMarker = new maplibregl.Marker({ element: el, anchor: 'left', offset: [14, 0] }).setLngLat(lngLat).addTo(map);
            if (!trafficJamZoomBound) { map.on('zoom', syncJamMarkerZoom); trafficJamZoomBound = true; }
            syncJamMarkerZoom();
        };

        // The planned leg this drawn line belongs to: same end point, not longer than the leg
        const findTrafficCtxForLine = (coords) => {
            if (!coords || coords.length < 2) return null;
            const end = coords[coords.length - 1];
            const len = tlLineLength(coords);
            let best = null, bestD = Infinity;
            trafficLegCtxs.forEach((c) => {
                if (!c.endLngLat) return;
                const d = tlDistM(end, c.endLngLat);
                if (d <= 30 && len <= c.L + 40 && d < bestD) { best = c; bestD = d; }
            });
            return best ? { ctx: best, len } : null;
        };

        function syncTrafficOverlay(srcId) {
            const ov = TRAFFIC_OVERLAYS[srcId];
            const TLX = window.CalzadaTrafficLine;
            if (!ov || !map || !TLX || !map.getSource(ov.id)) return;
            const coords = trafficOverlayData[srcId];
            const hit = coords ? findTrafficCtxForLine(coords) : null;
            if (!hit || !hit.ctx.travel) { hideTrafficOverlay(srcId); return; }
            const { ctx, len } = hit;
            const w1 = ctx.L;
            const w0 = Math.max(0, ctx.L - len);
            const expr = TLX.gradientExpr(ctx.travel, w0, w1, ov.normal);
            if (!expr) { hideTrafficOverlay(srcId); return; }

            map.getSource(ov.id).setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } });
            const prev = trafficOverlayActive[ov.id] || 'b';
            const next = prev === 'a' ? 'b' : 'a';
            map.setPaintProperty(`${ov.id}-${next}`, 'line-gradient', expr);
            map.setPaintProperty(`${ov.id}-${next}`, 'line-opacity', 1);
            map.setPaintProperty(`${ov.id}-${prev}`, 'line-opacity', 0);
            trafficOverlayActive[ov.id] = next;

            const closedFeatures = [];
            ctx.travel.forEach((st) => {
                if (!st.closed) return;
                const part = tlSliceLine(coords, w0, Math.max(w0, st.s0), Math.min(w1, st.s1));
                if (part) closedFeatures.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: part } });
            });
            map.getSource(`${ov.id}-closed`).setData({ type: 'FeatureCollection', features: closedFeatures });

            if (ov.jam) {
                const jam = TLX.jamInfo(ctx.travel, w0, w1).longest;
                const at = jam ? TLX.pointAlong(coords, w0, (jam.s0 + jam.s1) / 2, tlDistM) : null;
                if (at) showTrafficJamMarker(at, jam); else removeTrafficJamMarker();
            }
            updateRouteColorsLegend();
        }

        // Desktop legend for the line colours, only while a coloured line shows
        let routeColorsLegendEl = null;
        function updateRouteColorsLegend() {
            if (!map) return;
            const anyShown = Object.values(TRAFFIC_OVERLAYS).some((ov) => ['a', 'b'].some((k) => map.getLayer(`${ov.id}-${k}`) && map.getPaintProperty(`${ov.id}-${k}`, 'line-opacity') > 0));
            if (!anyShown) { if (routeColorsLegendEl) routeColorsLegendEl.style.display = 'none'; return; }
            if (!routeColorsLegendEl) {
                const C = window.CalzadaTrafficLine.COLORS;
                routeColorsLegendEl = document.createElement('div');
                routeColorsLegendEl.className = 'cz-route-colors-legend';
                const h = document.createElement('div');
                h.className = 'cz-rcl-title';
                h.dataset.tlKey = 'planner.tl.legend';
                routeColorsLegendEl.appendChild(h);
                [['normal', C.normal, 'Normal'], ['slow', C.slow, 'Slow'], ['heavy', C.heavy, 'Heavy'], ['stopped', C.stopped, 'Nearly stopped']].forEach(([k, color, en]) => {
                    const row = document.createElement('div');
                    row.className = 'cz-rcl-row';
                    const sw = document.createElement('span');
                    sw.className = 'cz-rcl-swatch';
                    sw.style.background = color;
                    const lab = document.createElement('span');
                    lab.dataset.tlKey = `planner.tl.${k}`;
                    lab.dataset.tlEn = en;
                    row.append(sw, lab);
                    routeColorsLegendEl.appendChild(row);
                });
                map.getContainer().appendChild(routeColorsLegendEl);
            }
            routeColorsLegendEl.querySelectorAll('[data-tl-key]').forEach((n) => {
                n.textContent = tlText(n.dataset.tlKey, n.dataset.tlEn || 'Route colours · TomTom');
            });
            routeColorsLegendEl.style.display = '';
        }

        const legColorsPending = new Map(); // key -> promise: one request per ride slice at a time
        async function fetchLegColors(ctx) {
            const f = Math.round(ctx.fromM / 50) * 50;
            const tt = Math.round(ctx.toM / 50) * 50;
            const key = `${ctx.routeId}:${f}:${tt}${ctx.dir === -1 ? ':r' : ''}`;
            const now = Date.now();
            const c = legColorsCache.get(key);
            if (c && now < c.expiresAt) return c.data;
            if (legColorsPending.has(key)) return legColorsPending.get(key);
            const url = `/api/traffic/leg-colors?route=${encodeURIComponent(ctx.routeId)}&from=${f}&to=${tt}${ctx.dir === -1 ? '&dir=r' : ''}`;
            const p = (async () => {
                let data;
                try {
                    const res = await fetch(url);
                    data = res.ok ? await res.json() : { live: false, reason: `http_${res.status}` };
                } catch (_) {
                    data = { live: false, reason: 'fetch_failed' };
                }
                if (!data || !data.live) console.info(`[traffic-line] ${key}: plain line (${data && data.reason ? data.reason : 'no data'})`);
                legColorsCache.set(key, { data, expiresAt: Date.now() + 55 * 1000 });
                return data;
            })();
            legColorsPending.set(key, p);
            try { return await p; } finally { legColorsPending.delete(key); }
        }

        // When a plan comes in: ask for the line colours of the option that will be shown first right
        // away, together with the travel times, so the coloured line is ready when the route is drawn
        function prefetchLegColors(opt) {
            if (!opt || !Array.isArray(opt.legs)) return;
            opt.legs.forEach((l) => {
                if (l.type !== 'jeep' || !Number.isFinite(l.boardPos) || !Number.isFinite(l.alightPos)) return;
                fetchLegColors({
                    routeId: l.routeId,
                    fromM: Math.min(l.boardPos, l.alightPos),
                    toM: Math.max(l.boardPos, l.alightPos),
                    dir: l.alightPos < l.boardPos ? -1 : 1
                }).catch(() => {});
            });
        }

        // Called when an option is shown: remember its jeep legs, then colour them when data arrives
        async function setTrafficLegs(opt) {
            const token = ++trafficLegsToken;
            const TLX = window.CalzadaTrafficLine;
            trafficLegCtxs = [];
            if (!opt || !Array.isArray(opt.legs) || !TLX) { Object.keys(TRAFFIC_OVERLAYS).forEach(hideTrafficOverlay); return; }
            trafficLegCtxs = opt.legs.filter((l) => l.type === 'jeep' && Array.isArray(l.coords) && l.coords.length >= 2
                && Number.isFinite(l.boardPos) && Number.isFinite(l.alightPos)).map((l) => {
                const end = l.coords[l.coords.length - 1];
                return {
                    routeId: l.routeId,
                    boardPos: l.boardPos,
                    alightPos: l.alightPos,
                    dir: l.alightPos < l.boardPos ? -1 : 1,
                    L: Math.abs(l.alightPos - l.boardPos),
                    fromM: Math.min(l.boardPos, l.alightPos),
                    toM: Math.max(l.boardPos, l.alightPos),
                    endLngLat: [end[1], end[0]],
                    travel: null,
                    updated: null,
                    leg: l
                };
            });
            Object.keys(TRAFFIC_OVERLAYS).forEach((srcId) => syncTrafficOverlay(srcId));
            startLiveTraffic();
            await refreshTrafficLegColors(token);
        }

        async function refreshTrafficLegColors(token) {
            const TLX = window.CalzadaTrafficLine;
            const ctxs = trafficLegCtxs;
            if (!ctxs.length || !TLX) return;
            const results = await Promise.all(ctxs.map((c) => fetchLegColors(c)));
            if (token !== undefined && token !== trafficLegsToken) return;
            results.forEach((data, i) => {
                const c = ctxs[i];
                if (data && data.live && Array.isArray(data.stretches)) {
                    c.travel = TLX.toTravel(data.stretches, c.boardPos, c.alightPos);
                    c.updated = data.updated || null;
                } else if (!(c.travel && c.updated && Date.now() - Date.parse(c.updated) < 2 * 60 * 1000)
                    || (data && (data.reason === 'budget' || data.reason === 'low_match'))) {
                    // A refresh that fails keeps the last colours for 2 min at most (a jam that cleared
                    // must not stay red); with no data at all (budget, unmatched road) they go at once
                    c.travel = null;
                }
            });
            Object.keys(TRAFFIC_OVERLAYS).forEach((srcId) => syncTrafficOverlay(srcId));
            // The ride strip in the route card and the itinerary
            if (typeof window._calzadaTrafficLineChanged === 'function') window._calzadaTrafficLineChanged();
        }

        // Ride strip data for a jeep leg of the shown option (planner-transit.js and the itinerary)
        window._calzadaRideStrip = (leg) => {
            const TLX = window.CalzadaTrafficLine;
            if (!TLX || !leg) return null;
            const c = trafficLegCtxs.find((x) => x.leg === leg || (x.routeId === leg.routeId && x.boardPos === leg.boardPos && x.alightPos === leg.alightPos));
            if (!c || !c.travel) return null;
            const jam = TLX.jamInfo(c.travel);
            return {
                segments: TLX.stripSegments(c.travel, c.L, '#378ADD'),
                km: c.L / 1000,
                jamM: jam.totalM,
                closed: jam.closed,
                updatedMin: c.updated ? TLX.minutesAgo(c.updated) : null
            };
        };


        // ── Walking details: crossing markers on the walk lines ──
        // Footbridge ends and the stoplight / pedestrian-lane crossings the walk uses, from the walk
        // graph's steps (walk: 'footbridge' | 'cross', crossing 's' signal, 'z' lane).
        let crossingMarkers = [];
        const STAIRS_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h5v-5h5v-5h5V5"/></svg>';
        const CROSSWALK_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 4v16M10 4v16M15 4v16M20 4v16"/></svg>';
        function clearCrossingMarkers() {
            crossingMarkers.forEach((m) => { try { m.remove(); } catch (_) { /* gone */ } });
            crossingMarkers = [];
        }
        function crossingMarkerEl(kind, label) {
            const el = document.createElement('div');
            el.className = 'cz-cross-marker';
            const dot = document.createElement('span');
            dot.className = 'cz-cross-dot';
            dot.innerHTML = kind === 'footbridge' ? STAIRS_SVG : CROSSWALK_SVG;
            el.appendChild(dot);
            if (label) {
                const lab = document.createElement('span');
                lab.className = 'cz-cross-label';
                lab.textContent = label;
                el.appendChild(lab);
            }
            el.setAttribute('role', 'img');
            el.setAttribute('aria-label', label || (kind === 'footbridge' ? 'Footbridge' : 'Crossing'));
            return el;
        }
        function drawCrossingMarkers(stepLists) {
            clearCrossingMarkers();
            if (!map) return;
            const seen = new Set();
            const add = (lngLat, kind, label) => {
                if (!Array.isArray(lngLat) || lngLat.length < 2) return;
                const k = `${kind}:${lngLat[0].toFixed(5)},${lngLat[1].toFixed(5)}`;
                if (seen.has(k)) return;
                seen.add(k);
                const m = new maplibregl.Marker({ element: crossingMarkerEl(kind, label), anchor: 'left', offset: [-11, 0] })
                    .setLngLat(lngLat).addTo(map);
                crossingMarkers.push(m);
            };
            const bridgeLabel = tlText('planner.walk.footbridge_marker', 'Footbridge · stairs');
            (stepLists || []).forEach((steps) => {
                if (!Array.isArray(steps)) return;
                steps.forEach((st, i) => {
                    const loc = st && st.maneuver && st.maneuver.location;
                    if (st.walk === 'footbridge') {
                        add(loc, 'footbridge', bridgeLabel);
                        const nxt = steps[i + 1] && steps[i + 1].maneuver && steps[i + 1].maneuver.location;
                        add(nxt, 'footbridge', null);
                    } else if (st.walk === 'cross' && (st.crossing === 's' || st.crossing === 'z')) {
                        add(loc, 'cross', null);
                    }
                });
            });
        }

        // ── "Mas mabilis maglakad": walking from here beats the jammed jeep (last jeep only) ──
        let walkHintDismissed = false;
        let walkHintEl = null;
        let walkHintBusy = false;
        function hideWalkHint() {
            if (walkHintEl) { walkHintEl.remove(); walkHintEl = null; }
            const src = map && map.getSource('walk-hint');
            if (src) src.setData({ type: 'FeatureCollection', features: [] });
        }
        function drawWalkHintLine(coordsLatLng) {
            if (!map || !map.isStyleLoaded()) return;
            if (!map.getSource('walk-hint')) {
                map.addSource('walk-hint', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
                const before = map.getLayer('route-connector-casing') ? 'route-connector-casing' : undefined;
                map.addLayer({ id: 'walk-hint-casing', type: 'line', source: 'walk-hint', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: WALK_DOTS_CASING_PAINT }, before);
                map.addLayer({ id: 'walk-hint-layer', type: 'line', source: 'walk-hint', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: WALK_DOTS_PAINT }, before);
            }
            map.getSource('walk-hint').setData({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coordsLatLng.map((c) => [c[1], c[0]]) } });
        }
        function showWalkHint(info) {
            hideWalkHint();
            const el = document.createElement('div');
            el.className = 'cz-walk-hint';
            el.setAttribute('role', 'status');
            const title = document.createElement('div');
            title.className = 'cz-walk-hint-title';
            title.textContent = tlText('planner.walkhint.title', 'Walking is faster');
            const body = document.createElement('div');
            body.className = 'cz-walk-hint-body';
            body.textContent = tlText('planner.walkhint.body', 'Get off here and walk: {w} min · {m} m. By jeep: about {j} min, heavy traffic ahead.',
                { w: info.walkMin, m: window.CalzadaTrafficLine.roundM(info.walk.distance), j: info.rideRemainingMin });
            const row = document.createElement('div');
            row.className = 'cz-walk-hint-actions';
            const show = document.createElement('button');
            show.type = 'button';
            show.className = 'cz-walk-hint-primary';
            show.textContent = tlText('planner.walkhint.show', 'Show the walk');
            const stay = document.createElement('button');
            stay.type = 'button';
            stay.className = 'cz-walk-hint-secondary';
            stay.textContent = tlText('planner.walkhint.stay', 'Stay on the jeep');
            show.addEventListener('click', () => {
                drawWalkHintLine(info.walk.coordinates);
                body.textContent = tlText('planner.walkhint.next_step', 'Get off and walk {m} m', { m: window.CalzadaTrafficLine.roundM(info.walk.distance) });
                show.remove();
                stay.textContent = tlText('planner.walkhint.close', 'Hide');
            });
            stay.addEventListener('click', () => { walkHintDismissed = true; hideWalkHint(); });
            row.append(show, stay);
            el.append(title, body, row);
            document.body.appendChild(el);
            walkHintEl = el;
        }
        async function maybeShowWalkHint() {
            const TLX = window.CalzadaTrafficLine, T = window.CalzadaTransit;
            if (!TLX || !T || !isTrackingArrival || walkHintDismissed || walkHintBusy) return;
            // Last jeep only: on the jeep leg with no transfer ahead
            if (activeLegIndex !== 1 || pendingTransfer || !selectedCoords.destination) { hideWalkHint(); return; }
            const coords = trafficOverlayData['transit-route'];
            const hit = coords ? findTrafficCtxForLine(coords) : null;
            if (!hit || !hit.ctx.travel) { hideWalkHint(); return; }
            const { ctx, len } = hit;
            const w0 = Math.max(0, ctx.L - len);
            const aheadJamM = TLX.jamInfo(ctx.travel, w0, ctx.L).totalM;
            if (aheadJamM < TLX.HINT.JAM_AHEAD_M) { hideWalkHint(); return; }
            // Get off where the rider is now, or after a part where the jeep lets no one off
            const route = (T.routes() || []).find((r) => r.id === ctx.routeId);
            const pos = TLX.allowedAlightPos(ctx.boardPos + ctx.dir * w0, route ? route.closedM : [], ctx.dir, ctx.alightPos);
            if (pos == null) { hideWalkHint(); return; }
            const getOff = TLX.pointAlong(coords, w0, Math.abs(pos - ctx.boardPos), tlDistM);
            if (!getOff) { hideWalkHint(); return; }
            walkHintBusy = true;
            try {
                const walk = await walkOnGraph([getOff[1], getOff[0]], selectedCoords.destination);
                if (!walk || !isTrackingArrival || walkHintDismissed) { hideWalkHint(); return; }
                const walkMin = Math.max(1, Math.round((walk.distance / 1000 / WALK_SPEED_KPH) * 60));
                const rideRemainingMin = Math.round(cachedRemainingSeconds / 60);
                const ok = TLX.walkHintOk({ isLastJeep: true, aheadJamM, walkM: walk.distance, walkMin, rideRemainingMin });
                if (ok) { if (!walkHintEl) showWalkHint({ walk, walkMin, rideRemainingMin }); }
                else hideWalkHint();
            } finally {
                walkHintBusy = false;
            }
        }

        // NATIONAL_HIGHWAY_COORDS removed — OSRM handles road routing universally.

        let currentLocation = { lat: 14.2045, lng: 121.1641 }; // Default
        let selectedCoords = { origin: null, destination: null };
        let originPlaceName = '';
        let destPlaceName = '';
        let currentOriginKind = 'place'; // 'place' | 'my_location' | 'pinned'
        let originPlaceId = '';
        let currentOriginBarangay = null;
        let currentRouteHistoryId = null;
        let currentRouteHistoryDest = null;
        let currentRouteHistoryMode = null;
        let currentRouteHistoryPlannedAtMs = 0;
        let currentRouteHistoryStatus = null;
        let currentRouteHistoryOrigin = null;

        // Auth initialization promise: prevents gate flashing before first callback
        let authInitDone = false;
        let authInitPromise = new Promise((resolve) => {
            let timer = null;
            const checkAuth = () => {
                if (window.CalzadaAuth?.onAuthStateChanged) {
                    window.CalzadaAuth.onAuthStateChanged((user) => {
                        authInitDone = true;
                        if (timer) clearTimeout(timer);
                        resolve(user);
                    });
                    return true;
                }
                return false;
            };
            if (!checkAuth()) {
                const interval = setInterval(() => {
                    if (checkAuth()) clearInterval(interval);
                }, 20);
                timer = setTimeout(() => {
                    clearInterval(interval);
                    authInitDone = true;
                    resolve(window.CalzadaAuth?.getCurrentUser() || null);
                }, 2000);
            }
        });
        // Guests can search, compare and preview routes. Only Start Journey (live navigation, which
        // keeps the trip in the account's route history) needs a signed-in account.
        const isSignedInUser = () => {
            const u = window.CalzadaAuth?.getCurrentUser();
            return !!(u && !u.isAnonymous);
        };
        // Set by resumePendingRoute() when the person signed in from the Start Journey prompt:
        // the next route that loads gets the Start button focused (it never starts by itself).
        let pendingStartFocus = false;
        window.selectedCoords = selectedCoords;
        Object.defineProperty(window, 'originPlaceName', {
            get: () => originPlaceName,
            set: (v) => { originPlaceName = v; },
            configurable: true
        });
        Object.defineProperty(window, 'destPlaceName', {
            get: () => destPlaceName,
            set: (v) => { destPlaceName = v; },
            configurable: true
        });

        // URL parameters parsed later
        let isTrackingArrival = false;
        let mapAutoFollow = true;
        let displayLocation = null;
        let currentDisplayPosition = null;
        let markerAnimRaf = null;
        let lastFixTimestamp = 0;
        let currentNavHeading = null;
        let lastMatchedSegmentIndex = 0;

        // E: Compass & Heading tracking state
        let compassHeading = null;
        let lastCameraApplyAt = 0;
        let lastCamera = null; // { center, bearing, zoom } of the last journey camera move
        let currentGpsSpeed = null;
        let currentGpsHeading = null;
        let activeCompassListener = null;
        let activeCompassAbsoluteListener = null;

        function prefersReducedMotion() {
            return typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        }

        function setMapAutoFollow(val) {
            mapAutoFollow = Boolean(val);
            lastCamera = null; // following again (or not): the next camera move always happens
            const btn = document.getElementById('reCenterBtn');
            if (btn) {
                const shouldShow = Boolean(isTrackingArrival && !mapAutoFollow);
                btn.classList.toggle('is-visible', shouldShow);
                btn.style.removeProperty('display');
            }
        }
        window.setMapAutoFollow = setMapAutoFollow;

        // G: Planner Auth UI Sync (exactly one of Sign in or Avatar may show)
        function syncPlannerAuthUI() {
            const authNavBtn = document.getElementById('authNavBtn');
            const userAvatarPill = document.getElementById('userAvatarPill');
            if (!authNavBtn || !userAvatarPill) return;

            const isUserLoggedIn = (userAvatarPill.style.display !== 'none' && userAvatarPill.style.display !== '') ||
                                   (window.firebase && window.firebase.auth && window.firebase.auth().currentUser !== null) ||
                                   (window.CalzadaAuth?.getCurrentUser() && !window.CalzadaAuth.getCurrentUser().isAnonymous);

            if (isUserLoggedIn) {
                authNavBtn.style.setProperty('display', 'none', 'important');
                userAvatarPill.style.display = 'inline-flex';
            } else {
                authNavBtn.style.removeProperty('display');
                authNavBtn.style.display = 'inline-flex';
                userAvatarPill.style.display = 'none';
            }
        }
        window.syncPlannerAuthUI = syncPlannerAuthUI;

        setTimeout(() => {
            syncPlannerAuthUI();
            const avatarPillEl = document.getElementById('userAvatarPill');
            if (avatarPillEl) {
                new MutationObserver(() => syncPlannerAuthUI()).observe(avatarPillEl, { attributes: true, attributeFilter: ['style', 'class'] });
            }
        }, 50);

        // E3: Shortest angular difference and smoothing
        function getAngularDiff(target, current) {
            return ((target - current + 540) % 360) - 180;
        }

        // Compass bearing from a to b, both [lng, lat]
        function bearingBetween(a, b) {
            const toR = Math.PI / 180;
            const y = Math.sin((b[0] - a[0]) * toR) * Math.cos(b[1] * toR);
            const x = Math.cos(a[1] * toR) * Math.sin(b[1] * toR) - Math.sin(a[1] * toR) * Math.cos(b[1] * toR) * Math.cos((b[0] - a[0]) * toR);
            return (Math.atan2(y, x) / toR + 360) % 360;
        }
        // Direction of a route ([lat, lng] points) from where you are to a point aheadM metres further
        // along it: steadier than one segment's bearing on bends and at vertices
        function pathBearingAhead(path, segIdx, ptLngLat, aheadM = 30) {
            if (!Array.isArray(path) || path.length < 2 || !ptLngLat) return null;
            let i = Math.max(0, Math.min(path.length - 2, segIdx | 0)) + 1;
            let prev = ptLngLat;
            let left = aheadM;
            while (i < path.length) {
                const p = [path[i][1], path[i][0]];
                const d = getHaversineDist(prev[1], prev[0], p[1], p[0]) * 1000;
                if (d >= left || i === path.length - 1) {
                    if (getHaversineDist(ptLngLat[1], ptLngLat[0], p[1], p[0]) * 1000 < 2) return null;
                    return bearingBetween(ptLngLat, p);
                }
                left -= d;
                prev = p;
                i++;
            }
            return null;
        }

        function smoothHeading(current, target, thresholdDeg = 4, alpha = 0.3) {
            if (current === null || current === undefined || isNaN(current)) return target;
            if (target === null || target === undefined || isNaN(target)) return current;
            const diff = getAngularDiff(target, current);
            if (Math.abs(diff) < thresholdDeg) return current;
            let next = (current + diff * alpha) % 360;
            if (next < 0) next += 360;
            return next;
        }

        // ── 3D journey view ──────────────────────────────────────────────────────
        // While a journey is running the map tilts (3D buildings from the map style stand up),
        // turns with the direction of travel on phones and desktop, and shows a soft sky.
        const NAV_ZOOM = 17.5;
        const navPitch = () => (prefersReducedMotion() ? 40 : (isSheetLayout() ? 60 : 55));
        // Direction of the route a little ahead of where you are (used before GPS/compass give a heading)
        function routeBearingAhead(fromLngLat) {
            const pts = trackedCoordinates || [];
            if (pts.length < 2) return null;
            const from = fromLngLat || (displayLocation ? displayLocation.point : (currentLocation ? [currentLocation.lng, currentLocation.lat] : (selectedCoords.origin ? toLngLat(selectedCoords.origin) : null)));
            if (!from) return null;
            let bestI = 0, bestD = Infinity;
            const start = Math.max(0, (lastMatchedSegmentIndex || 0) - 2);
            for (let i = start; i < pts.length; i++) {
                const d = getHaversineDist(from[1], from[0], pts[i][1], pts[i][0]);
                if (d < bestD) { bestD = d; bestI = i; }
                if (d > bestD + 0.5) break; // walked past the nearest point
            }
            // first route point at least ~30 m ahead
            let j = bestI + 1;
            while (j < pts.length - 1 && getHaversineDist(pts[bestI][1], pts[bestI][0], pts[j][1], pts[j][0]) * 1000 < 30) j++;
            if (j >= pts.length) return null;
            const [lng1, lat1] = pts[bestI], [lng2, lat2] = pts[j];
            const y = Math.sin((lng2 - lng1) * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180);
            const x = Math.cos(lat1 * Math.PI / 180) * Math.sin(lat2 * Math.PI / 180)
                - Math.sin(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.cos((lng2 - lng1) * Math.PI / 180);
            return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
        }
        // Map turns with you on phones and desktop alike (heading-up)
        function navMapBearing() {
            if (currentNavHeading !== null && currentNavHeading !== undefined && !isNaN(currentNavHeading)) return currentNavHeading;
            const rb = routeBearingAhead();
            return rb === null ? 0 : rb;
        }
        let navSkySet = false;
        function setNavSky() {
            if (navSkySet || typeof map.setSky !== 'function') return;
            try {
                map.setSky({
                    'sky-color': '#9CCBF2',
                    'horizon-color': '#E3F0FB',
                    'fog-color': '#F4F8FC',
                    'sky-horizon-blend': 0.5,
                    'horizon-fog-blend': 0.6,
                    'fog-ground-blend': 0.75,
                    'atmosphere-blend': 0.6
                });
                navSkySet = true;
            } catch (_) {}
        }

        // E4: Single camera update path building one easeTo call
        function applyCamera(opts = {}) {
            if (!map || !mapAutoFollow || !isTrackingArrival) return;
            const now = performance.now();

            const center = opts.center || (displayLocation ? displayLocation.point : (currentLocation ? [currentLocation.lng, currentLocation.lat] : (selectedCoords.origin ? [selectedCoords.origin[1], selectedCoords.origin[0]] : null)));
            if (!center) return;

            const finalMapBearing = opts.bearing !== undefined ? opts.bearing : navMapBearing();
            const padding = opts.padding !== undefined ? opts.padding : computeCameraPadding();
            const zoom = opts.zoom !== undefined ? opts.zoom : NAV_ZOOM;
            const duration = opts.duration !== undefined ? opts.duration : (prefersReducedMotion() ? 0 : 300);
            // Same place and heading as the last move: no new move (each one cuts the previous glide short)
            if (lastCamera && !opts.force && lastCamera.zoom === zoom
                && getHaversineDist(lastCamera.center[1], lastCamera.center[0], center[1], center[0]) * 1000 < 0.5
                && Math.abs(getAngularDiff(finalMapBearing, lastCamera.bearing)) < 1.5
                && Math.abs(getAngularDiff(map.getBearing(), lastCamera.bearing)) < 1.5) {
                return;
            }
            lastCamera = { center: [center[0], center[1]], bearing: finalMapBearing, zoom };

            map.easeTo({
                center: center,
                bearing: finalMapBearing,
                zoom: zoom,
                pitch: navPitch(),
                padding: padding,
                duration: duration,
                easing: t => t,
                essential: true
            });
            lastCameraApplyAt = now;
        }

        function startCompassListening() {
            if (activeCompassListener || activeCompassAbsoluteListener) return;

            const onOrientation = (event) => {
                let rawHeading = null;
                if (typeof event.webkitCompassHeading === 'number' && !isNaN(event.webkitCompassHeading)) {
                    rawHeading = event.webkitCompassHeading;
                } else if (typeof event.alpha === 'number' && !isNaN(event.alpha)) {
                    rawHeading = (360 - event.alpha) % 360;
                }

                if (rawHeading === null) return;

                const screenAngle = (window.screen?.orientation?.angle !== undefined)
                    ? window.screen.orientation.angle
                    : (typeof window.orientation === 'number' ? window.orientation : 0);
                rawHeading = (rawHeading + screenAngle) % 360;
                if (rawHeading < 0) rawHeading += 360;

                // E3: Smooth the compass: low-pass filter on shortest angular diff, ignore changes under 4 deg
                if (compassHeading === null) {
                    compassHeading = rawHeading;
                } else {
                    compassHeading = smoothHeading(compassHeading, rawHeading, 4, 0.25);
                }

                // The compass turns the map only on foot and standing still. In a jeep (waiting or
                // riding) the phone's compass swings with the vehicle and the hand, so the map keeps the
                // road's direction; while moving, the road / GPS heading in handleLocationUpdate wins.
                const onJeep = journeyPhase === 'waiting' || journeyPhase === 'riding';
                const moving = currentGpsSpeed !== null && currentGpsSpeed >= 1.0;
                if (!onJeep && !moving) {
                    currentNavHeading = smoothHeading(currentNavHeading, compassHeading, 10, 0.2);

                    const finalMapBearing = navMapBearing();

                    const pointerEl = userMarker?.getElement()?.querySelector('.nav-cursor-wrapper');
                    if (pointerEl) pointerEl.style.transform = 'rotate(0deg)';

                    const compass = document.getElementById('compassSvg');
                    if (compass) {
                        compass.style.transform = `rotate(${-finalMapBearing}deg)`;
                    }

                    // Camera: at most twice a second, and only for a turn of 3° or more
                    const now = performance.now();
                    if (mapAutoFollow && isTrackingArrival && (now - lastCameraApplyAt >= 500)
                        && Math.abs(getAngularDiff(finalMapBearing, map.getBearing())) >= 3) {
                        applyCamera({ bearing: finalMapBearing, duration: 450 });
                    }
                }
            };

            activeCompassAbsoluteListener = onOrientation;
            activeCompassListener = onOrientation;
            window.addEventListener('deviceorientationabsolute', activeCompassAbsoluteListener, { passive: true });
            window.addEventListener('deviceorientation', activeCompassListener, { passive: true });
        }

        function stopCompassListening() {
            if (activeCompassListener) {
                window.removeEventListener('deviceorientation', activeCompassListener);
                activeCompassListener = null;
            }
            if (activeCompassAbsoluteListener) {
                window.removeEventListener('deviceorientationabsolute', activeCompassAbsoluteListener);
                activeCompassAbsoluteListener = null;
            }
            compassHeading = null;
        }

        function snapToRoute(lngLat, routeCoords, lastIdx = 0, threshold = 25) {
            if (!routeCoords || routeCoords.length < 2) {
                const pt = Array.isArray(lngLat)
                    ? ((lngLat[0] > 100) ? [lngLat[0], lngLat[1]] : [lngLat[1], lngLat[0]])
                    : [lngLat.lng, lngLat.lat];
                return { point: pt, distanceM: Infinity, segmentIndex: 0, segmentBearing: 0 };
            }

            const uLat = Array.isArray(lngLat) ? ((lngLat[0] > 100) ? lngLat[1] : lngLat[0]) : lngLat.lat;
            const uLng = Array.isArray(lngLat) ? ((lngLat[0] > 100) ? lngLat[0] : lngLat[1]) : lngLat.lng;

            const cosLat = Math.cos(uLat * Math.PI / 180);
            const mLat = 111195;
            const mLng = 111195 * cosLat;
            const numSegs = routeCoords.length - 1;

            function evalSegment(i) {
                const c1 = routeCoords[i];
                const c2 = routeCoords[i + 1];
                const latA = (c1[0] > 100) ? c1[1] : c1[0];
                const lngA = (c1[0] > 100) ? c1[0] : c1[1];
                const latB = (c2[0] > 100) ? c2[1] : c2[0];
                const lngB = (c2[0] > 100) ? c2[0] : c2[1];

                const ax = (lngA - uLng) * mLng;
                const ay = (latA - uLat) * mLat;
                const bx = (lngB - uLng) * mLng;
                const by = (latB - uLat) * mLat;

                const vx = bx - ax;
                const vy = by - ay;
                const vLenSq = vx * vx + vy * vy;

                let t = 0;
                if (vLenSq > 0) {
                    t = Math.max(0, Math.min(1, (-ax * vx - ay * vy) / vLenSq));
                }

                const projX = ax + t * vx;
                const projY = ay + t * vy;
                const distM = Math.sqrt(projX * projX + projY * projY);

                const projLng = uLng + projX / mLng;
                const projLat = uLat + projY / mLat;

                let bearing = (Math.atan2(vx, vy) * 180 / Math.PI);
                if (bearing < 0) bearing += 360;

                return {
                    point: [projLng, projLat],
                    distanceM: distM,
                    segmentIndex: i,
                    segmentBearing: bearing
                };
            }

            const wStart = Math.max(0, (lastIdx || 0) - 5);
            const wEnd = Math.min(numSegs - 1, (lastIdx || 0) + 40);

            let best = null;
            for (let i = wStart; i <= wEnd; i++) {
                const cand = evalSegment(i);
                if (!best || cand.distanceM < best.distanceM) {
                    best = cand;
                }
            }

            if (best && best.distanceM <= threshold) {
                return best;
            }

            let fullBest = null;
            for (let i = 0; i < numSegs; i++) {
                const cand = evalSegment(i);
                if (!fullBest || cand.distanceM < fullBest.distanceM) {
                    fullBest = cand;
                }
            }
            return fullBest || { point: [uLng, uLat], distanceM: Infinity, segmentIndex: 0, segmentBearing: 0 };
        }
        window.snapToRoute = snapToRoute;

        function stepHeading(current, target, maxStep = 45) {
            if (current === null || current === undefined || isNaN(current)) {
                return (target + 360) % 360;
            }
            let diff = (target - current) % 360;
            if (diff > 180) diff -= 360;
            if (diff < -180) diff += 360;
            if (Math.abs(diff) <= maxStep) {
                return (target + 360) % 360;
            }
            const step = Math.sign(diff) * maxStep;
            return (current + step + 360) % 360;
        }
        window.stepHeading = stepHeading;

        function computeCameraPadding() {
            const vw = window.innerWidth;
            const vh = window.innerHeight;

            const guideCard = document.getElementById('activeGuideCard');
            const rGuide = (guideCard && getComputedStyle(guideCard).display !== 'none') ? guideCard.getBoundingClientRect() : null;
            let topEdge = (rGuide && rGuide.height > 0) ? rGuide.bottom : 0;

            const thenStrip = document.getElementById('mobileGuideFollowing');
            const rThen = (thenStrip && getComputedStyle(thenStrip).display !== 'none') ? thenStrip.getBoundingClientRect() : null;
            if (rThen && rThen.height > 0 && rThen.bottom > topEdge) {
                topEdge = rThen.bottom;
            }

            const sheet = (isSheetLayout() && document.body.classList.contains('navigation-active'))
                ? document.getElementById('bottomStatusPill')
                : (document.getElementById('bottomStatusPill') || document.getElementById('directionsCard'));
            const rSheet = (sheet && getComputedStyle(sheet).display !== 'none') ? sheet.getBoundingClientRect() : null;
            const bottomEdge = (rSheet && rSheet.height > 0) ? rSheet.top : vh;

            if (isSheetLayout()) {
                // Visible height between bottom of banner (including Then strip) and top of bottom bar
                const visibleHeight = Math.max(100, bottomEdge - topEdge);
                // Center MapLibre pointer at 65% of visible map height:
                // padTop + (vh - padTop - padBottom)/2 = topEdge + 0.65 * visibleHeight
                const padTop = Math.round(topEdge + 0.30 * visibleHeight);
                const padBottom = Math.round(vh - bottomEdge);
                return { top: padTop, bottom: padBottom, left: 0, right: 0 };
            } else {
                const sidebar = document.getElementById('activeNavPanel') || document.querySelector('.active-nav-panel') || document.getElementById('plannerSidebar');
                let leftEdge = 0;
                if (sidebar && getComputedStyle(sidebar).display !== 'none') {
                    const rSidebar = sidebar.getBoundingClientRect();
                    if (rSidebar.width > 0) leftEdge = rSidebar.right;
                }
                const padLeft = Math.round(leftEdge);
                const padRight = 0;
                const baseTopPadding = topEdge + 16;
                const baseBottomPadding = (vh - bottomEdge) + 16;
                // In the tilted journey view put you a little below the middle, so more road ahead shows
                const navTilt = document.body.classList.contains('navigation-active') ? 0.22 * Math.max(0, vh - baseTopPadding - baseBottomPadding) : 0;
                const padTop = Math.round(baseTopPadding + navTilt);
                const padBottom = Math.round(baseBottomPadding);
                return { top: padTop, bottom: padBottom, left: padLeft, right: padRight };
            }
        }
        window.computeCameraPadding = computeCameraPadding;

        // Clear space kept around origin and destination in route preview. The destination
        // pin is anchored at its tip and stands 36px above the point, so the top edge also
        // reserves the pin height to keep its head out from under the top bar.
        const PREVIEW_EDGE_MARGIN = 28;
        const DEST_PIN_HEIGHT = 36;

        function computePreviewPadding() {
            const vw = window.innerWidth;
            const vh = window.innerHeight;

            const topBar = document.getElementById('mapTopBar');
            const rTop = (topBar && getComputedStyle(topBar).display !== 'none') ? topBar.getBoundingClientRect() : null;
            const topEdge = (rTop && rTop.bottom > 0) ? rTop.bottom : 110;

            const sheet = document.getElementById('directionsCard');

            if (isSheetLayout()) {
                let sheetTop = vh;
                if (sheet && getComputedStyle(sheet).display !== 'none') {
                    let sheetY = 0;
                    const m = sheet.style.transform?.match(/translateY\(([-\d.]+)px\)/);
                    if (m) {
                        sheetY = parseFloat(m[1]);
                    } else if (typeof getSheetNaturalTranslate === 'function') {
                        sheetY = getSheetNaturalTranslate();
                    }
                    sheetTop = sheet.offsetTop + sheetY;
                }
                const visibleHeight = sheetTop - topEdge;
                const padTop = Math.round(topEdge) + PREVIEW_EDGE_MARGIN + DEST_PIN_HEIGHT;
                const padBottom = Math.round(vh - sheetTop) + PREVIEW_EDGE_MARGIN;
                return { top: padTop, bottom: padBottom, left: PREVIEW_EDGE_MARGIN, right: PREVIEW_EDGE_MARGIN, visibleHeight, sheetTop, topEdge };
            } else {
                const sheetRight = (sheet && getComputedStyle(sheet).display !== 'none') ? sheet.getBoundingClientRect().right : 340;
                return {
                    top: Math.round(topEdge) + PREVIEW_EDGE_MARGIN + DEST_PIN_HEIGHT,
                    bottom: 40,
                    left: Math.round(sheetRight) + PREVIEW_EDGE_MARGIN,
                    right: 40,
                    visibleHeight: vh - topEdge - 40,
                    sheetTop: vh,
                    topEdge
                };
            }
        }
        window.computePreviewPadding = computePreviewPadding;

        function fitRoutePreviewBounds(duration = 300) {
            // Requirement 4: Do not move the camera in navigation mode; this is preview only.
            if (!map || isTrackingArrival || document.body.classList.contains('navigation-active')) return;
            if (!selectedCoords.origin || !selectedCoords.destination) return;

            const bounds = new maplibregl.LngLatBounds();
            if (selectedCoords.origin) bounds.extend(toLngLat(selectedCoords.origin));
            if (selectedCoords.destination) bounds.extend(toLngLat(selectedCoords.destination));
            if (walkRouteGeojson && Array.isArray(walkRouteGeojson.coordinates)) {
                walkRouteGeojson.coordinates.forEach(c => bounds.extend([c[1], c[0]]));
            }
            if (transitRouteGeojson && Array.isArray(transitRouteGeojson.coordinates)) {
                transitRouteGeojson.coordinates.forEach(c => bounds.extend([c[1], c[0]]));
            }
            // Terminal choice on tablet / desktop: only include the selected terminal in view bounds
            try {
                if (terminalTC && terminalTC.choices && terminalTC.choices[transitSelected]) {
                    const c = terminalTC.choices[transitSelected];
                    bounds.extend([c.pt[1], c.pt[0]]);
                }
            } catch (_) { /* not set up yet */ }
            if (bounds.isEmpty()) return;

            window._calzadaLastPreviewBounds = bounds;
            window._calzadaPreviewRouteBounds = bounds;

            const pad = computePreviewPadding();

            // Requirement 2: If the visible map height is under 160px (sheet fully expanded),
            // do not fit; refit when the user lowers the sheet.
            if (isSheetLayout() && pad.visibleHeight < 160) {
                return;
            }

            const cleanPadding = { top: pad.top, bottom: pad.bottom, left: pad.left, right: pad.right };
            window._calzadaPreviewPadding = cleanPadding;

            // Fit: ONE easeTo, 300 ms
            const camera = map.cameraForBounds(bounds, {
                padding: cleanPadding,
                maxZoom: 16,
                bearing: 0
            });
            if (camera) {
                map.easeTo({
                    center: camera.center,
                    zoom: camera.zoom,
                    bearing: 0,
                    pitch: 0,
                    duration: prefersReducedMotion() ? 0 : duration
                });
            }
        }
        window.fitRoutePreviewBounds = fitRoutePreviewBounds;

        let selectedMode = 'jeepney';
        let userExplicitMode = false;
        // The user picked Jeepney, but the last trip had no jeepney (no-jeepney barangay) and was shown
        // as a walk: the next trip goes back to Jeepney
        let noJeepOverride = false;

        // Map objects
        let originMarker = null, destMarker = null, userMarker = null, gpsCircle = null;
        let walkPolyline = null, transitPolyline = null, completedTransitPolyline = null;
        let midpointBubbleMarker = null;

        function isMyLocationOrigin() {
            return originPlaceName === 'My Location';
        }

        function createOriginMarker(coords) {
            if (originMarker) { originMarker.remove(); originMarker = null; }
            const oEl = document.createElement('div');
            oEl.className = 'calzada-origin-marker';
            oEl.innerHTML = `<div style="width:16px;height:16px;background:#1C6EF2;border:3px solid white;border-radius:50%;box-shadow:0 2px 8px rgba(28,110,242,0.5);"></div>`;
            originMarker = new maplibregl.Marker({
                element: oEl,
                anchor: 'center'
            }).setLngLat(toLngLat(coords)).addTo(map);
            return originMarker;
        }

        function createDestMarker(coords) {
            if (destMarker) { destMarker.remove(); destMarker = null; }
            const dEl = document.createElement('div');
            dEl.className = 'calzada-dest-marker';
            dEl.innerHTML = `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 0C6.268 0 0 6.268 0 14c0 8.75 14 22 14 22S28 22.75 28 14C28 6.268 21.732 0 14 0z" fill="#ef4444"/>
                <circle cx="14" cy="14" r="6" fill="white"/>
            </svg>`;
            destMarker = new maplibregl.Marker({
                element: dEl,
                anchor: 'bottom'
            }).setLngLat(toLngLat(coords)).addTo(map);
            return destMarker;
        }

        // A category pin standing exactly where the trip starts or ends (e.g. Terminals on, trip to
        // SM Terminal 1) would sit under the red pin / start dot: hide that pin's body and keep its
        // name beside the trip marker (planner.css .czp-at-dest / .czp-at-origin)
        const TRIP_PIN_MATCH_M = 15;
        function syncPinsUnderTripMarkers(el) {
            const near = (pt, lat, lng) => Array.isArray(pt) && pt.length >= 2
                && getHaversineDist(Number(pt[0]), Number(pt[1]), lat, lng) * 1000 <= TRIP_PIN_MATCH_M;
            const els = el ? [el] : document.querySelectorAll('.calzada-custom-marker[data-lat]');
            els.forEach((pin) => {
                const lat = Number(pin.dataset.lat), lng = Number(pin.dataset.lng);
                if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
                const atDest = !!destMarker && near(selectedCoords.destination, lat, lng);
                const atOrigin = !atDest && !!originMarker && near(selectedCoords.origin, lat, lng);
                pin.classList.toggle('czp-at-dest', atDest);
                pin.classList.toggle('czp-at-origin', atOrigin);
            });
        }

        function ensureOriginMarker() {
            syncTripPinsSoon();
            if (isTrackingArrival) return;
            if (isMyLocationOrigin()) {
                if (originMarker) {
                    originMarker.remove();
                    originMarker = null;
                }
                return;
            }
            if (selectedCoords.origin && Array.isArray(selectedCoords.origin) && selectedCoords.origin.length >= 2) {
                if (!originMarker) {
                    createOriginMarker(selectedCoords.origin);
                } else {
                    originMarker.setLngLat(toLngLat(selectedCoords.origin));
                    if (!originMarker.getElement()?.parentNode) {
                        originMarker.addTo(map);
                    }
                }
            } else if (originMarker) {
                originMarker.remove();
                originMarker = null;
            }
        }

        // After the marker below is added or removed
        function syncTripPinsSoon() { setTimeout(() => syncPinsUnderTripMarkers(), 0); }

        function ensureDestMarker() {
            syncTripPinsSoon();
            if (isTrackingArrival) return;
            if (selectedCoords.destination && Array.isArray(selectedCoords.destination) && selectedCoords.destination.length >= 2) {
                if (!destMarker) {
                    createDestMarker(selectedCoords.destination);
                } else {
                    destMarker.setLngLat(toLngLat(selectedCoords.destination));
                    if (!destMarker.getElement()?.parentNode) {
                        destMarker.addTo(map);
                    }
                }
            } else if (destMarker) {
                destMarker.remove();
                destMarker = null;
            }
        }

        // =============================================
        // CATEGORY FILTER PILLS & MAP PLACES CONTROLLER
        // =============================================

        // Category metadata: icon, color, label mappings
        // Category pins: one flat color per category + a Tabler line icon (same icon set as the
        // category sheet in planner-category.js). Colors are picked to stay apart from each other
        // and readable as text on the light map.
        const PIN_ICONS = {
            malls: 'M3 21l18 0M3 7v1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1m0 1a3 3 0 0 0 6 0v-1h-18l2 -4h14l2 4M5 21l0 -10.15M19 21l0 -10.15M9 21v-4a2 2 0 0 1 2 -2h2a2 2 0 0 1 2 2v4',
            eateries: 'M19 3v12h-5c-.023 -3.681 .184 -7.406 5 -12zm0 12v6h-1v-3m-10 -14v17m-3 -17v3a3 3 0 1 0 6 0v-3',
            schools: 'M22 9l-10 -4l-10 4l10 4l10 -4v6M6 10.6v5.4a6 3 0 0 0 12 0v-5.4',
            terminals: 'M6 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M14 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 17v-11a1 1 0 0 1 1 -1h14a1 1 0 0 1 1 1v11h-2m-4 0h-4M4 11h16M8 5v6M16 5v6',
            coffee: 'M3 14c.83 .642 2.077 1.017 3.5 1c1.423 .017 2.67 -.358 3.5 -1c.83 -.642 2.077 -1.017 3.5 -1c1.423 -.017 2.67 .358 3.5 1M8 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2M12 3a2.4 2.4 0 0 0 -1 2a2.4 2.4 0 0 0 1 2M3 10h14v5a6 6 0 0 1 -6 6h-2a6 6 0 0 1 -6 -6v-5zM16.746 16.726a3 3 0 1 0 .252 -5.555',
            government: 'M5 5a5 5 0 0 1 7 0a5 5 0 0 0 7 0v9a5 5 0 0 1 -7 0a5 5 0 0 0 -7 0v-9zM5 21v-7',
            health: 'M8 8v-2a2 2 0 0 1 2 -2h4a2 2 0 0 1 2 2v2M6 8h12a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM10 14h4M12 12v4',
            banks: 'M3 21h18M3 10h18M5 6l7 -3l7 3M4 10v11M20 10v11M8 14v3M12 14v3M16 14v3',
            hotels: 'M5 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M22 17v-3h-20M2 8v9M12 14h10v-2a3 3 0 0 0 -3 -3h-7v5z',
            establishments: 'M6.331 8h11.339a2 2 0 0 1 1.977 2.304l-1.255 8.152a3 3 0 0 1 -2.966 2.544h-6.852a3 3 0 0 1 -2.965 -2.544l-1.255 -8.152a2 2 0 0 1 1.977 -2.304zM9 11v-5a3 3 0 0 1 6 0v5',
            pin: 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z'
        };
        const CATEGORY_META = {
            malls: { icon: 'malls', color: '#D6336C', label: 'Mall' },
            eateries: { icon: 'eateries', color: '#E8590C', label: 'Eatery' },
            schools: { icon: 'schools', color: '#2F9E44', label: 'School' },
            terminals: { icon: 'terminals', color: '#378ADD', label: 'Terminal' },
            Terminal: { icon: 'terminals', color: '#378ADD', label: 'Terminal' },
            Stop: { icon: 'pin', color: '#64748B', label: 'Transit Stop' },
            coffee: { icon: 'coffee', color: '#8B5E3C', label: 'Coffee Shop' },
            government: { icon: 'government', color: '#495057', label: 'Government & Landmark' },
            health: { icon: 'health', color: '#E03131', label: 'Health' },
            banks: { icon: 'banks', color: '#0C8599', label: 'Bank' },
            hotels: { icon: 'hotels', color: '#AE3EC9', label: 'Hotel' },
            establishments: { icon: 'establishments', color: '#7048E8', label: 'Shop & Service' },
            all: { icon: 'pin', color: '#378ADD', label: 'Place' },
        };

        // Dynamic place coordinates resolver: reads directly from the shared verified places data
        // (window.FALLBACK_PLACES from places-shared.js) by id/slug or name so places.json fixes apply everywhere.
        function resolveSharedCoords(idOrSlug, nameFallback, defaultLat, defaultLng) {
            const list = (typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES)) ? window.FALLBACK_PLACES : [];
            const key = String(idOrSlug || '').trim().toLowerCase();
            const normName = String(nameFallback || '').trim().toLowerCase();
            const found = list.find(p =>
                (p.slug && p.slug.toLowerCase() === key) ||
                (p.id && String(p.id).toLowerCase() === key) ||
                (normName && p.name && p.name.trim().toLowerCase() === normName)
            );
            if (found && found.lat != null && found.lng != null) {
                return { lat: Number(found.lat), lng: Number(found.lng), coord_source: found.coord_source || null };
            }
            return { lat: defaultLat, lng: defaultLng, coord_source: null };
        }

        const CALAMBA_PLACES_RAW = [
            // Malls
            { id: 'sm-calamba', slug: 'sm-city-calamba', name: 'SM City Calamba', category: 'malls', defaultLat: 14.203928, defaultLng: 121.154516, full_address: 'National Highway, Brgy. Uno, Calamba City, Laguna', image_path: '../assets/places/sm-city-calamba/photo.webp' },
            { id: 'puregold-halang', name: 'Puregold – Halang, Calamba', category: 'malls', full_address: 'National Highway, Brgy. Halang, Calamba City, Laguna', image_path: '../assets/places/puregold-halang-calamba/puregold-halang-calamba-1.webp' },
            { id: 'south-supermarket', name: 'South Supermarket', category: 'malls', full_address: 'Manila S Rd, Calamba, 4027 Laguna' },
            // Schools
            { id: 'sti-calamba', name: 'STI College - Calamba', category: 'schools', full_address: 'Manila S Rd, Calamba, 4027 Laguna', image_path: '../assets/places/sti-college/sti-1.webp' },
            { id: 'saint-benilde', name: 'Saint Benilde International School (Calamba), Inc.', category: 'schools', full_address: 'Brgy. Real, Calamba City, Laguna', image_path: '../assets/places/saint-benilde-international-school/saint-benilde-international-school-1.webp' },
            // Terminals
            { id: 'sm-transport-term', name: 'SM Terminal 2', category: 'terminals', full_address: 'SM City Calamba Complex (East Side), Calamba City', image_path: '../assets/places/sm-city-calamba-transport-terminal/sm-city-calamba-transport-terminal-1.webp' },
            { id: 'sm-calamba-inner-rd-terminal', name: 'SM Terminal 1', category: 'terminals', defaultLat: 14.2032625, defaultLng: 121.1547031, full_address: 'SM City Calamba Inner Road (Cinema Side), Brgy. Uno, Calamba City', image_path: '../assets/places/sm-city-calamba/photo.webp' },
            // Eateries
            { id: 'ding-hao', name: 'Ding Hao', category: 'eateries', full_address: 'National Highway, Brgy. Halang, Calamba City', image_path: '../assets/places/ding-hao/ding-hao-1.webp' },
            { id: 'uncle-johns', name: "Uncle John's", category: 'eateries', full_address: 'Manila S Rd, Calamba City, Laguna', image_path: '../assets/places/uncle-johns/uncle-johns-1.webp' },
            { id: 'teng-tengs', name: "Teng-Teng's", category: 'eateries', full_address: 'Calamba City, Laguna', image_path: '../assets/places/teng-tengs/teng-tengs-1.webp' },
            { id: 'mariz-food-town', name: 'Mariz Food Town', category: 'eateries', full_address: 'Calamba City, Laguna', image_path: '../assets/places/mariz-food-town/mariz-food-town-1.webp' },
            { id: 'ton-tons-sisig', name: "Ton-Ton's Sisig", category: 'eateries', full_address: 'Calamba City, Laguna', image_path: '../assets/places/ton-tons-sisig/ton-tons-sisig-1.webp' },
            // Establishments
            { id: 'calamba-city-hall', name: 'Calamba City Hall', category: 'government', full_address: 'Bacnotan Rd, Brgy. Real, Calamba City' },
            { id: 'card-sme-bank', name: 'CARD SME Bank – Calamba Branch', category: 'banks', full_address: 'National Highway, Brgy. Real, Calamba City, Laguna', image_path: '../assets/places/card-sme-bank/card-sme-bank-1.webp' },
            { id: 'wilcon-depot', name: 'Wilcon Depot Calamba', category: 'establishments', full_address: 'National Highway, Calamba City, Laguna', image_path: '../assets/places/wilcon-depot-calamba/wilcon-depot-calamba-1.webp' },
            { id: 'barangay-uno-hall', name: 'Barangay Uno Hall, Calamba City', category: 'government', full_address: 'Barangay 1 (Uno), Calamba City, Laguna', image_path: '../assets/places/barangay-uno-hall/barangay-uno-hall-1.webp' },
            { id: 'rj-auto-shop', name: 'RJ Auto Shop', category: 'establishments', full_address: 'Calamba City, Laguna', image_path: '../assets/places/rj-auto-shop/rj-auto-shop-1.webp' },
            { id: 'news-star', name: 'News Star', category: 'establishments', full_address: 'Calamba City, Laguna', image_path: '../assets/places/news-star/news-star-1.webp' },
            // Schools
            { id: 'halang-elementary', name: 'Halang Elementary School', category: 'schools', full_address: 'Brgy. Halang, Calamba City, Laguna', image_path: '../assets/places/halang-elementary-school/halang-elementary-school-1.webp' },
            // Eateries
            { id: 'jollibee-real', name: 'Jollibee – Real, Calamba City', category: 'eateries', full_address: 'National Highway, Brgy. Real, Calamba City, Laguna', image_path: '../assets/places/jollibee-real-calamba/jollibee-real-calamba-1.webp' },
            { id: 'mang-inasal-halang', name: 'Mang Inasal – Halang, Calamba', category: 'eateries', full_address: 'National Highway, Brgy. Halang, Calamba City, Laguna', image_path: '../assets/places/mang-inasal-halang-calamba/mang-inasal-halang-calamba-1.webp' },
            { id: 'creekside-halang', name: 'Creekside Halang', category: 'eateries', full_address: 'Brgy. Halang, Calamba City, Laguna', image_path: '../assets/places/creekside-halang/creekside-halang-1.webp' },
            { id: 'dear-hotpot', name: 'Dear Hotpot – Unlimited Japanese Hotpot', category: 'eateries', full_address: 'Calamba City, Laguna', image_path: '../assets/places/dear-hotpot-unlimited-japanese-hotpot/dear-hotpot-unlimited-japanese-hotpot-1.webp' },
            { id: 'd-fresco', name: "D' Fresco", category: 'eateries', full_address: 'Calamba City, Laguna', image_path: '../assets/places/d-fresco/d-fresco-1.webp' },
            { id: 'rsm-lutong-bahay', name: 'RSM Lutong Bahay – Real, Calamba', category: 'eateries', full_address: 'Brgy. Real, Calamba City, Laguna', image_path: '../assets/places/rsm-lutong-bahay-real-calamba/rsm-lutong-bahay-real-calamba-1.webp' },
            // Coffee Shops
            { id: 'krav-cafe', name: 'Krav Cafe', category: 'coffee', full_address: 'Calamba City, Laguna', image_path: '../assets/places/krav-cafe/krav-cafe-1.webp' },
            // Establishments
            { id: 'd-and-q', name: 'D & A', category: 'establishments', full_address: 'Calamba City, Laguna', image_path: '../assets/places/d-and-q/d-and-q-1.webp' },
            { id: 'morales-bercasio', name: 'Morales Bercasio', category: 'establishments', full_address: 'Calamba City, Laguna', image_path: '../assets/places/morales-bercasio/morales-bercasio-1.webp' },
        ];

        const CALAMBA_PLACES_FALLBACK = CALAMBA_PLACES_RAW.map(p => {
            const sc = resolveSharedCoords(p.id, p.name, p.defaultLat, p.defaultLng);
            return {
                ...p,
                lat: sc.lat,
                lng: sc.lng,
                ...(sc.coord_source ? { coord_source: sc.coord_source } : {})
            };
        });

        let categoryMarkers = [];

        // 360 Photosphere Links Cache & Integration
        const place360LinksMap = new Map();
        const manifestNodesMap = new Map();
        // Reverse index: nodeId -> { placeId, placeName } (used by the category-independent
        // proximity click handler below, so we don't need a place record to show a 360 popup)
        const nodeIdToPlaceMap = new Map();
        let load360LinksPromise = null;

        function load360Links() {
            if (!load360LinksPromise) {
                load360LinksPromise = (async () => {
                    try {
                        const [linksRes, manifestRes] = await Promise.allSettled([
                            fetch('../assets/360/place-links.json', { cache: 'no-cache' }),
                            fetch('../assets/360/manifest.json', { cache: 'no-cache' })
                        ]);
                        if (manifestRes.status === 'fulfilled' && manifestRes.value.ok) {
                            const mData = await manifestRes.value.json();
                            (mData.nodes || []).forEach(n => manifestNodesMap.set(n.id, n));
                        }
                        if (linksRes.status === 'fulfilled' && linksRes.value.ok) {
                            const lData = await linksRes.value.json();
                            (lData.links || []).forEach(link => {
                                if (link.placeId) {
                                    place360LinksMap.set(String(link.placeId).trim(), link);
                                }
                                if (link.placeName) {
                                    place360LinksMap.set(link.placeName.trim().toLowerCase(), link);
                                }
                                if (link.nodeId) {
                                    nodeIdToPlaceMap.set(link.nodeId, { placeId: link.placeId, placeName: link.placeName });
                                }
                            });
                        }
                    } catch (err) {
                        console.warn('[360 Links] Error loading 360 data in planner:', err);
                    }

                    // Once both datasets are in memory, wire up the always-on proximity click
                    // handler so 360 popups no longer depend on a category tab being active.
                    setupGlobal360ProximityClick();
                })();
            }
            return load360LinksPromise;
        }

        // Preload 360 links on startup
        load360Links();

        /**
         * ISSUE FIX: previously, the only way to see a "View 360°" popup was to
         * 1) click a category tab (e.g. "Schools") so its markers render, then
         * 2) click the exact marker.
         * This meant 360 points attached to Eateries/Terminals/etc. (or any spot the
         * user taps that is merely NEAR a 360 node, not exactly on it) were unreachable.
         *
         * This handler listens on the map itself, independent of any category filter,
         * finds the nearest 360 node/place within NEARBY_360_THRESHOLD_METERS of the
         * clicked point, and shows a lightweight popup with the same "View 360°" action.
         */
        const NEARBY_360_THRESHOLD_METERS = 35;
        let global360ClickBound = false;

        function findNearest360Node(lat, lng) {
            let nearest = null;
            let nearestDist = Infinity;
            manifestNodesMap.forEach((node) => {
                const d = getHaversineDist(lat, lng, node.lat, node.lng) * 1000; // km -> m
                if (d < nearestDist) {
                    nearestDist = d;
                    nearest = node;
                }
            });
            if (!nearest || nearestDist > NEARBY_360_THRESHOLD_METERS) return null;
            return { node: nearest, distance: nearestDist };
        }

        function build360OnlyPopupHtml(node, distance, placeInfo) {
            const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
            const photoUrl = `../assets/360/${encodeURIComponent(node.file)}`;
            const placeName = placeInfo && placeInfo.placeName ? placeInfo.placeName : '';
            const title = placeName || node.street || 'Street view';
            const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
            const m = /_(\d{4})(\d{2})\d{2}_/.exec(node.source || '');
            const captured = m && months[parseInt(m[2], 10) - 1] ? `${months[parseInt(m[2], 10) - 1]} ${m[1]}` : '';
            const subParts = [];
            if (placeName && node.street) subParts.push(node.street);
            subParts.push(node.area ? `${node.area}, Calamba` : 'Calamba');
            if (captured) subParts.push(captured);
            const open = `window._open360Viewer('${esc(node.id)}')`;

            return `
            <div class="sv-pop calzada-360-only-popup">
                <button type="button" class="sv-pop-photo" onclick="${open}" aria-label="Open street view">
                    <img src="${photoUrl}" alt="" loading="lazy">
                </button>
                <div class="sv-pop-body">
                    <div class="sv-pop-title">${esc(title)}</div>
                    <div class="sv-pop-sub">${esc(subParts.join(' · '))}</div>
                    <button type="button" class="sv-pop-btn" onclick="${open}">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"/>
                            <path d="M3.6 9h16.8M3.6 15h16.8"/>
                            <path d="M11.5 3a17 17 0 0 0 0 18M12.5 3a17 17 0 0 1 0 18"/>
                        </svg>
                        <span>Open street view</span>
                    </button>
                </div>
            </div>
        `;
        }

        function setupGlobal360ProximityClick() {
            if (global360ClickBound || !map) return;
            global360ClickBound = true;

            map.on('click', (e) => {
                // No 360° street view during a journey: the map is for following the trip
                if (isTrackingArrival) return;
                // Don't hijack clicks that already landed on an existing marker/popup —
                // those already have their own (richer) popup with the 360 thumbnail.
                const targetEl = e.originalEvent && e.originalEvent.target;
                if (targetEl && targetEl.closest && (targetEl.closest('.calzada-custom-marker') || targetEl.closest('.maplibregl-popup'))) {
                    return;
                }

                const { lat, lng } = e.lngLat;
                const match = findNearest360Node(lat, lng);
                if (!match) return; // nothing 360-capable close enough to this tap

                const placeInfo = nodeIdToPlaceMap.get(match.node.id);

                // Close any existing plain popups before opening this one
                document.querySelectorAll('.calzada-360-only-popup').forEach(p => {
                    const wrap = p.closest('.maplibregl-popup');
                    if (wrap) wrap.remove();
                });

                new maplibregl.Popup({
                    offset: [0, -4],
                    closeButton: true,
                    maxWidth: '280px',
                    className: 'calzada-maplibre-popup calzada-sv-popup'
                })
                    .setLngLat([match.node.lng, match.node.lat])
                    .setHTML(build360OnlyPopupHtml(match.node, match.distance, placeInfo))
                    .addTo(map);
            });
        }

        function getPlace360Link(place) {
            if (!place) return null;
            if (place.id && place360LinksMap.has(String(place.id).trim())) {
                return place360LinksMap.get(String(place.id).trim());
            }
            if (place.name && place360LinksMap.has(place.name.trim().toLowerCase())) {
                return place360LinksMap.get(place.name.trim().toLowerCase());
            }
            return null;
        }

        // Builds one category pin (existing pin design). Tapping it selects the place in the
        // category results (planner-category.js); no MapLibre popup anymore.
        function buildCategoryPlaceMarker(place) {
            if (!place) return null;
            const meta = CATEGORY_META[place.category] || CATEGORY_META[String(place.category || '').toLowerCase()] || CATEGORY_META.all;
            const lat = parseFloat(place.lat);
            const lng = parseFloat(place.lng);
            if (isNaN(lat) || isNaN(lng)) return null;

            const iconEl = document.createElement('div');
            iconEl.className = 'calzada-custom-marker';
            iconEl.setAttribute('role', 'button');
            iconEl.setAttribute('tabindex', '0');
            iconEl.setAttribute('aria-label', place.name || 'Place');
            if (place.slug) iconEl.dataset.slug = place.slug;
            iconEl.dataset.lat = String(lat);
            iconEl.dataset.lng = String(lng);

            iconEl.style.setProperty('--pin-color', meta.color);
            const wrapper = document.createElement('div');
            wrapper.className = 'calzada-pin-wrapper';
            const ring = document.createElement('span');
            ring.className = 'czc-ring';
            ring.setAttribute('aria-hidden', 'true');
            const body = document.createElement('div');
            body.className = 'calzada-pin-body';
            const SVG_NS = 'http://www.w3.org/2000/svg';
            const svg = document.createElementNS(SVG_NS, 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('width', '17');
            svg.setAttribute('height', '17');
            svg.setAttribute('fill', 'none');
            svg.setAttribute('stroke', '#FFFFFF');
            svg.setAttribute('stroke-width', '2.2');
            svg.setAttribute('stroke-linecap', 'round');
            svg.setAttribute('stroke-linejoin', 'round');
            svg.setAttribute('aria-hidden', 'true');
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', PIN_ICONS[meta.icon] || PIN_ICONS.pin);
            svg.appendChild(path);
            body.appendChild(svg);
            // The dot under the pin marks the exact spot
            const dot = document.createElement('span');
            dot.className = 'czp-dot';
            dot.setAttribute('aria-hidden', 'true');
            wrapper.appendChild(ring);
            wrapper.appendChild(body);
            wrapper.appendChild(dot);
            iconEl.appendChild(wrapper);
            // Place name beside the pin; pinDeclutter hides it where it would collide
            if (place.name) {
                const label = document.createElement('span');
                label.className = 'czp-label';
                label.setAttribute('aria-hidden', 'true');
                label.textContent = place.name;
                iconEl.appendChild(label);
            }

            const onPinTap = (e) => {
                if (e && e.stopPropagation) e.stopPropagation();
                // A pin standing in for nearby pins (shows a count): zoom in to separate them first
                if (pinDeclutter.zoomIntoGroup(iconEl)) return;
                if (window.CalzadaPlannerCategory && place.slug) window.CalzadaPlannerCategory.select(place.slug);
            };
            iconEl.addEventListener('click', onPinTap);
            iconEl.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPinTap(e); }
            });
            if (typeof window.bindTap === 'function') window.bindTap(iconEl, onPinTap);

            const marker = new maplibregl.Marker({ element: iconEl, anchor: 'bottom' })
                .setLngLat([lng, lat])
                .addTo(map);
            pinDeclutter.add(marker, iconEl, place.slug || place.name || '');
            syncPinsUnderTripMarkers(iconEl);
            return { marker, el: iconEl };
        }
        window._calzadaBuildPlaceMarker = buildCategoryPlaceMarker;

        /**
         * Category pins overlap where places sit close together (very visible on phones,
         * where the map is zoomed out). Pins closer than a pin's width on screen are grouped:
         * one pin stays visible with a count and tapping it zooms in. When zoomed in far and
         * pins still share a spot (same building), they fan out in a small circle instead.
         * Recomputed on every map move/zoom; the selected pin always stays visible.
         */
        const pinDeclutter = (() => {
            const items = new Set();
            const GROUP_W = 28, GROUP_H = 32;   // pin head is 32 px wide
            // Pin geometry (see .calzada-pin-wrapper in planner.css): anchored at the dot,
            // 46 px tall, head centre 30 px above the anchor; labels start 19 px from the centre line.
            const PIN_HALF_W = 16, PIN_H = 46, HEAD_CY = 30, LABEL_GAP = 19, LABEL_H = 20;
            const FAN_ZOOM = 17.5;    // from here on, fan out instead of grouping
            let raf = 0;

            function add(marker, el, key) {
                const it = { marker, el, key };
                el._declutterItem = it;
                items.add(it);
                schedule();
            }
            function live() {
                const out = [];
                items.forEach(it => {
                    if (!it.el.isConnected) { items.delete(it); return; }
                    out.push(it);
                });
                return out;
            }
            function schedule() {
                if (raf) return;
                raf = requestAnimationFrame(() => { raf = 0; run(); });
            }
            function setCount(el, n) {
                let b = el.querySelector('.czc-pin-count');
                if (n > 1) {
                    if (!b) {
                        b = document.createElement('span');
                        b.className = 'czc-pin-count';
                        b.setAttribute('aria-hidden', 'true');
                        el.appendChild(b);
                    }
                    b.textContent = n > 99 ? '99+' : String(n);
                } else if (b) {
                    b.remove();
                }
            }
            function run() {
                if (!map) return;
                const list = live();
                if (!list.length) return;
                const zoom = map.getZoom();
                const rank = (it) => it.el.classList.contains('czc-pin-selected') ? 0 : 1;
                list.sort((a, b) => rank(a) - rank(b) || String(a.key).localeCompare(String(b.key)));

                const groups = [];
                for (const it of list) {
                    const p = map.project(it.marker.getLngLat());
                    it.pt = p;
                    let g = null;
                    for (const cand of groups) {
                        // pins are 32x38: group when their boxes would visibly overlap
                        if (Math.abs(cand.pt.x - p.x) < GROUP_W && Math.abs(cand.pt.y - p.y) < GROUP_H) { g = cand; break; }
                    }
                    if (g) g.members.push(it);
                    else groups.push({ pt: p, members: [it] });
                }

                const fan = zoom >= FAN_ZOOM;
                for (const g of groups) {
                    const n = g.members.length;
                    g.members.forEach((it, i) => {
                        it.group = g;
                        const leader = i === 0;
                        if (n === 1) {
                            it.marker.setOffset([0, 0]);
                            it.el.classList.remove('czc-pin-grouped', 'czc-pin-hidden');
                            setCount(it.el, 1);
                        } else if (fan) {
                            // Fan out around the shared spot, offset from where each pin actually is
                            const ang = (-Math.PI / 2) + (2 * Math.PI * i) / n;
                            const r = 26 + Math.max(0, n - 3) * 5;
                            const tx = g.pt.x + Math.cos(ang) * r, ty = g.pt.y + Math.sin(ang) * r;
                            it.marker.setOffset([Math.round(tx - it.pt.x), Math.round(ty - it.pt.y)]);
                            it.el.classList.remove('czc-pin-grouped', 'czc-pin-hidden');
                            setCount(it.el, 1);
                        } else {
                            it.marker.setOffset([0, 0]);
                            it.el.classList.toggle('czc-pin-hidden', !leader);
                            it.el.classList.toggle('czc-pin-grouped', leader);
                            setCount(it.el, leader ? n : 1);
                        }
                    });
                }
                placeLabels(list);
            }
            // Names go to the right of a pin, or to the left if the right is taken; a name that
            // would cover another pin or name is hidden (the selected pin is placed first).
            function placeLabels(list) {
                const shown = list.filter(it => !it.el.classList.contains('czc-pin-hidden'));
                const boxes = [];
                const pos = new Map();
                shown.forEach(it => {
                    const off = it.marker.getOffset ? it.marker.getOffset() : { x: 0, y: 0 };
                    const x = it.pt.x + (off.x || 0), y = it.pt.y + (off.y || 0);
                    pos.set(it, { x, y });
                    boxes.push({ x1: x - PIN_HALF_W, x2: x + PIN_HALF_W, y1: y - PIN_H, y2: y, owner: it });
                });
                const hits = (r, self) => boxes.some(b => b.owner !== self &&
                    r.x1 < b.x2 && r.x2 > b.x1 && r.y1 < b.y2 && r.y2 > b.y1);
                list.forEach(it => {
                    const label = it.el.querySelector('.czp-label');
                    if (!label) return;
                    const p = pos.get(it);
                    if (!p || it.el.classList.contains('czc-pin-grouped')) {
                        it.el.classList.add('czp-nolabel');
                        return;
                    }
                    if (!it.lw) it.lw = label.offsetWidth;
                    const w = it.lw || 0;
                    const cy = p.y - HEAD_CY;
                    // the selected pin's ring is wider: its name sits 10 px further out
                    const gap = LABEL_GAP + (it.el.classList.contains('czc-pin-selected') ? 10 : 0);
                    const right = { x1: p.x + gap, x2: p.x + gap + w, y1: cy - LABEL_H / 2, y2: cy + LABEL_H / 2 };
                    const left = { x1: p.x - gap - w, x2: p.x - gap, y1: right.y1, y2: right.y2 };
                    let side = null;
                    if (!w) side = null;
                    else if (!hits(right, it)) side = right;
                    else if (!hits(left, it)) side = left;
                    it.el.classList.toggle('czp-nolabel', !side);
                    it.el.classList.toggle('czp-label-left', side === left);
                    if (side) boxes.push(Object.assign({ owner: it }, side));
                });
            }
            // Returns true when the tap was used to zoom into a group
            function zoomIntoGroup(el) {
                const it = el && el._declutterItem;
                if (!it || !it.group || it.group.members.length < 2 || !el.classList.contains('czc-pin-grouped')) return false;
                const b = new maplibregl.LngLatBounds();
                it.group.members.forEach(m => b.extend(m.marker.getLngLat()));
                const sheetH = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--czc-sheet-h')) || 0;
                const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                try {
                    map.fitBounds(b, {
                        padding: { top: 150, bottom: Math.max(60, sheetH + 40), left: 60, right: 80 },
                        maxZoom: Math.max(FAN_ZOOM + 0.5, Math.min(19, map.getZoom() + 2)),
                        duration: reduced ? 0 : 450
                    });
                } catch (_) {}
                return true;
            }
            return { add, schedule, zoomIntoGroup };
        })();
        window._calzadaPinDeclutter = pinDeclutter;
        if (map) {
            map.on('move', pinDeclutter.schedule);
            map.on('zoom', pinDeclutter.schedule);
            map.on('resize', pinDeclutter.schedule);
        }

        function renderPlacesOnMap(places) {
            categoryMarkers.forEach(m => m.remove());
            categoryMarkers = [];
            const bySlug = {};
            (places || []).forEach(place => {
                const entry = buildCategoryPlaceMarker(place);
                if (!entry) return;
                categoryMarkers.push(entry.marker);
                if (place.slug) bySlug[place.slug] = entry;
            });
            return bySlug;
        }

        // Places of a category: prefers live pickerKnownPlaces (from /api/places) if available, falling back to window.FALLBACK_PLACES
        function getCategoryPlaces(category) {
            if (!category || category === 'none') return [];
            const shared = Array.isArray(window.FALLBACK_PLACES) && window.FALLBACK_PLACES.length
                ? window.FALLBACK_PLACES
                : (typeof CALAMBA_PLACES_FALLBACK !== 'undefined' ? CALAMBA_PLACES_FALLBACK : []);
            const sourcePool = (pickerKnownPlaces && pickerKnownPlaces.length > 0) ? pickerKnownPlaces : shared;
            const cat = String(category).toLowerCase();
            const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const seen = new Set();
            return sourcePool.filter(p => {
                const c = String(p.category || '').toLowerCase();
                const matches = (cat === 'all') || (cat === 'terminals' ? (c === 'terminals' || c.includes('terminal')) : (c === cat));
                if (!matches) return false;
                const key = norm(p.name);
                if (key && seen.has(key)) return false;
                if (key) seen.add(key);
                return true;
            });
        }

        function renderCategoryPlaces(selectedCategory = 'none') {
            categoryMarkers.forEach(m => m.remove());
            categoryMarkers = [];
            if (!selectedCategory || selectedCategory === 'none') {
                if (window.CalzadaPlannerCategory) window.CalzadaPlannerCategory.hide();
                return;
            }
            const places = getCategoryPlaces(selectedCategory);
            const bySlug = renderPlacesOnMap(places);
            if (window.CalzadaPlannerCategory) window.CalzadaPlannerCategory.show(selectedCategory, places, bySlug);
        }

        // Category Filter Segmented Control & Contextual Clear Logic
        const categoryBar = document.getElementById('mapCategoryBar');
        const categoryScrollWrapper = document.getElementById('categoryScrollWrapper');
        const catClearBtn = document.getElementById('mapCatClearBtn');
        const catFadeOverlay = document.getElementById('categoryScrollFade');
        const chipHighlight = document.getElementById('chipHighlight');

        if (categoryBar) {
            const segments = categoryBar.querySelectorAll('.map-segment-btn');

            // ── Single Sliding Highlight Element ──────────────────────────────────
            function moveHighlightTo(chipElement) {
                if (!chipHighlight || !chipElement) return;
                chipHighlight.style.left = chipElement.offsetLeft + 'px';
                chipHighlight.style.width = chipElement.offsetWidth + 'px';
                chipHighlight.style.opacity = '1';
            }

            function hideHighlight() {
                if (!chipHighlight) return;
                chipHighlight.style.opacity = '0';
            }

            // Dynamic mask edge fade based on scroll position (only on sides with more content)
            const updateCategoryScrollFade = () => {
                if (!categoryScrollWrapper || !categoryBar) return;
                const maxScroll = categoryBar.scrollWidth - categoryBar.clientWidth;
                if (maxScroll <= 2) {
                    categoryScrollWrapper.classList.remove('has-more-start', 'has-more-end');
                    updateCatNav();
                    return;
                }
                const scrollLeft = categoryBar.scrollLeft;
                const hasStart = scrollLeft > 3;
                const hasEnd = scrollLeft < maxScroll - 3;
                categoryScrollWrapper.classList.toggle('has-more-start', hasStart);
                categoryScrollWrapper.classList.toggle('has-more-end', hasEnd);
                updateCatNav();
            };

            // › arrow (phones): pages the strip forward; at the end it turns around and goes back
            // to the first category. The pill itself starts at the left edge, no ‹ arrow.
            const catNextBtn = document.getElementById('catNextBtn');
            const catNavLabel = (back) => {
                const key = back ? 'planner.cat_back' : 'planner.cat_more';
                const v = typeof t === 'function' ? t(key) : '';
                return v && v !== key ? v : (back ? 'Back to first categories' : 'More categories');
            };
            function updateCatNav() {
                if (!catNextBtn) return;
                const maxScroll = categoryBar.scrollWidth - categoryBar.clientWidth;
                const overflow = maxScroll > 2;
                catNextBtn.hidden = !overflow;
                const atEnd = overflow && categoryBar.scrollLeft >= maxScroll - 3;
                if (catNextBtn.classList.contains('is-back') !== atEnd) {
                    catNextBtn.classList.toggle('is-back', atEnd);
                    const label = catNavLabel(atEnd);
                    catNextBtn.setAttribute('aria-label', label);
                    catNextBtn.setAttribute('title', label);
                }
            }
            const stepCategories = () => {
                const maxScroll = categoryBar.scrollWidth - categoryBar.clientWidth;
                if (categoryBar.scrollLeft >= maxScroll - 3) {
                    categoryBar.scrollTo({ left: 0, behavior: 'smooth' });
                    return;
                }
                const chips = [...categoryBar.querySelectorAll('.map-segment-btn')];
                const right = categoryBar.scrollLeft + categoryBar.clientWidth;
                // Page forward: the first chip that is cut off on the right becomes the first chip
                const target = chips.find(c => c.offsetLeft + c.offsetWidth > right + 2);
                const left = target ? target.offsetLeft - 4 : maxScroll;
                categoryBar.scrollTo({ left: Math.min(maxScroll, Math.max(0, left)), behavior: 'smooth' });
            };
            if (catNextBtn) catNextBtn.addEventListener('click', stepCategories);
            window.addEventListener('calzada_lang_changed', () => {
                if (!catNextBtn) return;
                const label = catNavLabel(catNextBtn.classList.contains('is-back'));
                catNextBtn.setAttribute('aria-label', label);
                catNextBtn.setAttribute('title', label);
            });

            // Standard scroll event listener
            categoryBar.addEventListener('scroll', updateCategoryScrollFade, { passive: true });
            if (window.ResizeObserver) {
                new ResizeObserver(updateCategoryScrollFade).observe(categoryBar);
            }
            window.addEventListener('resize', () => {
                updateCategoryScrollFade();
                const activeBtn = categoryBar.querySelector('.map-segment-btn.active');
                if (activeBtn) {
                    moveHighlightTo(activeBtn);
                }
            }, { passive: true });

            // Wheel handler: support trackpad and mouse-wheel horizontal scrolling in desktop/emulation mode
            categoryBar.addEventListener('wheel', (e) => {
                if (e.deltaX === 0 && Math.abs(e.deltaY) > 0) {
                    const maxScroll = categoryBar.scrollWidth - categoryBar.clientWidth;
                    if (maxScroll > 2) {
                        categoryBar.scrollLeft += e.deltaY;
                        e.preventDefault();
                    }
                }
            }, { passive: false });

            // Initial check and deferred checks for layout/webfonts settling
            updateCategoryScrollFade();
            const initialActive = categoryBar.querySelector('.map-segment-btn.active');
            if (initialActive) {
                moveHighlightTo(initialActive);
            } else {
                hideHighlight();
            }

            const setCategoryActive = (category) => {
                let activeChip = null;
                segments.forEach(btn => {
                    const btnCat = btn.getAttribute('data-category');
                    if (btnCat === category && category !== 'none') {
                        btn.classList.add('active');
                        btn.setAttribute('aria-selected', 'true');
                        activeChip = btn;
                    } else {
                        btn.classList.remove('active');
                        btn.setAttribute('aria-selected', 'false');
                    }
                });

                // Count badge on the active chip ("Malls 3")
                segments.forEach(btn => {
                    const badge = btn.querySelector('.czc-count');
                    if (badge && btn !== activeChip) badge.remove();
                });
                if (activeChip) {
                    let badge = activeChip.querySelector('.czc-count');
                    if (!badge) {
                        badge = document.createElement('span');
                        badge.className = 'czc-count';
                        activeChip.appendChild(badge);
                    }
                    badge.textContent = String(getCategoryPlaces(category).length);
                }

                if (activeChip) {
                    moveHighlightTo(activeChip);
                    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                    activeChip.scrollIntoView({ inline: 'nearest', block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
                } else {
                    hideHighlight();
                }

                if (catClearBtn) {
                    if (activeChip) {
                        catClearBtn.classList.add('visible');
                    } else {
                        catClearBtn.classList.remove('visible');
                    }
                }

                // Recalculate fade overlay visibility in case Clear button appearing/disappearing resized the container
                requestAnimationFrame(updateCategoryScrollFade);

                renderCategoryPlaces(activeChip ? category : 'none');
            };

            segments.forEach(btn => {
                btn.addEventListener('click', () => {
                    const wasActive = btn.classList.contains('active');
                    if (wasActive) {
                        // Toggle off if already active
                        setCategoryActive('none');
                    } else {
                        const cat = btn.getAttribute('data-category') || 'none';
                        setCategoryActive(cat);
                    }
                });
            });

            if (catClearBtn) {
                catClearBtn.addEventListener('click', (e) => {
                    e.preventDefault();
                    setCategoryActive('none');
                });
            }
            window._calzadaClearCategory = () => setCategoryActive('none');
        }

        // Initial load: do NOT render any category markers on the map
        renderCategoryPlaces('none');

        // Routing State
        let currentWalkDist = 0, currentWalkDur = 0, currentTransitDist = 0, currentTransitDur = 0;
        let currentFare = 0;
        // Expected wait where the jeep is boarded, already inside currentTransitDur: minutes, and the
        // range from the route data (a terminal where jeeps leave when full), else null
        let currentWaitMin = 3, currentWaitRange = null;
        let walkRouteGeojson = null, transitRouteGeojson = null;
        // Curated jeepney routes (js/transit-engine.js): the options shown, the one picked, and for a
        // trip with a transfer the part after the first jeep (pendingTransfer). The planner routes one
        // jeep at a time; at the transfer stop the trip is re-computed from there (priorTrip keeps the
        // legs already done, so the saved trip has them all).
        let transitOptions = [];
        let transitSelected = 0;
        let transitODKey = null;
        let pendingTransfer = null;
        let priorTrip = null;
        let transferPreferred = null;
        let transferRecomputing = false;
        // Terminal choice (destination in Real / Halang): the engine's choices (terminalTC), what a
        // journey needs to switch terminals (terminalTrip), the terminal the user picked for this
        // destination (terminalPinned), the map pins, and the auto-switch state during a journey
        let terminalTC = null;         // { area, radiusM, choices: [{ stopId, name, name_tl, pt, routeIds, option, recommended }] }
        let terminalTrip = null;       // { area, chosenId, hereId, choices: [{ stopId, name, name_tl, pt, routeIds }] }
        let terminalPinned = null;     // { stopId, destKey }
        let terminalPins = [];
        let terminalOldPin = null;
        const terminalAuto = { at: null, hits: 0, atSince: 0, timer: null, rideRoute: null, rideFixes: 0, lastPos: null, lastNear: null, lastSwitchAt: 0, switching: false, lastFix: null };
        let routeLoading = false;    // a route is being computed (the panel shows a skeleton)
        // One route search at a time: a search asked for while one runs (e.g. swap tapped twice, Walk then
        // Jeepney) waits and runs once after it with the places then set; the running one stops drawing
        let routeQueryRunning = null;
        let routeQueryAgain = false;
        let lastPeekTripKey = null;  // phones: the trip the sheet last opened at half height for
        let journeyStartedAt = null; // epoch ms of START JOURNEY; null outside a journey
        let journeyId = null;        // one id per journey, so its trip is saved to the account once
        // 20 characters from the Firestore auto-ID alphabet
        const newJourneyId = () => {
            const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
            const bytes = new Uint8Array(20);
            crypto.getRandomValues(bytes);
            return Array.from(bytes, b => chars[b % chars.length]).join('');
        };
        let currentCorridor = 'unknown'; // FIX: was referenced but never declared

        // ── CONSTANTS ──────────────────────────────────────────────────────────
        // Door-to-door walking pace in town: crossings, waiting for a gap in traffic, heat and
        // crowded sidewalks make it slower than a free walk. 4 km/h = 15 min per km.
        const WALK_SPEED_KPH = 4.0;
        const JEEPNEY_SPEED_KPH = 20;    // avg jeepney speed (km/h)
        const BOARDING_BUFFER_SEC = 180;   // 3-min boarding buffer added to transit ETA
        const STORAGE_KEY = 'calzada_journey';

        // Helper: compute realistic walking duration in minutes from kilometers (minimum 1 min)
        // Helper: deduplicate consecutive identical navigation steps and merge distances
        const deduplicateSteps = (steps) => {
            if (!steps || !steps.length) return [];
            const res = [];
            for (let i = 0; i < steps.length; i++) {
                const curr = steps[i];
                if (res.length > 0) {
                    const prev = res[res.length - 1];
                    const sameType = prev.maneuver?.type === curr.maneuver?.type;
                    const sameMod = (prev.maneuver?.modifier || '') === (curr.maneuver?.modifier || '');
                    const sameName = (prev.name || '').trim().toLowerCase() === (curr.name || '').trim().toLowerCase();
                    const sameMode = prev.mode === curr.mode;
                    if (sameType && sameMod && sameName && sameMode) {
                        prev.distance = (prev.distance || 0) + (curr.distance || 0);
                        continue;
                    }
                }
                res.push({ ...curr });
            }
            return res;
        };

        // Peso amount as shown everywhere in the planner: "₱16", or "₱16.25" when there are centavos
        // One distance format for every label (summary, legs, hints, nav): under 1 km to the
        // nearest 10 m (582 -> 580 m), from 1 km with one decimal (1540 -> 1.5 km)
        function formatDistanceM(m) {
            const v = Math.max(0, Number(m) || 0);
            return v < 1000 ? `${Math.round(v / 10) * 10} m` : `${(v / 1000).toFixed(1)} km`;
        }

        function formatPeso(amount) {
            return window.CalzadaFare ? window.CalzadaFare.formatPeso(amount) : `₱${amount}`;
        }

        // Fare rates: fetch /data/jeepney-fares.json once, early, so the first route already has them
        if (window.CalzadaFare) window.CalzadaFare.load();

        // Helper: update fare display across desktop and mobile navigation cards
        function updatePillFareUI(remFare = null) {
            const fare = (remFare !== null ? remFare : currentFare) + (pendingTransfer ? pendingTransfer.jeep.fare : 0);
            const fareText = selectedMode === 'walking' ? 'Free' : formatPeso(fare);
            const lblText = selectedMode === 'walking' ? 'MODE' : 'PHP';

            document.querySelectorAll('.nav-stat-php, #navPanelFare, #dNavPhp, #pillPhp').forEach(el => {
                el.textContent = fareText;
            });
            document.querySelectorAll('.nav-stat-php-lbl, #navPanelFareLbl, #dNavPhpLbl, #pillPhpLbl').forEach(el => {
                el.textContent = lblText;
            });
        }

        // ── 24-HOUR TIME FORMATTER — no AM/PM ────────────────────────────────────
        function fmt24h(date) {
            if (!date || isNaN(date.getTime())) return '--:--';
            const h = date.getHours().toString().padStart(2, '0');
            const m = date.getMinutes().toString().padStart(2, '0');
            return `${h}:${m}`;
        }

        let currentRemainingDistanceMeters = 0;

        // During a journey the arrival time moves only when the estimate really moved (90 s or more), so
        // it does not flick between two minutes; the minutes left count down from it
        let shownArrivalMs = null;
        function journeyArrivalMs() {
            const est = Date.now() + cachedRemainingSeconds * 1000;
            if (!isTrackingArrival) { shownArrivalMs = null; return est; }
            if (shownArrivalMs === null || Math.abs(est - shownArrivalMs) >= 90 * 1000) shownArrivalMs = est;
            return shownArrivalMs;
        }

        function updateDynamicBottomPill(timeSinceLastMove = 0) {
            const arrivalMs = journeyArrivalMs();
            let mins = Math.ceil(Math.max(0, arrivalMs - Date.now()) / 60000);
            const minText = mins < 1 ? "< 1" : `${mins}`;

            let minColor = '#16181d';
            let minAnim = 'none';
            if (timeSinceLastMove > 900000) {
                minColor = '#ef4444';
                minAnim = 'pulse 2s infinite';
            } else if (timeSinceLastMove > 300000) {
                minColor = '#f59e0b';
                minAnim = 'pulse 2s infinite';
            }

            document.querySelectorAll('.nav-stat-min, #navPanelDuration, #dNavMin, #pillMin').forEach(el => {
                el.textContent = minText;
                el.style.color = minColor;
                el.style.animation = minAnim;
            });

            const d = new Date(arrivalMs);
            const arrivalText = fmt24h(d);
            document.querySelectorAll('.nav-stat-arrival, #navPanelArrival, #dNavArrival, #pillArrival').forEach(el => {
                el.textContent = arrivalText;
            });

            // ── B3 Collapsed Row Elements ──
            const pillRemTime = document.getElementById('pillRemTime');
            if (pillRemTime) {
                pillRemTime.textContent = `${mins} min`;
            }

            const pillRemDist = document.getElementById('pillRemDist');
            if (pillRemDist) {
                let totalRemM = 0;
                if (currentRemainingDistanceMeters > 0) {
                    totalRemM = currentRemainingDistanceMeters;
                } else {
                    totalRemM = (currentWalkDist + currentTransitDist) * 1000;
                }
                pillRemDist.textContent = formatDistanceM(totalRemM);
            }

            // Left line 2: "Arrive 20:24 · Walking · Free" or "Arrive 19:06 · Jeepney · ₱16"
            const arriveLabel = t('planner.arrive_time', { time: arrivalText }) || `Arrive ${arrivalText}`;
            const isWalkOnly = selectedMode === 'walking';
            const modeName = isWalkOnly
                ? (t('planner.nav_walking') || 'Walking')
                : ((isTrackingArrival && journey) ? journeyPhaseLabel() : (t('planner.nav_jeepney') || 'Jeepney'));
            const fareLabel = isWalkOnly
                ? (t('planner.free') || 'Free')
                : formatPeso(currentFare + (pendingTransfer ? pendingTransfer.jeep.fare : 0));

            const pillSubLine = document.getElementById('pillSubLine');
            if (pillSubLine) {
                pillSubLine.textContent = `${arriveLabel} · ${modeName} · ${fareLabel}`;
            }
            const pillArrivalText = document.getElementById('pillArrivalText');
            if (pillArrivalText) pillArrivalText.textContent = arriveLabel;
            const pillModeText = document.getElementById('pillModeText');
            if (pillModeText) pillModeText.textContent = modeName;
            const pillFareText = document.getElementById('pillFareText');
            if (pillFareText) pillFareText.textContent = fareLabel;

            const endBtn = document.getElementById('navEndRouteBtn');
            if (endBtn) {
                const endLabel = t('planner.end_route') || 'End route';
                endBtn.setAttribute('aria-label', endLabel);
                endBtn.setAttribute('title', endLabel);
            }

            const swipeHint = document.getElementById('navSwipeHint');
            if (swipeHint) {
                swipeHint.textContent = t('planner.swipe_up_all_steps') || 'Swipe up for all steps';
            }

            const recenterLabel = document.querySelector('#reCenterBtn .recenter-label');
            if (recenterLabel) {
                recenterLabel.textContent = t('planner.recenter') || 'Re-center';
            }

            // Update CSS variable --bottom-nav-height so Re-center pill sits exactly 12px above bottom bar
            const bottomPill = document.getElementById('bottomStatusPill');
            if (bottomPill && getComputedStyle(bottomPill).display !== 'none') {
                const h = bottomPill.offsetHeight || 108;
                document.documentElement.style.setProperty('--bottom-nav-height', `${h}px`);
            }
        }

        function syncNavDisplays(timeSinceLastMove = 0) {
            updateDynamicBottomPill(timeSinceLastMove);
            updatePillFareUI();
            // The route list's arrival time follows the live estimate during a journey
            if (isTrackingArrival && cachedRemainingSeconds > 0) {
                const arr = fmt24h(new Date(journeyArrivalMs()));
                document.querySelectorAll('.timeline-ring--dest').forEach((ring) => {
                    const cell = ring.closest('.timeline-row')?.querySelector('.timeline-time');
                    if (cell && cell.textContent !== arr) cell.textContent = arr;
                });
            }
        }

        const computeWalkDurationMin = (distKm) => {
            return Math.max(1, Math.round((distKm / WALK_SPEED_KPH) * 60));
        };

        // Real-Time Tracking State
        const GEO_NAV_OPTIONS = { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 };
        let watchId = null;
        let geoRetryTimer = null;
        let geoHealthTimer = null;
        let lastFixAt = 0;
        let lastWatchRestartAt = 0;
        let consecutiveFailures = 0;
        let weakGpsToastHandle = null;
        let hasShownWeakGpsToast = false;
        let hasShownGpsDeniedToast = false;
        let lastOsrmFetchTime = 0;
        let remainingTransitDurationStrRawTimer = null;
        let cachedRemainingSeconds = 0;

        // ── LIVE ETA (js/live-eta.js) ─────────────────────────────────────────
        // Rebuilt from where you are on each leg, the walking pace measured from your GPS, the
        // expected wait at the stop, and how fast the jeep has really been moving. Recomputed every
        // second, so the arrival time keeps moving even when no new GPS fix arrives.
        let liveEta = null;
        let liveEtaSig = '';
        let liveEtaWalkKph = WALK_SPEED_KPH;
        const liveEtaSmoother = window.CalzadaLiveEta ? window.CalzadaLiveEta.createSmoother() : null;

        function liveEtaSignature() {
            const w = walkRouteGeojson?.coordinates || [];
            const j = transitRouteGeojson?.coordinates || [];
            const f = (transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates) || [];
            const head = c => (c && c.length ? `${c[0][0].toFixed(5)},${c[0][1].toFixed(5)}` : '-');
            return [selectedMode, w.length, j.length, f.length, head(w), head(j), head(f), pendingTransfer ? pendingTransfer.extraMin : 0, currentWaitMin].join('|');
        }

        // TomTom's jeep speed with traffic (km/h) for the ride being tracked: from the plan, then the
        // 2-minute refresh. Kept per ride (route + where you get off), so a transfer starts fresh.
        let liveTrafficKph = null; // { key, kph }
        const trafficKphKey = (leg) => (leg ? `${leg.routeId}:${Math.round(leg.alightPos != null ? leg.alightPos : leg.toM)}` : '');
        function currentJeepLeg() {
            const opt = transitOptions && transitOptions[transitSelected];
            return opt && opt.legs ? opt.legs.find((l) => l.type === 'jeep') || null : null;
        }
        function trafficKphForTracking() {
            const leg = currentJeepLeg();
            if (!leg) return null;
            if (liveTrafficKph && liveTrafficKph.key === trafficKphKey(leg)) return liveTrafficKph.kph;
            return leg.trafficLive && leg.trafficKph ? leg.trafficKph : null;
        }

        function resetLiveEta() {
            shownArrivalMs = null;
            liveEta = null;
            liveEtaSig = '';
            if (liveEtaSmoother) liveEtaSmoother.reset();
        }

        function ensureLiveEta() {
            if (!window.CalzadaLiveEta) return null;
            const sig = liveEtaSignature();
            if (liveEta && sig === liveEtaSig) return liveEta;
            // Keep the walking pace we already learned when the route is rebuilt (reroute, transfer)
            if (liveEta) liveEtaWalkKph = liveEta.remaining().walkKph || liveEtaWalkKph;
            const fw = getFinalWalkInfo();
            liveEta = window.CalzadaLiveEta.createTracker({
                walkKph: liveEtaWalkKph,
                jeepKph: JEEPNEY_SPEED_KPH,
                boardingWaitSec: BOARDING_BUFFER_SEC
            });
            const finalWalkCoords = (transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates) || [];
            // The routing server measures from the road points it snapped to. The preview counts the
            // few metres from the origin to the route and from the route to the destination, so the
            // journey does too (otherwise its first estimate is shorter than the preview's).
            const withEnds = (coords, from, to) => {
                const out = Array.isArray(coords) ? coords.slice() : [];
                const far = (a, b) => a && b && getHaversineDist(a[0], a[1], b[0], b[1]) * 1000 > 5;
                if (from && out.length && far(from, out[0])) out.unshift(from);
                if (to && out.length && far(out[out.length - 1], to)) out.push(to);
                return out;
            };
            const isWalkOnlyTrip = selectedMode === 'walking';
            const walkLegCoords = withEnds(walkRouteGeojson?.coordinates || [], selectedCoords.origin,
                isWalkOnlyTrip ? selectedCoords.destination : null);
            const finalLegCoords = fw.finalWalkM > 0 ? withEnds(finalWalkCoords, null, selectedCoords.destination) : [];
            liveEta.setLegs({
                walkOnly: isWalkOnlyTrip,
                walk: walkLegCoords,
                walkFallbackM: currentWalkDist * 1000,
                jeep: transitRouteGeojson?.coordinates || [],
                jeepFallbackM: currentTransitDist * 1000,
                finalWalk: finalLegCoords,
                finalWalkFallbackM: fw.finalWalkM || 0,
                extraSec: pendingTransfer ? pendingTransfer.extraMin * 60 : 0,
                waitSec: isWalkOnlyTrip ? 0 : currentWaitMin * 60,
                startLeg: activeLegIndex
            });
            liveEtaSig = sig;
            // The jeep part goes at TomTom's speed with traffic when known (like the plan before Start)
            const tk = trafficKphForTracking();
            if (tk && liveEta.setTrafficKph) liveEta.setTrafficKph(tk);
            if (liveEtaSmoother) liveEtaSmoother.reset();
            return liveEta;
        }

        // fix: { lat, lng, speed } from a GPS update, or nothing for the once-a-second refresh
        let liveEtaPaused = false; // true while a mid-journey mode switch is planning the new route

        function liveEtaTick(fix) {
            if (liveEtaPaused) return true; // keep showing the last estimate until the new route is ready
            const tracker = ensureLiveEta();
            if (!tracker) return false;
            const now = Date.now();
            // The journey state says which part of the trip this is (walking, waiting, riding, last walk)
            if (journey && tracker.setPhase) tracker.setPhase(journeyPhase, journeyPhase === 'waiting' && journey.since ? journey.since : now);
            if (fix) tracker.onFix({ lat: fix.lat, lng: fix.lng, speed: fix.speed, t: now, legHint: activeLegIndex });
            const r = tracker.remaining(now);
            cachedRemainingSeconds = liveEtaSmoother ? liveEtaSmoother.next(r.seconds, now) : r.seconds;
            currentRemainingDistanceMeters = r.meters;
            return true;
        }
        let countdownInterval = null;
        let activeLegIndex = 0;      // FIX ∗2: declared here to prevent ReferenceError
        let boardingMarker = null;   // FIX ∗8: tracked for cleanup
        let trackedCoordinates = [];
        let completedCoords = [];
        let lastMovementTimestamp = Date.now();
        let lastValidPosition = null;
        let prevNavFix = null;       // previous raw fix { lat, lng, t }: speed when the phone gives none
        let deviationTimer = null;

        // ── JOURNEY STATE (js/journey-state.js) ─────────────────────────────────
        // One state for the whole journey screen: walking, waiting, riding, final_walk. It follows
        // the speed and position on the jeep line, so a jeep flagged anywhere on its route is picked
        // up; the map pointer, the next direction, the itinerary, the status line and the arrival
        // time all follow it. Without journey-state.js the old position-only rules below still run.
        const JOURNEY_APPROACH_M = 1500; // the jeep's road behind the boarding point (it can be flagged earlier)
        let journey = null;
        let journeySig = '';
        let journeyPhase = 'walking';
        let journeyLast = null;          // last result of journey.onFix
        let journeyRestore = null;       // snapshot saved with the journey (reload), used once
        let journeyKeepState = null;     // the state to keep when the route is rebuilt (a walk reroute)
        let journeyLines = null;         // { walkOnly, walk, jeep, finalWalk, jeepBoardM } given to it
        let journeyStepMap = null;       // per route step: { leg, along }
        let journeyStepKey = '';
        let journeyWaitedMin = null;     // real minutes waited before the jeep moved
        let journeyReplanning = false;
        let journeyLastReplanAt = 0;
        const JOURNEY_LEG = { walking: 'walk', waiting: 'jeep', riding: 'jeep', final_walk: 'final_walk' };

        const latLngLengthM = (coords) => {
            let m = 0;
            for (let i = 1; i < coords.length; i++) m += getHaversineDist(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]) * 1000;
            return m;
        };
        // The few metres from the origin to the route and from the route to the place count too
        const withRouteEnds = (coords, from, to) => {
            const out = Array.isArray(coords) ? coords.slice() : [];
            const far = (a, b) => a && b && getHaversineDist(a[0], a[1], b[0], b[1]) * 1000 > 5;
            if (from && out.length && far(from, out[0])) out.unshift(from);
            if (to && out.length && far(out[out.length - 1], to)) out.push(to);
            return out;
        };

        function journeySignature() {
            const w = walkRouteGeojson?.coordinates || [];
            const j = transitRouteGeojson?.coordinates || [];
            const f = (transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates) || [];
            const head = c => (c && c.length ? `${c[0][0].toFixed(5)},${c[0][1].toFixed(5)}` : '-');
            const tail = c => (c && c.length ? `${c[c.length - 1][0].toFixed(5)},${c[c.length - 1][1].toFixed(5)}` : '-');
            return [selectedMode, w.length, j.length, f.length, head(w), head(j), head(f), tail(f), pendingTransfer ? pendingTransfer.boardName : ''].join('|');
        }

        function journeyLinesNow() {
            const walkOnly = selectedMode === 'walking';
            const walk = withRouteEnds(walkRouteGeojson?.coordinates || [], selectedCoords.origin, walkOnly ? selectedCoords.destination : null);
            if (walkOnly) return { walkOnly: true, walk, jeep: [], finalWalk: [], jeepBoardM: 0 };
            const planned = transitRouteGeojson?.coordinates || [];
            let jeep = planned.slice();
            let jeepBoardM = 0;
            // A curated route: its road behind the boarding point too, so boarding a jeep before the
            // planned point is still "on the jeep line"
            const tr = transitRouteGeojson;
            const T = window.CalzadaTransit;
            if (tr && tr.curated && tr.routeId && Number.isFinite(tr.boardPos) && planned.length >= 2
                && T && T.isReady && T.isReady() && typeof T.pathOf === 'function') {
                const dir = tr.routeDir === -1 ? -1 : 1;
                const behind = T.pathOf(tr.routeId, tr.boardPos - dir * JOURNEY_APPROACH_M, tr.boardPos);
                if (Array.isArray(behind) && behind.length >= 2) {
                    const len = latLngLengthM(behind);
                    if (len >= 20) { jeep = behind.slice(0, -1).concat(planned); jeepBoardM = len; }
                }
            }
            const fw = getFinalWalkInfo();
            const fwCoords = (transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates || fw.finalWalkCoordinates) || [];
            // With a transfer the last walk ends at the next jeep's stop, not at the place
            const finalWalk = fw.finalWalkM > 0 ? withRouteEnds(fwCoords, null, pendingTransfer ? null : selectedCoords.destination) : [];
            return { walkOnly: false, walk, jeep, finalWalk, jeepBoardM };
        }

        function resetJourney() {
            journey = null;
            journeySig = '';
            journeyLast = null;
            journeyStepMap = null;
            journeyStepKey = '';
            journeyKeepState = null;
            if (!journeyRestore) journeyWaitedMin = null; // a reload keeps the minutes it waited
            journeyPhase = 'walking';
            delete document.body.dataset.journeyPhase;
        }

        function ensureJourney() {
            const J = window.CalzadaJourneyState;
            if (!J || !isTrackingArrival) return null;
            const sig = journeySignature();
            if (journey && sig === journeySig) return journey;
            const prev = journey ? journey.state : null;
            journeyLines = journeyLinesNow();
            // Rebuilt mid-journey: a walk reroute keeps its state; a new plan from a transfer stop or a
            // terminal says where it starts through activeLegIndex (0 = walking, 1 = on the jeep)
            let startState = 'walking';
            if (journeyKeepState) startState = journeyKeepState;
            else if (prev && ((J.LEG_INDEX[prev] >= 1) === (activeLegIndex >= 1))) startState = prev;
            else if (activeLegIndex >= 1) startState = 'riding';
            journeyKeepState = null;
            const T = window.CalzadaTransit;
            journey = J.create({
                walkOnly: journeyLines.walkOnly,
                walk: journeyLines.walk,
                jeep: journeyLines.jeep,
                finalWalk: journeyLines.finalWalk,
                jeepBoardM: journeyLines.jeepBoardM,
                startState,
                // In Uno a jeep is boarded only at a terminal (transit-engine roadBoardingOk)
                canBoardAt: (p) => (T && T.isReady && T.isReady() && T.roadBoardingOk ? T.roadBoardingOk(p) : true)
            });
            if (journeyRestore) { journey.restore(journeyRestore); journeyRestore = null; }
            journeySig = sig;
            journeyStepMap = null;
            journeyStepKey = '';
            setJourneyPhase(journey.state);
            traceLegs();
            return journey;
        }

        function setJourneyPhase(phase) {
            journeyPhase = phase;
            activeLegIndex = phase === 'walking' ? 0 : 1;
            document.body.dataset.journeyPhase = phase;
            if (liveEta && liveEta.setPhase) liveEta.setPhase(phase, phase === 'waiting' && journey && journey.since ? journey.since : Date.now());
        }

        // Which route step each part of the journey is on: steps map to a leg by their order (walk,
        // jeep, last walk) and to metres along it by projecting their point onto that leg's line
        function journeyStepIndexMap() {
            const steps = window.activeRouteSteps || [];
            const first = steps[0] && steps[0].maneuver && steps[0].maneuver.location;
            const key = `${journeySig}|${steps.length}|${first ? first.join(',') : ''}`;
            if (journeyStepMap && journeyStepKey === key) return journeyStepMap;
            let seenJeep = false;
            const last = {};
            journeyStepMap = steps.map((s) => {
                const isJeep = s.mode === 'driving' || s.mode === 'jeepney';
                if (isJeep) seenJeep = true;
                const leg = isJeep ? 'jeep' : (seenJeep ? 'final_walk' : 'walk');
                const loc = s.maneuver && Array.isArray(s.maneuver.location) ? s.maneuver.location : null; // [lng, lat]
                const p = loc && journey ? journey.projectOn(leg, loc[1], loc[0]) : null;
                // Steps keep their order along a leg
                let along = p && p.off < 120 ? p.along : null;
                if (along !== null && last[leg] != null) along = Math.max(along, last[leg]);
                if (along !== null) last[leg] = along;
                return { leg, along };
            });
            journeyStepKey = key;
            return journeyStepMap;
        }

        // The step for where you are: on a state change the first step of the new leg; within a leg the
        // last step whose point is behind you (30 m ahead counts), never going back within the leg
        function syncStepToJourney(stateChanged) {
            if (!journey) return false;
            const steps = window.activeRouteSteps || [];
            if (!steps.length) return false;
            const map = journeyStepIndexMap();
            const legName = JOURNEY_LEG[journeyPhase];
            const idxs = [];
            map.forEach((m, i) => { if (m.leg === legName) idxs.push(i); });
            const cur = window.currentStepIndex || 0;
            let target;
            if (!idxs.length) {
                // e.g. off the jeep with no last walk (it stops at the place): its last step
                if (legName !== 'final_walk') return false;
                target = steps.length - 1;
            } else if (journeyPhase === 'waiting') {
                target = idxs[0];
            } else {
                const legAlong = journey.alongOf(legName);
                target = idxs[0];
                for (const i of idxs) if (map[i].along !== null && map[i].along <= legAlong + 30) target = i;
                const curLeg = map[cur] ? map[cur].leg : null;
                if (!stateChanged && curLeg === legName && target < cur) target = cur;
            }
            if (target !== cur) {
                window.currentStepIndex = target;
                return true;
            }
            return false;
        }

        // Metres left on the current step (to the next step's point, or to the end of the leg)
        function journeyStepRemainingM() {
            if (!journey || !journeyStepMap) return null;
            const idx = window.currentStepIndex || 0;
            const m = journeyStepMap[idx];
            if (!m || m.leg !== JOURNEY_LEG[journeyPhase]) return null;
            const legAlong = journey.alongOf(m.leg);
            const next = journeyStepMap[idx + 1];
            if (next && next.leg === m.leg && next.along !== null) return Math.max(0, next.along - legAlong);
            return Math.max(0, journey.legLength(m.leg) - legAlong);
        }

        function journeyWaitingMin() {
            if (journeyPhase !== 'waiting' || !journey || !journey.since) return 0;
            return Math.max(0, Math.floor((Date.now() - journey.since) / 60000));
        }

        // Status words for the bottom line: "Walking", "Waiting · 6 min", "Riding"
        function journeyPhaseLabel() {
            const tl = transitLang() === 'tl';
            // Short, so the fare after it still fits; the minutes waited are in the banner
            if (journeyPhase === 'waiting') return tl ? 'Naghihintay' : 'Waiting';
            if (journeyPhase === 'riding') return tl ? 'Nakasakay' : 'Riding';
            return t('planner.nav_walking') || 'Walking';
        }

        function journeyOnFix(lat, lng, accuracy, speed, heading) {
            const js = ensureJourney();
            if (!js) return null;
            const r = js.onFix({ t: Date.now(), lat, lng, accuracy, speed });
            journeyLast = r;
            handleJourneyResult(r);
            traceRecord(lat, lng, accuracy, speed, heading, r);
            return r;
        }

        // Once a second: time passes even when a phone standing still sends no fix
        function journeyTick() {
            if (!journey || !isTrackingArrival || liveEtaPaused) return;
            const r = journey.tick(Date.now());
            if (r && r.events.length) {
                journeyLast = r;
                handleJourneyResult(r);
                if (r.changed) updateJourneyLines(r);
            } else if (journeyPhase === 'waiting') {
                updateGuideStepsUI(); // the waiting minutes
            }
        }

        function handleJourneyResult(r) {
            const tl = transitLang() === 'tl';
            for (const e of r.events) {
                if (e.type === 'boarded') journeyWaitedMin = Math.max(0, Math.round((e.waitedSec || 0) / 60));
                if (e.type === 'left_stop') journeyWaitedMin = null;
                if (e.type === 'missed_stop') {
                    const stop = (lastItineraryStops && lastItineraryStops.alightAt) || (transitRouteGeojson && transitRouteGeojson.alightName) || '';
                    showToast(tl ? `Para na! Lumampas ka na sa babaan mo${stop ? ` (${stop})` : ''}.` : `Para na! You passed your stop${stop ? ` (${stop})` : ''}.`, 'info');
                }
                if (e.type === 'wrong_jeep') replanJourneyFromHere();
            }
            if (!r.changed) return;
            setJourneyPhase(r.state);
            if (deviationTimer) { clearTimeout(deviationTimer); deviationTimer = null; }
            lastMatchedSegmentIndex = 0;
            syncStepToJourney(true);
            updateGuideStepsUI();
            if (bottomStatusPill && bottomStatusPill.classList.contains('expanded')) renderExpandedNavTimeline();
            saveJourneyState();
        }

        // On another jeep than planned (moving at jeep speed, off its road): plan again from here
        async function replanJourneyFromHere() {
            if (journeyReplanning || !isTrackingArrival || !currentLocation || Date.now() - journeyLastReplanAt < 120000) return;
            journeyReplanning = true;
            journeyLastReplanAt = Date.now();
            liveEtaPaused = true;
            try {
                selectedCoords.origin = [currentLocation.lat, currentLocation.lng];
                userExplicitMode = true; noJeepOverride = false;
                selectedMode = 'jeepney';
                pendingTransfer = null;
                if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
                updateRouteSource('completed-route', []);
                ensureOriginMarker();
                updateODDisplay();
                activeLegIndex = 0;
                await executeRouteQuery();
                lastMatchedSegmentIndex = 0;
                startActiveJourneyUI();
                resetJourney();
                saveJourneyState();
                showToast(transitLang() === 'tl'
                    ? 'Mukhang ibang jeep ang nasakyan mo. Na-update ang ruta mula rito.'
                    : 'Looks like a different jeep. Route updated from where you are.', 'info');
            } catch (e) {
                console.error('Re-plan from here failed:', e);
            } finally {
                liveEtaPaused = false;
                journeyReplanning = false;
            }
        }

        // The journey's own steps again after a walk reroute (walk, jeep, last walk)
        function rebuildJourneySteps(firstOfLeg) {
            const walkStepsClean = (walkRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'foot' }));
            const transitStepsClean = selectedMode === 'walking' ? [] : (transitRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'driving' }));
            const finalWalkClean = selectedMode === 'walking' ? [] : ((transitRouteGeojson?.finalWalk?.steps || window.finalWalkRouteGeojson?.steps) || []).map(s => ({ ...s, mode: 'foot' }));
            const combined = [...walkStepsClean, ...transitStepsClean, ...finalWalkClean];
            if (!combined.length) return;
            window.activeRouteSteps = deduplicateSteps(combined);
            journeyStepMap = null;
            if (firstOfLeg) {
                const n = walkStepsClean.length, nj = transitStepsClean.length;
                window.currentStepIndex = firstOfLeg === 'final_walk' ? Math.min(window.activeRouteSteps.length - 1, n + nj) : 0;
            }
        }

        // Map lines from the state: done part grey, the rest in its colour
        const lineLengths = new WeakMap();
        function cumOf(coords) {
            let c = lineLengths.get(coords);
            if (!c || c.length !== coords.length) {
                c = [0];
                for (let i = 1; i < coords.length; i++) c.push(c[i - 1] + getHaversineDist(coords[i - 1][0], coords[i - 1][1], coords[i][0], coords[i][1]) * 1000);
                lineLengths.set(coords, c);
            }
            return c;
        }
        // [lat,lng] line split at metres along it, as [lng,lat] lines: [done, ahead]
        function splitLineAt(coords, m) {
            if (!Array.isArray(coords) || coords.length < 2) return [[], []];
            const cum = cumOf(coords);
            const x = Math.max(0, Math.min(cum[cum.length - 1], m));
            let i = 1;
            while (i < cum.length - 1 && cum[i] < x) i++;
            const a = coords[i - 1], b = coords[i];
            const span = cum[i] - cum[i - 1];
            const k = span > 0 ? (x - cum[i - 1]) / span : 0;
            const cut = [a[1] + (b[1] - a[1]) * k, a[0] + (b[0] - a[0]) * k];
            const done = coords.slice(0, i).map(c => [c[1], c[0]]).concat([cut]);
            const ahead = [cut].concat(coords.slice(i).map(c => [c[1], c[0]]));
            return [done, ahead];
        }

        function updateJourneyLines(r) {
            if (!journey || !journeyLines) return;
            const walk = journeyLines.walk;
            const planned = (selectedMode === 'walking') ? [] : (transitRouteGeojson?.coordinates || []);
            const fw = journeyLines.finalWalk;
            const xfer = (pendingTransfer && pendingTransfer.finalWalk && Array.isArray(pendingTransfer.finalWalk.coordinates)) ? pendingTransfer.finalWalk.coordinates.map(c => [c[1], c[0]]) : [];
            const ll = (c) => (c || []).map(p => [p[1], p[0]]);
            const lines = (...ls) => { const out = ls.filter(l => l && l.length >= 2); return out.length > 1 ? out : (out[0] || []); };
            let done = [], walkAhead = [], jeepAhead = [];
            if (journeyPhase === 'walking') {
                const [d, a] = splitLineAt(walk, journey.alongOf('walk'));
                done = [d];
                walkAhead = lines(a, ll(fw), xfer);
                jeepAhead = ll(planned);
            } else if (journeyPhase === 'waiting' || journeyPhase === 'riding') {
                // Along the planned ride (the jeep line may start behind the boarding point)
                const alongPlanned = journeyPhase === 'riding' ? Math.max(0, journey.alongOf('jeep') - (journeyLines.jeepBoardM || 0)) : 0;
                const [d, a] = splitLineAt(planned, alongPlanned);
                done = [ll(walk), alongPlanned > 0 ? d : []];
                walkAhead = lines(ll(fw), xfer);
                jeepAhead = planned.length >= 2 ? a : [];
            } else {
                const [d, a] = splitLineAt(fw, journey.alongOf('final_walk'));
                done = [ll(walk), ll(planned), fw.length >= 2 ? d : []];
                walkAhead = lines(fw.length >= 2 ? a : [], xfer);
                jeepAhead = [];
            }
            updateRouteSource('completed-route', lines(...done));
            updateRouteSource('walk-route', walkAhead);
            updateRouteSource('transit-route', jeepAhead);
        }

        // ── TRIP RECORDER (/planner?trace=1) ────────────────────────────────────
        // For testing the journey rules on real trips: every fix and the state the app chose, kept on
        // this phone only (sessionStorage) and saved as a JSON file when you tap the chip. These are
        // exact positions (RA 10173), so it is off unless the page is opened with ?trace=1, and
        // nothing is ever uploaded. scripts/test-journey-state.mjs replays the file.
        const TRACE_ON = (() => { try { return new URLSearchParams(window.location.search).get('trace') === '1'; } catch (_) { return false; } })();
        const TRACE_KEY = 'calzada_trace';
        let traceData = null;
        let traceChip = null;
        let traceSavedAt = 0;

        function traceEnsure() {
            if (!TRACE_ON) return null;
            if (!traceData) {
                try { traceData = JSON.parse(sessionStorage.getItem(TRACE_KEY) || 'null'); } catch (_) { traceData = null; }
                if (!traceData || traceData.journeyId !== journeyId) {
                    traceData = { v: 1, journeyId, startedAt: Date.now(), dest: destPlaceName || '', mode: selectedMode, legs: null, legsLater: [], fixes: [] };
                }
            }
            if (!traceChip) {
                traceChip = document.createElement('button');
                traceChip.type = 'button';
                traceChip.id = 'calzadaTraceChip';
                traceChip.style.cssText = 'position:fixed;left:8px;top:45%;z-index:9999;padding:6px 10px;border-radius:10px;border:1px solid #E2E8F0;background:#FFFFFF;color:#0F172A;font:600 12px Outfit,system-ui,sans-serif;max-width:60vw;text-align:left;';
                traceChip.addEventListener('click', traceDownload);
                document.body.appendChild(traceChip);
            }
            return traceData;
        }

        function traceLegs() {
            const tr = traceEnsure();
            if (!tr || !journeyLines) return;
            const legs = { walkOnly: journeyLines.walkOnly, walk: journeyLines.walk, jeep: journeyLines.jeep, finalWalk: journeyLines.finalWalk, jeepBoardM: journeyLines.jeepBoardM };
            if (!tr.legs) tr.legs = legs;
            else tr.legsLater.push({ t: Date.now(), legs });
        }

        function traceRecord(lat, lng, accuracy, speed, heading, r) {
            const tr = traceEnsure();
            if (!tr) return;
            const round = (v, k) => (Number.isFinite(v) ? Math.round(v * k) / k : null);
            tr.fixes.push({
                t: Date.now(), lat: round(lat, 1e6), lng: round(lng, 1e6), acc: round(accuracy, 10), speed: round(speed, 100),
                heading: round(heading, 10), state: r ? r.state : null, off: r ? round(r.off, 10) : null, along: r ? round(r.along, 10) : null,
                events: r && r.events.length ? r.events.map(e => e.type === 'state' ? `${e.from}>${e.to}:${e.reason || ''}` : e.type) : undefined
            });
            if (tr.fixes.length > 20000) tr.fixes.splice(0, tr.fixes.length - 20000);
            if (Date.now() - traceSavedAt > 10000) {
                traceSavedAt = Date.now();
                try { sessionStorage.setItem(TRACE_KEY, JSON.stringify(tr)); } catch (_) { /* full: keep it in memory */ }
            }
            if (traceChip) {
                const kmh = Number.isFinite(speed) ? `${Math.round(speed * 3.6)} km/h` : 'no speed';
                const off = r && Number.isFinite(r.off) ? `${Math.round(r.off)} m off` : '';
                traceChip.textContent = `● ${r ? r.state : '-'} · ${kmh} · ${off} · ±${Math.round(accuracy || 0)} m · ${tr.fixes.length} fixes (tap to save)`;
            }
        }

        function traceDownload() {
            const tr = traceEnsure();
            if (!tr) return;
            try {
                const blob = new Blob([JSON.stringify(tr)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                const d = new Date();
                const pad = (n) => String(n).padStart(2, '0');
                a.href = url;
                a.download = `calzada-trip-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 5000);
            } catch (e) { console.error('Trace download failed:', e); }
        }

        // Other scripts (360 viewer, place panel, category cards) ask this before opening a 360° view
        window._calzadaJourneyActive = () => Boolean(isTrackingArrival);

        window._calzadaJourneyDebug = () => ({
            phase: journeyPhase,
            state: journey ? journey.state : null,
            last: journeyLast,
            activeLegIndex,
            step: window.currentStepIndex || 0,
            jeepBoardM: journeyLines ? journeyLines.jeepBoardM : null,
            lens: journey ? { walk: journey.legLength('walk'), jeep: journey.legLength('jeep'), final_walk: journey.legLength('final_walk') } : null,
            waitMin: currentWaitMin
        });

        // =============================================
        // UI SHELL LOGIC (Modals, Panels, Breakpoints)
        // =============================================

        const directionsCard = document.getElementById('directionsCard');
        const bottomStatusPill = document.getElementById('bottomStatusPill');
        const activeGuideCard = document.getElementById('activeGuideCard');
        const activeNavPanel = document.getElementById('activeNavPanel');
        const reCenterBtn = document.getElementById('reCenterBtn');
        if (reCenterBtn) {
            reCenterBtn.style.removeProperty('display');
            reCenterBtn.classList.remove('is-visible');
        }

        // Strict viewport gating: exactly ONE navigation UI visible matching window width
        function updateNavLayoutForViewport() {
            if (!isTrackingArrival) {
                if (activeNavPanel) activeNavPanel.style.setProperty('display', 'none', 'important');
                if (activeGuideCard) activeGuideCard.style.setProperty('display', 'none', 'important');
                if (bottomStatusPill) bottomStatusPill.style.setProperty('display', 'none', 'important');
                return;
            }

            const isDesktop = window.matchMedia('(min-width: 1024px)').matches;
            if (isDesktop) {
                if (activeNavPanel) activeNavPanel.style.setProperty('display', 'flex', 'important');
                if (activeGuideCard) activeGuideCard.style.setProperty('display', 'none', 'important');
                if (bottomStatusPill) bottomStatusPill.style.setProperty('display', 'none', 'important');
            } else {
                if (activeNavPanel) activeNavPanel.style.setProperty('display', 'none', 'important');
                if (activeGuideCard) activeGuideCard.style.setProperty('display', 'flex', 'important');
                if (bottomStatusPill) bottomStatusPill.style.setProperty('display', 'flex', 'important');
            }
            if (directionsCard) {
                directionsCard.classList.add('journey-active-hidden');
                directionsCard.style.setProperty('display', 'none', 'important');
            }
        }
        window.addEventListener('resize', updateNavLayoutForViewport);
        window.addEventListener('orientationchange', () => setTimeout(updateNavLayoutForViewport, 100));

        // ── BOTTOM SHEET DRAG — Physics-based with live follow ───────────────────
        let sheetStartY = 0;
        let sheetLastY = 0;
        let sheetVelocity = 0;
        let sheetDragging = false;
        let sheetLastTime = 0;
        let sheetBaseTranslateY = 0; // The translateY at drag start (0 = expanded, positive = collapsed peek)

        const SHEET_PEEK_HEIGHT = 84; // px of the sheet that stays on screen when collapsed

        // Bottom of what the user can actually see (iOS Safari's toolbar can cover the layout bottom)
        const visibleScreenBottom = () => {
            const vv = window.visualViewport;
            const h = vv ? vv.height + vv.offsetTop : window.innerHeight;
            return Math.min(window.innerHeight, Math.round(h));
        };

        const getSheetPositions = () => {
            const isMobile = window.innerWidth < 1024;
            if (!isMobile) {
                return { expanded: 0, peek: 0, collapsed: 0 };
            }
            const sheetH = directionsCard ? directionsCard.offsetHeight : 592;
            // offsetTop is the sheet's top without the drag transform.
            const naturalTop = directionsCard ? directionsCard.offsetTop : 0;
            // Collapsed: the handle and the "Directions" title always stay on screen. Measured from
            // both the sheet's own bottom and the visible screen bottom, so the sheet can never be
            // dragged out of sight.
            const collapseAt = Math.max(0, Math.min(
                sheetH - SHEET_PEEK_HEIGHT,
                visibleScreenBottom() - SHEET_PEEK_HEIGHT - 12 - naturalTop
            ));
            // Peek: the sheet's top at about half the screen, so the route on the map stays visible
            // above it (review #04). Only for the full-height route sheet; a short sheet (no route
            // yet) has just open and collapsed.
            let peekAt = Math.min(collapseAt, Math.max(0, Math.round(window.innerHeight * 0.5 - naturalTop)));
            if (!directionsCard || !directionsCard.classList.contains('has-route') || peekAt < 48) peekAt = 0;
            return {
                expanded: 0,
                peek: peekAt,
                collapsed: collapseAt
            };
        };

        const getSheetNaturalTranslate = () => {
            const pos = getSheetPositions();
            if (directionsCard.classList.contains('collapsed')) return pos.collapsed;
            if (directionsCard.classList.contains('peek')) return pos.peek;
            return pos.expanded;
        };

        // Review #04: with the sheet at peek (half the screen), the Start Journey footer would sit below
        // the screen. Lift it by the sheet's offset so it stays at the bottom of the screen; when the
        // sheet is collapsed it goes back down with the sheet.
        const dsFooterEl = directionsCard ? directionsCard.querySelector('.ds-footer') : null;
        const syncFooterToSheet = (y, animate) => {
            if (!dsFooterEl) return;
            const isMobile = window.innerWidth < 1024;
            const pos = isMobile ? getSheetPositions() : null;
            // Only the fixed-height route sheet lifts its footer; on a content-sized sheet the
            // extra room would make the sheet itself grow.
            const fixedH = directionsCard.classList.contains('has-route');
            const lift = isMobile && fixedH ? Math.max(0, Math.min(y, pos.peek)) : 0;
            dsFooterEl.style.transition = animate ? 'transform 0.42s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
            dsFooterEl.style.transform = lift ? `translateY(${-lift}px)` : '';
            // The scrolling content ends where the lifted footer starts, so nothing scrolls
            // out below the Start Journey button and the last item can be reached.
            directionsCard.style.setProperty('--sheet-lift', `${Math.round(lift)}px`);
        };

        const setSheetState = (state, animate = true) => {
            if (!directionsCard) return;
            const isMobile = window.innerWidth < 1024;
            if (!isMobile) { syncFooterToSheet(0, false); return; }

            const pos = getSheetPositions();
            if (state === 'peek' && pos.peek <= 0) state = 'expanded';
            const targetY = pos[state] ?? 0;
            const prevState = ['expanded', 'peek', 'collapsed'].find(s => directionsCard.classList.contains(s)) || 'expanded';

            directionsCard.style.transition = animate ? 'transform 0.42s cubic-bezier(0.32, 0.72, 0, 1)' : 'none';
            directionsCard.style.transform = `translateY(${targetY}px)`;
            syncFooterToSheet(state === 'collapsed' ? 0 : targetY, animate);

            directionsCard.classList.remove('expanded', 'peek', 'collapsed');
            directionsCard.classList.add(state);
            if (state === 'collapsed') {
                const sc = document.getElementById('dsScrollContainer');
                if (sc) sc.scrollTop = 0;
            }

            const dsPeekInfo = document.getElementById('dsPeekInfo');
            if (dsPeekInfo) {
                dsPeekInfo.style.display = state === 'collapsed' ? 'block' : 'none';
            }

            if (typeof updateMidpointBubbleVisibility === 'function') {
                updateMidpointBubbleVisibility(state === 'collapsed');
            }
            if (typeof updateCategoryBarVisibility === 'function') {
                updateCategoryBarVisibility();
            }

            // Refit route preview (one easeTo, 300 ms) when the sheet changes between expanded,
            // peek and collapsed. A snap back to the same state leaves the user's panning alone.
            if (state !== prevState) {
                fitRoutePreviewBounds(300);
                // No route: keep the blue dot in the middle of the map area left uncovered
                if (typeof window._calzadaKeepUserCentred === 'function') window._calzadaKeepUserCentred();
            }
        };
        window._calzadaSetSheetState = setSheetState;

        const setSheetTranslate = (y) => {
            directionsCard.style.transition = 'none';
            directionsCard.style.transform = `translateY(${y}px)`;
            syncFooterToSheet(y, false);
        };

        const updateCategoryBarVisibility = () => {
            const catWrapper = document.getElementById('mapCategoryBarWrapper');
            if (!catWrapper) return;
            const isMobile = isSheetLayout();
            if (!isMobile) {
                catWrapper.style.opacity = '1';
                catWrapper.style.pointerEvents = 'auto';
                return;
            }
            const routeSummary = document.getElementById('routeSummaryBlock');
            const hasRoute = routeSummary && routeSummary.style.display !== 'none';
            const isCollapsed = directionsCard.classList.contains('collapsed');
            const isHidden = directionsCard.classList.contains('journey-active-hidden');
            const isExpanded = !isCollapsed && !isHidden && !directionsCard.classList.contains('peek');
            const isTallerThanHalf = directionsCard.offsetHeight > (window.innerHeight / 2);

            // The sheet now always stops below the top bar (--planner-top-room), so the
            // category bar can stay visible without covering the sheet.
            if (false && hasRoute && isExpanded && isTallerThanHalf) {
                catWrapper.style.opacity = '0';
                catWrapper.style.pointerEvents = 'none';
            } else {
                catWrapper.style.opacity = '1';
                catWrapper.style.pointerEvents = 'auto';
            }
        };

        window.addEventListener('resize', updateCategoryBarVisibility);

        // Phones: the tallest the Directions sheet may be is the screen minus the top bar
        // (buttons + category pills), so the sheet never slides under the category bar.
        const syncPlannerTopRoom = () => {
            const bar = document.getElementById('mapTopBar');
            if (!bar) return;
            const b = bar.getBoundingClientRect().bottom;
            if (b > 0) document.documentElement.style.setProperty('--planner-top-room', `${Math.round(b + 8)}px`);
        };
        syncPlannerTopRoom();
        window.addEventListener('resize', syncPlannerTopRoom);
        if (window.ResizeObserver && document.getElementById('mapTopBar')) {
            new ResizeObserver(syncPlannerTopRoom).observe(document.getElementById('mapTopBar'));
        }

        const snapSheet = (velocity) => {
            const pos = getSheetPositions();
            const current = parseFloat(
                directionsCard.style.transform?.match(/translateY\(([^)]+)px\)/)?.[1]
                ?? getSheetNaturalTranslate()
            );

            let targetState = 'expanded';
            if (velocity > 0.4) {
                targetState = current < pos.peek ? 'peek' : 'collapsed';
            } else if (velocity < -0.4) {
                targetState = current > pos.peek ? 'peek' : 'expanded';
            } else {
                const dExpanded = Math.abs(current - pos.expanded);
                const dPeek = Math.abs(current - pos.peek);
                const dCollapsed = Math.abs(current - pos.collapsed);
                if (dExpanded <= dPeek && dExpanded <= dCollapsed) {
                    targetState = 'expanded';
                } else if (dPeek <= dCollapsed) {
                    targetState = 'peek';
                } else {
                    targetState = 'collapsed';
                }
            }

            setSheetState(targetState, true);
        };

        let sheetCandidateDrag = false;
        let sheetStartX = 0;

        // When the sheet's height changes (route found or cleared, fields reset) or the screen
        // resizes, put it back on its current stop so a stale offset can't push it off screen.
        const resnapSheet = () => {
            if (!directionsCard || sheetDragging || window.innerWidth >= 1024) return;
            if (directionsCard.classList.contains('journey-active-hidden')) return;
            const state = ['peek', 'collapsed'].find(s => directionsCard.classList.contains(s)) || 'expanded';
            const want = getSheetPositions()[state === 'peek' && getSheetPositions().peek <= 0 ? 'expanded' : state] ?? 0;
            const cur = parseFloat(directionsCard.style.transform?.match(/translateY\(([^)]+)px\)/)?.[1] ?? '0');
            if (Math.abs(cur - want) > 1) setSheetState(state, true);
        };
        if (window.ResizeObserver && directionsCard) {
            let resnapFrame = null;
            new ResizeObserver(() => {
                if (resnapFrame) cancelAnimationFrame(resnapFrame);
                resnapFrame = requestAnimationFrame(() => { resnapFrame = null; resnapSheet(); });
            }).observe(directionsCard);
        }
        window.addEventListener('resize', () => requestAnimationFrame(resnapSheet));
        if (window.visualViewport) window.visualViewport.addEventListener('resize', () => requestAnimationFrame(resnapSheet));

        directionsCard.addEventListener('touchstart', (e) => {
            const isMobile = window.innerWidth < 1024;
            if (!isMobile || e.touches.length !== 1) return;

            const isInteractive = !!e.target.closest('button, input, select, textarea, a, .share-btn');
            const isHandle = !!e.target.closest('.ds-drag-handle');
            const isCollapsed = directionsCard.classList.contains('collapsed');
            const isPeek = directionsCard.classList.contains('peek');

            const touch = e.touches[0];
            sheetStartY = touch.clientY;
            sheetStartX = touch.clientX;
            sheetLastY = sheetStartY;
            sheetLastTime = Date.now();
            sheetVelocity = 0;

            sheetBaseTranslateY = parseFloat(
                directionsCard.style.transform?.match(/translateY\(([^)]+)px\)/)?.[1]
                ?? getSheetNaturalTranslate()
            );

            if (isHandle) {
                sheetDragging = true;
                sheetCandidateDrag = false;
                directionsCard.style.transition = 'none';
            } else if (isCollapsed || isPeek) {
                // In collapsed or peek states, non-interactive touches can drag the sheet
                sheetDragging = false;
                sheetCandidateDrag = !isInteractive;
            } else {
                // Expanded sheet: only initiate drag if user pulls down at top of scroll container
                sheetDragging = false;
                if (!isInteractive) {
                    const scrollContainer = document.getElementById('dsScrollContainer');
                    sheetCandidateDrag = !scrollContainer || scrollContainer.scrollTop <= 0;
                } else {
                    sheetCandidateDrag = false;
                }
            }
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!sheetDragging && !sheetCandidateDrag) return;
            if (e.touches.length !== 1) return;

            const touch = e.touches[0];
            const y = touch.clientY;
            const x = touch.clientX;
            const dy = y - sheetStartY;
            const dx = x - sheetStartX;

            if (!sheetDragging && sheetCandidateDrag) {
                const isCollapsed = directionsCard.classList.contains('collapsed');
                const isPeek = directionsCard.classList.contains('peek');
                const isExpanded = !isCollapsed && !isPeek;

                if (Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx)) {
                    if (isExpanded) {
                        const scrollContainer = document.getElementById('dsScrollContainer');
                        const atTop = !scrollContainer || scrollContainer.scrollTop <= 0;
                        if (atTop && dy > 8) {
                            // User is at the top of scroll container and pulling down -> drag sheet
                            sheetDragging = true;
                            sheetCandidateDrag = false;
                            directionsCard.style.transition = 'none';
                            sheetStartY = y;
                            sheetLastY = y;
                            sheetLastTime = Date.now();
                            sheetBaseTranslateY = parseFloat(
                                directionsCard.style.transform?.match(/translateY\(([^)]+)px\)/)?.[1]
                                ?? getSheetNaturalTranslate()
                            );
                        } else {
                            // Swiping up (scrolling content) or not at top
                            sheetCandidateDrag = false;
                            return;
                        }
                    } else if (isPeek) {
                        // In peek/half state, pulling up or down drags sheet
                        sheetDragging = true;
                        sheetCandidateDrag = false;
                        directionsCard.style.transition = 'none';
                        sheetStartY = y;
                        sheetLastY = y;
                        sheetLastTime = Date.now();
                    } else if (isCollapsed) {
                        // In collapsed state, swiping up drags sheet
                        if (dy < -8) {
                            sheetDragging = true;
                            sheetCandidateDrag = false;
                            directionsCard.style.transition = 'none';
                            sheetStartY = y;
                            sheetLastY = y;
                            sheetLastTime = Date.now();
                        } else {
                            sheetCandidateDrag = false;
                            return;
                        }
                    }
                } else if (Math.abs(dx) > 8) {
                    sheetCandidateDrag = false;
                    return;
                } else {
                    return;
                }
            }

            if (sheetDragging) {
                if (e.cancelable) e.preventDefault();

                const now = Date.now();
                const dt = Math.max(1, now - sheetLastTime);
                const stepDy = y - sheetLastY;
                sheetVelocity = stepDy / dt; // px/ms
                sheetLastY = y;
                sheetLastTime = now;

                const pos = getSheetPositions();
                const collapseAt = pos.collapsed;
                const raw = sheetBaseTranslateY + (y - sheetStartY);

                // Clamp with rubber-band resistance at extremes
                let clamped;
                if (raw < 0) {
                    clamped = Math.max(-40, raw * 0.2); // rubber-band when pulling above top
                } else if (raw > collapseAt) {
                    const over = raw - collapseAt;
                    clamped = collapseAt + Math.min(32, over * 0.2); // rubber-band past collapsed, never off screen
                } else {
                    clamped = raw;
                }

                setSheetTranslate(clamped);
            }
        }, { passive: false });

        document.addEventListener('touchend', () => {
            if (sheetDragging) {
                sheetDragging = false;
                snapSheet(sheetVelocity);
            }
            sheetCandidateDrag = false;
        });

        document.addEventListener('touchcancel', () => {
            if (sheetDragging) {
                sheetDragging = false;
                snapSheet(sheetVelocity);
            }
            sheetCandidateDrag = false;
        });

        document.getElementById('dsPeekInfo').addEventListener('click', () => {
            setSheetState('expanded', true);
        });

        // ── MOBILE MAP CONTROLS FOLLOW THE SHEET ─────────────────────────────────
        // The controls live in the map layer (below the GUI layer), so they must sit
        // above the sheet's top edge or they end up hidden behind it. Every sheet move
        // (drag, snap, programmatic expand) goes through its inline transform, so we
        // mirror that transform's *target* plus its transition onto the controls: same
        // easing, same start frame, and live tracking while the transition is 'none'
        // during a drag. Desktop keeps the CSS position untouched.
        (() => {
            const CTRL_GAP = 12;        // px between the sheet's top edge and the lowest control
            const mobileMq = window.matchMedia('(max-width: 1023px)');
            const ctrlCorner = document.querySelector('.maplibregl-ctrl-bottom-right');
            // The attribution "i" at the bottom-left rides on the same lift
            const attribCorner = document.querySelector('.maplibregl-ctrl-bottom-left');
            const corners = [ctrlCorner, attribCorner].filter(Boolean);
            if (!ctrlCorner || !directionsCard) return;

            const sheetTargetY = () => {
                const m = directionsCard.style.transform.match(/translateY\(([-\d.]+)px\)/);
                return m ? parseFloat(m[1]) : 0;
            };

            // Everything below is measured live, so it holds for any screen size:
            // no per-device offsets, only the gap itself is a constant.
            const measureStack = () => {
                const box = ctrlCorner.getBoundingClientRect();
                const rects = [...ctrlCorner.children]
                    .map(el => el.getBoundingClientRect())
                    .filter(r => r.height > 0);
                if (!rects.length) return { trailing: 0, height: 0 };
                const visBottom = Math.max(...rects.map(r => r.bottom));
                const visTop = Math.min(...rects.map(r => r.top));
                // MapLibre puts a margin under the last control; the gap must be measured
                // from what is actually visible, not from the container box.
                return { trailing: box.bottom - visBottom, height: visBottom - visTop };
            };

            // Highest point the stack may reach: just under the category bar (or the
            // top of the screen if that bar is hidden).
            const topLimit = () => {
                const bar = document.getElementById('mapCategoryBarWrapper');
                const r = bar && bar.offsetParent !== null ? bar.getBoundingClientRect() : null;
                return (r && r.height ? r.bottom : 0) + CTRL_GAP;
            };

            // While the user is doing something (panning or pinching the map, dragging the
            // sheet, or the map flying to a picked place) the buttons fade out so they don't
            // sit on top of what the user is looking at; they come back a moment after it all
            // stops. Phones only, and never during a journey (the map moves on its own there).
            let busy = false;
            let idleTimer = 0;
            let touching = false;
            const IDLE_MS = 900;
            const canHide = () => mobileMq.matches && !document.body.classList.contains('navigation-active');
            const setBusy = (on) => {
                clearTimeout(idleTimer);
                if (on) {
                    if (!busy && canHide()) { busy = true; sync(); }
                    return;
                }
                if (!busy) return;
                idleTimer = setTimeout(() => {
                    if (touching || map.isMoving()) return;
                    busy = false;
                    sync();
                }, IDLE_MS);
            };
            // A tap on the buttons themselves must not hide them
            const onControl = (e) => !!(e.target && e.target.closest && e.target.closest('.maplibregl-ctrl'));
            const onTouchStart = (e) => {
                if (onControl(e)) return;
                touching = true;
                setBusy(true);
            };
            const onTouchEnd = (e) => {
                touching = !!(e.touches && e.touches.length);
                if (!touching && !map.isMoving()) setBusy(false);
            };
            map.getContainer().addEventListener('touchstart', onTouchStart, { passive: true });
            directionsCard.addEventListener('touchstart', onTouchStart, { passive: true });
            document.addEventListener('touchend', onTouchEnd, { passive: true });
            document.addEventListener('touchcancel', onTouchEnd, { passive: true });
            map.on('movestart', () => setBusy(true));
            map.on('moveend', () => { if (!touching) setBusy(false); });
            // A journey starting while the buttons are hidden: give them back right away
            new MutationObserver(() => {
                if (busy && !canHide()) { clearTimeout(idleTimer); busy = false; sync(); }
            }).observe(document.body, { attributes: true, attributeFilter: ['class'] });

            const sync = () => {
                const sheetShown = directionsCard.offsetHeight > 0 && !directionsCard.classList.contains('journey-active-hidden') && getComputedStyle(directionsCard).display !== 'none';
                if (!mobileMq.matches || !sheetShown) {
                    // Desktop, or journey mode with the sheet hidden: fall back to CSS.
                    corners.forEach(c => {
                        c.style.removeProperty('--ctrl-lift');
                        c.style.removeProperty('transition');
                        c.classList.remove('ctrl-no-room');
                        c.classList.toggle('ctrl-busy', busy);
                    });
                    return;
                }
                // offsetTop ignores transforms, so this is the sheet's resting top edge;
                // adding the inline translateY gives where the sheet is (or is heading).
                const sheetBaseTop = directionsCard.offsetTop || (directionsCard.getBoundingClientRect().top - sheetTargetY());
                const sheetTop = sheetBaseTop + sheetTargetY();
                const mapH = map.getContainer().clientHeight;
                const stack = measureStack();
                const visBottom = sheetTop - CTRL_GAP;
                corners.forEach(c => c.style.setProperty('--ctrl-lift', `${Math.round(visBottom + stack.trailing - mapH)}px`));
                // If a tall/expanded sheet leaves no room above it, fade the stack out
                // rather than overlap the sheet or the category bar.
                const noRoom = visBottom - stack.height < topLimit();
                corners.forEach(c => c.classList.toggle('ctrl-no-room', noRoom));
                corners.forEach(c => c.classList.toggle('ctrl-busy', busy));
                // visibility flips after the fade when hiding, immediately when showing.
                const fade = `opacity 0.2s ease, visibility 0s linear ${(noRoom || busy) ? '0.2s' : '0s'}`;
                const transition = directionsCard.style.transition === 'none'
                    ? fade
                    : `transform var(--sheet-dur) var(--sheet-spring), ${fade}`;
                corners.forEach(c => { c.style.transition = transition; });
            };

            new MutationObserver(sync).observe(directionsCard, { attributes: true, attributeFilter: ['style', 'class'] });
            if (window.ResizeObserver) {
                // Sheet height and stack size (e.g. the attribution expanding) both matter.
                const ro = new ResizeObserver(sync);
                ro.observe(directionsCard);
                ro.observe(ctrlCorner);
            }
            mobileMq.addEventListener ? mobileMq.addEventListener('change', sync) : mobileMq.addListener(sync);
            window.addEventListener('resize', sync);
            sync();
        })();

        // ── GUIDE CARD DRAG — Swipe up to expand steps, down to minimize ─────────
        const guideCard = document.getElementById('activeGuideCard');
        const guideDragHandle = document.querySelector('.guide-drag-handle');
        const guideStepsEl = document.getElementById('guideExpandedSteps');

        let guideStartY = 0;
        let guideLastY = 0;
        let guideVelocity = 0;
        let guideLastTime = 0;
        let guideDragging = false;
        let guideExpanded = false; // tracks expanded state

        if (guideDragHandle) {
            guideDragHandle.addEventListener('touchstart', (e) => {
                guideStartY = e.touches[0].clientY;
                guideLastY = guideStartY;
                guideLastTime = Date.now();
                guideVelocity = 0;
                guideDragging = true;
                guideCard.style.transition = 'none';
            }, { passive: true });

            document.addEventListener('touchmove', (e) => {
                if (!guideDragging) return;
                const y = e.touches[0].clientY;
                const now = Date.now();
                const dt = Math.max(1, now - guideLastTime);
                guideVelocity = (y - guideLastY) / dt;
                guideLastY = y;
                guideLastTime = now;
                // Visual feedback: translate the card slightly with the finger
                const delta = y - guideStartY;
                const clamped = delta < 0 ? delta * 0.35 : delta * 0.5; // softer downward
                guideCard.style.transform = `translateY(${Math.max(-80, Math.min(40, clamped))}px)`;
            }, { passive: true });

            document.addEventListener('touchend', () => {
                if (!guideDragging) return;
                guideDragging = false;
                guideCard.style.transition = 'transform 0.38s cubic-bezier(0.32, 0.72, 0, 1)';
                guideCard.style.transform = 'translateY(0)';

                // Determine intent from velocity and direction
                if (guideVelocity < -0.3 || (guideLastY - guideStartY < -40)) {
                    // Swiped up → expand steps
                    guideStepsEl.classList.add('visible');
                    guideExpanded = true;
                } else if (guideVelocity > 0.3 || (guideLastY - guideStartY > 40)) {
                    // Swiped down → collapse steps
                    guideStepsEl.classList.remove('visible');
                    guideExpanded = false;
                }
                // else no-op: small movement, snap back
            });
        }

        const updateMidpointBubbleVisibility = (show) => {
            const b = document.getElementById('midpointBubble');
            if (!b) return;
            if (show && transitRouteGeojson) {
                b.style.display = 'block';
                if (midpointBubbleMarker) midpointBubbleMarker.addTo(map);
            } else {
                b.style.display = 'none';
                if (midpointBubbleMarker) midpointBubbleMarker.remove();
            }
        };

        // "Where from?" / "Where to?": the place search (js/place-search.js). Mobile: full-screen
        // page; desktop: dropdown under the field. Not during a journey (the fields are hidden then).
        let activeSelectingField = 'origin';

        const openLocationModal = (type) => {
            activeSelectingField = type;
            if (document.body.classList.contains('navigation-active') || !window.CalzadaPlaceSearch) return;
            window.CalzadaPlaceSearch.open({
                field: type,
                anchor: document.getElementById(type === 'origin' ? 'openOriginModal' : 'openDestModal'),
                places: () => (pickerKnownPlaces.length ? pickerKnownPlaces : CALAMBA_PLACES_FALLBACK),
                userFix: () => (typeof window._calzadaGetUserFix === 'function' ? window._calzadaGetUserFix() : null),
                onSelect: (name, coords, placeObj) => { pendingField[type] = null; selectLocation(name, coords, placeObj); },
                onPending: (name) => setFieldPending(type, name),
                onPendingFail: () => setFieldPending(type, null),
                onMyLocation: () => requestMyLocationOrigin(),
                onPin: () => triggerMapPicker()
            });
        };
        const closeLocationModal = () => {
            if (window.CalzadaPlaceSearch) window.CalzadaPlaceSearch.close({ restoreFocus: false });
        };
        ['openOriginModal', 'openDestModal'].forEach((id) => {
            const field = document.getElementById(id);
            if (!field) return;
            const type = id === 'openOriginModal' ? 'origin' : 'destination';
            field.addEventListener('click', () => openLocationModal(type));
            field.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openLocationModal(type); }
            });
        });

        // B3: Centralized single function that every path calls to control planner state & visibility
        // A field whose place was picked but whose coordinates are still being looked up
        // (search result geocode) shows the name with a loading shimmer.
        const pendingField = { origin: null, destination: null };
        const setFieldPending = (field, name) => {
            pendingField[field] = name || null;
            renderPlannerState();
        };
        window._calzadaSetFieldPending = setFieldPending;

        const renderPlannerState = () => {
            const hasOrigin = Boolean(selectedCoords.origin && originPlaceName);
            const hasDest = Boolean(selectedCoords.destination && destPlaceName);
            const hasBothFields = hasOrigin && hasDest;
            const hasRoute = hasBothFields && (
                (walkRouteGeojson && Array.isArray(walkRouteGeojson.coordinates) && walkRouteGeojson.coordinates.length >= 2) ||
                (transitRouteGeojson && Array.isArray(transitRouteGeojson.coordinates) && transitRouteGeojson.coordinates.length >= 2)
            );

            // 0. Ensure single-location or route markers stay consistent with field values
            ensureOriginMarker();
            ensureDestMarker();

            // 1. Origin & Destination text and clear (×) buttons (B2)
            const origEl = document.getElementById('openOriginModal');
            const destEl = document.getElementById('openDestModal');
            const clearOriginBtn = document.getElementById('clearOriginBtn');
            const clearDestBtn = document.getElementById('clearDestBtn');

            if (origEl) {
                if (isLocatingOrigin) {
                    const isFil = (localStorage.getItem('calzada_lang') || 'en').toLowerCase() === 'tl';
                    origEl.textContent = isFil ? 'Hinahanap ang lokasyon mo...' : 'Finding your location...';
                    origEl.classList.remove('unfilled');
                } else if (hasOrigin) {
                    origEl.textContent = originPlaceName;
                    origEl.classList.remove('unfilled');
                } else {
                    origEl.textContent = (window.t ? window.t('planner.where_from') : 'Where from?');
                    origEl.classList.add('unfilled');
                }
            }
            if (clearOriginBtn) {
                clearOriginBtn.style.display = hasOrigin ? 'inline-flex' : 'none';
            }

            if (destEl) {
                if (hasDest) {
                    destEl.textContent = destPlaceName;
                    destEl.classList.remove('unfilled');
                } else {
                    destEl.textContent = (window.t ? window.t('planner.where_to') : 'Where to?');
                    destEl.classList.add('unfilled');
                }
            }
            if (clearDestBtn) {
                clearDestBtn.style.display = hasDest ? 'inline-flex' : 'none';
            }
            if (origEl && pendingField.origin) { origEl.textContent = pendingField.origin; origEl.classList.remove('unfilled'); }
            if (destEl && pendingField.destination) { destEl.textContent = pendingField.destination; destEl.classList.remove('unfilled'); }
            if (origEl) origEl.classList.toggle('is-loading', isLocatingOrigin || !!pendingField.origin);
            if (destEl) destEl.classList.toggle('is-loading', !!pendingField.destination);
            const odBlock = document.querySelector('.od-input-block');
            if (odBlock) odBlock.classList.toggle('is-routing', !!(routeLoading && hasBothFields));

            // 2. Directions sheet header X button (B1)
            const closeDirectionsBtn = document.getElementById('closeDirectionsBtn');
            if (closeDirectionsBtn) {
                closeDirectionsBtn.style.display = (hasRoute || hasOrigin || hasDest) ? 'flex' : 'none';
            }

            // 3. Summary and itinerary are visible ONLY when both fields have a value and route computed (B3)
            const transportModesBlock = document.getElementById('transportModesBlock');
            const routeSummaryBlock = document.getElementById('routeSummaryBlock');
            const itineraryLegs = document.getElementById('itineraryLegs');
            const walkHintEl = document.getElementById('walkableTripHint');
            const startBtn = document.getElementById('startJourneyBtn');
            const savePdfBtn = document.getElementById('headerSavePdfBtn') || document.getElementById('saveRoutePdfBtn');
            const startHelper = document.getElementById('startJourneyHelper');

            if (hasRoute) {
                if (directionsCard) directionsCard.classList.add('has-route');
                if (transportModesBlock) {
                    transportModesBlock.style.removeProperty('display');
                    transportModesBlock.style.display = 'flex';
                }
                if (routeSummaryBlock) {
                    routeSummaryBlock.style.removeProperty('display');
                    routeSummaryBlock.style.display = '';
                    routeSummaryBlock.classList.remove('hidden');
                    const summaryBanner = routeSummaryBlock.querySelector('.route-summary-banner');
                    if (summaryBanner) {
                        summaryBanner.style.removeProperty('display');
                        summaryBanner.style.display = '';
                    }
                }
                if (startBtn) startBtn.disabled = false;
                if (savePdfBtn) savePdfBtn.style.display = 'inline-flex';
                if (startHelper) startHelper.style.display = 'none';
                syncStartGuestState();
            } else if (routeLoading && hasBothFields) {
                // Route being computed: keep the skeleton and the "Finding routes…" line
                if (startBtn) startBtn.disabled = true;
                if (startHelper) {
                    startHelper.style.display = '';
                    startHelper.textContent = routeLoadingText();
                }
            } else {
                if (directionsCard) directionsCard.classList.remove('has-route');
                if (transportModesBlock) {
                    transportModesBlock.style.setProperty('display', 'none', 'important');
                }
                if (routeSummaryBlock) {
                    routeSummaryBlock.style.setProperty('display', 'none', 'important');
                    routeSummaryBlock.classList.add('hidden');
                    const summaryBanner = routeSummaryBlock.querySelector('.route-summary-banner');
                    if (summaryBanner) {
                        summaryBanner.style.setProperty('display', 'none', 'important');
                    }
                }
                if (itineraryLegs) itineraryLegs.innerHTML = '';
                if (!hasBothFields && window.CalzadaTransitUI) window.CalzadaTransitUI.hideOptions();
                if (walkHintEl) walkHintEl.style.display = 'none';
                if (savePdfBtn) savePdfBtn.style.display = 'none';
                const peekSummary = document.getElementById('peekSummary');
                if (peekSummary) peekSummary.textContent = '-- min • ₱ --';
                const dsPeekInfo = document.getElementById('dsPeekInfo');
                if (dsPeekInfo) dsPeekInfo.style.display = 'none';
                const sumTime = document.getElementById('sumTime');
                if (sumTime) sumTime.textContent = '-- min';
                const sumFare = document.getElementById('sumFare');
                if (sumFare) sumFare.textContent = '₱ --';
                const sumETA = document.getElementById('sumETA') || document.getElementById('sumEta');
                if (sumETA) sumETA.textContent = '--:--';
                const sumDist = document.getElementById('sumDist');
                if (sumDist) sumDist.textContent = '--';
                const sumArriveText = document.getElementById('sumArriveText');
                if (sumArriveText) sumArriveText.innerHTML = 'Arrive <span id="sumETA">--:--</span>';
                if (startBtn) startBtn.disabled = true;
                if (startHelper) {
                    startHelper.style.display = '';
                    if (!hasDest) {
                        startHelper.textContent = (window.t ? window.t('planner.enter_destination') : 'Enter a destination to continue');
                    } else if (!hasOrigin) {
                        startHelper.textContent = (window.t ? window.t('planner.enter_origin') : 'Enter an origin to continue');
                    } else {
                        startHelper.textContent = (window.t ? window.t('planner.enter_destination') : 'Enter a destination to continue');
                    }
                }
            }

            updateCategoryBarVisibility();
            updateSwapGuard();
        };

        // B2: Clear origin only
        const clearOriginField = () => {
            if (myLocWatchTimer) { clearTimeout(myLocWatchTimer); myLocWatchTimer = null; }
            if (myLocWatchId !== null && navigator.geolocation) {
                try { navigator.geolocation.clearWatch(myLocWatchId); } catch (_) {}
                myLocWatchId = null;
            }
            isLocatingOrigin = false;

            selectedCoords.origin = null;
            originPlaceName = '';
            if (originMarker) { originMarker.remove(); originMarker = null; }
            if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }
            if (midpointBubbleMarker) { midpointBubbleMarker.remove(); midpointBubbleMarker = null; }

            walkRouteGeojson = null;
            transitRouteGeojson = null;
            window.activeRouteSteps = [];
            window.currentStepIndex = 0;

            updateRouteSource('walk-route', []);
            updateRouteSource('transit-route', []);
            updateRouteSource('completed-route', []);
            updateRouteConnectors([]);
            window._calzadaRouteContext = null;
            // The route options list ("Route" + option cards) belongs to the old trip
            clearTransitPlan();
            transitODKey = null;
            priorTrip = null;
            try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}

            if (window.CalzadaScope && typeof window.CalzadaScope.resetBounds === 'function') {
                window.CalzadaScope.resetBounds(map);
            }

            ensureDestMarker();
            renderPlannerState();

            if (selectedCoords.destination && destMarker) {
                map.flyTo({ center: toLngLat(selectedCoords.destination), zoom: 15 });
            }
        };

        // B2: Clear destination only
        const clearDestField = () => {
            selectedCoords.destination = null;
            destPlaceName = '';
            if (destMarker) { destMarker.remove(); destMarker = null; }
            if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }
            if (midpointBubbleMarker) { midpointBubbleMarker.remove(); midpointBubbleMarker = null; }

            walkRouteGeojson = null;
            transitRouteGeojson = null;
            window.activeRouteSteps = [];
            window.currentStepIndex = 0;

            updateRouteSource('walk-route', []);
            updateRouteSource('transit-route', []);
            updateRouteSource('completed-route', []);
            updateRouteConnectors([]);
            window._calzadaRouteContext = null;
            // The route options list ("Route" + option cards) belongs to the old trip
            clearTransitPlan();
            transitODKey = null;
            priorTrip = null;
            try { sessionStorage.removeItem(STORAGE_KEY); } catch (e) {}

            ensureOriginMarker();
            renderPlannerState();

            if (selectedCoords.origin && originMarker) {
                map.flyTo({ center: toLngLat(selectedCoords.origin), zoom: 15 });
            }
        };

        // B1: Clear EVERYTHING (header X button)
        const clearAllPlannerState = () => {
            if (myLocWatchTimer) { clearTimeout(myLocWatchTimer); myLocWatchTimer = null; }
            if (myLocWatchId !== null && navigator.geolocation) {
                try { navigator.geolocation.clearWatch(myLocWatchId); } catch (_) {}
                myLocWatchId = null;
            }
            isLocatingOrigin = false;

            userExplicitMode = false;
            selectedMode = 'jeepney';
            setModeUI('jeepney');

            selectedCoords.origin = null;
            selectedCoords.destination = null;
            originPlaceName = '';
            destPlaceName = '';

            if (originMarker) { originMarker.remove(); originMarker = null; }
            if (destMarker) { destMarker.remove(); destMarker = null; }
            if (midpointBubbleMarker) { midpointBubbleMarker.remove(); midpointBubbleMarker = null; }
            if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }

            walkRouteGeojson = null;
            transitRouteGeojson = null;
            window.walkRouteGeojson = null;
            window.transitRouteGeojson = null;
            window.finalWalkRouteGeojson = null;
            window.activeRouteSteps = [];
            window.currentStepIndex = 0;

            updateRouteSource('walk-route', []);
            updateRouteSource('transit-route', []);
            updateRouteSource('completed-route', []);
            updateRouteConnectors([]);

            window._calzadaRouteContext = null;
            clearTransitPlan();
            priorTrip = null;
            transitODKey = null;
            try {
                sessionStorage.removeItem(STORAGE_KEY);
                sessionStorage.removeItem('calzada_journey');
            } catch (e) {}

            updateMidpointBubbleVisibility(false);
            const sc = document.getElementById('dsScrollContainer');
            if (sc) sc.scrollTop = 0;
            renderPlannerState();

            if (window.CalzadaScope && typeof window.CalzadaScope.resetBounds === 'function') {
                window.CalzadaScope.resetBounds(map);
            }

            if (currentLocation && currentLocation.lat && currentLocation.lng) {
                map.flyTo({ center: [currentLocation.lng, currentLocation.lat], zoom: 14 });
            } else {
                map.flyTo({ center: [121.1652, 14.2117], zoom: 13 });
            }
        };

        document.getElementById('clearOriginBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            clearOriginField();
        });

        document.getElementById('clearDestBtn')?.addEventListener('click', (e) => {
            e.stopPropagation();
            clearDestField();
        });

        // Link parameters that open the planner with a route (see URL PARAMETERS below)
        const ROUTE_URL_PARAMS = ['destName', 'dest', 'destLat', 'dlat', 'destLng', 'dlng',
            'originName', 'origName', 'origin', 'originLat', 'origLat', 'olat', 'originLng', 'origLng', 'olng'];
        const clearRouteUrlParams = () => {
            try {
                const url = new URL(window.location.href);
                const had = ROUTE_URL_PARAMS.filter(k => url.searchParams.has(k));
                if (!had.length) return;
                had.forEach(k => url.searchParams.delete(k));
                history.replaceState(history.state, '', url.pathname + url.search + url.hash);
            } catch (_) { /* URL API unavailable: the route may come back on reload */ }
        };

        document.getElementById('closeDirectionsBtn')?.addEventListener('click', () => {
            clearAllPlannerState();
            // Back to the open, empty sheet a fresh /planner starts with. A collapsed sheet keeps the
            // offset worked out for its taller route content, which would push the now shorter sheet
            // off the screen.
            setSheetState('expanded');
            // The link the planner was opened with would bring the route back on reload
            clearRouteUrlParams();
        });

        const updateODDisplay = () => {
            renderPlannerState();
        };

        // ── Swap guard: a starting point outside Brgy. Uno, Real and Halang (allowed) cannot become the
        // destination (not allowed), so the swap button is marked as blocked and, when tapped, shakes
        // and says why instead of swapping. Function declarations: renderPlannerState calls updateSwapGuard.
        function originOutsideArea() {
            const o = selectedCoords.origin;
            const S = window.CalzadaScope;
            return !!(o && o.length >= 2 && S && typeof S.contains === 'function' && !S.contains(Number(o[0]), Number(o[1])));
        }
        let swapNoteTimer = null;
        function hideSwapNote() {
            if (swapNoteTimer) { clearTimeout(swapNoteTimer); swapNoteTimer = null; }
            const note = document.getElementById('odScopeNote');
            if (note) note.hidden = true;
        }
        function updateSwapGuard() {
            const btn = document.getElementById('swapLocationsBtn');
            if (!btn) return;
            const blocked = originOutsideArea();
            btn.classList.toggle('is-blocked', blocked);
            btn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
            if (blocked) btn.title = t('planner.swap_blocked_title');
            else { btn.removeAttribute('title'); hideSwapNote(); }
        }
        function showSwapBlocked() {
            const btn = document.getElementById('swapLocationsBtn');
            if (btn) {
                btn.classList.remove('is-shake');
                void btn.offsetWidth; // restart the shake
                btn.classList.add('is-shake');
                setTimeout(() => btn.classList.remove('is-shake'), 500);
            }
            let note = document.getElementById('odScopeNote');
            if (!note) {
                const block = document.querySelector('.od-input-block');
                if (!block) return;
                note = document.createElement('div');
                note.id = 'odScopeNote';
                note.className = 'od-scope-note';
                note.setAttribute('role', 'status');
                note.setAttribute('aria-live', 'polite');
                note.innerHTML = '<svg class="od-scope-note-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"></circle><path d="M5.7 5.7l12.6 12.6"></path></svg>'
                    + '<div class="od-scope-note-text"><strong></strong><span></span></div>'
                    + '<button type="button" class="od-scope-note-close"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>';
                note.querySelector('.od-scope-note-close').addEventListener('click', hideSwapNote);
                block.insertAdjacentElement('afterend', note);
            }
            // Say it the way the start was set: "Your location…", "The spot you pinned…", or the place's name
            let body;
            if (isMyLocationOrigin() || currentOriginKind === 'my_location') body = t('planner.swap_blocked_body_mine');
            else if (currentOriginKind === 'pinned' || !originPlaceName || originPlaceName === t('planner.pinned_location')) body = t('planner.swap_blocked_body_pinned');
            else body = t('planner.swap_blocked_body', { name: originPlaceName });
            note.querySelector('strong').textContent = t('planner.swap_blocked_title');
            note.querySelector('span').textContent = body;
            note.querySelector('.od-scope-note-close').setAttribute('aria-label', t('planner.swap_blocked_close'));
            note.hidden = false;
            note.classList.remove('is-in');
            void note.offsetWidth;
            note.classList.add('is-in');
            if (swapNoteTimer) clearTimeout(swapNoteTimer);
            swapNoteTimer = setTimeout(hideSwapNote, 6000);
        }

        let isLocatingOrigin = false;
        let myLocWatchId = null;
        let myLocWatchTimer = null;
        let lastPreviewReplanTime = 0;
        let previewReplanTimer = null;
        let pendingReplanCoords = null;

        function triggerPreviewReplan(lat, lng) {
            pendingReplanCoords = [lat, lng];
            if (previewReplanTimer) {
                clearTimeout(previewReplanTimer);
                previewReplanTimer = null;
            }

            const executeReplanIfAllowed = () => {
                const now = Date.now();
                const elapsed = now - lastPreviewReplanTime;
                if (elapsed >= 15000) {
                    lastPreviewReplanTime = now;
                    const coords = pendingReplanCoords;
                    pendingReplanCoords = null;
                    if (coords && isMyLocationOrigin() && !isTrackingArrival && !document.body.classList.contains('navigation-active') && selectedCoords.destination) {
                        window.__calzadaPreviewReplanCount = (window.__calzadaPreviewReplanCount || 0) + 1;
                        selectedCoords.origin = coords;
                        currentLocation = { lat: coords[0], lng: coords[1] };
                        executeRouteQuery();
                    }
                } else {
                    const delay = Math.max(100, 15000 - elapsed);
                    previewReplanTimer = setTimeout(executeReplanIfAllowed, delay);
                }
            };

            previewReplanTimer = setTimeout(executeReplanIfAllowed, 300);
        }

        function requestMyLocationOrigin() {
            closeLocationModal();

            isLocatingOrigin = true;
            const isFil = (localStorage.getItem('calzada_lang') || 'en').toLowerCase() === 'tl';
            const waitingText = isFil ? 'Hinahanap ang lokasyon mo...' : 'Finding your location...';

            const origEl = document.getElementById('openOriginModal');
            if (origEl) {
                origEl.textContent = waitingText;
                origEl.classList.remove('unfilled');
                origEl.classList.add('is-loading');
            }
            originPlaceName = waitingText;

            // Drop any earlier origin while waiting, so a destination picked during the
            // wait cannot route from a stale point.
            selectedCoords.origin = null;
            if (originMarker) { originMarker.remove(); originMarker = null; }

            let bestFix = null;
            let resolved = false;

            if (myLocWatchTimer) { clearTimeout(myLocWatchTimer); myLocWatchTimer = null; }
            if (myLocWatchId !== null && navigator.geolocation) {
                try { navigator.geolocation.clearWatch(myLocWatchId); } catch (_) {}
                myLocWatchId = null;
            }

            const finalizeFix = (pos) => {
                if (resolved) return;
                resolved = true;
                isLocatingOrigin = false;

                if (myLocWatchTimer) { clearTimeout(myLocWatchTimer); myLocWatchTimer = null; }
                if (myLocWatchId !== null && navigator.geolocation) {
                    try { navigator.geolocation.clearWatch(myLocWatchId); } catch (_) {}
                    myLocWatchId = null;
                }

                if (pos && pos.coords) {
                    const fixLat = pos.coords.latitude;
                    const fixLng = pos.coords.longitude;

                    currentLocation = { lat: fixLat, lng: fixLng };
                    selectedCoords.origin = [fixLat, fixLng];
                    originPlaceName = 'My Location';
                    currentOriginKind = 'my_location';
                    originPlaceId = '';
                    currentOriginBarangay = null;
                    if (window.CalzadaScope && typeof window.CalzadaScope.expandBoundsForStart === 'function') {
                        window.CalzadaScope.expandBoundsForStart(map, fixLat, fixLng);
                    }
                    window.__calzadaMyLocOriginFix = {
                        lat: fixLat, lng: fixLng, accuracy: pos.coords.accuracy
                    };
                    updateODDisplay();

                    if (typeof window._calzadaSetUserFix === 'function') {
                        window._calzadaSetUserFix(pos.coords.longitude, pos.coords.latitude);
                    }

                    if (selectedCoords.destination) {
                        executeRouteQuery();
                    }
                } else {
                    showToast(t('planner.toast_locate_failed'), 'error');
                    originPlaceName = '';
                    selectedCoords.origin = null;
                    updateODDisplay();
                }
            };

            if (!navigator.geolocation) {
                finalizeFix(null);
                return;
            }

            const accuracyOf = (p) => (p && p.coords && typeof p.coords.accuracy === 'number')
                ? p.coords.accuracy
                : Infinity;

            // 1. The map already knows where you are (location dot, last 20 s, good to 80 m): use it now.
            const recent = typeof window._calzadaGetRecentFix === 'function' ? window._calzadaGetRecentFix(20000) : null;
            if (recent && recent.acc <= 80) {
                finalizeFix({ coords: { latitude: recent.lat, longitude: recent.lng, accuracy: recent.acc } });
                return;
            }

            // 2. Otherwise ask for GPS. Take the first reading good to 50 m; after 5 s take the best one
            //    seen. A quick network/cached reading runs alongside so there is something to fall back on.
            //    A rough first fix is refined later by the location watch (see onPosition).
            const consider = (pos) => {
                if (resolved || !pos) return;
                if (!bestFix || accuracyOf(pos) < accuracyOf(bestFix)) bestFix = pos;
                if (accuracyOf(pos) <= 50) finalizeFix(pos);
            };
            myLocWatchId = navigator.geolocation.watchPosition(
                consider,
                (err) => {
                    if (resolved) return;
                    // Permission denied will not recover; timeouts wait for the 5 s cap.
                    if (err && err.code === 1) finalizeFix(null);
                },
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 5000 }
            );
            try {
                navigator.geolocation.getCurrentPosition(consider, () => {}, { enableHighAccuracy: false, maximumAge: 60000, timeout: 4000 });
            } catch (_) { /* ignore */ }
            myLocWatchTimer = setTimeout(() => finalizeFix(bestFix), 5000);
        }

        document.getElementById('swapLocationsBtn').addEventListener('click', () => {
            // A starting point outside Brgy. Uno, Real and Halang cannot become the destination
            if (originOutsideArea()) { showSwapBlocked(); return; }
            const tempC = selectedCoords.origin;
            selectedCoords.origin = selectedCoords.destination;
            selectedCoords.destination = tempC;

            const tempN = originPlaceName;
            originPlaceName = destPlaceName;
            destPlaceName = tempN;
            currentOriginKind = 'place';
            originPlaceId = '';
            currentOriginBarangay = getOriginBarangay();

            updateODDisplay();
            executeRouteQuery();
        });

        const selectLocation = (name, coords, placeObj) => {
            if (coords && Array.isArray(coords)) {
                const lat = Number(coords[0]);
                const lng = Number(coords[1]);
                if (activeSelectingField === 'destination') {
                    if (window.CalzadaScope && typeof window.CalzadaScope.contains === 'function' && !window.CalzadaScope.contains(lat, lng)) {
                        const toastMsg = (typeof window.t === 'function')
                            ? window.t('scope.outside_toast')
                            : 'Calzada covers Brgy. Uno, Real and Halang for now.';
                        (window.showToast || showToast)(toastMsg, 'warning');
                        return false;
                    }
                }
            }
            if (activeSelectingField === 'origin') {
                selectedCoords.origin = coords;
                originPlaceName = name;
                currentOriginKind = (isMapPicking || name === t('planner.pinned_location')) ? 'pinned' : 'place';
                originPlaceId = (placeObj && placeObj.id) ? placeObj.id : '';
                currentOriginBarangay = (placeObj && placeObj.barangay) ? placeObj.barangay : null;
                if (coords && coords.length >= 2 && window.CalzadaScope && typeof window.CalzadaScope.expandBoundsForStart === 'function') {
                    window.CalzadaScope.expandBoundsForStart(map, coords[0], coords[1]);
                }
            } else {
                selectedCoords.destination = coords;
                destPlaceName = name;
            }
            updateODDisplay();
            closeLocationModal();
            if (selectedCoords.origin && selectedCoords.destination) {
                executeRouteQuery();
            }
        };
        window.selectLocation = selectLocation;

        // Mode Selection (Single source of truth for all mode-toggle UI elements)
        const setModeUI = (mode) => {
            document.querySelectorAll('.segment-btn[data-mode]').forEach(btn => {
                const isActive = btn.dataset.mode === mode;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            document.querySelectorAll('.nav-panel-mode-btn[data-mode]').forEach(btn => {
                const isActive = btn.dataset.mode === mode;
                btn.classList.toggle('active', isActive);
                btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            });
            const amtWalk = document.getElementById('amtWalk');
            const amtJeep = document.getElementById('amtJeep');
            if (amtWalk) {
                amtWalk.classList.toggle('active', mode === 'walking');
                amtWalk.setAttribute('aria-selected', mode === 'walking' ? 'true' : 'false');
            }
            if (amtJeep) {
                amtJeep.classList.toggle('active', mode === 'jeepney');
                amtJeep.setAttribute('aria-selected', mode === 'jeepney' ? 'true' : 'false');
            }
        };

        document.getElementById('modeWalking').addEventListener('click', () => {
            userExplicitMode = true; noJeepOverride = false;
            selectedMode = 'walking';
            setModeUI('walking');
            executeRouteQuery();
        });
        document.getElementById('modeJeepney').addEventListener('click', () => {
            userExplicitMode = true; noJeepOverride = false;
            selectedMode = 'jeepney';
            setModeUI('jeepney');
            executeRouteQuery();
        });

        // =============================================
        // MATH & GEOMETRY
        // =============================================

        // Returns distance in KM
        const getHaversineDist = (lat1, lon1, lat2, lon2) => {
            const R = 6371;
            const dLat = (lat2 - lat1) * Math.PI / 180;
            const dLon = (lon2 - lon1) * Math.PI / 180;
            const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                Math.sin(dLon / 2) * Math.sin(dLon / 2);
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        };
        window.getHaversineDist = getHaversineDist;

        // =============================================
        // ROUTING EXECUTOR — UNIVERSAL 2-LEG (OSRM)
        // =============================================

        // (fmt24h declared earlier in scope)

        // Straight-line metres between a point and a route end (0 if either is missing).
        const gapToRouteM = (a, b) => (a && b) ? getHaversineDist(a[0], a[1], b[0], b[1]) * 1000 : 0;

        // =============================================
        // CURATED JEEPNEY ROUTES (js/transit-engine.js + js/planner-transit.js)
        // =============================================
        // Function declarations (hoisted): executeRouteQuery can run before this part of the file.
        let transitApplyToken = 0;

        function transitLang() {
            try { return (window.getCurrentLang && window.getCurrentLang()) === 'tl' ? 'tl' : 'en'; } catch (_) { return 'en'; }
        }

        function clearTransitPlan() {
            transitOptions = [];
            pendingTransfer = null;
            transitApplyToken++;
            if (window.CalzadaTransitUI) {
                window.CalzadaTransitUI.hideOptions();
                window.CalzadaTransitUI.hideTransfer();
            }
            try { updateRouteSource('next-transit-route', []); } catch (_) { /* map not ready */ }
            clearTransitMarkers();
            clearTerminalChoice();
        }

        // Name of a known place near a point (stop and alighting labels), or null
        function transitPlaceNear(pt, maxM) {
            if (!pt) return null;
            const lists = [window.FALLBACK_PLACES || [], typeof CALAMBA_PLACES_FALLBACK !== 'undefined' ? CALAMBA_PLACES_FALLBACK : []];
            let best = null;
            lists.forEach((list) => list.forEach((p) => {
                const lat = Number(p.lat), lng = Number(p.lng);
                if (!p.name || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
                const d = getHaversineDist(pt[0], pt[1], lat, lng) * 1000;
                if (d <= maxM && (!best || d < best.d)) best = { name: p.name, d };
            }));
            return best ? best.name : null;
        }

        // Where the jeep lets you off, named as exactly as the map allows (Drei: a trip to Calamba City
        // Hall said "get off at 2GO", a shop that only happens to be within 200 m):
        //   1. the stop's own name (curated stops);
        //   2. your destination, when the stop is right at it;
        //   3. the corner, when the walk turns off the jeep's road right at the stop: "National Highway
        //      cor. Chipeco Avenue Extension" (the City Hall trip);
        //   4. a landmark at the stop (government, mall, school, hospital, terminal, bank, hotel within 35 m),
        //      or any place within 15 m;
        //   5. a landmark within 80 m; else the road's name.
        const ALIGHT_LANDMARK_CATS = new Set(['government', 'malls', 'schools', 'health', 'terminals', 'banks', 'hotels']);
        const isLandmarkPlace = (p) => ALIGHT_LANDMARK_CATS.has(p.category) && (p.category !== 'health' || /hospital|medical center|doctors/i.test(p.name));
        function alightPlaceNear(pt, maxM, landmarksOnly) {
            const lists = [window.FALLBACK_PLACES || [], typeof CALAMBA_PLACES_FALLBACK !== 'undefined' ? CALAMBA_PLACES_FALLBACK : []];
            let best = null;
            lists.forEach((list) => list.forEach((p) => {
                const lat = Number(p.lat), lng = Number(p.lng);
                if (!p.name || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
                if (landmarksOnly && !isLandmarkPlace(p)) return;
                const d = getHaversineDist(pt[0], pt[1], lat, lng) * 1000;
                if (d <= maxM && (!best || d < best.d)) best = { name: p.name, d };
            }));
            return best ? best.name : null;
        }
        async function streetAtPoint(pt, maxM, maxCls) {
            try {
                const router = await Promise.race([walkGraphReady, new Promise(r => setTimeout(() => r(null), 1500))]);
                return router && typeof router.streetAt === 'function' ? router.streetAt(pt, maxM, maxCls) : null;
            } catch (_) { return null; }
        }
        async function alightLabel(ref, alightPt, dPt, finalWalk) {
            const stop = transitStopName(ref);
            if (stop) return stop;
            const dest = (destPlaceName || '').trim();
            const destIsPlace = dest && dest !== 'My Location' && !isPinnedLabel(dest) && !COORDINATE_LIKE.test(dest);
            if (destIsPlace && dPt) {
                const dM = getHaversineDist(alightPt[0], alightPt[1], dPt[0], dPt[1]) * 1000;
                const walkM = finalWalk && Number.isFinite(finalWalk.distance) ? finalWalk.distance : dM * 1.25;
                if (dM <= 120 && walkM <= 180) return dest;
            }
            // "National Highway 1" (the route number in the map data) reads "National Highway"
            const cleanRoad = (n) => (n ? n.replace(/^(National Highway)\s+\d+$/i, '$1') : n);
            const road = cleanRoad(await streetAtPoint(alightPt, 30, 1));
            // The street the walk turns into within its first 60 m (so not a turn far down the road)
            let turnInto = null;
            if (road && finalWalk && Array.isArray(finalWalk.steps)) {
                let walked = 0;
                for (const s of finalWalk.steps) {
                    const n = cleanRoad((s.name || '').trim());
                    if (walked > 60) break;
                    if (n && n !== road) { turnInto = n; break; }
                    walked += Number(s.distance) || 0;
                }
            }
            if (road && turnInto) return `${road} cor. ${turnInto}`;
            const atSpot = alightPlaceNear(alightPt, 35, true) || alightPlaceNear(alightPt, 15, false);
            if (atSpot) return atSpot;
            return alightPlaceNear(alightPt, 80, true) || road || null;
        }

        function transitStopName(ref) {
            if (!ref || !ref.stopId) return null;
            return (transitLang() === 'tl' && ref.name_tl) ? ref.name_tl : (ref.name || null);
        }

        function transitHeadsign(leg) {
            return window.CalzadaTransitUI ? window.CalzadaTransitUI.headsignText(leg) : leg.headsign;
        }

        function renderTransitOptionsUI() {
            if (!window.CalzadaTransitUI) return;
            if (terminalTC && window.CalzadaTransitUI.renderTerminalChoices) {
                window.CalzadaTransitUI.renderTerminalChoices(terminalTC, transitSelected, (i) => pickTerminal(i), { hereId: terminalTrip ? terminalTrip.hereId : null });
                return;
            }
            window.CalzadaTransitUI.renderOptions(transitOptions, transitSelected, (i) => {
                if (isTrackingArrival || !transitOptions[i]) return;
                transitSelected = i;
                renderTransitOptionsUI();
                const o = selectedCoords.origin, d = selectedCoords.destination;
                const straight = (o && d) ? getHaversineDist(o[0], o[1], d[0], d[1]) * 1000 : 0;
                setRouteLoading(true);
                applyTransitOption(transitOptions[i], straight)
                    .catch((e) => console.error('Option failed:', e))
                    .finally(() => {
                        setRouteLoading(false);
                        renderPlannerState();
                    });
            });
        }

        // ── Traffic leg fetching & in-memory cache (110 s, so the 2-minute refresh gets new data) ──
        const trafficLegCache = new Map();

        // dir -1: the jeep rides its route's path backwards (other side of the road, other traffic)
        async function fetchLegTraffic(routeId, fromM, toM, dir) {
            const T = window.CalzadaTransit;
            const key = (T && typeof T.legKey === 'function')
                ? T.legKey(routeId, fromM, toM, dir)
                : `${routeId}:${Math.round(fromM / 50) * 50}:${Math.round(toM / 50) * 50}${dir === -1 ? ':r' : ''}`;
            const now = Date.now();
            const cached = trafficLegCache.get(key);
            if (cached && now < cached.expiresAt) {
                return cached.data;
            }
            const f = Math.round(Number(fromM) / 50) * 50;
            const t = Math.round(Number(toM) / 50) * 50;
            const url = `/api/traffic/leg?route=${encodeURIComponent(routeId)}&from=${f}&to=${t}${dir === -1 ? '&dir=r' : ''}`;
            try {
                const res = await fetch(url);
                if (!res.ok) {
                    return { live: false, reason: `http_${res.status}` };
                }
                const data = await res.json();
                trafficLegCache.set(key, { data, expiresAt: now + 110 * 1000 });
                return data;
            } catch (err) {
                return { live: false, reason: 'fetch_failed' };
            }
        }

        async function fetchTrafficForLegs(legs) {
            const T = window.CalzadaTransit;
            const results = {};
            const promises = legs.map(async (leg) => {
                const key = (T && typeof T.legKey === 'function')
                    ? T.legKey(leg.routeId, leg.fromM, leg.toM, leg.dir)
                    : `${leg.routeId}:${Math.round(leg.fromM / 50) * 50}:${Math.round(leg.toM / 50) * 50}${leg.dir === -1 ? ':r' : ''}`;
                const data = await fetchLegTraffic(leg.routeId, leg.fromM, leg.toM, leg.dir);
                results[key] = data;
            });
            await Promise.all(promises);
            return results;
        }

        let trafficNavTimer = null;
        let trafficLineTimer = null;
        function startTrafficNavTracking() {
            stopTrafficNavTracking();
            walkHintDismissed = false;
            // Traffic colours of the road ahead, and the walk-is-faster check, every minute (not while
            // the page is hidden; the live-traffic loop catches up when it is back)
            const lineTick = () => {
                if (!isTrackingArrival || document.hidden) return;
                liveColorsAt = Date.now();
                refreshTrafficLegColors().then(() => maybeShowWalkHint()).catch((e) => console.warn('[traffic-line] refresh failed:', e));
            };
            trafficLineTimer = setInterval(lineTick, LIVE_COLORS_MS);
            setTimeout(lineTick, 15 * 1000);
            // Jeep speed with traffic for the ride, every 2 min: fed to the live ETA (which still adds
            // the walks, the wait and the transfer), never shown on its own
            const navTrafficTick = async () => {
                if (!isTrackingArrival || document.hidden) return;
                const jeepLeg = currentJeepLeg();
                const T = window.CalzadaTransit;
                if (!jeepLeg || !T || !T.jeepSecFromTraffic) return;
                const alightM = jeepLeg.alightPos != null ? jeepLeg.alightPos : jeepLeg.toM;
                // Riding: from where the jeep is now; before boarding: the whole ride
                let fromPos = jeepLeg.fromM;
                if (journeyPhase === 'riding' && currentLocation && T.routeNear) {
                    const near = T.routeNear([currentLocation.lat, currentLocation.lng], 300, [jeepLeg.routeId]);
                    if (near && near.length) fromPos = near[0].pos;
                }
                const fromM = Math.round(Math.min(fromPos, alightM));
                const toM = Math.round(Math.max(fromPos, alightM));
                if (!(toM - fromM >= 300)) return;
                const data = await fetchLegTraffic(jeepLeg.routeId, fromM, toM, T.legDir ? T.legDir(jeepLeg) : 1);
                if (!isTrackingArrival || !data || !data.live) return;
                const sec = T.jeepSecFromTraffic(data, toM - fromM);
                if (!(sec > 0)) return;
                liveTrafficKph = { key: trafficKphKey(jeepLeg), kph: ((toM - fromM) / sec) * 3.6 };
                const tracker = ensureLiveEta();
                if (tracker && tracker.setTrafficKph) tracker.setTrafficKph(liveTrafficKph.kph);
                liveEtaTick();
                syncNavDisplays();
            };
            trafficNavTimer = setInterval(() => { navTrafficTick().catch((e) => console.warn('[traffic] journey ETA refresh failed:', e)); }, LIVE_ETA_MS);
        }

        // ── Live traffic while a jeep route is on screen (before the journey starts) ──
        // Line colours every minute (TomTom flow tiles), jeep times every 2 min (TomTom Routing, which
        // has the smaller daily budget). Paused while the page is hidden; back on the page it catches up
        // at once. The cards keep their order and the user's pick; a failed refresh keeps the last data.
        const LIVE_COLORS_MS = 60 * 1000;
        const LIVE_ETA_MS = 2 * 60 * 1000;
        let liveTrafficTimer = null;
        let liveColorsAt = 0, liveEtaAt = 0, liveTrafficBusy = false;

        const liveTrafficShown = () => selectedMode !== 'walking' && Array.isArray(transitOptions)
            && transitOptions.length > 0 && trafficLegCtxs.length > 0;

        function startLiveTraffic() {
            liveColorsAt = liveEtaAt = Date.now();
            if (!liveTrafficTimer) liveTrafficTimer = setInterval(liveTrafficTick, 15 * 1000);
        }

        async function liveTrafficTick() {
            if (document.hidden || liveTrafficBusy) return;
            if (!liveTrafficShown()) {
                clearInterval(liveTrafficTimer);
                liveTrafficTimer = null;
                return;
            }
            const now = Date.now();
            if (isTrackingArrival) {
                // The journey has its own timers; this only catches up after the page was hidden
                if (now - liveColorsAt >= LIVE_COLORS_MS) {
                    liveColorsAt = now;
                    refreshTrafficLegColors().then(() => maybeShowWalkHint()).catch((e) => console.warn('[traffic-line] refresh failed:', e));
                }
                return;
            }
            const dueColors = now - liveColorsAt >= LIVE_COLORS_MS;
            const dueEta = now - liveEtaAt >= LIVE_ETA_MS;
            if (!dueColors && !dueEta) return;
            liveTrafficBusy = true;
            try {
                if (dueColors) { liveColorsAt = now; await refreshTrafficLegColors(trafficLegsToken); }
                if (dueEta) { liveEtaAt = now; await refreshShownTrafficTimes(); }
            } catch (e) {
                console.warn('[traffic] live refresh failed:', e);
            } finally {
                liveTrafficBusy = false;
            }
        }
        document.addEventListener('visibilitychange', () => { if (!document.hidden && liveTrafficTimer) liveTrafficTick(); });

        // Unique jeep legs of the given options, for /api/traffic/leg
        function trafficLegsOf(opts) {
            const T = window.CalzadaTransit;
            const out = [];
            const seen = new Set();
            (opts || []).forEach((opt) => (opt && opt.legs || []).forEach((leg) => {
                if (leg.type !== 'jeep' || !Number.isFinite(leg.fromM) || !Number.isFinite(leg.toM)) return;
                const dir = T && T.legDir ? T.legDir(leg) : 1;
                const k = T && T.legKey ? T.legKey(leg.routeId, leg.fromM, leg.toM, dir) : `${leg.routeId}:${leg.fromM}:${leg.toM}`;
                if (seen.has(k)) return;
                seen.add(k);
                out.push({ routeId: leg.routeId, fromM: leg.fromM, toM: leg.toM, dir });
            }));
            return out;
        }

        // The jeep times of the shown trip come from TomTom where it answered: the summary, the transfer
        // and (through syncSelectedCardTotal) the selected card. true when something changed.
        function syncShownTrafficTimes() {
            const opt = transitOptions && transitOptions[transitSelected];
            if (!opt || selectedMode === 'walking') return false;
            const jeeps = opt.legs.filter((l) => l.type === 'jeep');
            let changed = false;
            if (jeeps[0] && jeeps[0].trafficLive && jeeps[0].min !== currentTransitDur) {
                currentTransitDur = jeeps[0].min;
                changed = true;
            }
            if (pendingTransfer && jeeps[1] && jeeps[1].trafficLive && pendingTransfer.jeep.min !== jeeps[1].min) {
                pendingTransfer.jeep.min = jeeps[1].min;
                pendingTransfer.extraMin = pendingTransfer.waitMin + jeeps[1].min + pendingTransfer.finalWalkMin;
                changed = true;
            }
            return changed;
        }

        // The selected card shows the same total as the summary (real walks instead of estimates)
        function syncSelectedCardTotal(opt) {
            const fw = getFinalWalkInfo();
            const total = currentWalkDur + currentTransitDur + (fw.finalWalkMin || 0) + (pendingTransfer ? pendingTransfer.extraMin : 0);
            const walkM = currentWalkDist * 1000 + (fw.finalWalkM || 0) + (pendingTransfer ? pendingTransfer.finalWalkM : 0);
            if (window.CalzadaTransitUI) window.CalzadaTransitUI.setOptionActual(transitSelected, total, walkM);
            // Terminal choice: the map pin of the picked terminal shows the same time as its card
            if (terminalTC && opt && transitOptions[transitSelected] === opt && Number.isFinite(total)) opt.totalMin = total;
        }

        // New TomTom times into the options on screen: same order, same pick, same tags; each card's
        // total moves by its jeep time change (the walks it shows stay)
        function applyTrafficToShown(trafficMap) {
            const T = window.CalzadaTransit;
            if (!trafficMap || !T || !T.retimeOption || !transitOptions || !transitOptions.length) return;
            if (!Object.values(trafficMap).some((d) => d && d.live)) return; // nothing new: keep the times shown
            const jeepMin = (o) => o.legs.filter((l) => l.type === 'jeep').reduce((s, l) => s + l.min, 0);
            const prev = transitOptions;
            transitOptions = prev.map((o) => {
                const r = T.retimeOption(o, trafficMap);
                return { ...r, tags: o.tags, totalMin: o.totalMin + jeepMin(r) - jeepMin(o) };
            });
            if (terminalTC) terminalTC.choices.forEach((c, i) => { if (c.option && transitOptions[i]) c.option = transitOptions[i]; });
            renderTransitOptionsUI();
            if (transitOptions[transitSelected]) {
                syncShownTrafficTimes();
                updateSummaryRow();
                renderItinerary();
                syncSelectedCardTotal(transitOptions[transitSelected]);
            }
            // The map pins show each terminal's minutes too: keep them in step with the cards
            if (terminalTC) drawTerminalPins();
        }

        async function refreshShownTrafficTimes() {
            const opts = transitOptions, odKey = transitODKey;
            const legs = trafficLegsOf(opts);
            if (!legs.length) return;
            const trafficMap = await fetchTrafficForLegs(legs);
            // The trip changed or the journey started while the data was on its way
            if (opts !== transitOptions || odKey !== transitODKey || isTrackingArrival) return;
            applyTrafficToShown(trafficMap);
        }

        function stopTrafficNavTracking() {
            if (trafficNavTimer) {
                clearInterval(trafficNavTimer);
                trafficNavTimer = null;
            }
            if (trafficLineTimer) {
                clearInterval(trafficLineTimer);
                trafficLineTimer = null;
            }
            hideWalkHint();
        }

        // true when curated routes handled the trip (options shown, first jeep routed)
        // Jeepney picked on a trip where walking is about as fast or faster (engine terminalRides): say so.
        // opt null: hide that note (other notes in the same spot are left alone)
        function showSlowerRideHint(opt) {
            const el = document.getElementById('walkableTripHint');
            if (!el) return;
            if (!opt || !Number.isFinite(opt.walkAllMin)) {
                if (el.dataset.kind === 'slower') { el.style.display = 'none'; delete el.dataset.kind; }
                return;
            }
            const n = Math.round(opt.totalMin - opt.walkAllMin);
            const m = formatDistanceM(Math.round(opt.walkM));
            el.innerHTML = '<ion-icon name="walk-outline"></ion-icon><span></span>';
            el.querySelector('span').textContent = n >= 1
                ? t('planner.jeep_slower_than_walk', { n, w: opt.walkAllMin, m })
                : t('planner.jeep_as_fast_as_walk', { w: opt.walkAllMin, m });
            el.dataset.kind = 'slower';
            el.style.display = 'inline-flex';
        }

        // how.slower: with no usual option, the terminal rides where walking is faster (Jeepney picked)
        // Live traffic for the ride times: wait this long, then show the route and retime it when traffic
        // arrives (applyTrafficToShown). Was 2.5 s, which made "Finding routes" feel slow on every jeep trip.
        const TRAFFIC_WAIT_MS = 1200;
        async function planWithTransitRoutes(oPt, dPt, straightDistM, how) {
            const T = window.CalzadaTransit;
            if (!T) return false;
            showSlowerRideHint(null);
            try {
                await Promise.race([T.load(), new Promise(r => setTimeout(r, 2500))]);
                if (window.CalzadaFare) await Promise.race([window.CalzadaFare.load(), new Promise(r => setTimeout(r, 2000))]);
                if (!T.isReady()) { clearTransitPlan(); return false; }
                // Destination in Real / Halang, user near the terminals: "Saan ka sasakay?"
                const tc = T.terminalChoices ? T.terminalChoices(oPt, dPt, destKnownBarangay()) : null;
                if (tc) return await planWithTerminalChoice(T, tc, oPt, dPt, straightDistM);
                clearTerminalChoice();
                terminalTrip = null;
                let opts = T.plan(oPt, dPt);
                // Jeepney picked where walking is faster (e.g. SM City -> Calamba City Hall): the terminal ride anyway
                const slowerRides = (!opts.length && how && how.slower && T.terminalRides) ? T.terminalRides(oPt, dPt) : [];
                if (!opts.length) opts = slowerRides;
                if (!opts.length) { clearTransitPlan(); return false; }

                // Collect unique jeep legs for traffic evaluation
                const uniqueLegs = [];
                const seenLegKeys = new Set();
                opts.forEach(opt => {
                    (opt.legs || []).forEach(leg => {
                        if (leg.type === 'jeep' && Number.isFinite(leg.fromM) && Number.isFinite(leg.toM)) {
                            const k = T.legKey ? T.legKey(leg.routeId, leg.fromM, leg.toM, T.legDir ? T.legDir(leg) : 1) : `${leg.routeId}:${leg.fromM}:${leg.toM}`;
                            if (!seenLegKeys.has(k)) {
                                seenLegKeys.add(k);
                                uniqueLegs.push({ routeId: leg.routeId, fromM: leg.fromM, toM: leg.toM, dir: T.legDir ? T.legDir(leg) : 1 });
                            }
                        }
                    });
                });

                const trafficPromise = fetchTrafficForLegs(uniqueLegs);
                prefetchLegColors(opts[0]);
                let trafficData = null;
                try {
                    trafficData = await Promise.race([
                        trafficPromise,
                        new Promise(r => setTimeout(() => r(null), TRAFFIC_WAIT_MS))
                    ]);
                } catch (_) {}
                // A newer search is waiting: this one is out of date, draw nothing
                if (routeQueryAgain) return true;

                let finalOpts = opts;
                if (trafficData && T.retime) {
                    finalOpts = T.retime(opts, trafficData);
                } else if (!trafficData) {
                    // Slow response (2.5s timeout): background update when data arrives without reordering or changing pick
                    trafficPromise.then((trafficMap) => {
                        if (!trafficMap) return;
                        const currKey = [oPt, dPt].map(p => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join('|');
                        if (currKey !== transitODKey || terminalTC) return;
                        applyTrafficToShown(trafficMap);
                    }).catch(e => console.warn('[traffic] Background leg retime failed:', e));
                }

                // Same trip again (e.g. a live origin moved a little): keep the option the user picked
                const key = [oPt, dPt].map(p => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join('|');
                let sel = 0;
                if (transferPreferred) {
                    const i = finalOpts.findIndex(o => {
                        const j = o.legs.find(l => l.type === 'jeep');
                        return j && (j.routeId === transferPreferred || (j.alsoRoutes || []).includes(transferPreferred));
                    });
                    if (i >= 0) sel = i;
                } else if (key === transitODKey) {
                    const prevKey = transitOptions[transitSelected] && transitOptions[transitSelected].key;
                    const i = finalOpts.findIndex(o => o.key === prevKey);
                    if (i >= 0) sel = i;
                }
                transferPreferred = null;
                transitOptions = finalOpts;
                transitODKey = key;
                transitSelected = sel;
                renderTransitOptionsUI();
                await applyTransitOption(finalOpts[sel], straightDistM);
                showSlowerRideHint(slowerRides.length ? finalOpts[sel] : null);
                return true;
            } catch (e) {
                console.error('Curated routes failed; using the highway route:', e);
                clearTransitPlan();
                return false;
            }
        }

        // ── Terminal choice: one option per terminal (destination in Real / Halang) ──
        const destKeyOf = (d) => (Array.isArray(d) ? `${Number(d[0]).toFixed(4)},${Number(d[1]).toFixed(4)}` : '');

        // Barangay of the destination when it is a listed place (places data), else null (the boundaries decide)
        function destKnownBarangay() {
            const d = selectedCoords.destination;
            const name = String(destPlaceName || '').trim().toLowerCase();
            if (!d || !name) return null;
            const lists = [window.FALLBACK_PLACES || [], typeof CALAMBA_PLACES_FALLBACK !== 'undefined' ? CALAMBA_PLACES_FALLBACK : []];
            for (const list of lists) {
                for (const p of list) {
                    if (!p || !p.name || !p.barangay) continue;
                    const lat = Number(p.lat), lng = Number(p.lng);
                    if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
                    if (String(p.name).trim().toLowerCase() === name && getHaversineDist(d[0], d[1], lat, lng) * 1000 <= 150) return String(p.barangay);
                }
            }
            return null;
        }

        function terminalName(c) {
            if (!c) return '';
            return (transitLang() === 'tl' && c.name_tl) ? c.name_tl : c.name;
        }

        async function planWithTerminalChoice(T, tc, oPt, dPt, straightDistM) {
            const ids = tc.choices.map(c => c.stopId);
            if (terminalPinned && terminalPinned.destKey !== destKeyOf(dPt)) terminalPinned = null;
            const hereId = T.terminalAt(oPt, tc.area);
            // The user's pick for this destination, else the terminal they are standing at, else the
            // terminal of the jeep a transfer was heading for, else the recommended one
            let stopId = null;
            if (terminalPinned && ids.includes(terminalPinned.stopId)) stopId = terminalPinned.stopId;
            else if (hereId && ids.includes(hereId)) stopId = hereId;
            else if (transferPreferred) {
                const c = tc.choices.find(x => x.routeIds.includes(transferPreferred));
                if (c) stopId = c.stopId;
            }
            if (!stopId) stopId = tc.choices[0].stopId;
            transferPreferred = null;

            // Collect unique jeep legs from choices
            const uniqueLegs = [];
            const seenLegKeys = new Set();
            tc.choices.forEach(c => {
                if (c.option && c.option.legs) {
                    c.option.legs.forEach(leg => {
                        if (leg.type === 'jeep' && Number.isFinite(leg.fromM) && Number.isFinite(leg.toM)) {
                            const k = T.legKey ? T.legKey(leg.routeId, leg.fromM, leg.toM, T.legDir ? T.legDir(leg) : 1) : `${leg.routeId}:${leg.fromM}:${leg.toM}`;
                            if (!seenLegKeys.has(k)) {
                                seenLegKeys.add(k);
                                uniqueLegs.push({ routeId: leg.routeId, fromM: leg.fromM, toM: leg.toM, dir: T.legDir ? T.legDir(leg) : 1 });
                            }
                        }
                    });
                }
            });

            const trafficPromise = fetchTrafficForLegs(uniqueLegs);
            const firstChoice = tc.choices.find((c) => c.stopId === stopId);
            prefetchLegColors(firstChoice && firstChoice.option);
            let trafficData = null;
            try {
                trafficData = await Promise.race([
                    trafficPromise,
                    new Promise(r => setTimeout(() => r(null), TRAFFIC_WAIT_MS))
                ]);
            } catch (_) {}
            if (routeQueryAgain) return true;

            if (trafficData && T.retimeOption) {
                tc.choices.forEach(c => {
                    if (c.option) c.option = T.retimeOption(c.option, trafficData);
                });
            } else if (!trafficData) {
                trafficPromise.then((trafficMap) => {
                    if (!trafficMap || !terminalTC) return;
                    const currKey = [oPt, dPt].map(p => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join('|');
                    if (currKey !== transitODKey) return;
                    applyTrafficToShown(trafficMap);
                }).catch(e => console.warn('[traffic] Background terminal retime failed:', e));
            }

            terminalTC = tc;
            terminalTrip = {
                area: tc.area,
                chosenId: stopId,
                hereId: hereId && ids.includes(hereId) ? hereId : null,
                choices: tc.choices.map(c => ({ stopId: c.stopId, name: c.name, name_tl: c.name_tl, pt: c.pt, routeIds: c.routeIds }))
            };
            transitOptions = tc.choices.map(c => c.option);
            transitSelected = Math.max(0, ids.indexOf(stopId));
            transitODKey = [oPt, dPt].map(p => `${p[0].toFixed(3)},${p[1].toFixed(3)}`).join('|');
            renderTransitOptionsUI();
            await applyTransitOption(transitOptions[transitSelected], straightDistM);
            drawTerminalPins();
            return true;
        }

        // The user picked a terminal (card or map pin)
        function pickTerminal(i) {
            if (isTrackingArrival || !terminalTC || !terminalTC.choices[i] || !transitOptions[i]) return;
            const c = terminalTC.choices[i];
            terminalPinned = { stopId: c.stopId, destKey: destKeyOf(selectedCoords.destination) };
            if (terminalTrip) terminalTrip.chosenId = c.stopId;
            transitSelected = i;
            renderTransitOptionsUI();
            drawTerminalPins();
            const o = selectedCoords.origin, d = selectedCoords.destination;
            const straight = (o && d) ? getHaversineDist(o[0], o[1], d[0], d[1]) * 1000 : 0;
            setRouteLoading(true);
            applyTransitOption(transitOptions[i], straight)
                .catch((e) => console.error('Terminal choice failed:', e))
                .finally(() => {
                    setRouteLoading(false);
                    renderPlannerState();
                    drawTerminalPins();
                    saveJourneyState();
                });
        }

        function clearTerminalPins() {
            terminalPins.forEach(m => { try { m.remove(); } catch (_) { /* gone */ } });
            terminalPins = [];
        }

        function clearTerminalChoice() {
            terminalTC = null;
            if (!isTrackingArrival) terminalTrip = null;
            if (window.CalzadaTransitUI && window.CalzadaTransitUI.hideTerminalChoices) window.CalzadaTransitUI.hideTerminalChoices();
            clearTerminalPins();
        }

        // Tablet / desktop: only display the user's selected terminal pin on the map
        const terminalPinsShown = () => !!terminalTC && !isTrackingArrival && window.innerWidth >= 768;
        function drawTerminalPins() {
            clearTerminalPins();
            if (!terminalPinsShown() || typeof maplibregl === 'undefined' || !map) return;
            const fmt = (window.CalzadaTransitUI && window.CalzadaTransitUI.fmtDur) || ((m) => `${m} min`);
            terminalTC.choices.forEach((c, i) => {
                // Only display the selected terminal (hide unselected choices from map)
                if (i !== transitSelected) return;

                // If this is a transfer trip and a change marker is already placed at this terminal,
                // do not render a duplicate overlapping pin
                if (pendingTransfer) {
                    const x = pendingTransfer;
                    const atTransfer = getHaversineDist(c.pt[0], c.pt[1], x.boardPt[0], x.boardPt[1]) * 1000 <= 60;
                    if (atTransfer) return;
                }

                const on = true;
                const name = terminalName(c);
                const mins = fmt(transitOptions[i] ? transitOptions[i].totalMin : c.option.totalMin);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'czt-tpin is-on';
                btn.setAttribute('aria-label', `${name}, ${mins}`);
                btn.setAttribute('aria-pressed', 'true');
                const chip = document.createElement('span');
                chip.className = 'czt-tpin-chip';
                const b = document.createElement('b');
                b.textContent = name;
                chip.appendChild(b);
                chip.appendChild(document.createTextNode(` · ${mins}`));
                if (c.recommended) {
                    const r = document.createElement('span');
                    r.className = 'czt-tpin-rec';
                    r.textContent = 'Recommended';
                    chip.appendChild(r);
                }
                const dot = document.createElement('span');
                dot.className = 'czt-tpin-dot';
                btn.appendChild(chip);
                btn.appendChild(dot);
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    if (i !== transitSelected) pickTerminal(i);
                });
                const m = new maplibregl.Marker({ element: btn, anchor: 'center' }).setLngLat([c.pt[1], c.pt[0]]).addTo(map);
                // MapLibre labels every marker "Map marker": keep the terminal's name for screen readers
                btn.setAttribute('aria-label', `${name}, ${mins}`);
                btn.style.zIndex = '3';
                terminalPins.push(m);
            });
        }

        // The terminal the user left, greyed on the map for a few seconds after a switch (tablet / desktop)
        function showOldTerminalPin(c) {
            if (terminalOldPin) { try { terminalOldPin.remove(); } catch (_) { /* gone */ } terminalOldPin = null; }
            if (!c || window.innerWidth < 768 || typeof maplibregl === 'undefined' || !map) return;
            const el = document.createElement('div');
            el.className = 'czt-tpin is-old';
            el.setAttribute('aria-hidden', 'true');
            const chip = document.createElement('span');
            chip.className = 'czt-tpin-chip';
            chip.textContent = terminalName(c);
            const dot = document.createElement('span');
            dot.className = 'czt-tpin-dot';
            el.appendChild(chip);
            el.appendChild(dot);
            const m = new maplibregl.Marker({ element: el, anchor: 'center' }).setLngLat([c.pt[1], c.pt[0]]).addTo(map);
            terminalOldPin = m;
            setTimeout(() => { if (terminalOldPin === m) { try { m.remove(); } catch (_) { /* gone */ } terminalOldPin = null; } }, 8000);
        }

        // During a journey, before the first jeep: at another terminal (two fixes in a row), or
        // already riding a jeep that left another terminal → switch to it. No question asked.
        function checkTerminalAutoSwitch(lat, lng, speed) {
            const T = window.CalzadaTransit;
            if (!terminalTrip || !isTrackingArrival || terminalAuto.switching || !T) return;
            if (!T.isReady()) { if (T.load) T.load(); return; }
            // Before the first jeep (walking to it), or riding the first jeep of a trip that changes
            // jeeps at a terminal (coming from farther away). On the last jeep there is nothing to switch.
            const onFirstJeep = !!pendingTransfer && activeLegIndex === 1;
            if (activeLegIndex !== 0 && !onFirstJeep) return;
            if (Date.now() - terminalAuto.lastSwitchAt < 60000) return;
            const p = [lat, lng];
            const nowMs = Date.now();
            // Speed from the fix, else from the last two fixes
            let v = Number.isFinite(speed) && speed >= 0 ? speed : NaN;
            const lf = terminalAuto.lastFix;
            if (!Number.isFinite(v) && lf && nowMs - lf.t > 500) v = (getHaversineDist(lf.lat, lf.lng, lat, lng) * 1000) / ((nowMs - lf.t) / 1000);
            terminalAuto.lastFix = { lat, lng, t: nowMs };
            const chosen = terminalTrip.chosenId;
            const nearC = terminalTrip.choices.find(c => getHaversineDist(lat, lng, c.pt[0], c.pt[1]) * 1000 <= 120);
            if (nearC) terminalAuto.lastNear = nearC.stopId;

            const at = T.terminalAt(p, terminalTrip.area);
            if (at && at !== chosen && terminalTrip.choices.some(c => c.stopId === at)) {
                if (terminalAuto.at !== at) { terminalAuto.at = at; terminalAuto.hits = 0; terminalAuto.atSince = nowMs; }
                terminalAuto.hits++;
                // Walking to the jeep: two fixes there. On a jeep: it may only be stopping to let people
                // off, so the user must have stayed there, not moving, for a while (got off).
                const still = !(v > 1.5);
                const ready = onFirstJeep ? (still && nowMs - terminalAuto.atSince >= 45000) : terminalAuto.hits >= 2;
                if (ready) { switchTerminal(at, p, false); return; }
                // A phone standing still may send no new fix: look again when the wait is over
                if (onFirstJeep && !terminalAuto.timer) {
                    terminalAuto.timer = setTimeout(() => {
                        terminalAuto.timer = null;
                        const here = currentLocation && Number.isFinite(currentLocation.lat) ? [currentLocation.lat, currentLocation.lng] : null;
                        if (here && terminalAuto.at === at && T.terminalAt(here, terminalTrip ? terminalTrip.area : null) === at) {
                            checkTerminalAutoSwitch(here[0], here[1], 0);
                        }
                    }, 46000);
                }
                return;
            }
            terminalAuto.at = null;
            terminalAuto.hits = 0;
            if (terminalAuto.timer) { clearTimeout(terminalAuto.timer); terminalAuto.timer = null; }

            if (!(v >= 12 / 3.6)) { terminalAuto.rideRoute = null; terminalAuto.rideFixes = 0; return; }
            // Moving at jeep speed on the path of a jeep from another terminal, away from it. The roads out
            // of the terminals soon join, so the terminal is the one the user came close to on this trip,
            // else the nearest one behind them along that path.
            const cands = [];
            for (const c of terminalTrip.choices) {
                if (c.stopId === chosen) continue;
                for (const rn of T.routeNear(p, 25, c.routeIds)) {
                    const sp = T.stopPosOn(rn.routeId, c.stopId);
                    if (sp == null) continue;
                    const fromStop = rn.pos - sp;
                    if (fromStop >= 20 && fromStop <= 1500) cands.push({ stopId: c.stopId, routeId: rn.routeId, pos: rn.pos, fromStop });
                }
            }
            if (!cands.length) { terminalAuto.rideRoute = null; terminalAuto.rideFixes = 0; return; }
            // On the first jeep: only a road the current jeep does not take tells that the user changed jeeps
            if (onFirstJeep && distToPathM(lat, lng, (transitRouteGeojson && transitRouteGeojson.coordinates) || []) <= 40) {
                terminalAuto.rideRoute = null; terminalAuto.rideFixes = 0; return;
            }
            const hit = cands.find(x => x.stopId === terminalAuto.lastNear) || cands.sort((a, b) => a.fromStop - b.fromStop)[0];
            if (terminalAuto.rideRoute === hit.routeId && hit.pos > terminalAuto.lastPos) terminalAuto.rideFixes++;
            else terminalAuto.rideFixes = 1;
            terminalAuto.rideRoute = hit.routeId;
            terminalAuto.lastPos = hit.pos;
            if (terminalAuto.rideFixes >= 3) switchTerminal(hit.stopId, p, true);
        }

        // Metres from a point to a [lat, lng] polyline (flat projection, fine at this scale)
        function distToPathM(lat, lng, coords) {
            if (!Array.isArray(coords) || coords.length < 2) return Infinity;
            const kx = 111320 * Math.cos(lat * Math.PI / 180), ky = 110574;
            let best = Infinity;
            for (let i = 1; i < coords.length; i++) {
                const ax = (coords[i - 1][1] - lng) * kx, ay = (coords[i - 1][0] - lat) * ky;
                const bx = (coords[i][1] - lng) * kx, by = (coords[i][0] - lat) * ky;
                const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
                const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0;
                best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
            }
            return best;
        }

        // Re-plan the journey from the terminal the user is at (or rode away from)
        async function switchTerminal(stopId, herePt, riding) {
            if (!terminalTrip || terminalAuto.switching) return;
            const c = terminalTrip.choices.find(x => x.stopId === stopId);
            if (!c) return;
            const prev = terminalTrip.choices.find(x => x.stopId === terminalTrip.chosenId) || null;
            terminalAuto.switching = true;
            terminalAuto.lastSwitchAt = Date.now();
            terminalAuto.at = null; terminalAuto.hits = 0; terminalAuto.rideRoute = null; terminalAuto.rideFixes = 0;
            try {
                terminalPinned = { stopId, destKey: destKeyOf(selectedCoords.destination) };
                // Got off the first jeep at this terminal: that jeep (and the walk to it) is done
                const doneLegs = [];
                let doneMin = 0;
                if (pendingTransfer && activeLegIndex === 1) {
                    const stops = lastItineraryStops || {};
                    if (currentWalkDist * 1000 >= 10) doneLegs.push({ type: 'walk', durationMin: Math.round(currentWalkDur), distanceKm: Math.round(currentWalkDist * 100) / 100, fare: 0, boardStop: null, alightStop: null });
                    doneLegs.push({
                        type: 'jeepney',
                        durationMin: Math.max(1, Math.round(currentTransitDur - (currentWaitMin || 0))),
                        waitMin: Number.isFinite(journeyWaitedMin) ? journeyWaitedMin : (currentWaitMin || 0),
                        distanceKm: Math.round(currentTransitDist * 100) / 100,
                        fare: Math.round(currentFare * 100) / 100,
                        boardStop: String(stops.boardAt || transitRouteGeojson?.boardName || 'National Highway').slice(0, 120),
                        alightStop: String(c.name).slice(0, 120)
                    });
                    doneMin = currentWalkDur + currentTransitDur;
                    pendingTransfer = null;
                    if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
                }
                // The saved trip keeps the first origin label, like a re-compute at a transfer stop
                priorTrip = {
                    originName: (priorTrip && priorTrip.originName) || originPlaceName,
                    legs: [...((priorTrip && Array.isArray(priorTrip.legs)) ? priorTrip.legs : []), ...doneLegs],
                    estimatedMin: ((priorTrip && priorTrip.estimatedMin) || 0) + doneMin
                };
                // Riding already: plan from the terminal itself (the walk there is done)
                selectedCoords.origin = riding ? c.pt.slice() : herePt.slice();
                originPlaceName = c.name;
                userExplicitMode = true; noJeepOverride = false;
                selectedMode = 'jeepney';
                updateRouteSource('completed-route', []);
                ensureOriginMarker();
                updateODDisplay();

                await executeRouteQuery();

                lastMatchedSegmentIndex = 0;
                startActiveJourneyUI();
                activeLegIndex = riding ? 1 : 0;
                saveJourneyState();
                if (window.CalzadaTransitUI && window.CalzadaTransitUI.showAutoSwitch) {
                    window.CalzadaTransitUI.showAutoSwitch({ terminalName: terminalName(c), previousName: terminalName(prev), riding: !!riding });
                }
                showOldTerminalPin(prev);
            } catch (e) {
                console.error('Terminal switch failed:', e);
            } finally {
                terminalAuto.switching = false;
            }
        }

        // Route the first jeep of an option with the planner's usual walk / jeep / walk legs.
        // A second jeep becomes pendingTransfer: shown in the itinerary and on the map, and
        // re-computed from its stop when the user gets there.
        async function applyTransitOption(opt, straightDistM) {
            const token = ++transitApplyToken;
            const oPt = selectedCoords.origin, dPt = selectedCoords.destination;
            if (!opt || !oPt || !dPt) return;
            const legs = opt.legs;
            const ji = legs.findIndex(l => l.type === 'jeep');
            const j1 = legs[ji];
            const rest = legs.slice(ji + 1);
            const j2 = rest.find(l => l.type === 'jeep') || null;
            const boardPt = j1.coords[0];
            const alightPt = j1.coords[j1.coords.length - 1];

            const footOrLine = async (a, b) => {
                let r = null;
                try { r = await fetchOSRMRouteCoords(a, b, 'foot'); } catch (e) { console.error('Walk OSRM error:', e); }
                if (!r || !r.coordinates || r.coordinates.length < 2) {
                    const d = Math.max(1, getHaversineDist(a[0], a[1], b[0], b[1]) * 1000 * 1.25);
                    r = { coordinates: [a, b], distance: d, duration: (d / 1000 / WALK_SPEED_KPH) * 3600, approximate: true, steps: [] };
                }
                return r;
            };

            const wRes = await footOrLine(oPt, boardPt);
            if (token !== transitApplyToken) return;
            const walkNames = (wRes.steps || []).map(s => (s.name || '').trim()).filter(Boolean);
            const roadName = walkNames.length ? walkNames[walkNames.length - 1] : null;
            const boardName = transitStopName(j1.board) || transitPlaceNear(boardPt, 150) || roadName || 'National Highway';

            const afterTarget = j2 ? j2.coords[0] : dPt;
            const xferWalk = j2 && rest[0] && rest[0].type === 'walk' ? rest[0] : null;
            let fwRes = null;
            if (xferWalk && xferWalk.via && xferWalk.distM > 0) {
                // A walk the route data describes (e.g. along SM City Calamba): its own walking line
                // when it has one, else a straight line between the two stops
                const d = xferWalk.distM;
                const nextName = transitStopName(j2.board) || 'Terminal';
                let line = Array.isArray(xferWalk.path) && xferWalk.path.length >= 2 ? xferWalk.path.map(p => [p[0], p[1]]) : [alightPt, afterTarget];
                if (getHaversineDist(alightPt[0], alightPt[1], line[0][0], line[0][1]) * 1000 > 3) line.unshift(alightPt);
                const lastPt = line[line.length - 1];
                if (getHaversineDist(lastPt[0], lastPt[1], afterTarget[0], afterTarget[1]) * 1000 > 3) line.push(afterTarget);
                fwRes = {
                    coordinates: line,
                    distance: d,
                    duration: (d / 1000 / WALK_SPEED_KPH) * 3600,
                    viaText: transitLang() === 'tl' ? (xferWalk.via_tl || xferWalk.via) : xferWalk.via,
                    steps: [
                        { name: nextName, distance: d, duration: (d / 1000 / WALK_SPEED_KPH) * 3600, maneuver: { type: 'depart', modifier: '', location: [alightPt[1], alightPt[0]] }, mode: 'foot' },
                        { name: nextName, distance: 0, duration: 0, maneuver: { type: 'arrive', modifier: '', location: [afterTarget[1], afterTarget[0]] }, mode: 'foot' }
                    ]
                };
            } else if (getHaversineDist(alightPt[0], alightPt[1], afterTarget[0], afterTarget[1]) * 1000 > 25) {
                fwRes = await footOrLine(alightPt, afterTarget);
                if (token !== transitApplyToken) return;
            }
            const fwFirst = fwRes ? (fwRes.steps || []).map(s => (s.name || '').trim()).find(Boolean) : null;
            let alightName = (await alightLabel(j1.alight, alightPt, j2 ? null : dPt, j2 ? null : fwRes)) || fwFirst || roadName || 'National Highway';
            if (token !== transitApplyToken) return;
            if (alightName === boardName) alightName = `${alightName} · ${(j1.distM / 1000).toFixed(1)} km`;

            const durSec = (j1.distM / 1000 / JEEPNEY_SPEED_KPH) * 3600;
            const tRes = {
                coordinates: j1.coords.map(c => [c[0], c[1]]),
                distance: j1.distM,
                duration: durSec,
                steps: [
                    { name: boardName, stopName: boardName, distance: j1.distM, duration: durSec, maneuver: { type: 'depart', modifier: '', location: [boardPt[1], boardPt[0]] }, mode: 'driving' },
                    { name: alightName, stopName: alightName, distance: 0, duration: 0, maneuver: { type: 'arrive', modifier: '', location: [alightPt[1], alightPt[0]] }, mode: 'driving' }
                ],
                curated: true,
                routeId: j1.routeId,
                // Where on the route the ride is (the journey also watches the road behind the
                // boarding point) and the expected wait there
                routeDir: j1.dir,
                boardPos: j1.boardPos,
                alightPos: j1.alightPos,
                waitMin: Number.isFinite(j1.waitMin) ? j1.waitMin : null,
                wait: j1.wait || null,
                headsign: transitHeadsign(j1),
                signboard: j1.signboard || null,
                boardName,
                alightName,
                finalWalk: fwRes
            };
            window.finalWalkRouteGeojson = fwRes;

            if (j2) {
                const last = legs[legs.length - 1];
                const xWalk = rest[0] && rest[0].type === 'walk' ? rest[0] : null;
                const j2End = j2.coords[j2.coords.length - 1];
                let finalWalkM = last.type === 'walk' ? last.distM : 0;
                let finalWalkMin = finalWalkM > 0 ? last.min : 0;
                // The walk after the next jeep, drawn like the first jeep's last walk (drawRoutes)
                let finalWalk = null;
                if (getHaversineDist(j2End[0], j2End[1], dPt[0], dPt[1]) * 1000 > 25) {
                    const r = await footOrLine(j2End, dPt);
                    if (token !== transitApplyToken) return;
                    finalWalk = { coordinates: r.coordinates, distance: r.distance, duration: r.duration, steps: r.steps || [] };
                    if (!r.approximate && Number.isFinite(r.distance) && r.distance > 0) {
                        finalWalkM = Math.round(r.distance);
                        finalWalkMin = Math.max(1, Math.round(r.duration / 60));
                    }
                }
                const waitMin = (window.CalzadaTransit && window.CalzadaTransit.constants.TRANSFER_EXTRA_MIN) || 2;
                pendingTransfer = {
                    hubName: alightName,
                    boardName: transitStopName(j2.board) || alightName,
                    hubPt: alightPt,
                    boardPt: j2.coords[0],
                    via: xWalk ? (xWalk.via || null) : null,
                    via_tl: xWalk ? (xWalk.via_tl || null) : null,
                    jeep: {
                        routeId: j2.routeId,
                        headsign: transitHeadsign(j2),
                        signboard: j2.signboard || null,
                        distM: j2.distM,
                        min: j2.min,
                        fare: j2.fare,
                        fareDisc: j2.fareDisc,
                        coords: j2.coords,
                        alightName: (await alightLabel(j2.alight, j2End, dPt, null)) || null,
                        alightPt: j2End
                    },
                    finalWalkM,
                    finalWalkMin,
                    finalWalk,
                    waitMin,
                    extraMin: waitMin + j2.min + finalWalkMin
                };
            } else {
                pendingTransfer = null;
            }
            updateRouteSource('next-transit-route', j2 ? j2.coords.map(c => [c[1], c[0]]) : []);

            await finalizeJeepneyRoute(wRes, tRes, straightDistM);
            if (token !== transitApplyToken) return;
            drawTransitMarkers();
            setTrafficLegs(opt);

            // TomTom's jeep times, where it answered, in the summary and the itinerary too
            if (transitOptions[transitSelected] === opt && syncShownTrafficTimes()) {
                updateSummaryRow();
                renderItinerary();
            }
            syncSelectedCardTotal(opt);
        }

        // ── Labelled stops on the map: where to get on, off, and on the next jeep ──
        let transitStopMarkers = [];
        function clearTransitMarkers() {
            transitStopMarkers.forEach(m => { try { m.remove(); } catch (_) { /* gone */ } });
            transitStopMarkers = [];
        }
        function drawTransitMarkers() {
            clearTransitMarkers();
            const tr = transitRouteGeojson;
            if (!tr || !tr.curated || selectedMode === 'walking' || !Array.isArray(tr.coordinates) || tr.coordinates.length < 2) return;
            const tl = transitLang() === 'tl';
            const L = tl
                ? { board: 'Sakay', off: 'Baba', change: 'Baba at lipat', next: 'Susunod na sakay' }
                : { board: 'Board', off: 'Get off', change: 'Get off & change', next: 'Next jeep' };
            const add = (pt, kind, verb, name) => {
                if (!pt) return;
                const el = document.createElement('div');
                el.className = `czt-stop czt-stop--${kind}`;
                const dot = document.createElement('span');
                dot.className = 'czt-stop-dot';
                const chip = document.createElement('span');
                chip.className = 'czt-stop-chip';
                const b = document.createElement('b');
                b.textContent = verb;
                chip.appendChild(b);
                chip.appendChild(document.createTextNode(name ? ` · ${name}` : ''));
                el.appendChild(dot);
                el.appendChild(chip);
                // Label above the dot; the dot's centre sits on the stop
                const m = new maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, 8] })
                    .setLngLat([pt[1], pt[0]])
                    .addTo(map);
                transitStopMarkers.push(m);
            };
            // The plain boarding dot of drawRoutes is replaced by the labelled one
            if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }
            const c = tr.coordinates;
            const boardPt = c[0], alightPt = c[c.length - 1];
            // If choosing a terminal on tablet / desktop and the trip starts directly at that terminal,
            // the terminal pin marks it; if the trip starts elsewhere (e.g. Cabuyao transfer), show the origin board marker
            const startsAtTerminal = terminalPinsShown() && terminalTC && terminalTC.choices && terminalTC.choices[transitSelected] &&
                getHaversineDist(boardPt[0], boardPt[1], terminalTC.choices[transitSelected].pt[0], terminalTC.choices[transitSelected].pt[1]) * 1000 <= 60;
            if (!startsAtTerminal) add(boardPt, 'board', L.board, tr.boardName);
            const x = pendingTransfer;
            if (x) {
                const together = getHaversineDist(alightPt[0], alightPt[1], x.boardPt[0], x.boardPt[1]) * 1000 <= 40;
                if (together) {
                    add(x.boardPt, 'change', L.change, x.boardName);
                } else {
                    add(alightPt, 'off', L.off, tr.alightName);
                    add(x.boardPt, 'next', L.next, x.boardName);
                }
            } else {
                add(alightPt, 'off', L.off, tr.alightName);
            }
        }

        // ── Transfer stop: prompt and re-compute during a journey ──
        let transferAutoDone = false;

        function transferPromptState() {
            if (!pendingTransfer) return null;
            return {
                hubName: pendingTransfer.hubName,
                boardName: pendingTransfer.boardName !== pendingTransfer.hubName ? pendingTransfer.boardName : null,
                nextName: pendingTransfer.jeep.headsign
            };
        }

        function updateTransferPrompt(lat, lng) {
            if (!pendingTransfer || !isTrackingArrival || !window.CalzadaTransitUI) {
                if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
                return;
            }
            const st = transferPromptState();
            let near = false;
            if (Number.isFinite(lat) && Number.isFinite(lng)) {
                const dHub = getHaversineDist(lat, lng, pendingTransfer.hubPt[0], pendingTransfer.hubPt[1]) * 1000;
                const dBoard = getHaversineDist(lat, lng, pendingTransfer.boardPt[0], pendingTransfer.boardPt[1]) * 1000;
                near = dHub <= 150 || dBoard <= 150;
                // At the next jeep's stop: re-compute without asking
                if (dBoard <= 40 && !transferAutoDone && !transferRecomputing) {
                    transferAutoDone = true;
                    recomputeFromTransfer([lat, lng]);
                    return;
                }
            }
            // Only near the stop (150 m): before that the banner's "Then" line already says where to change,
            // and an "I'm here" button kilometres away is easy to tap by mistake
            if (!near) {
                window.CalzadaTransitUI.hideTransfer();
                return;
            }
            st.near = near;
            window.CalzadaTransitUI.showTransfer(st, () => {
                const here = currentLocation && Number.isFinite(currentLocation.lat) ? [currentLocation.lat, currentLocation.lng] : null;
                recomputeFromTransfer(here);
            });
        }

        // The user is at the transfer stop: keep the legs done so far, then plan from here
        async function recomputeFromTransfer(herePt) {
            if (!pendingTransfer || transferRecomputing) return;
            transferRecomputing = true;
            const xfer = pendingTransfer;
            try {
                const stops = lastItineraryStops || {};
                const doneLegs = [];
                if (currentWalkDist * 1000 >= 10) doneLegs.push({ type: 'walk', durationMin: Math.round(currentWalkDur), distanceKm: Math.round(currentWalkDist * 100) / 100, fare: 0, boardStop: null, alightStop: null });
                doneLegs.push({
                    type: 'jeepney',
                    durationMin: Math.max(1, Math.round(currentTransitDur - (currentWaitMin || 0))),
                    waitMin: Number.isFinite(journeyWaitedMin) ? journeyWaitedMin : (currentWaitMin || 0),
                    distanceKm: Math.round(currentTransitDist * 100) / 100,
                    fare: Math.round(currentFare * 100) / 100,
                    boardStop: String(stops.boardAt || transitRouteGeojson?.boardName || 'National Highway').slice(0, 120),
                    alightStop: String(stops.alightAt || xfer.hubName || '').slice(0, 120) || null
                });
                if ((stops.finalWalkM || 0) >= 10) doneLegs.push({ type: 'walk', durationMin: Math.round(stops.finalWalkMin || 0), distanceKm: Math.round(stops.finalWalkM / 10) / 100, fare: 0, boardStop: null, alightStop: null });
                priorTrip = {
                    originName: (priorTrip && priorTrip.originName) || originPlaceName,
                    legs: [...((priorTrip && priorTrip.legs) || []), ...doneLegs],
                    estimatedMin: ((priorTrip && priorTrip.estimatedMin) || 0) + currentWalkDur + currentTransitDur + (stops.finalWalkMin || 0)
                };

                // From where the user is, when that is at the stop; else from the stop itself
                const useHere = herePt && getHaversineDist(herePt[0], herePt[1], xfer.boardPt[0], xfer.boardPt[1]) * 1000 <= 300;
                selectedCoords.origin = useHere ? herePt : xfer.boardPt.slice();
                originPlaceName = xfer.boardName;
                transferPreferred = xfer.jeep.routeId;
                pendingTransfer = null;
                // A short last part must stay a jeep ride, not switch to walking
                userExplicitMode = true; noJeepOverride = false;
                selectedMode = 'jeepney';
                if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
                updateRouteSource('completed-route', []);
                ensureOriginMarker();
                updateODDisplay();

                await executeRouteQuery();

                activeLegIndex = 0;
                lastMatchedSegmentIndex = 0;
                transferAutoDone = false;
                startActiveJourneyUI();
                saveJourneyState();
                const msg = transitLang() === 'tl' ? `Na-recompute mula sa ${xfer.boardName}` : `Route updated from ${xfer.boardName}`;
                showToast(msg, 'success');
            } catch (e) {
                console.error('Re-compute at the transfer stop failed:', e);
            } finally {
                transferRecomputing = false;
            }
        }

        // opts.noJeep: the curated routes have no trip from a no-jeepney barangay (set by the retry below)
        // opts.walkOnly: the only jeep would load at a terminal farther than walking there is worth
        const executeRouteQueryCore = async (opts = {}) => {
            if (!(opts.oPt || selectedCoords.origin) || !(opts.dPt || selectedCoords.destination)) {
                renderPlannerState();
                return;
            }

            // FIX ∗13: Loading indicator
            document.getElementById('startJourneyBtn').disabled = true;
            const sumTime = document.getElementById('sumTime');
            const sumFare = document.getElementById('sumFare');
            // Shaped placeholder using the shared skeleton token - this was the one pending-fetch
            // state on the site that still used a brand-blue spinner. Both values are stubbed so
            // the summary banner keeps its height while route calculation is underway.
            if (sumTime) sumTime.innerHTML = '<span class="skeleton sk-route-val" role="status" aria-label="Calculating route"></span>';
            if (sumFare) sumFare.innerHTML = '<span class="skeleton sk-route-val sk-route-fare"></span>';

            // The retries below (walk instead) keep the trip this search started with, even if the
            // places changed meanwhile (that change runs its own search next)
            const oPt = opts.oPt || selectedCoords.origin;
            const dPt = opts.dPt || selectedCoords.destination;
            const straightDistM = getHaversineDist(oPt[0], oPt[1], dPt[0], dPt[1]) * 1000;
            const redo = (more) => executeRouteQueryCore({ ...more, oPt, dPt });

            // No jeepney leaves the poblacion barangays (Barangay 2–7, San Jose, San Juan: noJeepFrom in
            // /data/barangays.json) toward Uno, Real or Halang, so the transit engine has no trip from there
            // and the trip is a walk, also when Jeepney is picked: never the guessed highway ride below.
            const T0 = window.CalzadaTransit;
            if (T0 && typeof T0.load === 'function') {
                try { await Promise.race([T0.load(), new Promise(r => setTimeout(r, 2500))]); } catch (_) { /* engine unavailable */ }
            }
            if (routeQueryAgain) return;
            const noJeepArea = (T0 && T0.isReady && T0.isReady() && T0.noJeepAreaOf) ? T0.noJeepAreaOf(oPt) : null;
            const walkInstead = !!opts.walkOnly;
            const noJeepTrip = !!noJeepArea && (opts.noJeep
                || (!T0.plan(oPt, dPt).length && !(T0.terminalChoices && T0.terminalChoices(oPt, dPt, destKnownBarangay()))
                    // Jeepney picked and a terminal ride exists (walking is faster): show the ride
                    && !(userExplicitMode && selectedMode === 'jeepney' && T0.terminalRides && T0.terminalRides(oPt, dPt).length)));

            // Intelligent default: for very short trips under ~800m, default to walking unless user explicitly chose a mode
            if (noJeepOverride && userExplicitMode) selectedMode = 'jeepney';
            noJeepOverride = false;
            if (!userExplicitMode) {
                selectedMode = (straightDistM < 800 || noJeepTrip || walkInstead) ? 'walking' : 'jeepney';
            }
            if ((noJeepTrip || walkInstead) && selectedMode !== 'walking') {
                // Shown as a walk this time only; the user's Jeepney choice stays for the next trip
                noJeepOverride = userExplicitMode;
                selectedMode = 'walking';
            }
            setModeUI(selectedMode);

            // Always show mode buttons
            document.getElementById('modeWalking').style.display = 'inline-flex';
            document.getElementById('modeJeepney').style.display = 'inline-flex';

            // Draw Markers
            ensureOriginMarker();
            ensureDestMarker();

            // ── WALKING MODE: pure foot route from origin to destination ───────────
            if (selectedMode === 'walking') {
                clearTransitPlan();
                if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }

                let wRes = null;
                try {
                    wRes = await fetchOSRMRouteCoords(oPt, dPt, 'foot');
                } catch (e) { console.error('Walk OSRM error:', e); }
                if (routeQueryAgain) return;

                if (!wRes || !wRes.coordinates || wRes.coordinates.length < 2) {
                    const dist = getHaversineDist(oPt[0], oPt[1], dPt[0], dPt[1]) * 1000;
                    wRes = { coordinates: [oPt, dPt], distance: dist, duration: (dist / 1000 / WALK_SPEED_KPH) * 3600, steps: [] };
                }

                walkRouteGeojson = wRes;
                transitRouteGeojson = { coordinates: [], distance: 0, duration: 0, steps: [] };
                window.walkRouteGeojson = walkRouteGeojson;
                window.transitRouteGeojson = transitRouteGeojson;
                window.finalWalkRouteGeojson = null;

                // OSRM measures from the road points it snapped to, so add the on-foot gaps
                // from the origin to the route start and from the route end to the destination.
                const walkCoordsW = wRes.coordinates || [];
                const walkGapsM = gapToRouteM(oPt, walkCoordsW[0]) + gapToRouteM(walkCoordsW[walkCoordsW.length - 1], dPt);
                currentWalkDist = (wRes.distance + walkGapsM) / 1000;
                currentWalkDur = computeWalkDurationMin(currentWalkDist);
                currentTransitDist = 0;
                currentTransitDur = 0;
                currentFare = 0;

                drawRoutes(wRes.coordinates, []);

                // Populate Guide turn-by-turn steps immediately for Walk mode
                window.activeRouteSteps = deduplicateSteps((wRes.steps || []).map(s => ({ ...s, mode: 'foot' })));
                window.currentStepIndex = 0;
                updateGuideStepsUI();

                updateSummaryRow();
                updatePillFareUI();
                saveJourneyState();

                // Subtle walkable distance indicator
                const walkHintEl = document.getElementById('walkableTripHint');
                if (walkHintEl) {
                    // Same walk distance as the leg and the summary
                    const totalWalkM = Math.round(currentWalkDist * 1000 || straightDistM);
                    // Walking is faster, but a terminal ride exists: offer it (tap: Jeepney)
                    const Tw = window.CalzadaTransit;
                    const rideOffer = (Tw && Tw.isReady && Tw.isReady() && Tw.terminalRides) ? Tw.terminalRides(oPt, dPt)[0] : null;
                    delete walkHintEl.dataset.kind;
                    if (rideOffer) {
                        walkHintEl.innerHTML = '<ion-icon name="walk-outline"></ion-icon><span></span><button type="button" class="walk-hint-link"></button>';
                        // The ride can be about as fast as the walk, only with less walking: then it says so
                        walkHintEl.querySelector('span').textContent = t(rideOffer.totalMin <= Math.round(currentWalkDur) ? 'planner.walk_jeep_less_walk' : 'planner.walk_slower_jeep', { j: rideOffer.totalMin, fare: formatPeso(rideOffer.fare) });
                        const link = walkHintEl.querySelector('.walk-hint-link');
                        link.textContent = t('planner.walk_slower_jeep_show');
                        link.addEventListener('click', () => { const b = document.getElementById('modeJeepney'); if (b) b.click(); });
                        walkHintEl.dataset.kind = 'offer';
                        walkHintEl.style.display = 'inline-flex';
                    } else if (noJeepTrip) {
                        walkHintEl.innerHTML = '<ion-icon name="information-circle-outline"></ion-icon><span></span>';
                        walkHintEl.querySelector('span').textContent = t('planner.no_jeep_from', { area: noJeepArea });
                        walkHintEl.style.display = 'inline-flex';
                    } else if (walkInstead) {
                        walkHintEl.innerHTML = '<ion-icon name="information-circle-outline"></ion-icon><span></span>';
                        walkHintEl.querySelector('span').textContent = t(opts.walkReason === 'no_faster_jeep' ? 'planner.walk_no_faster_jeep' : 'planner.walk_terminal_only');
                        walkHintEl.style.display = 'inline-flex';
                    } else if (totalWalkM < 800) {
                        walkHintEl.innerHTML = `<ion-icon name="walk-outline"></ion-icon><span>This distance is walkable (${formatDistanceM(totalWalkM)})</span>`;
                        walkHintEl.style.display = 'inline-flex';
                    } else {
                        walkHintEl.style.display = 'none';
                    }
                }

                renderItinerary();
                renderPlannerState();
                return;
            }

            // ── JEEPNEY MODE: curated routes first (options, transfers), else the highway heuristic ──
            if (await planWithTransitRoutes(oPt, dPt, straightDistM)) return;
            // Jeepney picked where walking is faster: the terminal ride anyway, with a note (default stays Walking)
            if (userExplicitMode && await planWithTransitRoutes(oPt, dPt, straightDistM, { slower: true })) return;

            // From a no-jeepney barangay with no curated trip: walk, never the guessed highway ride below
            if (routeQueryAgain) return;
            if (noJeepArea) return redo({ noJeep: true });

            // A local trip (both ends in or by Uno / Real / Halang) with no curated trip: walk. Every jeep that
            // runs there is in the route data, so the guessed ride below (a car route turned into a jeep) would
            // put a jeep where none runs, e.g. from SM Terminal 2 up Sampaguita St, Elepaño and down
            // Chipeco Ave to Halang (Drei, Nov 19 2026: no jeep passes there)
            const Tl = window.CalzadaTransit;
            if (Tl && Tl.isReady && Tl.isReady() && Tl.isLocal && Tl.isLocal(oPt) && Tl.isLocal(dPt)) {
                console.info('Local trip with no jeep route that helps: shown as a walk (no guessed highway ride)');
                return redo({ walkOnly: true, walkReason: 'no_faster_jeep' });
            }

            // ── JEEPNEY MODE: walk to boarding point + transit on highway ───────────
            let fullCarRes = null;
            try {
                fullCarRes = await fetchOSRMRouteCoords(oPt, dPt, 'car');
            } catch (e) { console.error('Transit preliminary OSRM error:', e); }

            if (!fullCarRes) {
                fullCarRes = {
                    coordinates: [oPt, dPt],
                    distance: getHaversineDist(oPt[0], oPt[1], dPt[0], dPt[1]) * 1000,
                    duration: (getHaversineDist(oPt[0], oPt[1], dPt[0], dPt[1]) / 20) * 3600,
                    steps: []
                };
            }

            // Strategy: find step containing "Highway", "National", or "Maharlika"
            const HIGHWAY_KEYWORDS = ['national highway', 'maharlika', 'highway', 'diversion'];
            // "Road 1" is the national road only when OSM gives it a route number (ref); subdivisions
            // have their own streets named Road 1, Road 10, Road 11...
            const isJeepneyRoadStep = (step) => {
                const name = (step.name || '').toLowerCase();
                return HIGHWAY_KEYWORDS.some(k => name.includes(k)) || (/\broad 1\b/.test(name) && !!step.ref);
            };
            const findHighwayBoardingPoint = (routeResult) => {
                const steps = routeResult.steps || [];
                for (let i = 0; i < steps.length; i++) {
                    if (isJeepneyRoadStep(steps[i])) {
                        const geom = steps[i].geometry?.coordinates;
                        if (geom && geom.length > 0) return [geom[0][1], geom[0][0]]; // [lat, lng]
                    }
                }
                for (let i = 1; i < routeResult.coordinates.length; i++) {
                    const d = getHaversineDist(oPt[0], oPt[1],
                        routeResult.coordinates[i][0], routeResult.coordinates[i][1]) * 1000;
                    if (d > 80) return routeResult.coordinates[i];
                }
                return routeResult.coordinates[0];
            };

            let boardingPt = findHighwayBoardingPoint(fullCarRes);
            // Calamba Crossing / SM (Uno): jeeps are boarded only at a terminal, never on the road (e.g. on
            // J.P. Rizal just past the junction, or on the National Highway at Sampaguita St). A boarding
            // point there moves to the terminal with the best walk + ride (transit engine 1.5.1).
            const Tb = window.CalzadaTransit;
            const roadBoardingOk = (p) => !(Tb && Tb.isReady && Tb.isReady() && Tb.roadBoardingOk) || Tb.roadBoardingOk(p);
            if (!roadBoardingOk(boardingPt)) {
                const terminals = (Tb.boardingStops ? Tb.boardingStops() : []);
                let best = null;
                terminals.forEach((st) => {
                    const walkM = getHaversineDist(oPt[0], oPt[1], st.pt[0], st.pt[1]) * 1000;
                    const rideM = getHaversineDist(st.pt[0], st.pt[1], dPt[0], dPt[1]) * 1000;
                    const score = walkM + rideM * 0.2;   // a jeep is about five times as fast as walking
                    if (!best || score < best.score) best = { st, score, walkM };
                });
                // Most of the way on foot to the terminal anyway: the trip is a walk
                if (best && best.walkM > straightDistM * 0.6) return redo({ walkOnly: true });
                if (best) {
                    console.info(`Highway route: boarding moved from the road to ${best.st.name} (no boarding on the road at Crossing / SM)`);
                    boardingPt = best.st.pt.slice();
                }
            }
            const walkDistM = getHaversineDist(oPt[0], oPt[1], boardingPt[0], boardingPt[1]) * 1000;

            // Fetch walking leg from origin to highway boarding point
            let wRes = null;
            try {
                wRes = await fetchOSRMRouteCoords(oPt, boardingPt, 'foot');
            } catch (e) { console.error('Walk to boarding point OSRM error:', e); }

            if (!wRes || !wRes.coordinates || wRes.coordinates.length < 2) {
                wRes = {
                    coordinates: [oPt, boardingPt],
                    distance: Math.max(walkDistM, 50),
                    duration: Math.max(30, (Math.max(walkDistM, 50) / 1000 / WALK_SPEED_KPH) * 3600),
                    steps: []
                };
            }

            // Fetch transit leg directly from boarding point to destination (avoids duplicate walking steps)
            let tRes = null;
            try {
                tRes = await fetchOSRMRouteCoords(boardingPt, dPt, 'car');
            } catch (e) { console.error('Transit leg OSRM error:', e); }

            if (!tRes || !tRes.coordinates || tRes.coordinates.length < 2) {
                // Fallback: trim fullCarRes from boarding point
                let trimIdx = 0;
                let minTrimDist = Infinity;
                for (let i = 0; i < fullCarRes.coordinates.length; i++) {
                    const d = getHaversineDist(boardingPt[0], boardingPt[1],
                        fullCarRes.coordinates[i][0], fullCarRes.coordinates[i][1]) * 1000;
                    if (d < minTrimDist) { minTrimDist = d; trimIdx = i; }
                }
                tRes = {
                    coordinates: fullCarRes.coordinates.slice(trimIdx),
                    distance: Math.max(100, fullCarRes.distance - (wRes.distance || walkDistM || 0)),
                    duration: Math.max(60, fullCarRes.duration),
                    steps: fullCarRes.steps || []
                };
            }

            // The boarding point above is where the car route joins the highway. The walk can reach the
            // jeepney's road earlier (e.g. from a subdivision exit further up) and then follow it to that
            // point. Board where the walk reaches the road instead, so nobody walks along the jeepney's
            // own route for more than ~150 m, provided the jeepney from there passes the old boarding
            // point (right direction, no detour). The fare follows the new, longer ride.
            const earlierBoarding = await boardWhereWalkReachesJeepneyRoad(wRes, tRes, boardingPt, dPt, isJeepneyRoadStep);
            const earlierPt = earlierBoarding && earlierBoarding.walk.coordinates[earlierBoarding.walk.coordinates.length - 1];
            if (earlierBoarding && earlierPt && roadBoardingOk(earlierPt)) {
                wRes = earlierBoarding.walk;
                tRes = earlierBoarding.transit;
            }

            // ALIGHTING POINT + FINAL WALK
            // Jeepneys stay on their road. Find the LAST step of tRes for which isJeepneyRoadStep(step) is true.
            // The alighting point = the last coordinate of that step's geometry (where the car route leaves the jeepney road).
            const tSteps = tRes.steps || [];
            let lastJeepIdx = -1;
            for (let i = tSteps.length - 1; i >= 0; i--) {
                if (isJeepneyRoadStep(tSteps[i])) {
                    lastJeepIdx = i;
                    break;
                }
            }

            let alightPt = null;
            if (lastJeepIdx >= 0) {
                const geom = tSteps[lastJeepIdx].geometry?.coordinates;
                if (geom && geom.length > 0) {
                    const lastC = geom[geom.length - 1]; // [lng, lat]
                    alightPt = [lastC[1], lastC[0]];
                } else if (tSteps[lastJeepIdx].maneuver?.location) {
                    const loc = tSteps[lastJeepIdx].maneuver.location;
                    alightPt = [loc[1], loc[0]];
                }
            }

            // Distance along tRes after the alighting point to destination
            let remainingDistM = 0;
            if (lastJeepIdx >= 0) {
                for (let i = lastJeepIdx + 1; i < tSteps.length; i++) {
                    remainingDistM += (tSteps[i].distance || 0);
                }
                if (lastJeepIdx === tSteps.length - 1 && alightPt) {
                    remainingDistM = getHaversineDist(alightPt[0], alightPt[1], dPt[0], dPt[1]) * 1000;
                }
            }

            // If remaining distance along tRes <= 60 m, or no jeepney-road step exists after boarding,
            // keep today's behavior (no final walk).
            if (lastJeepIdx < 0 || !alightPt || remainingDistM <= 60) {
                tRes.finalWalk = null;
                window.finalWalkRouteGeojson = null;
            } else {
                // Trim tRes to end at the alighting point: coordinates, steps (drop steps after it),
                // distance and duration recomputed from the kept part.
                let cutIdx = 0;
                let minD = Infinity;
                for (let i = 0; i < tRes.coordinates.length; i++) {
                    const d = getHaversineDist(alightPt[0], alightPt[1], tRes.coordinates[i][0], tRes.coordinates[i][1]) * 1000;
                    if (d < minD) {
                        minD = d;
                        cutIdx = i;
                    }
                }
                const trimmedCoords = tRes.coordinates.slice(0, cutIdx + 1);
                if (trimmedCoords.length === 0 || getHaversineDist(trimmedCoords[trimmedCoords.length - 1][0], trimmedCoords[trimmedCoords.length - 1][1], alightPt[0], alightPt[1]) * 1000 > 1) {
                    trimmedCoords.push(alightPt);
                } else {
                    trimmedCoords[trimmedCoords.length - 1] = alightPt;
                }

                const keptSteps = tSteps.slice(0, lastJeepIdx + 1);
                const alightRoadName = (keptSteps[lastJeepIdx]?.name || 'National Highway').trim() || 'National Highway';
                keptSteps.push({
                    name: alightRoadName,
                    stopName: alightRoadName,
                    distance: 0,
                    duration: 0,
                    maneuver: {
                        type: 'arrive',
                        modifier: '',
                        location: [alightPt[1], alightPt[0]]
                    },
                    mode: 'driving'
                });

                let keptDist = 0;
                let keptDur = 0;
                let hasStepDur = true;
                for (let i = 0; i <= lastJeepIdx; i++) {
                    keptDist += (tSteps[i].distance || 0);
                    if (typeof tSteps[i].duration === 'number' && tSteps[i].duration > 0) {
                        keptDur += tSteps[i].duration;
                    } else {
                        hasStepDur = false;
                    }
                }
                if (!hasStepDur || keptDur <= 0) {
                    const origDist = tRes.distance || keptDist || 1;
                    keptDur = (keptDist / origDist) * (tRes.duration || 60);
                }

                tRes.coordinates = trimmedCoords;
                tRes.steps = keptSteps;
                tRes.distance = Math.max(50, keptDist);
                tRes.duration = Math.max(30, keptDur);

                // Fetch foot route alighting point -> destination with fetchOSRMRouteCoords(..., 'foot')
                let fwRes = null;
                try {
                    fwRes = await fetchOSRMRouteCoords(alightPt, dPt, 'foot');
                } catch (e) {
                    console.error('Final walk OSRM error:', e);
                }

                if (!fwRes || !fwRes.coordinates || fwRes.coordinates.length < 2) {
                    const haversineM = getHaversineDist(alightPt[0], alightPt[1], dPt[0], dPt[1]) * 1000;
                    const fwDistM = Math.max(10, Math.round(haversineM * 1.3));
                    const fwDurSec = Math.max(30, (fwDistM / 1000 / WALK_SPEED_KPH) * 3600);
                    fwRes = {
                        coordinates: [alightPt, dPt],
                        distance: fwDistM,
                        duration: fwDurSec,
                        approximate: true,
                        steps: [
                            {
                                name: destPlaceName || 'Destination',
                                distance: fwDistM,
                                duration: fwDurSec,
                                maneuver: { type: 'depart', modifier: '', location: [alightPt[1], alightPt[0]] },
                                mode: 'foot'
                            },
                            {
                                name: destPlaceName || 'Destination',
                                distance: 0,
                                duration: 0,
                                maneuver: { type: 'arrive', modifier: '', location: [dPt[1], dPt[0]] },
                                mode: 'foot'
                            }
                        ]
                    };
                }

                tRes.finalWalk = fwRes;
                window.finalWalkRouteGeojson = fwRes;
            }

            // The heuristic route is one jeep: no options list, no transfer
            clearTransitPlan();
            await finalizeJeepneyRoute(wRes, tRes, straightDistM);
        };

        // Route loading: as soon as both places are set the panel says "Finding routes…" with a
        // skeleton result, and says so plainly if no route could be made.
        // While a route is computed, an animated dashed line joins the two places on the map,
        // so the map itself shows that something is happening.
        let routeSearchAnim = 0;
        const ROUTE_SEARCH_SRC = 'calzada-route-search';
        // Route loading on the map: the current route lines fade and a small "Finding routes" chip
        // shows at the top of the map. No guessed line is drawn (it read as a real route, and in the
        // tilted journey view it looped across the map).
        const ROUTE_LINE_LAYERS = ['walk-route-layer', 'walk-route-casing', 'transit-route-layer', 'transit-route-casing', 'route-connector-layer', 'route-connector-casing', 'completed-route-layer', 'next-transit-route-layer', 'next-transit-route-casing'];
        const routeLineOpacity = {};
        function showRouteSearchLine(on) {
            if (!map || !map.getStyle) return;
            // Remove the old arc layer if an older build left one on the map
            try { if (map.getLayer(ROUTE_SEARCH_SRC)) map.removeLayer(ROUTE_SEARCH_SRC); } catch (_) {}
            try { if (map.getSource(ROUTE_SEARCH_SRC)) map.removeSource(ROUTE_SEARCH_SRC); } catch (_) {}
            if (routeSearchAnim) { cancelAnimationFrame(routeSearchAnim); routeSearchAnim = 0; }

            ROUTE_LINE_LAYERS.forEach(id => {
                try {
                    if (!map.getLayer(id)) return;
                    if (on) {
                        if (!(id in routeLineOpacity)) routeLineOpacity[id] = map.getPaintProperty(id, 'line-opacity');
                        map.setPaintProperty(id, 'line-opacity-transition', { duration: 200 });
                        map.setPaintProperty(id, 'line-opacity', 0.3);
                    } else if (id in routeLineOpacity) {
                        map.setPaintProperty(id, 'line-opacity', routeLineOpacity[id] ?? 1);
                        delete routeLineOpacity[id];
                    }
                } catch (_) {}
            });

            let chip = document.getElementById('routeLoadingChip');
            if (on && !chip) {
                chip = document.createElement('div');
                chip.id = 'routeLoadingChip';
                chip.className = 'route-loading-chip';
                chip.setAttribute('role', 'status');
                chip.setAttribute('aria-live', 'polite');
                chip.innerHTML = '<span class="route-loading-spinner" aria-hidden="true"></span><span class="route-loading-text"></span>';
                const mapEl = document.getElementById('map');
                (mapEl && mapEl.parentNode ? mapEl.parentNode : document.body).appendChild(chip);
            }
            if (!chip) return;
            if (on) {
                chip.querySelector('.route-loading-text').textContent = isTrackingArrival
                    ? (transitLang() === 'tl' ? 'Ina-update ang ruta' : 'Updating your route')
                    : routeLoadingText();
                chip.classList.toggle('is-journey', !!isTrackingArrival);
                // Only if still searching: a quick route can finish before this frame, and the chip stayed up
                requestAnimationFrame(() => { if (routeLoading) chip.classList.add('is-visible'); });
            } else {
                chip.classList.remove('is-visible');
            }
        }

        // The option you tapped (Walk / Jeep, a route card) shows a spinner until the new route is ready
        let routeBusyTrigger = null, routeBusyTriggerAt = 0;
        document.addEventListener('click', (e) => {
            const btn = e.target.closest('.nav-panel-mode-btn, .segment-btn[data-mode], .czt-opt');
            if (btn) { routeBusyTrigger = btn; routeBusyTriggerAt = Date.now(); }
        }, true);
        function setRouteBusyUI(on) {
            document.body.classList.toggle('cz-route-busy', !!on);
            document.querySelectorAll('.is-route-busy').forEach(el => {
                el.classList.remove('is-route-busy');
                el.removeAttribute('aria-busy');
            });
            if (!on) return;
            let btn = (routeBusyTrigger && Date.now() - routeBusyTriggerAt < 1500) ? routeBusyTrigger : null;
            // A route card is re-drawn when picked: mark the new copy of it
            if (btn && !document.body.contains(btn) && btn.dataset && btn.dataset.index) {
                btn = document.querySelector(`#transitOptions .czt-opt[data-index="${btn.dataset.index}"]`);
            }
            if (btn) {
                btn.classList.add('is-route-busy');
                btn.setAttribute('aria-busy', 'true');
            }
        }

        function routeLoadingText() { return transitLang() === 'tl' ? 'Hinahanap ang mga ruta' : 'Finding routes'; }
        const setRouteLoading = (on) => {
            routeLoading = on;
            setRouteBusyUI(on);
            const odBlock = document.querySelector('.od-input-block');
            if (odBlock) odBlock.classList.toggle('is-routing', !!on);
            if (directionsCard) directionsCard.classList.toggle('is-route-loading', !!on);
            showRouteSearchLine(!!on);
            const peek = document.getElementById('peekSummary');
            if (on && peek) peek.textContent = routeLoadingText();
            const blk = document.getElementById('routeSummaryBlock');
            const legs = document.getElementById('itineraryLegs');
            const helper = document.getElementById('startJourneyHelper');
            const startBtn = document.getElementById('startJourneyBtn');
            if (startBtn) startBtn.classList.toggle('is-loading', on);
            if (!on) return;
            if (startBtn) startBtn.disabled = true;
            if (helper) {
                helper.style.display = '';
                helper.textContent = routeLoadingText();
                helper.setAttribute('role', 'status');
            }
            if (blk) {
                blk.style.removeProperty('display');
                blk.classList.remove('hidden');
                const banner = blk.querySelector('.route-summary-banner');
                if (banner) banner.style.removeProperty('display');
            }
            const st = document.getElementById('sumTime');
            const sf = document.getElementById('sumFare');
            if (st) st.innerHTML = '<span class="skeleton sk-route-val" role="status" aria-label="Calculating route"></span>';
            if (sf) sf.innerHTML = '<span class="skeleton sk-route-val sk-route-fare"></span>';
            if (legs && !legs.querySelector('.sk-leg-row')) {
                const ICON_WALK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="13" cy="4" r="1.6"/><path d="M7 21l3-4M16 21l-2-4-3-3 1-6M6 12l2-3 4-1 3 3 3 1"/></svg>';
                const ICON_JEEP = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="10" rx="2"/><path d="M3 11h18M7 16v2M17 16v2M7 6V4h10v2"/></svg>';
                const ICON_FLAG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>';
                const row = (icon, w1, w2, last) => `<div class="sk-leg-row${last ? ' is-last' : ''}" aria-hidden="true"><span class="sk-leg-time skeleton"></span><span class="sk-leg-node"></span><span class="sk-leg-text"><span class="skeleton sk-leg-line" style="width:${w1}%"></span><span class="skeleton sk-leg-line sk-leg-line--sub" style="width:${w2}%"></span></span></div>`;
                legs.innerHTML = '<div class="czr-finding" data-routie-scene="finding" aria-hidden="true"></div><div class="sk-legs">' + row(ICON_WALK, 62, 38) + row(ICON_JEEP, 80, 52) + row(ICON_WALK, 55, 30) + row(ICON_FLAG, 48, 0, true) + '</div>';
            }
        };

        const PLACE_CATEGORY_LABELS = {
            malls: 'Mall', eateries: 'Eatery', coffee: 'Coffee', schools: 'School',
            terminals: 'Terminal', government: 'Government & Landmark', health: 'Health', banks: 'Bank',
            hotels: 'Hotel', establishments: 'Shop & Service'
        };
        const clip = (s, max) => (s == null ? null : String(s).trim().slice(0, max));
        const roundTo = (n, decimals) => {
            const f = Math.pow(10, decimals);
            return Math.round((Number(n) || 0) * f) / f;
        };

        const destinationCategory = () => {
            const dest = selectedCoords.destination;
            const places = [...(pickerKnownPlaces || []), ...CALAMBA_PLACES_FALLBACK];
            const name = (destPlaceName || '').trim().toLowerCase();
            let place = name ? places.find(p => (p.name || '').trim().toLowerCase() === name) : null;
            if (!place && dest) {
                place = places.find(p => p.lat && p.lng && getHaversineDist(dest[0], dest[1], p.lat, p.lng) * 1000 <= 80);
            }
            const raw = String(place?.category || '').toLowerCase();
            return PLACE_CATEGORY_LABELS[raw] || null;
        };

        const COORDINATE_LIKE = /[0-9]+\.[0-9]{3,}/;
        const isPinnedLabel = (label) => {
            const l = (label || '').toLowerCase();
            const known = ['pinned location', 'naka-pin na lokasyon', String(t('planner.pinned_location')).toLowerCase()];
            return known.includes(l) || l.startsWith('pinned location (');
        };
        const originLabelForTrip = () => {
            let label = ((priorTrip && priorTrip.originName) || originPlaceName || '').trim();
            if (!label || label === 'My Location' || currentOriginKind === 'my_location') return 'My Location';
            if (currentOriginKind === 'pinned' || COORDINATE_LIKE.test(label) || isPinnedLabel(label)) return 'Pinned location';
            label = clip(label, 120);
            if (COORDINATE_LIKE.test(label)) return 'Pinned location';
            return label;
        };

        const getOriginBarangay = () => {
            if (currentOriginBarangay && typeof currentOriginBarangay === 'string') return currentOriginBarangay.slice(0, 40);
            if (currentOriginKind !== 'place') return null;
            const places = [...(pickerKnownPlaces || []), ...CALAMBA_PLACES_FALLBACK];
            const name = (originPlaceName || '').trim().toLowerCase();
            const place = name ? places.find(p => (p.name || '').trim().toLowerCase() === name || (originPlaceId && p.id === originPlaceId)) : null;
            return (place && place.barangay && typeof place.barangay === 'string') ? place.barangay.slice(0, 40) : null;
        };

        // intent 'start': saved from the Start Journey sign-in prompt. Only the destination (name and
        // map point) and the starting point's name are kept, in this tab, for 15 minutes; a GPS or
        // pinned starting point is never saved, it is asked for again.
        function writePendingRoute(opts = {}) {
            let originData;
            if (currentOriginKind === 'my_location') {
                originData = { kind: 'my_location' };
            } else if (currentOriginKind === 'pinned') {
                originData = { kind: 'pinned' };
            } else {
                originData = {
                    kind: 'place',
                    name: originPlaceName || '',
                    placeId: originPlaceId || ''
                };
            }
            const pending = {
                dest: {
                    name: destPlaceName || '',
                    lat: selectedCoords.destination ? selectedCoords.destination[0] : 0,
                    lng: selectedCoords.destination ? selectedCoords.destination[1] : 0
                },
                origin: originData,
                mode: selectedMode === 'walking' ? 'walking' : 'jeepney',
                intent: opts.intent === 'start' ? 'start' : 'route',
                savedAt: Date.now()
            };
            try {
                sessionStorage.setItem('calzada_pending_route', JSON.stringify(pending));
            } catch (e) {
                console.warn('Failed to save pending route to sessionStorage:', e);
            }
        }

        async function recordPlannedRouteHistory() {
            const user = window.CalzadaAuth?.getCurrentUser();
            if (!user || user.isAnonymous) return;
            if (!selectedCoords.destination) return;

            const destNameClean = clip(destPlaceName || 'Destination', 120);
            const historyMode = (selectedMode === 'walking' || selectedMode === 'walk') ? 'walk' : 'jeepney';
            const now = Date.now();

            const originLabelNow = originLabelForTrip();
            const prevId = currentRouteHistoryId;
            const prevStatus = currentRouteHistoryStatus;
            const isSameTrip = currentRouteHistoryDest === destNameClean && currentRouteHistoryMode === historyMode;

            // During a journey, a reroute, a transfer or a restore of the same trip keeps its entry.
            if (prevId && prevStatus === 'started' && isSameTrip) return;
            // The same plan again within 2 minutes is not a new entry.
            if (prevId && prevStatus === 'planned' && isSameTrip && currentRouteHistoryOrigin === originLabelNow
                && now - currentRouteHistoryPlannedAtMs < 2 * 60 * 1000) return;

            // A mid-journey mode switch: the new route continues the journey, so it starts at once.
            const continuesJourney = !!(prevId && prevStatus === 'started' && isTrackingArrival);

            // Any other new plan closes the previous open entry, so nothing stays "Planned" or
            // "In progress" for ever.
            if (prevId && (prevStatus === 'planned' || prevStatus === 'started')) {
                try {
                    const { doc, updateDoc, serverTimestamp, db } = window.CalzadaAuth;
                    const prevRef = doc(db, 'users', user.uid, 'routeHistory', prevId);
                    const payload = { status: 'cancelled', cancelReason: 'switched_route' };
                    if (prevStatus === 'started') payload.endedAt = serverTimestamp();
                    updateDoc(prevRef, payload)
                        .catch(e => console.warn('Failed to mark previous route as switched_route:', e));
                } catch (e) {
                    console.warn('Error updating previous route doc:', e);
                }
            }
            currentRouteHistoryId = null;
            currentRouteHistoryStatus = null;

            const estMin = Math.max(0, Math.round(currentWalkDur + (selectedMode === 'walking' ? 0 : currentTransitDur) + ((lastItineraryStops && lastItineraryStops.finalWalkMin) || 0)));
            const distKm = Math.max(0, roundTo(currentWalkDist + (selectedMode === 'walking' ? 0 : currentTransitDist) + ((lastItineraryStops && lastItineraryStops.finalWalkM ? lastItineraryStops.finalWalkM / 1000 : 0)), 2));
            const fareVal = selectedMode === 'walking' ? 0 : Math.max(0, roundTo(currentFare || 0, 2));
            const originKindVal = currentOriginKind === 'my_location' ? 'my_location' : (currentOriginKind === 'pinned' ? 'pinned' : 'place');
            const cat = destinationCategory();
            const destCatClean = (cat && typeof cat === 'string') ? clip(cat, 40) : null;

            const docData = {
                status: 'planned',
                destName: destNameClean,
                destLat: Number(selectedCoords.destination[0]),
                destLng: Number(selectedCoords.destination[1]),
                destCategory: destCatClean,
                originLabel: originLabelNow,
                originKind: originKindVal,
                originBarangay: getOriginBarangay(),
                mode: historyMode,
                estimatedMinutes: estMin,
                distanceKm: distKm,
                fare: fareVal,
                plannedAt: window.CalzadaAuth.serverTimestamp(),
                startedAt: null,
                endedAt: null,
                cancelReason: null
            };

            try {
                const { collection, addDoc, db } = window.CalzadaAuth;
                const colRef = collection(db, `users/${user.uid}/routeHistory`);
                const docRef = await addDoc(colRef, docData);
                currentRouteHistoryId = docRef.id;
                currentRouteHistoryDest = destNameClean;
                currentRouteHistoryMode = historyMode;
                currentRouteHistoryPlannedAtMs = now;
                currentRouteHistoryOrigin = originLabelNow;
                currentRouteHistoryStatus = 'planned';
                if (continuesJourney && isTrackingArrival) updateRouteHistoryToStarted();
                // Keep the entry id with the saved journey, so a reload can still finish it
                try { saveJourneyState(); } catch (_) { /* not ready yet */ }
            } catch (err) {
                console.error('Failed to create routeHistory doc:', err);
            }
        }

        function updateRouteHistoryToStarted() {
            if (!currentRouteHistoryId || currentRouteHistoryStatus !== 'planned') return;
            const user = window.CalzadaAuth?.getCurrentUser();
            if (!user || user.isAnonymous) return;
            try {
                const { doc, updateDoc, serverTimestamp, db } = window.CalzadaAuth;
                const ref = doc(db, 'users', user.uid, 'routeHistory', currentRouteHistoryId);
                // Set at once (not after the write) so a quick cancel or arrival, and the saved
                // journey, already see the trip as started.
                currentRouteHistoryStatus = 'started';
                const id = currentRouteHistoryId;
                updateDoc(ref, {
                    status: 'started',
                    startedAt: serverTimestamp()
                }).catch(err => {
                    console.warn('Failed to update routeHistory to started:', err);
                    if (currentRouteHistoryId === id && currentRouteHistoryStatus === 'started') currentRouteHistoryStatus = 'planned';
                });
            } catch (e) {
                console.warn('Error starting route history:', e);
            }
        }

        function updateRouteHistoryToCancelled() {
            if (!currentRouteHistoryId || (currentRouteHistoryStatus !== 'planned' && currentRouteHistoryStatus !== 'started')) return;
            const user = window.CalzadaAuth?.getCurrentUser();
            if (!user || user.isAnonymous) return;
            try {
                const { doc, updateDoc, serverTimestamp, db } = window.CalzadaAuth;
                const ref = doc(db, 'users', user.uid, 'routeHistory', currentRouteHistoryId);
                const updatePayload = {
                    status: 'cancelled',
                    cancelReason: 'user_cancelled'
                };
                if (currentRouteHistoryStatus === 'started') {
                    updatePayload.endedAt = serverTimestamp();
                }
                currentRouteHistoryStatus = 'cancelled';
                updateDoc(ref, updatePayload)
                    .catch(err => console.warn('Failed to update routeHistory to cancelled:', err));
            } catch (e) {
                console.warn('Error cancelling route history:', e);
            }
        }

        function updateRouteHistoryToArrived() {
            if (!currentRouteHistoryId || currentRouteHistoryStatus !== 'started') return;
            const user = window.CalzadaAuth?.getCurrentUser();
            if (!user || user.isAnonymous) return;
            try {
                const { doc, updateDoc, serverTimestamp, db } = window.CalzadaAuth;
                const ref = doc(db, 'users', user.uid, 'routeHistory', currentRouteHistoryId);
                currentRouteHistoryStatus = 'arrived';
                updateDoc(ref, {
                    status: 'arrived',
                    endedAt: serverTimestamp()
                }).catch(err => console.warn('Failed to update routeHistory to arrived:', err));
            } catch (e) {
                console.warn('Error marking route history as arrived:', e);
            }
        }

        function resumePendingRoute() {
            const urlParams = new URLSearchParams(window.location.search);
            if (urlParams.get('resume') !== '1') return;

            urlParams.delete('resume');
            const newSearch = urlParams.toString();
            const newUrl = window.location.pathname + (newSearch ? '?' + newSearch : '') + window.location.hash;
            window.history.replaceState(null, '', newUrl);

            const raw = sessionStorage.getItem('calzada_pending_route');
            sessionStorage.removeItem('calzada_pending_route');
            if (!raw) return;

            let data;
            try {
                data = JSON.parse(raw);
            } catch (_) { return; }

            if (!data || typeof data !== 'object') return;
            if (!data.savedAt || (Date.now() - data.savedAt > 15 * 60 * 1000)) return;
            pendingStartFocus = data.intent === 'start';

            if (data.mode) {
                selectedMode = data.mode === 'walking' ? 'walking' : 'jeepney';
                // The user picked this mode before signing in: keep it (no re-pick by distance)
                userExplicitMode = true; noJeepOverride = false;
                setModeUI(selectedMode);
            }

            if (data.dest && data.dest.name && Number.isFinite(data.dest.lat) && Number.isFinite(data.dest.lng)) {
                selectedCoords.destination = [data.dest.lat, data.dest.lng];
                destPlaceName = data.dest.name;
                ensureDestMarker();
                updateODDisplay();
            }

            if (data.origin && data.origin.kind) {
                if (data.origin.kind === 'place') {
                    const allKnown = [
                        ...(typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES) ? window.FALLBACK_PLACES : []),
                        ...(typeof CALAMBA_PLACES_FALLBACK !== 'undefined' && Array.isArray(CALAMBA_PLACES_FALLBACK) ? CALAMBA_PLACES_FALLBACK : [])
                    ];
                    const place = allKnown.find(p => (data.origin.placeId && p.id === data.origin.placeId) ||
                        (p.name && p.name.trim().toLowerCase() === (data.origin.name || '').trim().toLowerCase()));
                    const lat = place ? Number(place.lat != null ? place.lat : place.defaultLat) : null;
                    const lng = place ? Number(place.lng != null ? place.lng : place.defaultLng) : null;
                    if (place && Number.isFinite(lat) && Number.isFinite(lng)) {
                        selectedCoords.origin = [lat, lng];
                        originPlaceName = data.origin.name || place.name;
                        originPlaceId = place.id || '';
                        currentOriginKind = 'place';
                        currentOriginBarangay = place.barangay || null;
                        ensureOriginMarker();
                        updateODDisplay();
                        if (selectedCoords.origin && selectedCoords.destination) {
                            executeRouteQuery();
                        }
                    }
                } else if (data.origin.kind === 'my_location') {
                    currentOriginKind = 'my_location';
                    requestMyLocationOrigin();
                } else if (data.origin.kind === 'pinned') {
                    currentOriginKind = 'pinned';
                    activeSelectingField = 'origin';
                    triggerMapPicker();
                    const hintEl = document.getElementById('mapPickerHintText');
                    if (hintEl) {
                        const isTl = (window.currentLang === 'tl' || localStorage.getItem('calzada_lang') === 'tl');
                        hintEl.textContent = isTl ? 'I-pin muli ang iyong panimulang punto' : 'Pin your starting point again';
                    }
                }
            }
        }

        const executeRouteQuery = () => {
            if (routeQueryRunning) { routeQueryAgain = true; return routeQueryRunning; }
            routeQueryRunning = (async () => {
                try {
                    do {
                        routeQueryAgain = false;
                        await runRouteQuery();
                    } while (routeQueryAgain);
                } finally {
                    routeQueryRunning = null;
                    routeQueryAgain = false;
                }
            })();
            return routeQueryRunning;
        };
        const runRouteQuery = async () => {
            if (!authInitDone) {
                await authInitPromise;
            }

            if (selectedCoords.origin && window.CalzadaScope && typeof window.CalzadaScope.expandBoundsForStart === 'function') {
                const [oLat, oLng] = selectedCoords.origin;
                window.CalzadaScope.expandBoundsForStart(map, oLat, oLng);
            }

            if (selectedCoords.destination && window.CalzadaScope && typeof window.CalzadaScope.contains === 'function') {
                const [dLat, dLng] = selectedCoords.destination;
                if (!window.CalzadaScope.contains(dLat, dLng)) {
                    (window.showToast || showToast)(window.t ? window.t('scope.outside_toast') : 'Calzada covers Brgy. Uno, Real and Halang for now.', 'warning');
                    // Not a trip Calzada can plan: drop that destination and the old route with it, so no
                    // stale route (and no Start Journey) stays on screen
                    clearDestField();
                    return;
                }
            }

            if (!selectedCoords.origin || !selectedCoords.destination) {
                return executeRouteQueryCore();
            }

            // No sign-in needed to see a route (guests preview freely). Route history is written only
            // for signed-in accounts (recordPlannedRouteHistory returns early for guests), and
            // Start Journey asks guests to sign in (see the #startJourneyBtn handler).
            let failed = false;
            setRouteLoading(true);
            try {
                await executeRouteQueryCore();
            } catch (e) {
                console.error('Route failed:', e);
                failed = true;
            } finally {
                // A newer search runs right after this one: keep "Finding routes" up until it is done
                if (!routeQueryAgain) setRouteLoading(false);
            }
            if (routeQueryAgain) return;
            const hasRoute = !!((walkRouteGeojson && walkRouteGeojson.coordinates?.length >= 2) || (transitRouteGeojson && transitRouteGeojson.coordinates?.length >= 2));
            if (hasRoute && !failed) {
                recordPlannedRouteHistory();
                if (pendingStartFocus) {
                    pendingStartFocus = false;
                    focusStartAfterSignIn();
                }
            }
            // Phones: a new route opens the sheet at half height so the route on the map is seen
            // (review #04). Only for a new trip, not for the live origin's quiet replans.
            if (hasRoute && !failed && !isTrackingArrival && window.innerWidth < 1024) {
                const o = selectedCoords.origin, d = selectedCoords.destination;
                const tripKey = `${o[0].toFixed(3)},${o[1].toFixed(3)}|${d[0].toFixed(3)},${d[1].toFixed(3)}|${selectedMode}`;
                if (tripKey !== lastPeekTripKey && !directionsCard.classList.contains('collapsed')) {
                    lastPeekTripKey = tripKey;
                    requestAnimationFrame(() => setSheetState('peek', true));
                }
            }
            if (failed || !hasRoute) {
                renderPlannerState();
                const helper = document.getElementById('startJourneyHelper');
                if (helper) {
                    helper.style.display = '';
                    helper.textContent = transitLang() === 'tl'
                        ? 'Walang nahanap na ruta. Subukan ulit o pumili ng ibang lugar.'
                        : 'No route found. Try again or pick another place.';
                }
            }
        };
        window.executeRouteQuery = executeRouteQuery;

        // Shared end of a jeepney route (heuristic or curated): stats, fare, map, steps, panel.
        const finalizeJeepneyRoute = async (wRes, tRes, straightDistM) => {
            walkRouteGeojson = wRes;
            transitRouteGeojson = tRes;
            window.walkRouteGeojson = walkRouteGeojson;
            window.transitRouteGeojson = transitRouteGeojson;

            // When the origin is on (or snaps to) the highway, the boarding point is the origin's
            // own snap point and OSRM returns a 0 m walk. The walk from the origin to that point
            // is real, so count it.
            currentWalkDist = (wRes.distance + gapToRouteM(selectedCoords.origin, (wRes.coordinates || [])[0])) / 1000;
            currentWalkDur = computeWalkDurationMin(currentWalkDist);
            currentTransitDist = tRes.distance / 1000;

            // Jeepney speed correction: real jeepney avg (~20 km/h) + the wait where it is boarded
            // (route data: a terminal where jeeps leave when full; else the 3-minute buffer)
            currentWaitMin = Number.isFinite(tRes.waitMin) ? tRes.waitMin : Math.round(BOARDING_BUFFER_SEC / 60);
            currentWaitRange = tRes.wait && Number.isFinite(tRes.wait.typicalMin) ? tRes.wait : null;
            const jeepKphNow = window.CalzadaLiveEta ? window.CalzadaLiveEta.jeepDefaultMps(new Date(), JEEPNEY_SPEED_KPH) * 3.6 : JEEPNEY_SPEED_KPH;
            const correctedTransitDur = (currentTransitDist / jeepKphNow) * 3600 + currentWaitMin * 60;
            currentTransitDur = Math.max(1, Math.round(correctedTransitDur / 60));

            // Single centralized fare calculation based on actual transit distance (fare rates loaded
            // once; waits at most 2 s for them, then uses the built-in copy)
            if (window.CalzadaFare) {
                await Promise.race([window.CalzadaFare.load(), new Promise(r => setTimeout(r, 2000))]);
            }
            currentFare = computeLTFRBFare(currentTransitDist);

            drawRoutes(wRes.coordinates, tRes.coordinates, tRes.finalWalk?.coordinates);

            // Populate Guide turn-by-turn steps immediately for Jeepney multi-leg
            const walkStepsClean = (wRes.steps || []).map(s => ({ ...s, mode: 'foot' }));
            const transitStepsClean = (tRes.steps || []).map(s => ({ ...s, mode: 'driving' }));
            const finalWalkClean = (tRes.finalWalk?.steps || []).map(s => ({ ...s, mode: 'foot' }));
            window.activeRouteSteps = deduplicateSteps([...walkStepsClean, ...transitStepsClean, ...finalWalkClean]);
            window.currentStepIndex = 0;
            updateGuideStepsUI();

            updateSummaryRow();
            updatePillFareUI();
            saveJourneyState();

            // Subtle note for short trips if Jeepney mode is selected
            const walkHintEl = document.getElementById('walkableTripHint');
            if (walkHintEl) {
                const totalTripM = Math.round((currentWalkDist + currentTransitDist) * 1000 || straightDistM);
                if (totalTripM < 800) {
                    walkHintEl.innerHTML = `<ion-icon name="information-circle-outline"></ion-icon><span>Short trip (${formatDistanceM(totalTripM)}) · Walk is walkable</span>`;
                    walkHintEl.style.display = 'inline-flex';
                } else {
                    walkHintEl.style.display = 'none';
                }
            }

            renderItinerary();
            renderPlannerState();
            fitRoutePreviewBounds();
        };

        // =============================================
        // SESSION PERSISTENCE HELPER
        // =============================================
        // The route (legs with geometry and steps) is saved with the journey, so a reload redraws it
        // without asking the routing servers again. It is serialised only when it changes: this runs on
        // every location fix, and a live reroute replaces a leg's coordinates and steps in place.
        let savedRouteRefs = null;
        let savedRouteJson = 'null';
        const routeJsonForSave = () => {
            const w = walkRouteGeojson, tr = transitRouteGeojson;
            const refs = [w, w && w.coordinates, w && w.steps, tr, tr && tr.coordinates, tr && tr.steps];
            if (!savedRouteRefs || refs.some((r, i) => r !== savedRouteRefs[i])) {
                savedRouteRefs = refs;
                savedRouteJson = (w || tr) ? JSON.stringify({ walk: w, transit: tr }) : 'null';
            }
            return savedRouteJson;
        };
        let arrivedJourneyId = null; // set on arrival, so nothing saves that journey as active again

        // sessionStorage only (this tab on this device): the origin coordinates never go to
        // localStorage or Firestore; the trip saved on arrival keeps only the origin label.
        const saveJourneyState = () => {
            if (isTrackingArrival && journeyId && journeyId === arrivedJourneyId) return;
            try {
                const state = JSON.stringify({
                    origin: selectedCoords.origin,
                    destination: selectedCoords.destination,
                    originName: originPlaceName,
                    destName: destPlaceName,
                    selectedMode: selectedMode,
                    activeLegIndex: activeLegIndex,
                    currentStepIndex: window.currentStepIndex || 0,
                    // Walking, waiting, riding or the last walk, and how far along (js/journey-state.js)
                    journey: (isTrackingArrival && journey) ? journey.snapshot() : null,
                    waitedMin: journeyWaitedMin,
                    // Walking pace learned so far and the jeep's speed with traffic: a reload keeps the ETA
                    walkKph: liveEta ? Math.round(liveEta.remaining().walkKph * 100) / 100 : liveEtaWalkKph,
                    trafficKph: liveTrafficKph,
                    isJourneyActive: isTrackingArrival,
                    startedAt: journeyStartedAt,
                    journeyId,
                    // Route history entry of this trip (ids and labels only), so a reload can finish it
                    history: currentRouteHistoryId ? {
                        id: currentRouteHistoryId, status: currentRouteHistoryStatus,
                        dest: currentRouteHistoryDest, mode: currentRouteHistoryMode,
                        origin: currentRouteHistoryOrigin, plannedAtMs: currentRouteHistoryPlannedAtMs
                    } : null,
                    savedAt: Date.now(),
                    // Route figures as shown (walk includes the gaps to the road; fare from the jeepney leg)
                    stats: {
                        walkDist: currentWalkDist, walkDur: currentWalkDur,
                        transitDist: currentTransitDist, transitDur: currentTransitDur,
                        fare: currentFare
                    },
                    // Trip with a transfer: the next jeep, and the legs done before a re-compute
                    transfer: pendingTransfer || null,
                    prior: priorTrip || null,
                    // Terminal choice: the terminals of this trip (names and points only) and the user's pick
                    terminal: terminalTrip || null,
                    terminalPinned: terminalPinned || null
                });
                sessionStorage.setItem(STORAGE_KEY, `${state.slice(0, -1)},"route":${routeJsonForSave()}}`);
            } catch (e) { /* sessionStorage unavailable or full */ }
        };

        // Routing servers. The public OSRM demo server only has the car profile and ignores "foot", so walks there
        // follow one-ways and car detours (a ~400 m walk came out ~1.1 km). Walking legs therefore use the FOSSGIS
        // foot server (routing.openstreetmap.de: OpenStreetMap data, real pedestrian profile); jeepney legs, and so the
        // fare, stay on the demo server. If the foot server fails, takes over 5 s or finds no route, the walk falls
        // back to the demo server, so routing never breaks. FOSSGIS usage policy: OSM attribution plus a "fix the map"
        // link on the map (see the map's attributionControl), max 1 request per second.
        const OSRM_DEMO_URL = 'https://router.project-osrm.org/route/v1';
        const OSRM_FOOT_URL = 'https://routing.openstreetmap.de/routed-foot/route/v1';
        const FOOT_ROUTE_TIMEOUT_MS = 5000;

        // OSRM response JSON, or null (HTTP error, timeout, code other than Ok).
        const requestOsrmJson = async (url, timeoutMs = 0) => {
            const controller = timeoutMs ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
            try {
                const res = await fetch(url, controller ? { signal: controller.signal } : undefined);
                if (!res.ok) return null;
                const json = await res.json();
                return json.code === 'Ok' ? json : null;
            } finally {
                if (timer) clearTimeout(timer);
            }
        };

        // First route of an OSRM response with the response's waypoints attached, or null.
        const requestOsrmRoute = async (url, timeoutMs = 0) => {
            const json = await requestOsrmJson(url, timeoutMs);
            return (json && json.routes && json.routes.length > 0) ? { ...json.routes[0], waypoints: json.waypoints || [] } : null;
        };

        // Walks that start or end inside a gated subdivision. Its roads are tagged access=private in
        // OpenStreetMap and the FOSSGIS foot router will not use them at all, so it moves the start (or
        // end) onto the nearest public street, often across houses and through the wrong exit. The demo
        // server's profile does use private roads at the start and end of a route, and so leaves through
        // the subdivision's own gate. Such a walk takes the demo route inside the private area and the
        // FOSSGIS foot route from the first public road on; if the two cannot be joined reliably, the
        // whole walk uses the demo route.
        const PRIVATE_SNAP_M = 30;  // FOSSGIS moved the point further than this: it is on a private road
        const PUBLIC_SNAP_M = 10;   // a point this close to a FOSSGIS foot path is on a public road
        const walkThroughPrivateArea = async (coords, query, footRoute) => {
            const wps = footRoute.waypoints || [];
            const startPrivate = wps.length > 0 && (wps[0].distance || 0) > PRIVATE_SNAP_M;
            const endPrivate = wps.length > 1 && (wps[wps.length - 1].distance || 0) > PRIVATE_SNAP_M;
            if (!startPrivate && !endPrivate) return null;

            const demo = await requestOsrmRoute(`${OSRM_DEMO_URL}/foot/${coords}?${query}`);
            if (!demo) return null; // keep the FOSSGIS route
            const whole = { route: demo, source: 'OSRM demo server (whole walk, private area)' };
            const steps = (demo.legs && demo.legs[0] && demo.legs[0].steps) || [];
            if (steps.length < 2) return whole;

            try {
                // Which turns of the demo route are on public roads: one FOSSGIS table request gives
                // the distance from each to the nearest foot path.
                const turnPts = steps.map(s => s.maneuver.location);
                const table = await requestOsrmJson(`${OSRM_FOOT_URL.replace('/route/v1', '/table/v1')}/foot/${turnPts.map(p => `${p[0]},${p[1]}`).join(';')}?destinations=0`, FOOT_ROUTE_TIMEOUT_MS);
                if (!table || !table.sources || table.sources.length !== turnPts.length) return whole;
                const isPublic = table.sources.map(w => (w.distance || 0) <= PUBLIC_SNAP_M);
                const last = steps.length - 1;
                let from = 0, to = last;
                if (startPrivate) { from = isPublic.findIndex((p, i) => i > 0 && p); if (from < 0) return whole; }
                if (endPrivate) { to = -1; for (let i = last - 1; i > from; i--) if (isPublic[i]) { to = i; break; } if (to < 0) return whole; }
                if (to <= from) return whole;

                const a = turnPts[from], b = turnPts[to];
                const mid = await requestOsrmRoute(`${OSRM_FOOT_URL}/foot/${a[0]},${a[1]};${b[0]},${b[1]}?${query}`, FOOT_ROUTE_TIMEOUT_MS);
                const midWps = mid ? mid.waypoints : [];
                if (!mid || midWps.length < 2 || midWps.some(w => (w.distance || 0) > PUBLIC_SNAP_M)) return whole;

                // Demo route up to the join turn, FOSSGIS between the joins, demo route after the end join
                const demoCoords = demo.geometry.coordinates;
                const nearestIdx = (pt) => {
                    let idx = 0, best = Infinity;
                    demoCoords.forEach((c, i) => { const d = (c[0] - pt[0]) ** 2 + (c[1] - pt[1]) ** 2; if (d < best) { best = d; idx = i; } });
                    return idx;
                };
                const iA = from > 0 ? nearestIdx(a) : 0;
                const iB = to < last ? nearestIdx(b) : demoCoords.length - 1;
                if (iB < iA) return whole;
                const geometry = [
                    ...demoCoords.slice(0, from > 0 ? iA + 1 : 0),
                    ...mid.geometry.coordinates,
                    ...demoCoords.slice(to < last ? iB : demoCoords.length)
                ];
                let midSteps = (mid.legs[0].steps || []).slice();
                // The join keeps the demo route's own turn there instead of a second "Walk towards"
                if (from > 0 && midSteps.length) midSteps[0] = { ...midSteps[0], maneuver: { ...steps[from].maneuver } };
                if (to < last) midSteps = midSteps.filter(s => s.maneuver.type !== 'arrive');
                const joinedSteps = [...steps.slice(0, from), ...midSteps, ...(to < last ? steps.slice(to) : [])];
                const sum = (list) => list.reduce((m, s) => m + (s.distance || 0), 0);
                const distance = sum(steps.slice(0, from)) + mid.distance + (to < last ? sum(steps.slice(to)) : 0);
                return {
                    route: { geometry: { type: 'LineString', coordinates: geometry }, distance, duration: demo.duration, legs: [{ steps: joinedSteps }], waypoints: demo.waypoints },
                    source: `OSRM demo server inside the private area${startPrivate ? ' (start)' : ''}${endPrivate ? ' (end)' : ''}, FOSSGIS foot server for the rest`
                };
            } catch (_) {
                return whole;
            }
        };

        // Walks inside the coverage area (Uno, Real, Halang) use Calzada's own walk graph first
        // (js/walk-router.js + /data/walk-graph.json). It knows which side of the road the walker is on,
        // crosses big roads only at traffic lights and pedestrian lanes, and uses the footbridges at
        // Calamba Crossing / SM, where crossing at street level is not done. Walks that start or end
        // outside it, or if the graph has not loaded, use the foot servers below as before.
        const WALK_GRAPH_WAIT_MS = 4000;
        const walkGraphReady = window.CalzadaWalk ? window.CalzadaWalk.load() : Promise.resolve(null);
        const walkOnGraph = async (start, end) => {
            try {
                const router = await Promise.race([walkGraphReady, new Promise(r => setTimeout(() => r(null), WALK_GRAPH_WAIT_MS))]);
                if (!router || !router.covers(start) || !router.covers(end)) return null;
                const w = router.route(start, end);
                if (!w || !w.coordinates || w.coordinates.length < 2) return null;
                console.info(`Walk route: Calzada walk graph (${Math.round(w.distance)} m${w.footbridges.length ? `, footbridge: ${w.footbridges.join(', ')}` : ''}${w.crossings.length ? `, crossings: ${w.crossings.map(c => `${c.name || 'road'} (${c.code})`).join(', ')}` : ''})`);
                return { coordinates: w.coordinates, distance: w.distance, duration: w.duration, steps: w.steps, crossings: w.crossings, footbridges: w.footbridges };
            } catch (e) {
                console.warn('Walk graph error:', e);
                return null;
            }
        };

        const fetchOSRMRouteCoords = async (start, end, profile) => {
            const coords = `${start[1]},${start[0]};${end[1]},${end[0]}`;
            const query = 'overview=full&geometries=geojson&steps=true&alternatives=false';
            if (profile === 'foot') {
                const graphWalk = await walkOnGraph(start, end);
                if (graphWalk) return graphWalk;
            }
            try {
                let rt = null;
                let walkSource = null;
                if (profile === 'foot') {
                    try {
                        rt = await requestOsrmRoute(`${OSRM_FOOT_URL}/foot/${coords}?${query}`, FOOT_ROUTE_TIMEOUT_MS);
                        if (rt) walkSource = 'FOSSGIS foot server';
                    } catch (_) { rt = null; /* failed or timed out: fall back below */ }
                    if (rt) {
                        const viaGate = await walkThroughPrivateArea(coords, query, rt);
                        if (viaGate) { rt = viaGate.route; walkSource = viaGate.source; }
                    }
                }
                if (!rt) {
                    // OSRM public instance supports: foot, car (not 'driving')
                    const osrmProfile = profile === 'foot' ? 'foot' : 'car';
                    rt = await requestOsrmRoute(`${OSRM_DEMO_URL}/${osrmProfile}/${coords}?${query}`);
                    if (rt && profile === 'foot') walkSource = 'OSRM demo server (fallback)';
                }
                if (profile === 'foot') {
                    console.info(`Walk route: ${walkSource || 'no route from either server'}`);
                }
                if (rt) {
                    const distM = rt.distance;
                    // Note: OSRM public demo server returns vehicle-speed durations (~22 km/h) for 'foot'.
                    // For walking routes, compute realistic duration using WALK_SPEED_KPH (4 km/h, 15 min per km).
                    const realisticDuration = profile === 'foot'
                        ? (distM / 1000 / WALK_SPEED_KPH) * 3600
                        : rt.duration;
                    return {
                        coordinates: rt.geometry.coordinates.map(c => [c[1], c[0]]),
                        distance: distM,
                        duration: realisticDuration,
                        steps: rt.legs[0]?.steps || []
                    };
                }
            } catch (e) { console.error('OSRM Error:', e); }
            return null;
        };

        // Jeepney trips: if the walk to the boarding point ends with more than this much walking along the
        // jeepney's own roads, the user boards where the walk first reaches them instead.
        const MAX_WALK_ALONG_JEEPNEY_M = 150;

        // Returns { walk, transit } with the earlier boarding point, or null to keep the trip as it is.
        // One extra car route request, only when the walk does follow the jeepney's road for long.
        const boardWhereWalkReachesJeepneyRoad = async (walk, transit, boardPt, destPt, isJeepneyRoadStep) => {
            const steps = walk && walk.steps ? walk.steps : [];
            if (steps.length < 2 || !transit || !transit.steps || !transit.steps.length) return null;
            const jeepRoads = new Set(transit.steps.map(s => (s.name || '').trim().toLowerCase()).filter(Boolean));
            const onJeepRoad = (s) => {
                const name = (s.name || '').trim().toLowerCase();
                return !!name && (jeepRoads.has(name) || isJeepneyRoadStep(s));
            };
            // The walk's last stretch on the jeepney's roads (steps tailStart..end)
            let tailStart = steps.length;
            while (tailStart > 0 && (steps[tailStart - 1].maneuver?.type === 'arrive' || onJeepRoad(steps[tailStart - 1]))) tailStart--;
            const tail = steps.slice(tailStart).filter(s => s.maneuver?.type !== 'arrive');
            const alongM = tail.reduce((m, s) => m + (s.distance || 0), 0);
            if (!tail.length || tailStart === 0 || alongM <= MAX_WALK_ALONG_JEEPNEY_M) return null;

            const loc = tail[0].maneuver && tail[0].maneuver.location;
            if (!loc) return null;
            const newBoard = [loc[1], loc[0]];
            const newTransit = await fetchOSRMRouteCoords(newBoard, destPt, 'car');
            if (!newTransit || !newTransit.coordinates || newTransit.coordinates.length < 2) return null;
            // Right direction: the jeepney from the new point runs through the old boarding point and the
            // ride is longer only by about the stretch the walk would have covered.
            const passesOldBoarding = newTransit.coordinates.some(c => getHaversineDist(c[0], c[1], boardPt[0], boardPt[1]) * 1000 <= 40);
            if (!passesOldBoarding || newTransit.distance > transit.distance + alongM + 300) return null;

            // Walk up to where it reaches the jeepney's road
            let cut = 0, best = Infinity;
            walk.coordinates.forEach((c, i) => {
                const d = getHaversineDist(c[0], c[1], newBoard[0], newBoard[1]);
                if (d < best) { best = d; cut = i; }
            });
            const coordinates = walk.coordinates.slice(0, cut + 1);
            if (best * 1000 > 1) coordinates.push(newBoard);
            const kept = steps.slice(0, tailStart);
            const distance = kept.reduce((m, s) => m + (s.distance || 0), 0);
            const arrive = { ...tail[0], distance: 0, duration: 0, maneuver: { ...tail[0].maneuver, type: 'arrive', modifier: undefined } };
            return {
                walk: { coordinates, distance, duration: (distance / 1000 / WALK_SPEED_KPH) * 3600, steps: [...kept, arrive] },
                transit: newTransit
            };
        };

        // Regular traditional jeepney fare for a distance, from /data/jeepney-fares.json via the shared
        // formula in js/fare-calc.js (same as the Fares page and Routie): whole km with any part of a
        // km rounded up, then rounded to the nearest 0.25. Until the file has loaded (or if it cannot
        // load) the built-in copy of the current rates is used, so routing never waits or breaks.
        const computeLTFRBFare = (distKm) => {
            const F = window.CalzadaFare;
            if (!F) return 14; // fare-calc.js missing: the minimum fare rather than no fare
            return F.fareFor(distKm, 'regular', F.current());
        };

        // Route lines look the same in every mode: walks dotted (no separate green walk-only line), jeepney
        // rides solid blue. The styles are set in initRouteLayers; this keeps the walk lines on that style.
        const applyRouteLineColors = () => {
            ['walk-route-layer', 'route-connector-layer'].forEach(id => {
                if (!map.getLayer(id)) return;
                map.setPaintProperty(id, 'line-color', WALK_DOTS_PAINT['line-color']);
                map.setPaintProperty(id, 'line-dasharray', WALK_DOTS_PAINT['line-dasharray']);
            });
        };
        // The route layers are created on load, after a route that arrived early was drawn
        map.on('load', applyRouteLineColors);

        const drawRoutes = (walkCoords, transitCoords, finalWalkCoords) => {
            if (midpointBubbleMarker) { midpointBubbleMarker.remove(); midpointBubbleMarker = null; }
            if (boardingMarker) { boardingMarker.remove(); boardingMarker = null; }

            const isWalkOnly = selectedMode === 'walking';
            if (!finalWalkCoords && !isWalkOnly && (transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates)) {
                finalWalkCoords = transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates;
            }

            const safeWalkCoords = (walkCoords && walkCoords.length >= 2) ? walkCoords : (walkCoords && walkCoords.length === 1 ? [walkCoords[0], walkCoords[0]] : []);
            const walkLngLat = safeWalkCoords.map(c => [c[1], c[0]]);
            const transitLngLat = (transitCoords && transitCoords.length > 0) ? transitCoords.map(c => [c[1], c[0]]) : [];
            const finalWalkLngLat = (finalWalkCoords && finalWalkCoords.length >= 2 && !isWalkOnly)
                ? finalWalkCoords.map(c => [c[1], c[0]])
                : [];

            // With a transfer: the walk after the next jeep to the destination
            const xferWalk = (!isWalkOnly && pendingTransfer && pendingTransfer.finalWalk
                && Array.isArray(pendingTransfer.finalWalk.coordinates) && pendingTransfer.finalWalk.coordinates.length >= 2)
                ? pendingTransfer.finalWalk : null;
            const xferWalkLngLat = xferWalk ? xferWalk.coordinates.map(c => [c[1], c[0]]) : [];

            const walkLines = [walkLngLat, finalWalkLngLat, xferWalkLngLat].filter(l => l.length >= 2);
            const walkRouteData = walkLines.length > 1 ? walkLines : (walkLines[0] || walkLngLat);

            updateRouteSource('walk-route', walkRouteData);
            updateRouteSource('transit-route', isWalkOnly ? [] : transitLngLat);
            updateRouteSource('completed-route', []);
            applyRouteLineColors();
            drawCrossingMarkers([
                walkRouteGeojson && walkRouteGeojson.steps,
                isWalkOnly ? null : (transitRouteGeojson?.finalWalk?.steps || window.finalWalkRouteGeojson?.steps),
                xferWalk ? xferWalk.steps : null
            ]);

            if (!isWalkOnly && transitCoords && transitCoords.length > 1) {
                // Boarding point marker
                const bEl = document.createElement('div');
                bEl.innerHTML = `<div style="width:14px;height:14px;background:#ffffff;border:3px solid #3b82f6;border-radius:50%;box-shadow:0 1px 6px rgba(0,0,0,0.25);"></div>`;
                boardingMarker = new maplibregl.Marker({ element: bEl.firstElementChild || bEl, anchor: 'center' })
                    .setLngLat(toLngLat(transitCoords[0]))
                    .addTo(map);

                // Midpoint bubble
                const midNode = transitCoords[Math.floor(transitCoords.length / 2)];
                const bubbleEl = document.createElement('div');
                bubbleEl.className = 'custom-mid-bubble';
                const fwInfo = getFinalWalkInfo();
                const totalBubbleMin = currentWalkDur + currentTransitDur + (fwInfo.finalWalkMin || 0) + (pendingTransfer ? pendingTransfer.extraMin : 0);
                bubbleEl.innerHTML = `<div class="route-bubble">${totalBubbleMin} min</div>`;
                midpointBubbleMarker = new maplibregl.Marker({ element: bubbleEl, anchor: 'center' })
                    .setLngLat(toLngLat(midNode));
                if (directionsCard.classList.contains('collapsed')) {
                    midpointBubbleMarker.addTo(map);
                }
            }

            // ── Connectors from origin to route start and route end to destination ──
            const connectorFeatures = [];
            const pathStartPt = (safeWalkCoords && safeWalkCoords.length > 0) ? safeWalkCoords[0] : (transitCoords && transitCoords.length > 0 ? transitCoords[0] : null);
            if (selectedCoords.origin && pathStartPt) {
                const startDistM = getHaversineDist(selectedCoords.origin[0], selectedCoords.origin[1], pathStartPt[0], pathStartPt[1]) * 1000;
                if (startDistM > 10) {
                    connectorFeatures.push({
                        type: 'Feature',
                        properties: { role: 'origin-connector', distanceM: startDistM },
                        geometry: {
                            type: 'LineString',
                            coordinates: [
                                [selectedCoords.origin[1], selectedCoords.origin[0]],
                                [pathStartPt[1], pathStartPt[0]]
                            ]
                        }
                    });
                }
            }

            let pathEndPt = (finalWalkCoords && finalWalkCoords.length > 0)
                ? finalWalkCoords[finalWalkCoords.length - 1]
                : ((transitCoords && transitCoords.length > 0) ? transitCoords[transitCoords.length - 1] : (safeWalkCoords && safeWalkCoords.length > 0 ? safeWalkCoords[safeWalkCoords.length - 1] : null));
            // With a transfer the drawn trip ends after the next jeep: at its walk's end, or where it drops off
            if (pendingTransfer && !isWalkOnly) {
                const j2c = pendingTransfer.jeep && pendingTransfer.jeep.coords;
                pathEndPt = xferWalk ? xferWalk.coordinates[xferWalk.coordinates.length - 1]
                    : (Array.isArray(j2c) && j2c.length ? j2c[j2c.length - 1] : null);
            }
            if (selectedCoords.destination && pathEndPt) {
                const endDistM = getHaversineDist(pathEndPt[0], pathEndPt[1], selectedCoords.destination[0], selectedCoords.destination[1]) * 1000;
                if (endDistM > 10) {
                    connectorFeatures.push({
                        type: 'Feature',
                        properties: { role: 'dest-connector', distanceM: endDistM },
                        geometry: {
                            type: 'LineString',
                            coordinates: [
                                [pathEndPt[1], pathEndPt[0]],
                                [selectedCoords.destination[1], selectedCoords.destination[0]]
                            ]
                        }
                    });
                }
            }

            updateRouteConnectors(connectorFeatures);

            const bounds = new maplibregl.LngLatBounds();
            if (selectedCoords.origin) bounds.extend(toLngLat(selectedCoords.origin));
            if (selectedCoords.destination) bounds.extend(toLngLat(selectedCoords.destination));
            walkLngLat.forEach(pt => bounds.extend(pt));
            if (finalWalkLngLat.length) finalWalkLngLat.forEach(pt => bounds.extend(pt));
            xferWalkLngLat.forEach(pt => bounds.extend(pt));
            transitLngLat.forEach(pt => bounds.extend(pt));
            if (!bounds.isEmpty()) {
                fitRoutePreviewBounds(300);
            }

            document.getElementById('startJourneyBtn').disabled = false;
            document.getElementById('closeDirectionsBtn').style.display = 'flex';
            setTimeout(() => map.resize(), 200);
        };

        // Stop names from the last rendered itinerary, reused by the arrival ticket so both agree.
        let lastItineraryStops = null;

        const getFinalWalkInfo = () => {
            if (selectedMode === 'walking') {
                return { finalWalkM: 0, finalWalkMin: 0, finalWalkCoordinates: null };
            }
            const transitCoords = transitRouteGeojson?.coordinates || [];
            const lastTransitCoord = transitCoords.length > 0 ? transitCoords[transitCoords.length - 1] : null;
            const destCoord = selectedCoords.destination;
            // Curated routes know their last walk: none when there is no finalWalk (e.g. the next jeep
            // of a transfer leaves from the same stop)
            if (transitRouteGeojson?.curated && !(transitRouteGeojson.finalWalk && transitRouteGeojson.finalWalk.coordinates?.length >= 2)) {
                return { finalWalkM: 0, finalWalkMin: 0, finalWalkCoordinates: null };
            }

            if (window.finalWalkRouteGeojson && window.finalWalkRouteGeojson.coordinates?.length >= 2) {
                const finalWalkM = window.finalWalkRouteGeojson.distance || 0;
                const finalWalkMin = Math.max(1, Math.round((finalWalkM / 1000 / WALK_SPEED_KPH) * 60));
                return { finalWalkM, finalWalkMin, finalWalkCoordinates: window.finalWalkRouteGeojson.coordinates };
            }
            if (transitRouteGeojson?.finalWalk && transitRouteGeojson.finalWalk.distance > 0) {
                const finalWalkM = transitRouteGeojson.finalWalk.distance;
                const finalWalkMin = Math.max(1, Math.round((finalWalkM / 1000 / WALK_SPEED_KPH) * 60));
                return { finalWalkM, finalWalkMin, finalWalkCoordinates: transitRouteGeojson.finalWalk.coordinates || (lastTransitCoord && destCoord ? [lastTransitCoord, destCoord] : null) };
            }
            if (lastTransitCoord && destCoord) {
                const haversineDistM = getHaversineDist(lastTransitCoord[0], lastTransitCoord[1], destCoord[0], destCoord[1]) * 1000;
                if (haversineDistM > 30) {
                    const finalWalkM = Math.round(haversineDistM * 1.3);
                    const finalWalkMin = Math.max(1, Math.round((finalWalkM / 1000 / WALK_SPEED_KPH) * 60));
                    return { finalWalkM, finalWalkMin, finalWalkCoordinates: [lastTransitCoord, destCoord] };
                }
            }
            return { finalWalkM: 0, finalWalkMin: 0, finalWalkCoordinates: null };
        };

        const renderItinerary = () => {
            const container = document.getElementById('itineraryLegs');
            if (!container) return;
            container.innerHTML = '';
            lastItineraryStops = null;

            const isWalkOnly = selectedMode === 'walking';
            const t = (k, p) => (window.t ? window.t(k, p) : null);

            // Helper: format meters
            const fmtM = formatDistanceM;

            // Base departure time and arrival time
            const hasSchedule = !!(window._calzadaLeaveCalculation && window._calzadaLeaveCalculation.leaveAt);
            const depTime = hasSchedule ? new Date(window._calzadaLeaveCalculation.leaveAt) : new Date();
            const finalWalkInfo = getFinalWalkInfo();
            const xferExtraMin = (!isWalkOnly && pendingTransfer) ? pendingTransfer.extraMin : 0;
            const totalDurationMin = isWalkOnly ? currentWalkDur : (currentWalkDur + currentTransitDur + finalWalkInfo.finalWalkMin + xferExtraMin);
            const totalSecs = totalDurationMin * 60;
            if (!hasSchedule && !isTrackingArrival) cachedRemainingSeconds = totalSecs;
            const arrTime = hasSchedule
                ? new Date(depTime.getTime() + totalSecs * 1000)
                : new Date(Date.now() + cachedRemainingSeconds * 1000);

            // Stop row factory: [time column 44px] [rail 22px] [content]
            const createStopRow = ({ time, ringClass, name, subText }) => {
                const row = document.createElement('div');
                row.className = 'timeline-row timeline-stop-row';
                row.innerHTML = `
                    <div class="timeline-time">${escapeHtml(time)}</div>
                    <div class="timeline-rail">
                        <span class="timeline-ring ${ringClass}"></span>
                    </div>
                    <div class="timeline-content">
                        <div class="timeline-stop-name">${escapeHtml(name)}</div>
                        ${subText ? `<div class="timeline-sub-line">${escapeHtml(subText)}</div>` : ''}
                    </div>
                `;
                return row;
            };

            // Leg row factory: [time column 44px] [rail 22px] [content]
            const createLegRow = ({ type, contentHtml }) => {
                const row = document.createElement('div');
                row.className = `timeline-row timeline-leg-row timeline-leg-row--${type}`;
                const lineClass = type === 'walk' ? 'timeline-line--walk' : (type === 'wait' ? 'timeline-line--wait' : 'timeline-line--jeepney');
                row.innerHTML = `
                    <div class="timeline-time"></div>
                    <div class="timeline-rail">
                        <div class="timeline-line ${lineClass}"></div>
                    </div>
                    <div class="timeline-content">
                        ${contentHtml}
                    </div>
                `;
                return row;
            };

            const originName = originPlaceName || (window.t ? window.t('planner.origin') : 'Origin');
            const destName = destPlaceName || (window.t ? window.t('planner.destination') : 'Destination');

            if (isWalkOnly) {
                // ── WALK-ONLY ROUTE: origin → walk → destination ────────────────────
                // 1. Origin Stop
                container.appendChild(createStopRow({
                    time: fmt24h(depTime),
                    ringClass: 'timeline-ring--origin',
                    name: originName,
                    subText: null
                }));

                // 2. Walk Leg
                const walkLegLabel = t('planner.walk_leg', {
                    dist: fmtM(currentWalkDist * 1000),
                    time: `${currentWalkDur} min`
                }) || `Walk ${fmtM(currentWalkDist * 1000)} · ${currentWalkDur} min`;

                const walkHtml = `
                    <div class="timeline-walk-content">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="#475569">
                            <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                        </svg>
                        <span>${escapeHtml(walkLegLabel)}</span>
                    </div>
                `;
                container.appendChild(createLegRow({ type: 'walk', contentHtml: walkHtml }));

                // 3. Destination Stop (time must equal summary arrival)
                container.appendChild(createStopRow({
                    time: fmt24h(arrTime),
                    ringClass: 'timeline-ring--dest',
                    name: destName,
                    subText: null
                }));

                renderActiveNavLegs();
                return;
            }

            // ── JEEPNEY ROUTE ───────────────────────────────────────────────────────
            // Stop names extraction:
            const walkSteps = walkRouteGeojson?.steps || [];
            const highwayName = walkSteps.length > 0
                ? (walkSteps[walkSteps.length - 1]?.name || 'National Highway')
                : 'National Highway';
            const tSteps = transitRouteGeojson?.steps || [];
            let boardAt = tSteps.length > 0 ? (tSteps[0]?.name || highwayName) : highwayName;
            const alightStep = tSteps.length > 1
                ? tSteps.slice(0, -1).reverse().find(s => s.name && s.name !== '') : null;
            let alightAt = (finalWalkInfo.finalWalkM > 0)
                ? (alightStep?.name || tSteps[0]?.name || highwayName)
                : (alightStep?.name || destName);
            // Curated routes name their stops
            if (transitRouteGeojson?.curated) {
                boardAt = transitRouteGeojson.boardName || boardAt;
                alightAt = transitRouteGeojson.alightName || alightAt;
            }

            // Route signboard (ONLY if route data has one; never invent one)
            const signboardName = transitRouteGeojson?.signboard
                || transitRouteGeojson?.routeName
                || transitRouteGeojson?.route_name
                || null;

            // Times:
            // Stop 1: depTime
            // Stop 2: depTime + currentWalkDur (rounded to min)
            // Stop 3 / last: previous + currentTransitDur = arrTime
            const boardTime = new Date(depTime.getTime() + currentWalkDur * 60 * 1000);

            // Identical stop name deduplication:
            // "If boarding and alighting names are identical (e.g. both 'National Highway 1'),
            // append the nearest named cross street or landmark to the alighting stop if the
            // data has one; otherwise append '· {distance} later'. Never show two identical stop names in a row."
            const norm = (s) => (s || '').trim().toLowerCase().replace(/\s+/g, ' ');
            if (norm(boardAt) === norm(alightAt)) {
                let modifier = null;
                // Check if any intermediate step in tSteps has a named street
                const otherStep = tSteps.find(s => s.name && norm(s.name) !== norm(boardAt));
                if (otherStep && otherStep.name) {
                    modifier = otherStep.name;
                }
                // Check if CALAMBA_PLACES_FALLBACK has a place near alighting coordinates
                if (!modifier && transitRouteGeojson?.coordinates?.length) {
                    const lastCoord = transitRouteGeojson.coordinates[transitRouteGeojson.coordinates.length - 1];
                    if (lastCoord) {
                        const nearby = CALAMBA_PLACES_FALLBACK.find(p => {
                            const d = getHaversineDist(lastCoord[0], lastCoord[1], p.lat, p.lng) * 1000;
                            return d <= 350 && norm(p.name) !== norm(boardAt);
                        });
                        if (nearby) modifier = nearby.name;
                    }
                }
                if (modifier) {
                    alightAt = `${alightAt}, ${modifier}`;
                } else {
                    const distStr = `${currentTransitDist.toFixed(1)} km`;
                    const laterStr = t('planner.dist_later', { dist: distStr }) || `${distStr} later`;
                    alightAt = `${alightAt} · ${laterStr}`;
                }
            }

            // Also ensure origin and boardAt are not identical in a row:
            if (norm(originName) === norm(boardAt)) {
                boardAt = `${boardAt} (${t('planner.board_here') || 'Boarding point'})`;
            }

            // Check if route has a separate final walk leg
            const hasFinalWalk = finalWalkInfo.finalWalkM > 0;

            // 1. Origin Stop
            container.appendChild(createStopRow({
                time: fmt24h(depTime),
                ringClass: 'timeline-ring--origin',
                name: originName,
                subText: null
            }));

            // 2. Initial Walk Leg
            const walk1Label = t('planner.walk_leg', {
                dist: fmtM(currentWalkDist * 1000),
                time: `${currentWalkDur} min`
            }) || `Walk ${fmtM(currentWalkDist * 1000)} · ${currentWalkDur} min`;

            const walk1Html = `
                <div class="timeline-walk-content">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="#475569">
                        <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                    </svg>
                    <span>${escapeHtml(walk1Label)}</span>
                </div>
            `;
            container.appendChild(createLegRow({ type: 'walk', contentHtml: walk1Html }));

            // 3. Boarding Stop Row
            const boardSub = t('planner.board_here') || 'Board here';
            container.appendChild(createStopRow({
                time: fmt24h(boardTime),
                ringClass: 'timeline-ring--intermediate',
                name: boardAt,
                subText: boardSub
            }));

            // 3b. Wait at a terminal where jeeps leave when full (route data): its own row, and the
            // jeep row shows the ride alone. Both are inside the trip's times.
            const waitRange = currentWaitRange;
            const showWaitRow = !!waitRange && currentWaitMin > 0;
            if (showWaitRow) {
                const tlW = transitLang() === 'tl';
                const range = waitRange.maxMin > waitRange.minMin ? `${waitRange.minMin}–${waitRange.maxMin}` : `${waitRange.typicalMin}`;
                const waitLabel = tlW ? `Maghintay nang mga ${range} min` : `Wait about ${range} min`;
                const waitNote = tlW ? 'Umaalis ang jeep kapag puno na' : 'Jeeps leave when full';
                container.appendChild(createLegRow({
                    type: 'wait',
                    contentHtml: `
                    <div class="timeline-wait-content">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>
                        </svg>
                        <span class="timeline-wait-text">${escapeHtml(waitLabel)}</span>
                    </div>
                    <div class="timeline-wait-note">${escapeHtml(waitNote)}</div>
                `
                }));
            }

            // 4. Jeepney Leg Row
            // Signboard only when the route data has one; a curated route without one shows where it goes
            const isTl = transitLang() === 'tl';
            // Ride strip (traffic along the ride) for the jeep line with these [lat,lng] coordinates
            const rideStripFor = (coordsLatLng, fromName, toName) => {
                try {
                    if (!Array.isArray(coordsLatLng) || coordsLatLng.length < 2 || !window.CalzadaTransitUI || !window.CalzadaTransitUI.rideStripHtml) return '';
                    const hit = findTrafficCtxForLine(coordsLatLng.map((c) => [c[1], c[0]]));
                    const strip = hit && window._calzadaRideStrip(hit.ctx.leg);
                    return strip && strip.segments.length ? window.CalzadaTransitUI.rideStripHtml(strip, fromName, toName) : '';
                } catch (_) { return ''; }
            };
            const jeepContentHtml = (min, km, fare, signboard, headsign, noteText, stripHtml) => {
                const signLine = signboard
                    ? `<div class="timeline-signboard">${escapeHtml((t('planner.signboard') || 'Signboard') + ': ' + signboard)}</div>`
                    : '';
                const headLine = (headsign && !signboard)
                    ? `<div class="timeline-headsign">${escapeHtml((isTl ? 'Jeep papuntang ' : 'Jeep to ') + headsign)}</div>`
                    : '';
                const noteLine = noteText ? `<div class="timeline-via">${escapeHtml(noteText)}</div>` : '';
                return `
                <div class="timeline-jeep-content">
                    <div class="timeline-jeep-header">
                        <div class="timeline-jeep-left">
                            <span class="timeline-jeep-badge">
                                <img src="../assets/icons/jeepney-icon.png" alt="Jeepney">
                                <span>Jeepney</span>
                            </span>
                            <span class="timeline-jeep-meta">${min} min · ${km.toFixed(1)} km</span>
                        </div>
                        <span class="timeline-jeep-fare">${formatPeso(fare)}</span>
                    </div>
                    ${signLine}${headLine}${noteLine}${stripHtml || ''}
                </div>
            `;
            };
            const curatedHeadsign = transitRouteGeojson?.curated ? transitRouteGeojson.headsign : null;
            const jeepRideMin = showWaitRow ? Math.max(1, currentTransitDur - currentWaitMin) : currentTransitDur;
            const jeepHtml = jeepContentHtml(jeepRideMin, currentTransitDist, currentFare, signboardName, curatedHeadsign, null,
                isTrackingArrival ? '' : rideStripFor(transitRouteGeojson?.coordinates, boardAt, alightAt));
            container.appendChild(createLegRow({ type: 'jeepney', contentHtml: jeepHtml }));

            // Trip with a transfer: get off, (walk), next jeep, (walk), destination
            if (pendingTransfer) {
                const x = pendingTransfer;
                const walkRowHtml = (label) => `
                    <div class="timeline-walk-content">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="#475569">
                            <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                        </svg>
                        <span>${escapeHtml(label)}</span>
                    </div>
                `;
                const walkLabel = (m, min) => t('planner.walk_leg', { dist: fmtM(m), time: `${min} min` }) || `Walk ${fmtM(m)} · ${min} min`;
                const alightTime = new Date(boardTime.getTime() + currentTransitDur * 60 * 1000);
                const xWalkM = finalWalkInfo.finalWalkM;
                const xWalkMin = finalWalkInfo.finalWalkMin;
                const sameStop = !(xWalkM > 0);
                const sameName = (x.boardName || '').trim().toLowerCase() === (alightAt || '').trim().toLowerCase();
                lastItineraryStops = {
                    boardAt,
                    alightAt,
                    finalWalkM: sameStop ? 0 : xWalkM,
                    finalWalkMin: sameStop ? 0 : xWalkMin,
                    finalWalkCoordinates: sameStop ? null : finalWalkInfo.finalWalkCoordinates
                };
                container.appendChild(createStopRow({
                    time: fmt24h(alightTime),
                    ringClass: 'timeline-ring--intermediate',
                    name: alightAt,
                    subText: (sameStop && sameName) ? (isTl ? 'Bumaba at sumakay ng susunod na jeep dito' : 'Get off and change jeeps here') : (t('planner.get_off_here') || 'Get off here')
                }));
                let changeTime = alightTime;
                if (sameStop && !sameName) {
                    container.appendChild(createStopRow({
                        time: fmt24h(alightTime),
                        ringClass: 'timeline-ring--intermediate',
                        name: x.boardName,
                        subText: isTl ? 'Sumakay ng susunod na jeep dito' : 'Take the next jeep here'
                    }));
                }
                if (!sameStop) {
                    const via = (isTl ? (x.via_tl || x.via) : x.via) || window.finalWalkRouteGeojson?.viaText || null;
                    container.appendChild(createLegRow({
                        type: 'walk',
                        contentHtml: walkRowHtml(walkLabel(xWalkM, xWalkMin)) + (via ? `<div class="timeline-via">${escapeHtml(via)}</div>` : '')
                    }));
                    changeTime = new Date(alightTime.getTime() + xWalkMin * 60 * 1000);
                    container.appendChild(createStopRow({
                        time: fmt24h(changeTime),
                        ringClass: 'timeline-ring--intermediate',
                        name: x.boardName,
                        subText: isTl ? 'Sumakay ng susunod na jeep dito' : 'Take the next jeep here'
                    }));
                }
                const recomputeNote = isTl ? `Ire-recompute ang ruta pagdating mo rito` : `The route is re-computed when you get here`;
                container.appendChild(createLegRow({
                    type: 'jeepney',
                    contentHtml: jeepContentHtml(x.jeep.min, x.jeep.distM / 1000, x.jeep.fare, x.jeep.signboard, x.jeep.headsign, recomputeNote,
                        isTrackingArrival ? '' : rideStripFor(x.jeep.coords, x.boardName, x.jeep.alightName))
                }));
                const alight2 = new Date(changeTime.getTime() + (x.waitMin + x.jeep.min) * 60 * 1000);
                if (x.finalWalkM > 0) {
                    container.appendChild(createStopRow({
                        time: fmt24h(alight2),
                        ringClass: 'timeline-ring--intermediate',
                        name: x.jeep.alightName || (isTl ? 'Babaan' : 'Stop'),
                        subText: t('planner.get_off_here') || 'Get off here'
                    }));
                    container.appendChild(createLegRow({ type: 'walk', contentHtml: walkRowHtml(walkLabel(x.finalWalkM, x.finalWalkMin)) }));
                }
                container.appendChild(createStopRow({
                    time: fmt24h(arrTime),
                    ringClass: 'timeline-ring--dest',
                    name: destName,
                    subText: x.finalWalkM > 0 ? null : (t('planner.get_off_here') || 'Get off here')
                }));

                if (window.activeRouteSteps && window.activeRouteSteps.length > 0) {
                    for (let i = 0; i < window.activeRouteSteps.length; i++) {
                        const curr = window.activeRouteSteps[i];
                        const next = (i + 1 < window.activeRouteSteps.length) ? window.activeRouteSteps[i + 1] : null;
                        if (curr.mode === 'foot' && next && (next.mode === 'driving' || next.mode === 'jeepney')) {
                            curr.stopName = boardAt;
                            curr.boardAt = boardAt;
                        }
                    }
                }
                renderActiveNavLegs();
                return;
            }

            if (hasFinalWalk) {
                // Route with final walk: Alighting stop -> Walk leg -> Destination
                const finalWalkDist = finalWalkInfo.finalWalkM;
                const finalWalkDur = finalWalkInfo.finalWalkMin;
                const finalAlightTime = new Date(boardTime.getTime() + currentTransitDur * 60 * 1000);
                const finalDestTime = new Date(finalAlightTime.getTime() + finalWalkDur * 60 * 1000);

                const getOffSub = t('planner.get_off_here') || 'Get off here';
                lastItineraryStops = {
                    boardAt,
                    alightAt,
                    finalWalkM: finalWalkDist,
                    finalWalkMin: finalWalkDur,
                    finalWalkCoordinates: finalWalkInfo.finalWalkCoordinates
                };
                container.appendChild(createStopRow({
                    time: fmt24h(finalAlightTime),
                    ringClass: 'timeline-ring--intermediate',
                    name: alightAt,
                    subText: getOffSub
                }));

                const walk2Label = t('planner.walk_leg', {
                    dist: fmtM(finalWalkDist),
                    time: `${finalWalkDur} min`
                }) || `Walk ${fmtM(finalWalkDist)} · ${finalWalkDur} min`;

                const walk2Html = `
                    <div class="timeline-walk-content">
                        <svg width="18" height="18" viewBox="0 0 24 24" fill="#475569">
                            <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                        </svg>
                        <span>${escapeHtml(walk2Label)}</span>
                    </div>
                `;
                container.appendChild(createLegRow({ type: 'walk', contentHtml: walk2Html }));

                container.appendChild(createStopRow({
                    time: fmt24h(finalDestTime),
                    ringClass: 'timeline-ring--dest',
                    name: destName,
                    subText: null
                }));
            } else {
                // Jeepney drops user directly at destination:
                // "If the jeepney drops the user at the destination, the alighting stop row is the destination row."
                // Destination ring #E5484D, time = summary arrival time
                // B0: Make the sub line name the actual alighting point when it differs from the destination name:
                // "Get off at Elejorde Street" / "Bumaba sa Elejorde Street". Keep "Get off here" only when the names match.
                let finalDestName = destName || alightAt;
                if (norm(finalDestName) === norm(boardAt)) {
                    finalDestName = alightAt;
                }

                const lastTransitStep = (tSteps || []).slice().reverse().find(s => (s.stopName || s.name || '').trim() !== '');
                const alightingPointName = (lastTransitStep?.stopName || lastTransitStep?.name || alightAt || '').trim();

                const resolvedAlightAt = (alightingPointName && norm(alightingPointName) !== norm(finalDestName))
                    ? alightingPointName
                    : finalDestName;

                lastItineraryStops = {
                    boardAt,
                    alightAt: resolvedAlightAt,
                    finalWalkM: 0,
                    finalWalkMin: 0,
                    finalWalkCoordinates: null
                };

                let getOffSub;
                if (alightingPointName && norm(alightingPointName) !== norm(finalDestName)) {
                    getOffSub = t('planner.get_off_at', { stop: alightingPointName, name: alightingPointName })
                        || `Get off at ${alightingPointName}`;
                } else {
                    getOffSub = t('planner.get_off_here') || 'Get off here';
                }

                container.appendChild(createStopRow({
                    time: fmt24h(arrTime),
                    ringClass: 'timeline-ring--dest',
                    name: finalDestName,
                    subText: getOffSub
                }));
            }

            // Ensure step instructions and timeline share identical boarding and alighting stop names
            if (window.activeRouteSteps && window.activeRouteSteps.length > 0 && lastItineraryStops) {
                const targetBoard = lastItineraryStops.boardAt || boardAt;
                const targetAlight = lastItineraryStops.alightAt || alightAt || destName;
                for (let i = 0; i < window.activeRouteSteps.length; i++) {
                    const curr = window.activeRouteSteps[i];
                    const next = (i + 1 < window.activeRouteSteps.length) ? window.activeRouteSteps[i + 1] : null;
                    if (curr.mode === 'foot' && next && (next.mode === 'driving' || next.mode === 'jeepney')) {
                        curr.stopName = targetBoard;
                        curr.boardAt = targetBoard;
                    }
                    if ((curr.mode === 'driving' || curr.mode === 'jeepney') && (!next || next.mode === 'foot')) {
                        curr.stopName = targetAlight;
                        curr.getOffStop = targetAlight;
                        curr.alightAt = targetAlight;
                    }
                }
            }

            renderActiveNavLegs();
        };

        const updateSummaryRow = () => {
            const blk = document.getElementById('routeSummaryBlock');
            const st = document.getElementById('sumTime');
            const sf = document.getElementById('sumFare');
            const se = document.getElementById('sumETA') || document.getElementById('sumEta');
            const sd = document.getElementById('sumDist');
            const arriveTextEl = document.getElementById('sumArriveText');

            const isWalkOnly = selectedMode === 'walking';
            const finalWalkInfo = getFinalWalkInfo();
            const xfer = isWalkOnly ? null : pendingTransfer;
            const totalMin = isWalkOnly ? currentWalkDur : (currentWalkDur + currentTransitDur + finalWalkInfo.finalWalkMin + (xfer ? xfer.extraMin : 0));
            const extraWalkDistKm = isWalkOnly ? 0 : (finalWalkInfo.finalWalkM / 1000) + (xfer ? (xfer.jeep.distM + xfer.finalWalkM) / 1000 : 0);
            const totalDistRaw = (currentWalkDist + currentTransitDist + extraWalkDistKm).toFixed(1);
            const tripFare = currentFare + (xfer ? xfer.jeep.fare : 0);
            const totalDist = String(totalDistRaw).replace(/\s*km/gi, '').trim();
            const totalSecs = totalMin * 60;

            // Leave-time calculation for planned schedule (rule-based)
            const hintBanner = document.getElementById('leaveTimeHintBanner');
            const hintText = document.getElementById('leaveTimeHintText');
            const remindBtn = document.getElementById('remindMeBtn');

            const formatManila = (d) => {
                if (!d) return '--:--';
                const date = d instanceof Date ? d : new Date(d);
                return new Intl.DateTimeFormat('en-US', {
                    timeZone: 'Asia/Manila',
                    hour: 'numeric',
                    minute: '2-digit',
                    hour12: true
                }).format(date);
            };

            let scheduledArriveAt = null;

            if (hintBanner && hintText) {
                if (window._calzadaPlannedSchedule && window._calzadaPlannedSchedule.targetTime) {
                    const sched = window._calzadaPlannedSchedule;
                    const bufferMin = isWalkOnly ? 0 : 10;
                    let leaveAt, arriveAt;

                    if (sched.mode === 'arrive') {
                        leaveAt = new Date(sched.targetTime.getTime() - (totalMin + bufferMin) * 60 * 1000);
                        arriveAt = new Date(sched.targetTime.getTime());
                    } else {
                        leaveAt = new Date(sched.targetTime.getTime());
                        arriveAt = new Date(sched.targetTime.getTime() + (totalMin + bufferMin) * 60 * 1000);
                    }

                    // 1. Depart at T in the past: treat as Leave now and notify
                    if (sched.mode === 'depart' && sched.targetTime.getTime() <= Date.now()) {
                        window._calzadaPlannedSchedule = null;
                        window._calzadaLeaveCalculation = null;
                        const schedTextEl = document.getElementById('scheduleSelectedText');
                        if (schedTextEl) {
                            schedTextEl.textContent = window.t ? window.t('planner.leave_now') : 'Leave now';
                        }
                        const schedOpts = document.getElementById('scheduleOptions');
                        if (schedOpts) {
                            schedOpts.querySelectorAll('li').forEach(l => l.classList.toggle('active', l.dataset.value === 'now'));
                        }
                        hintBanner.classList.remove('warning');
                        hintBanner.style.display = 'none';
                        if (typeof window.showToast === 'function') {
                            const msg = (window.t ? window.t('reminders.depart_passed') : null)
                                || 'That departure time has already passed. Showing route for leaving now.';
                            window.showToast(msg, 'warning');
                        }
                    }
                    // 2. Arrive by T: if leaveAt is already in the past, show warning instead of leave-by hint
                    else if (sched.mode === 'arrive' && leaveAt.getTime() <= Date.now()) {
                        const targetStr = formatManila(sched.targetTime);
                        const estArriveWhenLeavingNow = new Date(Date.now() + (totalMin + bufferMin) * 60 * 1000);
                        const estArriveStr = formatManila(estArriveWhenLeavingNow);
                        const warnMsg = window.t
                            ? window.t('reminders.cant_make_it', { targetTime: targetStr, arriveTime: estArriveStr })
                            : `You can't make it by ${targetStr}. Leave now to arrive around ${estArriveStr}.`;

                        hintText.textContent = warnMsg;
                        hintBanner.classList.add('warning');
                        hintBanner.style.removeProperty('display');
                        hintBanner.style.display = 'flex';

                        if (remindBtn) remindBtn.style.display = 'none';
                        window._calzadaLeaveCalculation = null;
                    }
                    // 3. Valid future schedule
                    else {
                        scheduledArriveAt = arriveAt;
                        // "7:00 AM" today; "7:00 AM (Tomorrow)" or "7:00 AM (Fri, Nov 13)" on another day
                        const withDay = (d) => {
                            const tag = typeof window._calzadaDayTag === 'function' ? window._calzadaDayTag(d) : '';
                            return tag ? `${formatManila(d)} (${tag})` : formatManila(d);
                        };
                        const leaveStr = withDay(leaveAt);
                        const arriveStr = withDay(arriveAt);
                        const hintMsg = window.t
                            ? window.t('reminders.leave_by_arrive', { leaveTime: leaveStr, arriveTime: arriveStr })
                            : `Leave by ${leaveStr} to arrive by ${arriveStr}`;

                        hintText.textContent = hintMsg;
                        hintBanner.classList.remove('warning');
                        hintBanner.style.removeProperty('display');
                        hintBanner.style.display = 'flex';

                        let regFare = 0;
                        let discFare = 0;
                        if (!isWalkOnly) {
                            if (window.CalzadaFare) {
                                const f = window.CalzadaFare.fares(currentTransitDist);
                                regFare = (Number(f.regular) || 0) + (xfer ? xfer.jeep.fare : 0);
                                discFare = (Number(f.discounted) || 0) + (xfer ? xfer.jeep.fareDisc : 0);
                            } else {
                                regFare = Number(currentFare) || 14;
                                discFare = Math.round(regFare * 0.8 * 4) / 4;
                            }
                        }

                        window._calzadaLeaveCalculation = {
                            leaveAt,
                            arriveAt,
                            mode: isWalkOnly ? 'walk' : 'jeepney',
                            totalMin,
                            bufferMin,
                            targetTime: sched.targetTime,
                            fare: tripFare,
                            fareRegular: regFare,
                            fareDiscounted: discFare,
                            destName: destPlaceName,
                            destCoords: selectedCoords ? selectedCoords.destination : null,
                            originLabel: originPlaceName
                        };

                        if (remindBtn) {
                            const isFuture = leaveAt.getTime() > Date.now();
                            remindBtn.style.display = isFuture ? 'inline-flex' : 'none';
                            if (isFuture) {
                                remindBtn.classList.remove('attention-pulse');
                                void remindBtn.offsetWidth;
                                remindBtn.classList.add('attention-pulse');
                            }
                        }
                    }
                } else {
                    hintBanner.classList.remove('warning');
                    hintBanner.style.display = 'none';
                    window._calzadaLeaveCalculation = null;
                }
            }

            // ETA: use scheduled arrival when a future schedule is set; otherwise use now + remaining
            let etaDate;
            if (scheduledArriveAt) {
                etaDate = scheduledArriveAt;
            } else {
                if (!isTrackingArrival) cachedRemainingSeconds = totalSecs;
                etaDate = new Date(Date.now() + cachedRemainingSeconds * 1000);
            }
            const eta = fmt24h(etaDate);

            const freeLabel = window.t ? (window.t('planner.fare_free') || window.t('planner.free') || 'Free') : 'Free';
            const fareLabel = isWalkOnly ? freeLabel : formatPeso(tripFare);

            if (st) st.textContent = `${totalMin} min`;
            if (sf) sf.textContent = fareLabel;
            if (se) se.textContent = eta;
            if (sd) sd.textContent = formatDistanceM((currentWalkDist + currentTransitDist + extraWalkDistKm) * 1000);

            const etaHtml = `<span id="sumETA">${eta}</span>`;
            const arriveStr = window.t
                ? window.t('planner.arrive_time', { time: etaHtml })
                : `Arrive ${etaHtml}`;
            if (arriveTextEl) {
                arriveTextEl.innerHTML = `${arriveStr}`;
            }

            // Traffic note under itinerary total (Step 4)
            const activeTransitOpt = (transitOptions && transitOptions[transitSelected]) || null;
            let trafficNoteEl = document.getElementById('sumTrafficNote');
            if (activeTransitOpt && activeTransitOpt.traffic && activeTransitOpt.traffic.used) {
                if (!trafficNoteEl) {
                    trafficNoteEl = document.createElement('div');
                    trafficNoteEl.id = 'sumTrafficNote';
                    trafficNoteEl.className = 'summary-traffic-note';
                    const sumLeft = document.querySelector('.route-summary-banner .summary-left');
                    if (sumLeft) {
                        sumLeft.appendChild(trafficNoteEl);
                    }
                }
                const diffMin = activeTransitOpt.traffic.updated
                    ? Math.max(0, Math.round((Date.now() - new Date(activeTransitOpt.traffic.updated).getTime()) / 60000))
                    : 0;
                const isTl = (window.getCurrentLang && window.getCurrentLang()) === 'tl';
                trafficNoteEl.textContent = isTl
                    ? `Kasama ang trapiko (TomTom) · ${diffMin} min ang nakalipas`
                    : `Includes traffic (TomTom) · updated ${diffMin} min ago`;
                trafficNoteEl.style.display = 'block';
            } else {
                if (trafficNoteEl) {
                    trafficNoteEl.style.display = 'none';
                }
            }

            const peek = document.getElementById('peekSummary');
            if (peek) {
                peek.textContent = selectedMode === 'walking'
                    ? `${totalMin} min • Walk`
                    : `${totalMin} min • ${formatPeso(tripFare)}`;
            }
            if (blk) {
                blk.style.removeProperty('display');
                blk.style.display = '';
                blk.style.visibility = 'visible';
                blk.classList.remove('hidden');
                const banner = blk.querySelector('.route-summary-banner');
                if (banner) {
                    banner.style.removeProperty('display');
                    banner.style.display = '';
                }
            }

            // Update chatbot context for Routie Assistant
            window._calzadaRouteContext = {
                origin: originPlaceName,
                destination: destPlaceName,
                totalTime: totalMin,
                totalFare: tripFare,
                totalDistance: totalDist,
                eta: eta
            };

            renderItinerary();
        };


        // =============================================
        // ACTIVE NAVIGATION (Screen 3)
        // =============================================

        window.activeRouteSteps = [];
        window.currentStepIndex = 0;

        const formatDist = (m) => m >= 1000 ? (m / 1000).toFixed(1) + ' ' + t('planner.unit_km') : (Math.round(m / 10) * 10) + ' ' + t('planner.unit_m');

        // ── ACTIVE NAVIGATION ITINERARY LEGS RENDERER (Full Route Section) ──
        function renderActiveNavLegs() {
            const listEl = document.getElementById('navPanelLegsList');
            const countEl = document.getElementById('navPanelLegsCount');
            if (!listEl) return;

            const isWalkOnly = selectedMode === 'walking';
            const walkSteps = walkRouteGeojson?.steps || [];
            const highwayName = walkSteps.length > 0
                ? (walkSteps[walkSteps.length - 1]?.name || 'National Highway')
                : 'National Highway';
            const walkTargetName = isWalkOnly ? (destPlaceName || 'Destination') : highwayName;
            const fmtM = formatDistanceM;

            let html = `
            <div class="nav-leg-item">
                <div class="nav-leg-icon-circle">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                        <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                    </svg>
                </div>
                <div class="nav-leg-info">
                    <div class="nav-leg-title">Walk to ${escapeHtml(walkTargetName)}</div>
                    <div class="nav-leg-meta">${fmtM(currentWalkDist * 1000)} · ${currentWalkDur} min</div>
                </div>
                <div class="nav-leg-fare">Free</div>
            </div>
        `;

            let legCount = 1;

            if (!isWalkOnly) {
                const tSteps = transitRouteGeojson?.steps || [];
                const boardAt = lastItineraryStops?.boardAt || (tSteps.length > 0 ? (tSteps[0]?.name || highwayName) : highwayName);
                const alightStep = tSteps.length > 1
                    ? tSteps.slice(0, -1).reverse().find(s => s.name && s.name !== '') : null;
                const alightAt = lastItineraryStops?.alightAt || alightStep?.name || destPlaceName || 'Destination';

                html += `
                <div class="nav-leg-item">
                    <div class="nav-leg-icon-circle">
                        <img src="../assets/icons/jeepney-icon.png" alt="Jeep" width="14" height="14">
                    </div>
                    <div class="nav-leg-info">
                        <div class="nav-leg-title">Jeepney towards ${escapeHtml(alightAt)}</div>
                        <div class="nav-leg-meta">${currentTransitDur} min${currentWaitRange ? ` (${transitLang() === 'tl' ? 'kasama ang mga' : 'incl. about'} ${currentWaitMin} min ${transitLang() === 'tl' ? 'na paghihintay' : 'wait'})` : ''} · ${currentTransitDist.toFixed(1)} km (Board: ${escapeHtml(boardAt)})</div>
                    </div>
                    <div class="nav-leg-fare">${formatPeso(currentFare)}</div>
                </div>
            `;
                legCount = 2;

                if (lastItineraryStops?.finalWalkM > 0) {
                    const fwM = lastItineraryStops.finalWalkM;
                    const fwMin = lastItineraryStops.finalWalkMin;
                    html += `
                    <div class="nav-leg-item">
                        <div class="nav-leg-icon-circle">
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                            </svg>
                        </div>
                        <div class="nav-leg-info">
                            <div class="nav-leg-title">Walk to ${escapeHtml(pendingTransfer ? pendingTransfer.boardName : (destPlaceName || 'Destination'))}</div>
                            <div class="nav-leg-meta">${fmtM(fwM)} · ${fwMin} min</div>
                        </div>
                        <div class="nav-leg-fare">Free</div>
                    </div>
                    `;
                    legCount = 3;
                }

                // Trip with a transfer: the next jeep and the last walk (re-computed at the stop)
                if (pendingTransfer) {
                    const x = pendingTransfer;
                    html += `
                    <div class="nav-leg-item">
                        <div class="nav-leg-icon-circle">
                            <img src="../assets/icons/jeepney-icon.png" alt="Jeep" width="14" height="14">
                        </div>
                        <div class="nav-leg-info">
                            <div class="nav-leg-title">Jeepney towards ${escapeHtml(x.jeep.headsign || x.jeep.alightName || destPlaceName || 'Destination')}</div>
                            <div class="nav-leg-meta">${x.jeep.min} min · ${(x.jeep.distM / 1000).toFixed(1)} km (Board: ${escapeHtml(x.boardName)})</div>
                        </div>
                        <div class="nav-leg-fare">${formatPeso(x.jeep.fare)}</div>
                    </div>
                    `;
                    legCount += 1;
                    if (x.finalWalkM > 0) {
                        html += `
                        <div class="nav-leg-item">
                            <div class="nav-leg-icon-circle">
                                <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor">
                                    <path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7"/>
                                </svg>
                            </div>
                            <div class="nav-leg-info">
                                <div class="nav-leg-title">Walk to ${escapeHtml(destPlaceName || 'Destination')}</div>
                                <div class="nav-leg-meta">${fmtM(x.finalWalkM)} · ${x.finalWalkMin} min</div>
                            </div>
                            <div class="nav-leg-fare">Free</div>
                        </div>
                        `;
                        legCount += 1;
                    }
                }
            }

            listEl.innerHTML = html;
            if (countEl) countEl.textContent = `(${legCount} ${legCount === 1 ? 'leg' : 'legs'})`;
        }

        // ── Guide banner (the instruction at the top during a journey) ──
        // Like Google Maps: the banner shows the NEXT thing to do and the distance to it ("120 m · Turn
        // left onto Avocado Street"), not the step you are already on. "Then" previews the one after only
        // when it comes soon. Waiting and riding say which jeep to board and where to get off.
        // Glyphs: Tabler line icons (MIT), drawn in currentColor.
        const NAV_GLYPHS = {
            straight: 'M12 5l0 14M18 11l-6 -6M6 11l6 -6',
            'turn-right': 'M6 18v-6a3 3 0 0 1 3 -3h10l-4 -4m0 8l4 -4',
            'turn-left': 'M18 18v-6a3 3 0 0 0 -3 -3h-10l4 -4m0 8l-4 -4',
            'slight-right': 'M15 3h5v5M20 3l-7.536 7.536a5 5 0 0 0 -1.464 3.534v6.93',
            'slight-left': 'M9 3h-5v5M4 3l7.536 7.536a5 5 0 0 1 1.464 3.534v6.93',
            'sharp-right': 'M7 18v-11.31a.7 .7 0 0 1 1.195 -.495l9.805 9.805M13 16h5v-5',
            'sharp-left': 'M17 18v-11.31a.7 .7 0 0 0 -1.195 -.495l-9.805 9.805M11 16h-5v-5',
            uturn: 'M9 14l-4 -4l4 -4M5 10h11a4 4 0 1 1 0 8h-1',
            cross: 'M4 4v16M20 4v16M8 7h8M8 12h8M8 17h8',
            footbridge: 'M4 20h5v-5h5v-5h5v-5',
            walk: 'M12 4a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M7 21l3 -4M16 21l-2 -4l-3 -3l1 -6M6 12l2 -3l4 -1l3 3l3 1',
            board: 'M4 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M4 17h-2v-11a1 1 0 0 1 1 -1h14a5 7 0 0 1 5 7v5h-2m-4 0h-8M16 5l1.5 7l4.5 0M2 10l15 0M7 5l0 5M12 5l0 5',
            getoff: 'M13 12v.01M3 21h18M5 21v-16a2 2 0 0 1 2 -2h7.5m2.5 10.5v7.5M14 7h7m-3 -3l3 3l-3 3',
            arrive: 'M9 11a3 3 0 1 0 6 0a3 3 0 0 0 -6 0M17.657 16.657l-4.243 4.243a2 2 0 0 1 -2.827 0l-4.244 -4.243a8 8 0 1 1 11.314 0z',
            wait: 'M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0M12 7v5l3 3'
        };
        function navGlyphSvg(kind, size) {
            const d = NAV_GLYPHS[kind] || NAV_GLYPHS.straight;
            return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
        }
        function setNavGlyph(el, kind, size) {
            if (!el) return;
            if (el.dataset.glyph === kind && el.firstElementChild) return;
            el.dataset.glyph = kind;
            el.innerHTML = navGlyphSvg(kind, size);
        }
        // The glyph for doing a step (its maneuver)
        function glyphForStep(step, isLast) {
            if (!step) return 'straight';
            if (step.walk === 'cross') return 'cross';
            if (step.walk === 'footbridge') return 'footbridge';
            const type = step.maneuver?.type || '';
            const mod = step.maneuver?.modifier || '';
            const jeep = step.mode === 'driving' || step.mode === 'jeepney';
            if (type === 'arrive') return jeep ? 'getoff' : (isLast ? 'arrive' : 'board');
            if (type === 'depart') return jeep ? 'board' : 'walk';
            if (mod.includes('uturn')) return 'uturn';
            const side = mod.includes('right') ? 'right' : (mod.includes('left') ? 'left' : '');
            if (!side) return 'straight';
            if (mod.includes('slight')) return `slight-${side}`;
            if (mod.includes('sharp')) return `sharp-${side}`;
            return `turn-${side}`;
        }

        const THEN_SOON_M = 80; // "Then" shows the step after the next one only when it is this close after it

        // Which leg each step belongs to: walk, jeep or final_walk (by order: walk, jeep, last walk)
        function navStepLegs(steps) {
            if (journey) {
                const m = journeyStepIndexMap();
                if (m && m.length === steps.length) return m.map((x) => x.leg);
            }
            let seenJeep = false;
            return steps.map((s) => {
                const isJeep = s.mode === 'driving' || s.mode === 'jeepney';
                if (isJeep) seenJeep = true;
                return isJeep ? 'jeep' : (seenJeep ? 'final_walk' : 'walk');
            });
        }

        // What the banner says: { glyph, big, text, then: { label, glyph, text } | null, soon }
        function navGuideModel() {
            const steps = window.activeRouteSteps || [];
            const idx = Math.min(window.currentStepIndex || 0, Math.max(0, steps.length - 1));
            const tracking = Boolean(isTrackingArrival && journey);
            const phase = tracking ? journeyPhase : 'walking';
            const walkOnly = selectedMode === 'walking';
            const destName = destPlaceName || t('planner.nav_destination');
            const boardName = (lastItineraryStops && lastItineraryStops.boardAt) || (transitRouteGeojson && transitRouteGeojson.boardName) || '';
            const alightName = (lastItineraryStops && lastItineraryStops.alightAt) || (transitRouteGeojson && transitRouteGeojson.alightName) || '';
            const legLeft = (leg) => (tracking ? Math.max(0, journey.legLength(leg) - journey.alongOf(leg)) : null);
            const fw = getFinalWalkInfo();

            if (!walkOnly && phase === 'waiting') {
                const sign = (transitRouteGeojson && (transitRouteGeojson.signboard || transitRouteGeojson.headsign)) || '';
                const min = journeyWaitingMin();
                let waitText = min < 1 ? t('planner.nav_waiting_just') : t('planner.nav_waiting_min', { n: min });
                if (currentWaitRange && Number.isFinite(currentWaitRange.minMin) && Number.isFinite(currentWaitRange.maxMin)) {
                    waitText += ` · ${t('planner.nav_wait_usual', { a: currentWaitRange.minMin, b: currentWaitRange.maxMin })}`;
                }
                return {
                    glyph: 'board',
                    big: t('planner.nav_board_jeep'),
                    text: sign ? t('planner.nav_signboard', { sign }) : (boardName ? t('planner.step.board_jeepney_stop', { stop: boardName }) : ''),
                    then: { label: t('planner.nav_wait_label'), glyph: 'wait', text: waitText },
                    soon: false
                };
            }

            if (!walkOnly && phase === 'riding') {
                const rem = legLeft('jeep');
                const stop = alightName || destName;
                let then = null;
                if (pendingTransfer) {
                    const x = pendingTransfer;
                    const sign = x.jeep.signboard || x.jeep.headsign || '';
                    then = { label: t('planner.nav_then'), glyph: 'board', text: sign ? t('planner.nav_change_jeep_sign', { sign, stop: x.boardName }) : t('planner.nav_change_jeep', { stop: x.boardName }) };
                } else if (fw.finalWalkM > 20) {
                    then = { label: t('planner.nav_then'), glyph: 'walk', text: t('planner.nav_walk_to', { dist: formatDist(fw.finalWalkM), name: destName }) };
                }
                return {
                    glyph: 'getoff',
                    big: rem !== null ? formatDist(rem) : (currentTransitDist ? formatDist(currentTransitDist * 1000) : ''),
                    text: t('planner.step.alight_jeepney_stop', { stop, name: stop }),
                    then,
                    soon: rem !== null && rem <= 300
                };
            }

            // Walking (to the jeep, the last walk, or a walk-only trip)
            const legName = walkOnly ? 'walk' : (phase === 'final_walk' ? 'final_walk' : 'walk');
            const legs = navStepLegs(steps);
            const legIdx = [];
            legs.forEach((l, i) => { if (l === legName) legIdx.push(i); });
            const toEnd = legName === 'walk' && !walkOnly
                ? { glyph: 'board', text: boardName ? t('planner.step.board_jeepney_stop', { stop: boardName }) : t('planner.step.board_jeepney') }
                : { glyph: 'arrive', text: t('planner.step.arrive_at', { name: destName }) };
            const legRemaining = legLeft(legName);
            if (!legIdx.length) {
                // No turn-by-turn for this walk (a straight-line walk): where it goes and how far
                const plannedM = legName === 'final_walk' ? fw.finalWalkM : currentWalkDist * 1000;
                const endOfTrip = (walkOnly || legName === 'final_walk') && tracking && currentRemainingDistanceMeters > 0;
                return { glyph: 'walk', big: formatDist(endOfTrip ? currentRemainingDistanceMeters : (legRemaining !== null ? legRemaining : plannedM)), text: legName === 'walk' && !walkOnly && boardName ? t('planner.nav_walk_to_name', { name: boardName }) : t('planner.nav_walk_to_name', { name: destName }), then: null, soon: false };
            }
            const cur = legIdx.includes(idx) ? idx : legIdx[0];
            const nextI = legIdx.find((i) => i > cur);
            const remToNext = tracking ? journeyStepRemainingM() : (steps[cur] && steps[cur].distance);
            if (nextI === undefined || (steps[nextI] && steps[nextI].maneuver && steps[nextI].maneuver.type === 'arrive')) {
                // Nothing left to do on this walk but reach its end. The trip's end: the same metres as
                // the bottom sheet (the live estimate), so the two never disagree
                const tripEnd = walkOnly || legName === 'final_walk';
                const rem = tripEnd && tracking && currentRemainingDistanceMeters > 0
                    ? currentRemainingDistanceMeters
                    : (legRemaining !== null ? legRemaining : (remToNext || 0));
                return { glyph: toEnd.glyph, big: formatDist(rem), text: toEnd.text, then: null, soon: false };
            }
            const next = steps[nextI];
            const nextIsLast = nextI === steps.length - 1;
            const text = formatStepInstruction(next, next.mode, {
                isLastStep: nextIsLast,
                nextMode: nextI + 1 < steps.length ? steps[nextI + 1].mode : null,
                steps,
                index: nextI,
                prevName: (steps[cur].name || '').trim()
            });
            let then = null;
            const afterI = legIdx.find((i) => i > nextI);
            if (afterI !== undefined && (Number(next.distance) || 0) <= THEN_SOON_M) {
                const after = steps[afterI];
                const afterIsEnd = after.maneuver && after.maneuver.type === 'arrive';
                then = afterIsEnd
                    ? { label: t('planner.nav_then'), glyph: toEnd.glyph, text: toEnd.text }
                    : {
                        label: t('planner.nav_then'),
                        glyph: glyphForStep(after, afterI === steps.length - 1),
                        text: formatStepInstruction(after, after.mode, { isLastStep: afterI === steps.length - 1, steps, index: afterI, prevName: (next.name || '').trim(), prevText: text })
                    };
            }
            const big = remToNext !== null && remToNext !== undefined ? formatDist(remToNext) : '';
            return { glyph: glyphForStep(next, nextIsLast), big, text, name: (next.name || '').trim(), then, soon: false };
        }

        function updateGuideStepsUI() {
            const steps = window.activeRouteSteps || [];
            if (!steps.length && !(isTrackingArrival && journey)) return;
            const m = navGuideModel();

            // Desktop "Next step" block
            const nextStepLabel = t('planner.next_step');
            document.querySelectorAll('#navPanelNextBlock .nav-panel-next-tag').forEach((tag) => { tag.textContent = nextStepLabel; });
            const dInstr = document.getElementById('dNavNextInstruction');
            const dDist = document.getElementById('dNavNextDist');
            if (dInstr) dInstr.textContent = m.text;
            if (dDist) {
                dDist.textContent = m.big || '';
                dDist.style.display = m.big ? '' : 'none';
            }
            setNavGlyph(document.getElementById('dNavNextIcon'), m.glyph, 26);

            // Mobile banner
            const card = document.getElementById('activeGuideCard');
            if (card) card.classList.toggle('is-soon', Boolean(m.soon));
            const mInstr = document.getElementById('guideCurrentText');
            const mDist = document.getElementById('mNavNextDist');
            if (mInstr) {
                // The street name in the instruction in bold, as before
                const nm = m.name || '';
                const at = nm ? m.text.indexOf(nm) : -1;
                mInstr.textContent = '';
                if (at >= 0) {
                    const b = document.createElement('span');
                    b.className = 'step-street-name';
                    b.textContent = nm;
                    mInstr.append(m.text.slice(0, at), b, m.text.slice(at + nm.length));
                } else {
                    mInstr.textContent = m.text;
                }
            }
            if (mDist) {
                mDist.textContent = m.big || '';
                mDist.style.display = m.big ? '' : 'none';
            }
            setNavGlyph(document.getElementById('mNavNextIcon'), m.glyph, 36);

            // "Then" / waiting strip under the banner
            const strip = document.getElementById('mobileGuideFollowing');
            if (strip) {
                if (m.then && m.then.text) {
                    const lbl = strip.querySelector('.mobile-guide-then-label');
                    if (lbl) lbl.textContent = m.then.label;
                    const txt = document.getElementById('guideNextText');
                    if (txt) txt.textContent = m.then.text;
                    setNavGlyph(document.getElementById('mFollowingIcon'), m.then.glyph, 18);
                    strip.style.display = 'flex';
                } else {
                    strip.style.display = 'none';
                }
            }

            if (bottomStatusPill && bottomStatusPill.classList.contains('expanded')) {
                renderExpandedNavTimeline();
            }
        }

        function startActiveJourneyUI() {
            isTrackingArrival = true;
            document.body.classList.add('navigation-active');
            // No 360° street view during a journey: close one left open, and its map popups
            try { if (typeof window.close360Viewer === 'function') window.close360Viewer(); } catch (_) {}
            document.querySelectorAll('.calzada-360-only-popup').forEach((p) => { const w = p.closest('.maplibregl-popup'); if (w) w.remove(); });
            // Terminal pins are for choosing; in the journey the labelled boarding stop takes over
            if (terminalPins.length) {
                clearTerminalPins();
                try { drawTransitMarkers(); } catch (err) { console.error('[startActiveJourneyUI] stop labels failed:', err); }
            }

            // Everything below this point renders route-dependent content (legs,
            // steps, stats). If any of it throws — e.g. a step from the routing
            // API missing an expected field — the old Directions panel must still
            // get hidden and the new nav panel must still get its layout pass,
            // otherwise both panels stay visible at once. Each risky step is
            // isolated so one failure doesn't skip the ones after it.
            try {
                // Single source of truth: sync active mode UI and legs
                setModeUI(selectedMode);
            } catch (err) { console.error('[startActiveJourneyUI] setModeUI failed:', err); }

            try {
                renderActiveNavLegs();
            } catch (err) { console.error('[startActiveJourneyUI] renderActiveNavLegs failed:', err); }

            try {
                // Populate route steps immediately (desktop Next Step + mobile Guide)
                const walkStepsClean = (walkRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'foot' }));
                const transitStepsClean = (transitRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'driving' }));
                const finalWalkClean = ((transitRouteGeojson?.finalWalk?.steps || window.finalWalkRouteGeojson?.steps) || []).map(s => ({ ...s, mode: 'foot' }));
                const combinedSteps = [...walkStepsClean, ...transitStepsClean, ...finalWalkClean];
                if (combinedSteps.length > 0) {
                    window.activeRouteSteps = deduplicateSteps(combinedSteps);
                }
                window.currentStepIndex = 0;
                updateGuideStepsUI();
            } catch (err) { console.error('[startActiveJourneyUI] updateGuideStepsUI failed:', err); }

            try {
                // Ensure ETA, duration, and fare displays are populated IMMEDIATELY
                const fwInfo = getFinalWalkInfo();
                cachedRemainingSeconds = (currentWalkDur + currentTransitDur + (fwInfo.finalWalkMin || 0) + (pendingTransfer ? pendingTransfer.extraMin : 0)) * 60;
                syncNavDisplays();
            } catch (err) { console.error('[startActiveJourneyUI] syncNavDisplays failed:', err); }

            // Clear existing interval and start fresh 1s countdown timer
            if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
            resetLiveEta();
            countdownInterval = setInterval(() => {
                try {
                    journeyTick();
                    liveEtaTick();
                    syncNavDisplays(Date.now() - lastMovementTimestamp);
                } catch (err) { console.error('[countdownInterval] syncNavDisplays failed:', err); }
            }, 1000);

            // Ensure Full Route is COLLAPSED by default
            const fullRouteCard = document.getElementById('navPanelFullRoute');
            const fullRouteToggle = document.getElementById('navPanelFullRouteToggle');
            if (fullRouteCard) fullRouteCard.classList.remove('expanded');
            if (fullRouteToggle) fullRouteToggle.setAttribute('aria-expanded', 'false');

            // Explicitly hide pre-navigation Directions Card — guaranteed to run
            // regardless of anything that failed above.
            directionsCard.classList.add('journey-active-hidden');
            directionsCard.style.setProperty('display', 'none', 'important');
            updateCategoryBarVisibility();

            // Viewport-based show/hide toggle (desktop vs mobile)
            updateNavLayoutForViewport();

            // Auto-follow starts ON, hide Re-center button
            setMapAutoFollow(true);

            // Explicitly hide MapLibre zoom controls during active navigation
            const zoomControlGroup = document.querySelector('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group');
            if (zoomControlGroup) zoomControlGroup.style.setProperty('display', 'none', 'important');

            const elReminders = document.getElementById('remindersPillBtn');
            if (elReminders) elReminders.style.display = 'none';
            const elCategoryBar = document.getElementById('mapCategoryBarWrapper');
            if (elCategoryBar) elCategoryBar.style.display = 'none';
            const elGoogleSignIn = document.getElementById('googleSignInBtn');
            if (elGoogleSignIn) elGoogleSignIn.style.display = 'none';
            const elUserProfileNav = document.getElementById('userProfileNav');
            if (elUserProfileNav) elUserProfileNav.style.display = 'none';
            const elAuthNavBtn = document.getElementById('authNavBtn');
            if (elAuthNavBtn) elAuthNavBtn.style.display = 'none';
            const elHamburger = document.getElementById('hamburgerBtn');
            if (elHamburger) elHamburger.style.display = 'none';
            const elMapTopBar = document.getElementById('mapTopBar');
            if (elMapTopBar) elMapTopBar.style.display = 'none';

            if (bottomStatusPill) {
                bottomStatusPill.classList.remove('expanded');
                const exp = document.getElementById('navExpandedContent');
                if (exp) exp.style.display = 'none';
            }

            // Trip with a transfer: the "I'm here" button is there from the start
            try {
                updateTransferPrompt(currentLocation ? currentLocation.lat : NaN, currentLocation ? currentLocation.lng : NaN);
            } catch (err) { console.error('[startActiveJourneyUI] transfer prompt failed:', err); }
        }

        function cancelActiveJourney() {
            updateRouteHistoryToCancelled();
            stopLiveTracking();
            stopCompassListening();
            document.body.classList.remove('navigation-active');

            isTrackingArrival = false;
            journeyStartedAt = null;
            journeyId = null;
            priorTrip = null;
            transferAutoDone = false;
            if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
            setMapAutoFollow(false);
            if (reCenterBtn) {
                reCenterBtn.classList.remove('is-visible');
                reCenterBtn.style.removeProperty('display');
            }

            // A2: Remove navigation-only user pointers on cancel
            if (userMarker) { userMarker.remove(); userMarker = null; }
            if (gpsCircle) { gpsCircle = null; }

            // Clear completed route line progress
            updateRouteSource('completed-route', []);

            // A3: Reset progress to first step
            window.currentStepIndex = 0;
            activeLegIndex = 0;
            updateGuideStepsUI();

            // A4: Clear saved journey state so a reload shows preview or empty state, never navigation mode
            try {
                sessionStorage.removeItem(STORAGE_KEY);
                sessionStorage.removeItem('calzada_journey');
            } catch (e) {}

            // Explicitly restore MapLibre zoom controls when navigation ends
            const zoomControlGroup = document.querySelector('.maplibregl-ctrl-bottom-right .maplibregl-ctrl-group');
            if (zoomControlGroup) zoomControlGroup.style.removeProperty('display');

            // Back to the flat, north-up map
            map.easeTo({ bearing: 0, pitch: 0, duration: prefersReducedMotion() ? 0 : 500 });

            // Hide Active nav overlays
            if (activeNavPanel) activeNavPanel.style.setProperty('display', 'none', 'important');
            if (activeGuideCard) activeGuideCard.style.setProperty('display', 'none', 'important');
            if (bottomStatusPill) {
                bottomStatusPill.style.setProperty('display', 'none', 'important');
                bottomStatusPill.classList.remove('expanded');
                const exp = document.getElementById('navExpandedContent');
                if (exp) exp.style.display = 'none';
            }

            const elReminders = document.getElementById('remindersPillBtn');
            if (elReminders) elReminders.style.display = '';
            const elHamburger = document.getElementById('hamburgerBtn');
            if (elHamburger) elHamburger.style.display = '';
            const elCategoryBar = document.getElementById('mapCategoryBarWrapper');
            if (elCategoryBar) elCategoryBar.style.display = '';
            const elGoogleSignIn = document.getElementById('googleSignInBtn');
            if (elGoogleSignIn) elGoogleSignIn.style.display = '';
            const elUserProfileNav = document.getElementById('userProfileNav');
            if (elUserProfileNav) elUserProfileNav.style.display = '';
            const elMapTopBar = document.getElementById('mapTopBar');
            if (elMapTopBar) elMapTopBar.style.display = '';

            // Auth UI: ensure only one of authNavBtn or userAvatarPill shows (G)
            syncPlannerAuthUI();

            // A1: Return to the same route preview the user saw before starting:
            // origin and destination fields filled, route line and origin/destination markers drawn,
            // summary and itinerary shown, mode unchanged, START JOURNEY enabled.
            if (selectedCoords.origin && selectedCoords.destination && (walkRouteGeojson || transitRouteGeojson)) {
                drawRoutes(walkRouteGeojson?.coordinates || [], transitRouteGeojson?.coordinates || []);
                renderItinerary();
                updateSummaryRow();
                updatePillFareUI();
            }

            renderPlannerState();

            // Restore Directions Card
            directionsCard.classList.remove('journey-active-hidden');
            directionsCard.style.removeProperty('display');
            directionsCard.style.display = '';
            directionsCard.style.transition = 'transform 0.42s cubic-bezier(0.32, 0.72, 0, 1)';
            directionsCard.style.transform = 'translateY(0px)';
            directionsCard.classList.remove('collapsed', 'peek');
            directionsCard.classList.add('expanded');
            document.getElementById('dsPeekInfo').style.display = 'none';
            updateMidpointBubbleVisibility(false);
            updateCategoryBarVisibility();
            map.resize();
            // drawRoutes above fitted while the sheet was hidden; refit for the restored sheet
            // (skipped on phones when the expanded sheet leaves under 160px of map).
            fitRoutePreviewBounds(300);
        }

        window._calzadaStartJourney = startActiveJourneyUI;
        window._calzadaCancelJourney = cancelActiveJourney;
        window._calzadaStartLiveTracking = startLiveTracking;
        window._calzadaStopLiveTracking = stopLiveTracking;
        window.updateGuideStepsUI = updateGuideStepsUI;
        window._calzadaSetRouteGeojson = (walk, transit, legIdx = 1) => {
            walkRouteGeojson = walk;
            transitRouteGeojson = transit;
            activeLegIndex = legIdx;
        };
        window._calzadaSetLastFixAt = (t) => { lastFixAt = t; };
        window._calzadaSetNavHeading = (h) => { currentNavHeading = h; };
        window._calzadaHandleLocationUpdate = handleLocationUpdate;
        window._calzadaGetLiveTrackingState = () => ({
            geoRetryTimer,
            geoHealthTimer,
            lastFixAt,
            lastWatchRestartAt,
            consecutiveFailures,
            hasShownWeakGpsToast,
            hasShownGpsDeniedToast,
            watchId,
            displayLocation,
            currentDisplayPosition,
            markerAnimRaf,
            currentNavHeading,
            mapAutoFollow,
            userMarker
        });

        window._calzadaExecuteRouteQuery = executeRouteQuery;
        window._calzadaUpdateSummaryRow = updateSummaryRow;
        // Traffic colours of the shown option arrived or changed (js/traffic-colors.js)
        window._calzadaTrafficLineChanged = () => {
            if (window.CalzadaTransitUI && window.CalzadaTransitUI.refreshRideStrips) window.CalzadaTransitUI.refreshRideStrips();
            if (!isTrackingArrival && transitRouteGeojson && selectedMode !== 'walking') {
                try { renderItinerary(); } catch (e) { console.warn('[traffic-line] itinerary refresh failed:', e); }
            }
        };
        window._calzadaWalkHintCheck = maybeShowWalkHint;
        window._calzadaRenderItinerary = renderItinerary;

        window._calzadaGetRouteExportData = () => {
            const walkStepsClean = (walkRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'foot' }));
            const transitStepsClean = (transitRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'driving' }));
            const finalWalkClean = (window.finalWalkRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'foot' }));
            const steps = window.activeRouteSteps && window.activeRouteSteps.length > 0
                ? window.activeRouteSteps
                : (typeof deduplicateSteps === 'function'
                    ? deduplicateSteps([...walkStepsClean, ...transitStepsClean, ...finalWalkClean])
                    : [...walkStepsClean, ...transitStepsClean, ...finalWalkClean]);

            return {
                originName: originPlaceName,
                destName: destPlaceName,
                originCoords: selectedCoords.origin,
                destCoords: selectedCoords.destination,
                selectedMode,
                walkDur: currentWalkDur,
                walkDist: currentWalkDist,
                transitDur: currentTransitDur,
                transitDist: currentTransitDist,
                fare: currentFare,
                journeyStartedAt,
                isTrackingArrival,
                leaveAt: (window._calzadaLeaveCalculation && window._calzadaLeaveCalculation.leaveAt) ? window._calzadaLeaveCalculation.leaveAt : null,
                arriveAt: (window._calzadaLeaveCalculation && window._calzadaLeaveCalculation.arriveAt) ? window._calzadaLeaveCalculation.arriveAt : null,
                plannedSchedule: window._calzadaPlannedSchedule,
                walkRouteGeojson,
                transitRouteGeojson,
                finalWalkRouteGeojson: window.finalWalkRouteGeojson,
                finalWalkCoordinates: lastItineraryStops?.finalWalkCoordinates || (window.finalWalkRouteGeojson?.coordinates) || null,
                activeRouteSteps: steps,
                lastItineraryStops,
                // Trip with a transfer: the next jeep and the walk after it, as the itinerary shows them
                transfer: (pendingTransfer && selectedMode !== 'walking') ? {
                    boardName: pendingTransfer.boardName,
                    via: pendingTransfer.via || null,
                    via_tl: pendingTransfer.via_tl || null,
                    waitMin: pendingTransfer.waitMin || 0,
                    extraMin: pendingTransfer.extraMin || 0,
                    finalWalkM: pendingTransfer.finalWalkM || 0,
                    finalWalkMin: pendingTransfer.finalWalkMin || 0,
                    jeepCoords: Array.isArray(pendingTransfer.jeep.coords) ? pendingTransfer.jeep.coords : [],
                    finalWalkCoords: (pendingTransfer.finalWalk && Array.isArray(pendingTransfer.finalWalk.coordinates)) ? pendingTransfer.finalWalk.coordinates : [],
                    finalWalkSteps: (pendingTransfer.finalWalk && Array.isArray(pendingTransfer.finalWalk.steps))
                        ? pendingTransfer.finalWalk.steps.map(s => ({ ...s, mode: 'foot' })) : [],
                    jeep: {
                        headsign: pendingTransfer.jeep.headsign || null,
                        signboard: pendingTransfer.jeep.signboard || null,
                        distM: pendingTransfer.jeep.distM || 0,
                        min: pendingTransfer.jeep.min || 0,
                        fare: pendingTransfer.jeep.fare || 0,
                        alightName: pendingTransfer.jeep.alightName || null
                    }
                } : null,
                map
            };
        };
        window._calzadaRenderPlannerState = renderPlannerState;
        window._calzadaClearAllPlannerState = clearAllPlannerState;
        window._calzadaClearOriginField = clearOriginField;
        window._calzadaClearDestField = clearDestField;
        window._calzadaSetActiveSelectingField = (type) => { activeSelectingField = type; };
        window._calzadaSelectLocation = selectLocation;
        window._calzadaSetDestination = (name, coords) => {
            if (!coords) return;
            const lat = Number(coords[0]);
            const lng = Number(coords[1]);
            selectedCoords.destination = [lat, lng];
            destPlaceName = name || 'Selected Destination';
            if (destMarker) { destMarker.remove(); destMarker = null; }
            createDestMarker(selectedCoords.destination);
            updateODDisplay();
            map.flyTo({ center: [lng, lat], zoom: 16 });
            if (selectedCoords.origin && selectedCoords.destination) {
                executeRouteQuery();
            } else {
                setTimeout(() => {
                    const origField = document.getElementById('openOriginModal');
                    if (origField) origField.focus();
                    openLocationModal('origin');
                }, 400);
            }
        };
        window._calzadaApplyCamera = applyCamera;
        window._calzadaSmoothHeading = smoothHeading;
        window._calzadaSetCompassHeading = (h) => { compassHeading = h; };
        window._calzadaSetOD = (originName, originCoords, destName, destCoords, mode = 'jeepney') => {
            originPlaceName = originName;
            selectedCoords.origin = originCoords;
            destPlaceName = destName;
            selectedCoords.destination = destCoords;
            selectedMode = mode;
            userExplicitMode = true; noJeepOverride = false;
            setModeUI(mode);
            renderPlannerState();
        };
        window._calzadaGetRouteGeojson = () => ({
            walkRouteGeojson,
            transitRouteGeojson
        });
        window._calzadaSimulateIdenticalStops = () => {
            destPlaceName = 'National Highway 1';
            if (transitRouteGeojson) {
                transitRouteGeojson.steps = [
                    { name: 'National Highway 1', distance: 100 },
                    { name: 'National Highway 1', distance: 4300 }
                ];
                updateSummaryRow();
            }
        };

        // =============================================
        // START JOURNEY: SIGN-IN PROMPT FOR GUESTS
        // =============================================
        const journeyAuthModal = document.getElementById('journeyAuthModal');
        const journeyAuthOverlay = document.getElementById('journeyAuthOverlay');
        let journeyAuthReturnFocus = null;

        function closeJourneyAuthPrompt() {
            if (!journeyAuthModal || journeyAuthModal.style.display === 'none') return;
            journeyAuthModal.classList.remove('visible');
            journeyAuthModal.style.display = 'none';
            if (journeyAuthOverlay) journeyAuthOverlay.classList.remove('visible');
            document.removeEventListener('keydown', onJourneyAuthKey, true);
            if (journeyAuthReturnFocus && typeof journeyAuthReturnFocus.focus === 'function') journeyAuthReturnFocus.focus();
            journeyAuthReturnFocus = null;
        }

        function onJourneyAuthKey(e) {
            // The privacy policy can open on top of the prompt; it handles its own keys
            if (document.body.classList.contains('legal-modal-open')) return;
            if (e.key === 'Escape') { e.preventDefault(); closeJourneyAuthPrompt(); return; }
            if (e.key !== 'Tab' || !journeyAuthModal) return;
            // Keep keyboard focus inside the prompt while it is open
            const items = [...journeyAuthModal.querySelectorAll('a[href], button:not([disabled])')];
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (!journeyAuthModal.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
            else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }

        function openJourneyAuthPrompt() {
            if (!journeyAuthModal) {
                // Page without the prompt markup: go straight to sign-in
                window.location.href = '/login?redirect=%2Fplanner%3Fresume%3D1&reason=journey';
                return;
            }
            const dest = (destPlaceName || '').trim();
            const line = document.getElementById('journeyAuthDest');
            if (line) {
                line.textContent = dest ? t('journey.auth_dest', { dest }) : '';
                line.style.display = dest ? '' : 'none';
            }
            journeyAuthReturnFocus = document.activeElement;
            journeyAuthModal.style.display = 'block';
            if (journeyAuthOverlay) journeyAuthOverlay.classList.add('visible');
            requestAnimationFrame(() => {
                journeyAuthModal.classList.add('visible');
                // Focus once the dialog is visible (it is hidden for the first frame of its fade-in)
                const primary = document.getElementById('journeyAuthLoginBtn');
                requestAnimationFrame(() => { if (primary) primary.focus(); });
            });
            document.addEventListener('keydown', onJourneyAuthKey, true);
        }

        if (journeyAuthOverlay) journeyAuthOverlay.addEventListener('click', closeJourneyAuthPrompt);
        ['closeJourneyAuthBtn', 'journeyAuthKeepBtn'].forEach((id) => {
            const b = document.getElementById(id);
            if (b) b.addEventListener('click', closeJourneyAuthPrompt);
        });

        // Guest look of the Start button: a small lock and one helper line. It stays tappable.
        function syncStartGuestState() {
            const btn = document.getElementById('startJourneyBtn');
            const helper = document.getElementById('startJourneyHelper');
            if (!btn) return;
            const guest = authInitDone && !isSignedInUser();
            btn.classList.toggle('is-guest', guest);
            if (guest) btn.setAttribute('aria-describedby', 'startJourneyHelper');
            else btn.removeAttribute('aria-describedby');
            if (!helper || btn.disabled || isTrackingArrival) return;
            if (guest) {
                helper.style.display = '';
                helper.removeAttribute('role');
                helper.textContent = t('journey.guest_helper');
            } else if (helper.textContent === t('journey.guest_helper')) {
                helper.style.display = 'none';
            }
        }
        window.addEventListener('calzada_lang_changed', () => {
            const helper = document.getElementById('startJourneyHelper');
            const btn = document.getElementById('startJourneyBtn');
            if (helper && btn && btn.classList.contains('is-guest') && !btn.disabled && !isTrackingArrival) {
                helper.textContent = t('journey.guest_helper');
            }
        });
        authInitPromise.then(() => {
            syncStartGuestState();
            if (window.CalzadaAuth?.onAuthStateChanged) {
                window.CalzadaAuth.onAuthStateChanged(() => {
                    syncStartGuestState();
                    if (isSignedInUser()) closeJourneyAuthPrompt();
                });
            }
        });

        // After signing in from the prompt: the route is back; point at Start, never start it.
        function focusStartAfterSignIn() {
            if (!isSignedInUser() || isTrackingArrival) return;
            const btn = document.getElementById('startJourneyBtn');
            if (!btn || btn.disabled) return;
            try { btn.focus({ preventScroll: false }); } catch (_) { btn.focus(); }
            btn.classList.add('is-ready-pulse');
            setTimeout(() => btn.classList.remove('is-ready-pulse'), 2400);
            showToast(t('journey.signed_in_start'), 'success');
        }

        // =============================================
        // START JOURNEY AWAY FROM THE STARTING POINT
        // The route starts at a place (e.g. SM City Calamba) but the location dot is somewhere else:
        // ask, "re-route from here?" Yes: the start becomes your location, the route is planned again
        // and the journey starts. No: nothing starts (the route begins somewhere you are not), the
        // route stays as planned, and Start asks again next time.
        // =============================================
        const OFF_ORIGIN_M = 150;          // farther than this from the start (and well beyond the GPS error)
        const OFF_ORIGIN_FIX_AGE_MS = 120000;
        const journeyRerouteModal = document.getElementById('journeyRerouteModal');
        const journeyRerouteOverlay = document.getElementById('journeyRerouteOverlay');
        let journeyRerouteFix = null;
        let journeyRerouteReturnFocus = null;
        let journeyRerouteBusy = false;

        function offOriginFix() {
            if (!journeyRerouteModal || !selectedCoords.origin) return null;
            if (isMyLocationOrigin() || currentOriginKind === 'my_location') return null; // already from here
            const fix = typeof window._calzadaGetRecentFix === 'function' ? window._calzadaGetRecentFix(OFF_ORIGIN_FIX_AGE_MS) : null;
            if (!fix || !Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return null;
            const d = getHaversineDist(fix.lat, fix.lng, selectedCoords.origin[0], selectedCoords.origin[1]) * 1000;
            const acc = Number.isFinite(fix.acc) ? fix.acc : 0;
            if (d <= Math.max(OFF_ORIGIN_M, acc * 1.5)) return null;
            return { lat: fix.lat, lng: fix.lng, acc, distM: d };
        }

        function originLabelForPrompt() {
            const name = (originPlaceName || '').trim();
            return name && name !== 'My Location' ? name : t('journey.reroute_start_fallback');
        }

        function openJourneyReroutePrompt(fix) {
            journeyRerouteFix = fix;
            const origin = originLabelForPrompt();
            const body = document.getElementById('journeyRerouteBody');
            if (body) body.textContent = t('journey.reroute_body', { dist: formatDistanceM(fix.distM), origin });
            const noBtn = document.getElementById('journeyRerouteNoBtn');
            if (noBtn) noBtn.textContent = t('journey.reroute_no', { origin });
            journeyRerouteReturnFocus = document.activeElement;
            journeyRerouteModal.style.display = 'block';
            if (journeyRerouteOverlay) journeyRerouteOverlay.classList.add('visible');
            requestAnimationFrame(() => {
                journeyRerouteModal.classList.add('visible');
                const yes = document.getElementById('journeyRerouteYesBtn');
                requestAnimationFrame(() => { if (yes) yes.focus(); });
            });
            document.addEventListener('keydown', onJourneyRerouteKey, true);
        }

        function closeJourneyReroutePrompt(restoreFocus = true) {
            if (!journeyRerouteModal || journeyRerouteModal.style.display === 'none') return;
            journeyRerouteModal.classList.remove('visible');
            journeyRerouteModal.style.display = 'none';
            if (journeyRerouteOverlay) journeyRerouteOverlay.classList.remove('visible');
            document.removeEventListener('keydown', onJourneyRerouteKey, true);
            if (restoreFocus && journeyRerouteReturnFocus && typeof journeyRerouteReturnFocus.focus === 'function') journeyRerouteReturnFocus.focus();
            journeyRerouteReturnFocus = null;
        }

        function onJourneyRerouteKey(e) {
            if (e.key === 'Escape') { e.preventDefault(); closeJourneyReroutePrompt(); return; }
            if (e.key !== 'Tab' || !journeyRerouteModal) return;
            const items = [...journeyRerouteModal.querySelectorAll('button:not([disabled])')];
            if (!items.length) return;
            const first = items[0], last = items[items.length - 1];
            if (!journeyRerouteModal.contains(document.activeElement)) { e.preventDefault(); (e.shiftKey ? last : first).focus(); }
            else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
            else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }

        // iOS asks for the compass inside a tap: called from the Start, Yes and No taps
        function requestOrientationPermissionInTap() {
            if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
                try {
                    DeviceOrientationEvent.requestPermission().catch(e => console.warn('DeviceOrientation error:', e));
                } catch (e) {
                    console.warn('DeviceOrientation permission error:', e);
                }
            }
        }

        if (journeyRerouteOverlay) journeyRerouteOverlay.addEventListener('click', () => closeJourneyReroutePrompt());
        { const b = document.getElementById('closeJourneyRerouteBtn'); if (b) b.addEventListener('click', () => closeJourneyReroutePrompt()); }
        { const b = document.getElementById('journeyRerouteNoBtn');
          if (b) b.addEventListener('click', () => {
              // You are not at the start, so the journey cannot follow this route: do not start it
              const origin = originLabelForPrompt();
              closeJourneyReroutePrompt();
              showToast(t('journey.reroute_not_started', { origin }), 'info');
          }); }
        { const b = document.getElementById('journeyRerouteYesBtn');
          if (b) b.addEventListener('click', async () => {
              const fix = journeyRerouteFix;
              closeJourneyReroutePrompt(false);
              if (!fix || journeyRerouteBusy) return;
              requestOrientationPermissionInTap();
              journeyRerouteBusy = true;
              const before = {
                  origin: selectedCoords.origin, name: originPlaceName, kind: currentOriginKind,
                  placeId: originPlaceId, barangay: currentOriginBarangay
              };
              try {
                  // The start becomes your location (as "My Location" does), then plan again
                  selectedCoords.origin = [fix.lat, fix.lng];
                  currentLocation = { lat: fix.lat, lng: fix.lng };
                  originPlaceName = 'My Location';
                  currentOriginKind = 'my_location';
                  originPlaceId = '';
                  currentOriginBarangay = null;
                  window.__calzadaMyLocOriginFix = { lat: fix.lat, lng: fix.lng, accuracy: fix.acc };
                  updateODDisplay();
                  await executeRouteQuery();
                  const btn = document.getElementById('startJourneyBtn');
                  if (btn && !btn.disabled && selectedCoords.origin && selectedCoords.destination && !isTrackingArrival) {
                      beginJourney();
                  } else {
                      // No route from here: put the planned start back
                      selectedCoords.origin = before.origin;
                      originPlaceName = before.name;
                      currentOriginKind = before.kind;
                      originPlaceId = before.placeId;
                      currentOriginBarangay = before.barangay;
                      updateODDisplay();
                      await executeRouteQuery();
                      showToast(t('journey.reroute_failed'), 'error');
                  }
              } finally {
                  journeyRerouteBusy = false;
              }
          }); }

        document.getElementById('startJourneyBtn').addEventListener('click', () => {
            if (!selectedCoords.origin || !selectedCoords.destination) return;

            // Live navigation needs an account (the trip is kept in its route history). Guests get
            // a short prompt; the route is saved in this tab so it comes back after signing in.
            // Checked synchronously so the iOS motion permission below stays inside this tap.
            if (!isSignedInUser()) {
                writePendingRoute({ intent: 'start' });
                openJourneyAuthPrompt();
                return;
            }
            if (journeyRerouteBusy) return;

            // Away from the starting point: ask before starting
            const off = offOriginFix();
            if (off) { openJourneyReroutePrompt(off); return; }

            // E1: iOS DeviceOrientationEvent.requestPermission() inside user gesture
            requestOrientationPermissionInTap();
            beginJourney();
        });

        function beginJourney() {
            if (!selectedCoords.origin || !selectedCoords.destination || isTrackingArrival) return;

            // A3: Reset progress to first step (currentStepIndex = 0)
            window.currentStepIndex = 0;
            activeLegIndex = 0;
            updateGuideStepsUI();

            isTrackingArrival = true;
            journeyStartedAt = Date.now();
            journeyId = newJourneyId();
            updateRouteHistoryToStarted();
            saveJourneyState();
            if (window.CalzadaTicket) window.CalzadaTicket.preload();
            setMapAutoFollow(true);
            if (reCenterBtn) {
                reCenterBtn.classList.remove('is-visible');
                reCenterBtn.style.removeProperty('display');
            }

            startActiveJourneyUI();

            const initPadding = computeCameraPadding();
            setNavSky();
            const initBearing = routeBearingAhead(toLngLat(selectedCoords.origin));
            map.easeTo({
                center: toLngLat(selectedCoords.origin),
                zoom: NAV_ZOOM,
                bearing: initBearing === null ? 0 : initBearing,
                pitch: navPitch(),
                padding: initPadding,
                duration: prefersReducedMotion() ? 0 : 1200,
                easing: t => t,
                essential: true
            });

            startCompassListening();
            startLiveTracking();
            // Persist active journey state immediately
            saveJourneyState();
            map.resize();
        }

        // Delegated Cancel Route handler: works cleanly on desktop and mobile buttons without double firing
        document.addEventListener('click', (e) => {
            const cancelBtn = e.target.closest('.btn-cancel-route');
            if (cancelBtn) {
                e.preventDefault();
                cancelActiveJourney();
            }
        });

        // Delegated click handler for Save as PDF buttons
        document.addEventListener('click', (e) => {
            const pdfBtn = e.target.closest('.save-route-pdf-btn');
            if (pdfBtn) {
                e.preventDefault();
                e.stopPropagation();
                if (window.CalzadaRoutePdf && typeof window.CalzadaRoutePdf.exportCurrentRoute === 'function') {
                    window.CalzadaRoutePdf.exportCurrentRoute();
                }
            }
        });

        // Delegated Mode Toggle handler for active navigation
        document.addEventListener('click', (e) => {
            const modeBtn = e.target.closest('.nav-panel-mode-btn');
            if (modeBtn) {
                e.preventDefault();
                const m = modeBtn.dataset.mode;
                if (m && m !== selectedMode) {
                    switchActiveMode(m);
                }
            }
        });

        // Delegated Full Route Accordion toggle (Desktop panel)
        document.addEventListener('click', (e) => {
            const toggleBtn = e.target.closest('#navPanelFullRouteToggle');
            if (toggleBtn) {
                e.preventDefault();
                const fullRouteCard = document.getElementById('navPanelFullRoute');
                if (fullRouteCard) {
                    const isExp = fullRouteCard.classList.toggle('expanded');
                    toggleBtn.setAttribute('aria-expanded', isExp ? 'true' : 'false');
                }
            }
        });

        // B3: Navigation Bottom Sheet Drag Handle and Swipe Gesture
        function renderExpandedNavTimeline() {
            const pillLegs = document.getElementById('pillItineraryLegs');
            const mainLegs = document.getElementById('itineraryLegs');
            if (!pillLegs || !mainLegs) return;
            pillLegs.innerHTML = mainLegs.innerHTML;

            const rows = pillLegs.querySelectorAll('.timeline-row');
            rows.forEach(r => r.classList.remove('timeline-row--active', 'timeline-row--done'));

            const stepIdx = window.currentStepIndex || 0;
            const steps = window.activeRouteSteps || [];
            const currentStep = steps[stepIdx];

            let targetRow = null;
            if (isTrackingArrival && journey && selectedMode !== 'walking') {
                // From the journey state: the current row highlighted, the rows before it done
                const walks = pillLegs.querySelectorAll('.timeline-leg-row--walk');
                const jeeps = pillLegs.querySelectorAll('.timeline-leg-row--jeepney');
                const stopRows = pillLegs.querySelectorAll('.timeline-stop-row');
                const waitRow = pillLegs.querySelector('.timeline-leg-row--wait');
                if (journeyPhase === 'walking') targetRow = walks[0] || null;
                else if (journeyPhase === 'waiting') targetRow = waitRow || stopRows[1] || jeeps[0] || null;
                else if (journeyPhase === 'riding') targetRow = jeeps[0] || null;
                else targetRow = walks[1] || stopRows[stopRows.length - 1] || null;
                if (targetRow) {
                    let before = true;
                    rows.forEach(r => {
                        if (r === targetRow) before = false;
                        else if (before) r.classList.add('timeline-row--done');
                    });
                }
                const waitText = waitRow ? waitRow.querySelector('.timeline-wait-text') : null;
                if (waitText) {
                    const tl = transitLang() === 'tl';
                    if (journeyPhase === 'waiting') {
                        waitText.textContent = tl ? `Naghihintay · ${journeyWaitingMin()} min` : `Waiting · ${journeyWaitingMin()} min`;
                    } else if (journeyPhase !== 'walking' && journeyWaitedMin !== null) {
                        waitText.textContent = tl ? `Naghintay nang ${journeyWaitedMin} min` : `Waited ${journeyWaitedMin} min`;
                    }
                }
            } else if (currentStep) {
                if (currentStep.mode === 'driving' || currentStep.mode === 'jeepney') {
                    targetRow = pillLegs.querySelector('.timeline-leg-row--jeepney');
                } else if (currentStep.maneuver?.type === 'arrive') {
                    const stops = pillLegs.querySelectorAll('.timeline-stop-row');
                    targetRow = stops[stops.length - 1];
                } else {
                    targetRow = pillLegs.querySelector('.timeline-leg-row--walk');
                }
            }
            if (!targetRow && rows.length > 0) {
                targetRow = rows[0];
            }
            if (targetRow) {
                targetRow.classList.add('timeline-row--active');
                // On a walk: the turns still to come on it, under its row (as in Google Maps' step list)
                const walking = isTrackingArrival && (selectedMode === 'walking' || journeyPhase === 'walking' || journeyPhase === 'final_walk');
                const upcoming = walking ? navUpcomingSteps() : [];
                if (upcoming.length) {
                    const ul = document.createElement('ul');
                    ul.className = 'nav-steps-list';
                    upcoming.forEach((u) => {
                        const li = document.createElement('li');
                        li.className = 'nav-steps-item';
                        const g = document.createElement('span');
                        g.className = 'nav-maneuver';
                        g.innerHTML = navGlyphSvg(u.glyph, 20);
                        const tx = document.createElement('span');
                        tx.className = 'nav-steps-text';
                        tx.textContent = u.text;
                        const d = document.createElement('span');
                        d.className = 'nav-steps-dist';
                        d.textContent = u.dist;
                        li.append(g, tx, d);
                        ul.appendChild(li);
                    });
                    targetRow.insertAdjacentElement('afterend', ul);
                }
            }
        }
        window._calzadaRenderExpandedNavTimeline = renderExpandedNavTimeline;

        // The steps still to come on the walk you are on: { glyph, text, dist } (dist = from where you are)
        function navUpcomingSteps() {
            const steps = window.activeRouteSteps || [];
            if (!steps.length) return [];
            const walkOnly = selectedMode === 'walking';
            const legName = walkOnly ? 'walk' : (journeyPhase === 'final_walk' ? 'final_walk' : 'walk');
            const legs = navStepLegs(steps);
            const legIdx = [];
            legs.forEach((l, i) => { if (l === legName) legIdx.push(i); });
            if (!legIdx.length) return [];
            const idx = window.currentStepIndex || 0;
            const cur = legIdx.includes(idx) ? idx : legIdx[0];
            let ahead = journey ? journeyStepRemainingM() : null;
            if (ahead === null || ahead === undefined) ahead = Number(steps[cur].distance) || 0;
            const destName = destPlaceName || t('planner.nav_destination');
            const boardName = (lastItineraryStops && lastItineraryStops.boardAt) || '';
            const out = [];
            for (const i of legIdx) {
                if (i <= cur) continue;
                const s = steps[i];
                const isEnd = s.maneuver && s.maneuver.type === 'arrive';
                let glyph, text;
                if (isEnd) {
                    const toJeep = legName === 'walk' && !walkOnly;
                    glyph = toJeep ? 'board' : 'arrive';
                    text = toJeep
                        ? (boardName ? t('planner.step.board_jeepney_stop', { stop: boardName }) : t('planner.step.board_jeepney'))
                        : t('planner.step.arrive_at', { name: destName });
                } else {
                    glyph = glyphForStep(s, i === steps.length - 1);
                    text = formatStepInstruction(s, s.mode, { isLastStep: i === steps.length - 1, steps, index: i, prevName: (steps[i - 1] && steps[i - 1].name || '').trim() });
                }
                out.push({ glyph, text, dist: formatDist(ahead) });
                ahead += Number(s.distance) || 0;
                if (isEnd) break;
            }
            return out;
        }

        function toggleNavExpanded(force) {
            if (!bottomStatusPill) return;
            const isExp = force !== undefined ? Boolean(force) : !bottomStatusPill.classList.contains('expanded');
            bottomStatusPill.classList.toggle('expanded', isExp);
            const expandedContent = document.getElementById('navExpandedContent');
            if (expandedContent) {
                expandedContent.style.display = isExp ? 'flex' : 'none';
                if (isExp) {
                    renderExpandedNavTimeline();
                }
            }
            setTimeout(() => {
                const h = bottomStatusPill.offsetHeight || 108;
                document.documentElement.style.setProperty('--bottom-nav-height', `${h}px`);
            }, 100);
        }
        window._calzadaExpandNavSheet = toggleNavExpanded;

        const dragHandle = document.getElementById('navSheetDragHandle');
        if (dragHandle) {
            dragHandle.addEventListener('click', (e) => {
                e.preventDefault();
                toggleNavExpanded();
            });
        }

        let navTouchStartY = 0;
        if (bottomStatusPill) {
            bottomStatusPill.addEventListener('touchstart', (e) => {
                if (e.touches && e.touches[0]) navTouchStartY = e.touches[0].clientY;
            }, { passive: true });

            bottomStatusPill.addEventListener('touchend', (e) => {
                if (e.changedTouches && e.changedTouches[0]) {
                    const diff = navTouchStartY - e.changedTouches[0].clientY;
                    if (diff > 40 && !bottomStatusPill.classList.contains('expanded')) {
                        toggleNavExpanded(true);
                    } else if (diff < -40 && bottomStatusPill.classList.contains('expanded')) {
                        toggleNavExpanded(false);
                    }
                }
            }, { passive: true });
        }

        // User map gestures disable auto-follow only during active navigation (F1)
        ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'].forEach(evtName => {
            map.on(evtName, (e) => {
                if (isTrackingArrival && e && e.originalEvent) {
                    setMapAutoFollow(false);
                }
            });
        });

        if (reCenterBtn) {
            reCenterBtn.addEventListener('click', () => {
                setMapAutoFollow(true);
                const targetPt = displayLocation ? displayLocation.point : (currentLocation ? [currentLocation.lng, currentLocation.lat] : (selectedCoords?.origin ? toLngLat(selectedCoords.origin) : null));
                if (!targetPt) return;
                const padding = computeCameraPadding();
                const bearing = navMapBearing();
                const dur = prefersReducedMotion() ? 0 : 600;
                map.easeTo({
                    center: targetPt,
                    bearing: bearing,
                    zoom: NAV_ZOOM,
                    pitch: navPitch(),
                    padding: padding,
                    duration: dur,
                    easing: t => t,
                    essential: true
                });
            });
        }

        window.addEventListener('resize', () => {
            if (isTrackingArrival && mapAutoFollow && displayLocation) {
                const padding = computeCameraPadding();
                const bearing = navMapBearing();
                map.easeTo({
                    center: displayLocation.point,
                    bearing: bearing,
                    zoom: NAV_ZOOM,
                    pitch: navPitch(),
                    padding: padding,
                    duration: 0,
                    easing: t => t,
                    essential: true
                });
            }
        });
        window.addEventListener('orientationchange', () => {
            setTimeout(() => {
                if (isTrackingArrival && mapAutoFollow && displayLocation) {
                    const padding = computeCameraPadding();
                    const bearing = navMapBearing();
                    map.easeTo({
                        center: displayLocation.point,
                        bearing: bearing,
                        zoom: NAV_ZOOM,
                        pitch: navPitch(),
                        padding: padding,
                        duration: 0,
                        easing: t => t,
                        essential: true
                    });
                }
            }, 100);
        });

        // (Tracker variables declared at top of scope)

        function startLiveTracking() {
            if (!navigator.geolocation) return;

            activeLegIndex = 0;
            resetJourney();
            const fwCoords = transitRouteGeojson?.finalWalk?.coordinates || window.finalWalkRouteGeojson?.coordinates || [];
            trackedCoordinates = (walkRouteGeojson?.coordinates || []).concat(transitRouteGeojson?.coordinates || []).concat(fwCoords);
            completedCoords = [];
            lastMovementTimestamp = Date.now();
            lastValidPosition = null;
            lastMatchedSegmentIndex = 0;
            currentDisplayPosition = null;
            displayLocation = null;
            prevNavFix = null;
            lastCamera = null;
            lastFixTimestamp = 0;
            currentNavHeading = null;
            setMapAutoFollow(true);

            const walkStepsClean = (walkRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'foot' }));
            const transitStepsClean = (transitRouteGeojson?.steps || []).map(s => ({ ...s, mode: 'driving' }));
            const finalWalkClean = ((transitRouteGeojson?.finalWalk?.steps || window.finalWalkRouteGeojson?.steps) || []).map(s => ({ ...s, mode: 'foot' }));
            const combinedSteps = [...walkStepsClean, ...transitStepsClean, ...finalWalkClean];
            if (combinedSteps.length > 0) {
                window.activeRouteSteps = deduplicateSteps(combinedSteps);
            }
            window.currentStepIndex = 0;
            updateGuideStepsUI();

            const fwInfo = getFinalWalkInfo();
            cachedRemainingSeconds = (currentWalkDur + currentTransitDur + (fwInfo.finalWalkMin || 0) + (pendingTransfer ? pendingTransfer.extraMin : 0)) * 60;
            syncNavDisplays();

            // FIX ∗4: Always clear before starting, prevents duplicate intervals on session recovery
            if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }

            resetLiveEta();
            countdownInterval = setInterval(() => {
                try { journeyTick(); } catch (err) { console.error('[countdownInterval] journey tick failed:', err); }
                liveEtaTick();
                syncNavDisplays(Date.now() - lastMovementTimestamp);
            }, 1000);
            const elActiveModeToggle = document.getElementById('activeModeToggle');
            if (elActiveModeToggle) elActiveModeToggle.style.display = '';

            // FIX ∗10: geolocation error handler with retry
            if (geoRetryTimer) { clearTimeout(geoRetryTimer); geoRetryTimer = null; }
            if (geoHealthTimer) { clearInterval(geoHealthTimer); geoHealthTimer = null; }
            if (weakGpsToastHandle) {
                weakGpsToastHandle.dismiss();
                weakGpsToastHandle = null;
            }
            lastFixAt = Date.now();
            lastWatchRestartAt = Date.now();
            consecutiveFailures = 0;
            hasShownWeakGpsToast = false;
            hasShownGpsDeniedToast = false;

            const checkGpsHealth = () => {
                if (!watchId) return;
                const now = Date.now();
                const elapsedSinceFix = now - (lastFixAt || now);

                // A3: Show weak signal toast only when:
                // - no successful fix for 20 seconds or more, and
                // - it is not already showing
                if (elapsedSinceFix >= 20000 && !hasShownWeakGpsToast) {
                    hasShownWeakGpsToast = true;
                    weakGpsToastHandle = (window.showToast || showToast)(t('planner.toast_gps_weak'), 'info');
                }

                // A4: Restart the watch only when no fix for 30s, and at most once every 30s
                if (elapsedSinceFix >= 30000 && (now - lastWatchRestartAt >= 30000)) {
                    lastWatchRestartAt = now;
                    if (watchId) { navigator.geolocation.clearWatch(watchId); watchId = null; }
                    watchId = navigator.geolocation.watchPosition(handleLocationUpdate, geoErrorHandler, GEO_NAV_OPTIONS);
                }
            };

            const geoErrorHandler = (err) => {
                console.warn('Geolocation error:', err?.message, 'code:', err?.code);

                if (err && err.code === 1) { // PERMISSION_DENIED
                    if (!hasShownGpsDeniedToast) {
                        hasShownGpsDeniedToast = true;
                        (window.showToast || showToast)(t('planner.toast_gps_denied'), 'location');
                    }
                    // Do NOT restart the watch. Stop health checking interval so zero restarts occur over 60s.
                    if (geoHealthTimer) { clearInterval(geoHealthTimer); geoHealthTimer = null; }
                    if (geoRetryTimer) { clearTimeout(geoRetryTimer); geoRetryTimer = null; }
                    return;
                }

                if (err && err.code === 3) { // TIMEOUT
                    // Do NOT show a toast and do NOT restart the watch.
                    // watchPosition keeps running by itself after a timeout.
                    return;
                }

                if (err && err.code === 2) { // POSITION_UNAVAILABLE
                    // No toast on the first one. Count consecutive failures.
                    consecutiveFailures++;
                    checkGpsHealth();
                    return;
                }

                checkGpsHealth();
            };

            geoHealthTimer = setInterval(checkGpsHealth, 1000);
            window._calzadaGeoErrorHandler = geoErrorHandler;
            window._calzadaCheckGpsHealth = checkGpsHealth;

            watchId = navigator.geolocation.watchPosition(handleLocationUpdate, geoErrorHandler, GEO_NAV_OPTIONS);

            if (userMarker) { userMarker.remove(); userMarker = null; }
            if (originMarker) originMarker.remove(); // Hide origin circle so it doesn't sit under the pointer

            // ── NAV CURSOR SVG — disc + hairline + blue arrow, tip points UP at 0° ─────────
            const POINTER_SVG = `
<svg xmlns="http://www.w3.org/2000/svg" width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
  <circle cx="28" cy="28" r="22" fill="#FFFFFF"/>
  <circle cx="28" cy="28" r="22" fill="none" stroke="#E2E8F0" stroke-width="1"/>
  <path d="M28 13.5 L38.5 39.5 L28 34 L17.5 39.5 Z"
        fill="#378ADD" stroke="#378ADD" stroke-width="2.5" stroke-linejoin="round"/>
</svg>`;

            const uEl = document.createElement('div');
            uEl.className = 'calzada-nav-marker-root';
            uEl.innerHTML = `<div class="nav-marker-shadow-layer"><div class="nav-cursor-wrapper">${POINTER_SVG}</div></div>`;
            const initLngLat = displayLocation ? displayLocation.point : (currentLocation ? [currentLocation.lng, currentLocation.lat] : (selectedCoords.origin ? [selectedCoords.origin[1], selectedCoords.origin[0]] : [121.165, 14.212]));
            currentDisplayPosition = [...initLngLat];
            userMarker = new maplibregl.Marker({
                element: uEl,
                anchor: 'center',
                rotationAlignment: 'viewport',
                pitchAlignment: 'map'   // lies flat on the tilted 3D map
            }).setLngLat(initLngLat).addTo(map);

            // compass rotated in handleLocationUpdate

            const pillLegs = document.getElementById('pillItineraryLegs');
            const mainLegs = document.getElementById('itineraryLegs');
            if (pillLegs && mainLegs) pillLegs.innerHTML = mainLegs.innerHTML;
            startTrafficNavTracking();
        };

        function stopLiveTracking() {
            stopTrafficNavTracking();
            stopCompassListening();
            if (watchId) { navigator.geolocation.clearWatch(watchId); watchId = null; }
            if (geoRetryTimer) { clearTimeout(geoRetryTimer); geoRetryTimer = null; }
            if (geoHealthTimer) { clearInterval(geoHealthTimer); geoHealthTimer = null; }
            if (weakGpsToastHandle) {
                weakGpsToastHandle.dismiss();
                weakGpsToastHandle = null;
            }
            hasShownWeakGpsToast = false;
            hasShownGpsDeniedToast = false;
            consecutiveFailures = 0;
            lastFixAt = 0;
            lastWatchRestartAt = 0;

            if (deviationTimer) { clearTimeout(deviationTimer); deviationTimer = null; }
            if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
            resetLiveEta();
            resetJourney();
            journeyRestore = null;
            liveEtaWalkKph = WALK_SPEED_KPH;
            liveTrafficKph = null;
            // FIX ∗3: remainingTransitDurationStrRawTimer is declared but guard it safely
            if (remainingTransitDurationStrRawTimer) { clearInterval(remainingTransitDurationStrRawTimer); remainingTransitDurationStrRawTimer = null; }

            // Cancel running marker rAF animation loop (C3)
            if (markerAnimRaf) {
                cancelAnimationFrame(markerAnimRaf);
                markerAnimRaf = null;
            }
            currentDisplayPosition = null;
            displayLocation = null;
            prevNavFix = null;
            lastCamera = null;
            lastFixTimestamp = 0;
            currentNavHeading = null;
            compassHeading = null;
            currentGpsSpeed = null;
            currentGpsHeading = null;
            lastMatchedSegmentIndex = 0;

            // Remove the user location marker when tracking stops
            if (userMarker) { userMarker.remove(); userMarker = null; }
            if (gpsCircle) { gpsCircle = null; }
        }

        async function handleLocationUpdate(pos) {
            lastFixAt = Date.now();
            consecutiveFailures = 0;
            if (weakGpsToastHandle) {
                weakGpsToastHandle.dismiss();
                weakGpsToastHandle = null;
            }
            hasShownWeakGpsToast = false;

            const { latitude, longitude, accuracy, speed } = pos.coords;
            // B3: Keep currentLocation as the RAW position for everything that already depends on it
            currentLocation = { lat: latitude, lng: longitude };

            // Journey state first (js/journey-state.js): walking, waiting, riding or the last walk
            // decides the line the pointer snaps to, the step, the itinerary and the off-route check
            const jr = transferRecomputing || journeyReplanning ? null : journeyOnFix(latitude, longitude, accuracy, speed, pos.coords.heading);
            const jLeg = jr ? JOURNEY_LEG[journeyPhase] : null;

            // A2: duration = time since the previous fix, clamped to 300..1200 ms. 0 if prefers-reduced-motion.
            const now = performance.now();
            const rawDt = lastFixTimestamp ? (now - lastFixTimestamp) : 800;
            lastFixTimestamp = now;
            const isReducedMotion = prefersReducedMotion();
            const updateDuration = isReducedMotion ? 0 : Math.min(1200, Math.max(300, Math.round(rawDt)));

            // B1: Active route polyline geometry for snapping (with the journey state: its leg's line;
            // the jeep line can start behind the boarding point)
            const currentPath = (jr && journeyLines
                ? (jLeg === 'walk' ? journeyLines.walk : jLeg === 'jeep' ? journeyLines.jeep : (journeyLines.finalWalk.length >= 2 ? journeyLines.finalWalk : journeyLines.jeep))
                : (activeLegIndex === 0 ? walkRouteGeojson?.coordinates : transitRouteGeojson?.coordinates)) || [];

            // B2: Threshold = max(25, min(accuracy, 50)) meters
            const effAccuracy = (typeof accuracy === 'number' && !isNaN(accuracy)) ? accuracy : 25;
            const threshold = Math.max(25, Math.min(effAccuracy, 50));

            // B4: When accuracy > 100 m, keep previous display position, but still update lastFixAt
            let targetPt = [longitude, latitude];
            let isSnapped = false;
            let matchedSegmentBearing = 0;

            if (effAccuracy > 100 && displayLocation) {
                targetPt = displayLocation.point;
                isSnapped = displayLocation.isSnapped;
                matchedSegmentBearing = displayLocation.segmentBearing;
            } else {
                if (currentPath && currentPath.length >= 2) {
                    const snapRes = snapToRoute([longitude, latitude], currentPath, lastMatchedSegmentIndex, threshold);
                    if (snapRes && snapRes.distanceM <= threshold) {
                        targetPt = snapRes.point;
                        isSnapped = true;
                        lastMatchedSegmentIndex = snapRes.segmentIndex;
                        matchedSegmentBearing = snapRes.segmentBearing;
                    }
                }
                displayLocation = {
                    lng: targetPt[0],
                    lat: targetPt[1],
                    point: targetPt,
                    isSnapped,
                    segmentBearing: matchedSegmentBearing
                };
            }

            // Moving or not: the GPS speed when the phone gives one, else the distance from the last fix
            let fixSpeed = (typeof speed === 'number' && !isNaN(speed) && speed >= 0) ? speed : null;
            if (fixSpeed === null && prevNavFix) {
                const dtS = (Date.now() - prevNavFix.t) / 1000;
                if (dtS > 0.3) fixSpeed = (getHaversineDist(latitude, longitude, prevNavFix.lat, prevNavFix.lng) * 1000) / dtS;
            }
            prevNavFix = { lat: latitude, lng: longitude, t: Date.now() };
            const isSlow = fixSpeed !== null && fixSpeed < 0.8;

            // Standing still, or a jeep stopped or crawling: GPS noise moves the point a few metres back
            // and forth. The pointer (and so the camera) stays where it is until you really move.
            if (currentDisplayPosition && displayLocation && effAccuracy <= 100) {
                const d = getHaversineDist(currentDisplayPosition[1], currentDisplayPosition[0], targetPt[1], targetPt[0]) * 1000;
                let hold = isSlow && d < Math.max(6, Math.min(effAccuracy, 20));
                // On the jeep line it never slides back a few metres (noise at a stop); a real U-turn is longer
                if (!hold && isSnapped && journeyPhase === 'riding' && d < 25 && currentNavHeading !== null && currentNavHeading !== undefined) {
                    if (Math.abs(getAngularDiff(bearingBetween(currentDisplayPosition, targetPt), currentNavHeading)) > 110) hold = true;
                }
                if (hold) {
                    targetPt = [currentDisplayPosition[0], currentDisplayPosition[1]];
                    displayLocation = { ...displayLocation, lng: targetPt[0], lat: targetPt[1], point: targetPt };
                }
            }

            // Determine if the user is moving (speed > 0.5 m/s or position moved > 1m)
            let isMoving = false;
            if (typeof speed === 'number' && !isNaN(speed)) {
                isMoving = speed > 0.5;
            } else if (lastValidPosition) {
                const moveDist = getHaversineDist(latitude, longitude, lastValidPosition.lat, lastValidPosition.lng) * 1000;
                isMoving = moveDist > 1.0;
            }

            // E2: Heading source while navigating:
            // - speed >= 2 m/s and GPS heading is a number (riding the jeep): GPS heading.
            // - otherwise: compass heading.
            // - neither available or permission denied: keep current behavior (route segment bearing when snapped and moving, else keep last heading). No error toast.
            currentGpsSpeed = (typeof speed === 'number' && !isNaN(speed)) ? speed : null;
            currentGpsHeading = (typeof pos.coords.heading === 'number' && !isNaN(pos.coords.heading)) ? pos.coords.heading : null;

            // Heading (the map turns with it), steady like Google Maps:
            // - on the route and moving: the road's own direction a little ahead (no GPS heading noise)
            // - off the route and moving at 1.5 m/s or more: the GPS heading, smoothed
            // - on foot and standing still: the phone's compass (startCompassListening), smoothed
            // - stopped or crawling in a jeep, or no source: the last heading is kept
            const onJeepNow = journeyPhase === 'waiting' || journeyPhase === 'riding';
            if (isSnapped && !isSlow) {
                const ahead = pathBearingAhead(currentPath, lastMatchedSegmentIndex, targetPt, 30);
                currentNavHeading = smoothHeading(currentNavHeading, ahead !== null ? ahead : matchedSegmentBearing, 6, 0.35);
            } else if (!isSlow && currentGpsHeading !== null && currentGpsSpeed !== null && currentGpsSpeed >= 1.5) {
                currentNavHeading = smoothHeading(currentNavHeading, currentGpsHeading, 8, 0.3);
            } else if (!onJeepNow && compassHeading !== null && !isNaN(compassHeading)) {
                currentNavHeading = smoothHeading(currentNavHeading, compassHeading, 10, 0.2);
            }
            if (currentNavHeading === null || currentNavHeading === undefined || isNaN(currentNavHeading)) {
                const ahead = pathBearingAhead(currentPath, lastMatchedSegmentIndex, targetPt, 30);
                currentNavHeading = ahead !== null ? ahead : (currentGpsHeading !== null ? currentGpsHeading : 0);
            }

            // 3D journey view, phones and desktop: heading-up. Map bearing = heading, arrow points straight up.
            const finalMapBearing = navMapBearing();

            const pointerEl = userMarker?.getElement()?.querySelector('.nav-cursor-wrapper');
            if (pointerEl) pointerEl.style.transform = 'rotate(0deg)';

            // Keep #compassSvg in sync with the final map bearing
            const compass = document.getElementById('compassSvg');
            if (compass) {
                compass.style.transform = `rotate(${-finalMapBearing}deg)`;
            }

            // Smooth marker movement with requestAnimationFrame over updateDuration
            if (markerAnimRaf) {
                cancelAnimationFrame(markerAnimRaf);
                markerAnimRaf = null;
            }

            if (!currentDisplayPosition) {
                currentDisplayPosition = [targetPt[0], targetPt[1]];
                if (userMarker) userMarker.setLngLat(currentDisplayPosition);
            } else {
                const prevLng = currentDisplayPosition[0];
                const prevLat = currentDisplayPosition[1];
                const jumpDist = getHaversineDist(prevLat, prevLng, targetPt[1], targetPt[0]) * 1000;

                if (jumpDist > 150 || isReducedMotion || updateDuration <= 0) {
                    currentDisplayPosition = [targetPt[0], targetPt[1]];
                    if (userMarker) userMarker.setLngLat(currentDisplayPosition);
                } else if (jumpDist > 0.001) {
                    const startLng = prevLng;
                    const startLat = prevLat;
                    const destLng = targetPt[0];
                    const destLat = targetPt[1];
                    const startTime = performance.now();
                    const dur = updateDuration;

                    function stepMarker(currentTime) {
                        const elapsed = currentTime - startTime;
                        const progress = Math.min(1, Math.max(0, elapsed / dur));
                        const curLng = startLng + (destLng - startLng) * progress;
                        const curLat = startLat + (destLat - startLat) * progress;
                        currentDisplayPosition = [curLng, curLat];
                        if (userMarker) userMarker.setLngLat(currentDisplayPosition);

                        if (progress < 1) {
                            markerAnimRaf = requestAnimationFrame(stepMarker);
                        } else {
                            markerAnimRaf = null;
                            currentDisplayPosition = [destLng, destLat];
                        }
                    }
                    markerAnimRaf = requestAnimationFrame(stepMarker);
                }
            }

            // E4: Camera: keep ONE camera update path via applyCamera
            if (mapAutoFollow) {
                applyCamera({
                    center: [displayLocation.lng, displayLocation.lat],
                    bearing: finalMapBearing,
                    duration: updateDuration
                });
            }

            if (lastValidPosition) {
                const moveDist = getHaversineDist(latitude, longitude, lastValidPosition.lat, lastValidPosition.lng) * 1000;
                if (moveDist > 10) {
                    lastMovementTimestamp = Date.now();
                    lastValidPosition = { lat: latitude, lng: longitude };
                }
            } else {
                lastValidPosition = { lat: latitude, lng: longitude };
                lastMovementTimestamp = Date.now();
            }

            const destDist = (selectedCoords && selectedCoords.destination) ? getHaversineDist(latitude, longitude, selectedCoords.destination[0], selectedCoords.destination[1]) * 1000 : Infinity;
            if (destDist < 30) {
                triggerArrival();
                return;
            }

            // Terminal choice trip: at another terminal (or riding away from one), switch to it without asking
            if (terminalTrip) checkTerminalAutoSwitch(latitude, longitude, speed);

            // Trip with a transfer: prompt near the stop; at the next jeep's stop the route is re-computed
            if (pendingTransfer) {
                updateTransferPrompt(latitude, longitude);
                if (transferRecomputing) return;
            }

            let minD = Infinity, closestIdx = 0;

            for (let i = 0; i < currentPath.length; i++) {
                const d = getHaversineDist(latitude, longitude, currentPath[i][0], currentPath[i][1]) * 1000;
                if (d < minD) { minD = d; closestIdx = i; }
            }

            if (jr) {
                // The step for how far along the leg you are, so a missed point never leaves a step stuck;
                // redrawn every fix for the metres left on it (and the minutes waited)
                syncStepToJourney(false);
                updateGuideStepsUI();
            } else {
                if (window.activeRouteSteps && window.currentStepIndex < window.activeRouteSteps.length - 1) {
                    const nextManeuver = window.activeRouteSteps[window.currentStepIndex + 1].maneuver;
                    if (nextManeuver && nextManeuver.location) {
                        const stepDist = getHaversineDist(latitude, longitude, nextManeuver.location[1], nextManeuver.location[0]) * 1000;
                        if (stepDist < 30) {
                            window.currentStepIndex++;
                            updateGuideStepsUI();
                        }
                    }
                }

                if (activeLegIndex === 0 && minD < 50 && closestIdx >= currentPath.length - 3) {
                    activeLegIndex = 1;
                }
                if (activeLegIndex === 0 && walkRouteGeojson && walkRouteGeojson.coordinates.length > 0) {
                    const walkEnd = walkRouteGeojson.coordinates[walkRouteGeojson.coordinates.length - 1];
                    const distToBoard = getHaversineDist(latitude, longitude, walkEnd[0], walkEnd[1]) * 1000;
                    if (distToBoard < 40) activeLegIndex = 1;
                }
            }

            // Keep the step and leg current in session (after this fix moved them), for a reload
            saveJourneyState();

            let remainingDist = 0;
            for (let i = closestIdx; i < currentPath.length - 1; i++) {
                remainingDist += getHaversineDist(currentPath[i][0], currentPath[i][1], currentPath[i + 1][0], currentPath[i + 1][1]);
            }

            let remainingTimeSecs = 0;
            if (jr) {
                // Lines from the journey state: done part grey, the rest in its colour
                updateJourneyLines(jr);
                updatePillFareUI();
                const left = jr.remainingM || 0;
                remainingTimeSecs = journeyPhase === 'walking'
                    ? (left / 1000 / WALK_SPEED_KPH) * 3600 + currentTransitDur * 60
                    : (journeyPhase === 'final_walk' ? (left / 1000 / WALK_SPEED_KPH) * 3600 : (left / 1000 / JEEPNEY_SPEED_KPH) * 3600);
            } else if (activeLegIndex === 1) {
                // Transit leg: remaining distance on transit at 30 km/h
                const remFare = computeLTFRBFare(remainingDist, selectedMode);
                updatePillFareUI(remFare);

                const transitCoords = transitRouteGeojson?.coordinates || [];
                const passCoords = transitCoords.slice(0, closestIdx + 1).map(c => [c[1], c[0]]);
                const remainCoords = transitCoords.slice(closestIdx).map(c => [c[1], c[0]]);

                // Sakay-style: completed = gray, remaining = mode color
                const walkCoords = walkRouteGeojson?.coordinates || [];
                const fullCompleted = walkCoords.map(c => [c[1], c[0]]).concat(passCoords);
                updateRouteSource('completed-route', fullCompleted.length > 1 ? fullCompleted : passCoords);
                updateRouteSource('transit-route', remainCoords);
                updateRouteSource('walk-route', []);

                remainingTimeSecs = (remainingDist / JEEPNEY_SPEED_KPH) * 3600; // jeepney ~20 km/h
            } else {
                // Walk leg: walk remaining + full transit time ahead
                const remFare = computeLTFRBFare(currentTransitDist, selectedMode);
                updatePillFareUI();

                const walkRemainingSecs = (remainingDist / WALK_SPEED_KPH) * 3600;
                const transitAheadSecs = currentTransitDur * 60;        // full transit duration
                remainingTimeSecs = walkRemainingSecs + transitAheadSecs;

                // Dim the walk polyline as user progresses
                const walkCoords = walkRouteGeojson?.coordinates || [];
                const doneCoords = walkCoords.slice(0, closestIdx + 1).map(c => [c[1], c[0]]);
                const aheadCoords = walkCoords.slice(closestIdx).map(c => [c[1], c[0]]);
                if (doneCoords.length > 1) {
                    updateRouteSource('completed-route', doneCoords);
                }
                if (aheadCoords.length > 1) {
                    updateRouteSource('walk-route', aheadCoords);
                }
                // D1: Always ensure transit route line is drawn ahead
                if (transitRouteGeojson && transitRouteGeojson.coordinates && transitRouteGeojson.coordinates.length > 0) {
                    updateRouteSource('transit-route', transitRouteGeojson.coordinates.map(c => [c[1], c[0]]));
                }
            }

            const timeSinceLastMove = Date.now() - lastMovementTimestamp;
            if (!liveEtaTick({ lat: latitude, lng: longitude, speed: (typeof speed === 'number' && !isNaN(speed)) ? speed : null })) {
                // live-eta.js did not load: old estimate
                if (pendingTransfer) remainingTimeSecs += pendingTransfer.extraMin * 60;
                let effectiveTime = remainingTimeSecs;
                if (timeSinceLastMove > 480000) effectiveTime = remainingTimeSecs + (timeSinceLastMove / 1000);
                cachedRemainingSeconds = effectiveTime;
            }
            updateDynamicBottomPill(timeSinceLastMove);

            // Walking from the first jeep's stop to the next one is not a deviation
            const nearTransferStop = !!pendingTransfer && Math.min(
                getHaversineDist(latitude, longitude, pendingTransfer.hubPt[0], pendingTransfer.hubPt[1]),
                getHaversineDist(latitude, longitude, pendingTransfer.boardPt[0], pendingTransfer.boardPt[1])
            ) * 1000 <= 400;

            // With the journey state: only a walk is re-routed (never a ride: "Wrong jeep" re-plans), not
            // while moving at jeep speed, and not while standing on the jeep's road (flagging it there)
            const offM = jr ? (Number.isFinite(jr.off) ? jr.off : Infinity) : minD;
            const onFoot = !jr || journeyPhase === 'walking' || journeyPhase === 'final_walk';
            const jeepFast = !!jr && jr.speed !== null && jr.speed > 4;
            const onJeepRoad = !!jr && journeyPhase === 'walking' && Number.isFinite(jr.jeepOff) && jr.jeepOff <= 35;
            if (onFoot && !jeepFast && !onJeepRoad && offM > 50 && !nearTransferStop) {
                if (!deviationTimer) {
                    deviationTimer = setTimeout(async () => {
                        deviationTimer = null;
                        const phaseNow = journey ? journeyPhase : null;
                        if (phaseNow === 'waiting' || phaseNow === 'riding') return;
                        const toFinal = phaseNow === 'final_walk';
                        // During walk leg, reroute to the boarding point (walk leg end), not the destination;
                        // on the last walk, to the place (or the next jeep's stop)
                        const legTarget = toFinal
                            ? (pendingTransfer ? pendingTransfer.boardPt : selectedCoords.destination)
                            : (activeLegIndex === 0 && walkRouteGeojson && walkRouteGeojson.coordinates.length > 0
                                ? walkRouteGeojson.coordinates[walkRouteGeojson.coordinates.length - 1]
                                : selectedCoords.destination);
                        const here = currentLocation ? [currentLocation.lat, currentLocation.lng] : [latitude, longitude];
                        const res = await fetchOSRMRouteCoords(here, legTarget, (phaseNow || activeLegIndex === 0) ? 'foot' : 'car');
                        if (res) {
                            if (toFinal) {
                                const fwNew = { coordinates: res.coordinates, distance: res.distance, duration: res.duration, steps: res.steps || [] };
                                if (transitRouteGeojson) transitRouteGeojson.finalWalk = fwNew;
                                window.finalWalkRouteGeojson = fwNew;
                                journeyKeepState = 'final_walk';
                                rebuildJourneySteps('final_walk');
                                updateGuideStepsUI();
                            } else if (activeLegIndex === 0) {
                                walkRouteGeojson.coordinates = res.coordinates;
                                walkRouteGeojson.steps = res.steps;
                                if (journey) {
                                    journeyKeepState = 'walking';
                                    rebuildJourneySteps('walk');
                                    updateGuideStepsUI();
                                }
                                updateRouteSource('walk-route', res.coordinates.map(c => [c[1], c[0]]));
                            } else {
                                transitRouteGeojson.coordinates = res.coordinates;
                                transitRouteGeojson.steps = res.steps;
                                updateRouteSource('completed-route', []);
                                updateRouteSource('transit-route', res.coordinates.map(c => [c[1], c[0]]));
                            }
                            showToast(t('planner.toast_route_updated'), 'success');
                        }
                    }, 10000);
                }
            } else {
                if (deviationTimer) { clearTimeout(deviationTimer); deviationTimer = null; }
            }
        };

        // (updateDynamicBottomPill and syncNavDisplays declared earlier in scope)




        // =============================================
        // ARRIVAL TICKET + TRIP HISTORY
        // The ticket itself is js/trip-ticket.js (window.CalzadaTicket); saving to the
        // account is js/user-stats.js (window.CalzadaTrips).
        // =============================================
        // Snapshot of the finished trip in the users/{uid}/trips shape (times as epoch ms).
        // Times are real when START JOURNEY recorded journeyStartedAt; leg durations only
        // exist as the planner's estimates.
        const buildTrip = () => {
            const arrivedAt = Date.now();
            const startedAt = Number.isFinite(journeyStartedAt) && journeyStartedAt <= arrivedAt ? journeyStartedAt : null;
            const walkOnly = selectedMode === 'walking';
            const stops = (!walkOnly && lastItineraryStops) || {};
            // Legs done before a re-compute at a transfer stop come first
            const legs = (!walkOnly && priorTrip && Array.isArray(priorTrip.legs)) ? priorTrip.legs.map(l => ({ ...l })) : [];
            // A walk under 10 m means the origin is on the route itself: no leg to show.
            if (currentWalkDist * 1000 >= 10) {
                legs.push({ type: 'walk', durationMin: Math.round(currentWalkDur), distanceKm: roundTo(currentWalkDist, 2), fare: 0, boardStop: null, alightStop: null });
            }
            if (!walkOnly) {
                // The ride and the wait at the stop apart (the wait as measured when known)
                const waitMin = Number.isFinite(journeyWaitedMin) ? journeyWaitedMin : (currentWaitMin || 0);
                legs.push({
                    type: 'jeepney',
                    durationMin: Math.max(1, Math.round(currentTransitDur - (currentWaitMin || 0))),
                    waitMin,
                    distanceKm: roundTo(currentTransitDist, 2),
                    fare: roundTo(currentFare, 2), // keeps centavos (e.g. 16.25), as the ticket shows
                    boardStop: clip(stops.boardAt || 'National Highway', 120),
                    alightStop: clip(stops.alightAt, 120)
                });
                if (stops.finalWalkM >= 10) {
                    legs.push({ type: 'walk', durationMin: Math.round(stops.finalWalkMin), distanceKm: roundTo(stops.finalWalkM / 1000, 2), fare: 0, boardStop: null, alightStop: null });
                }
            }
            const dest = selectedCoords.destination;
            const places = [...(pickerKnownPlaces || []), ...CALAMBA_PLACES_FALLBACK];
            const name = (destPlaceName || '').trim().toLowerCase();
            let place = name ? places.find(p => (p.name || '').trim().toLowerCase() === name) : null;
            if (!place && dest) {
                place = places.find(p => p.lat && p.lng && getHaversineDist(dest[0], dest[1], p.lat, p.lng) * 1000 <= 80);
            }
            return {
                destName: clip(destPlaceName || 'Destination', 120),
                destId: (place && place.id) ? String(place.id) : null,
                originLabel: originLabelForTrip(),
                startedAt,
                arrivedAt,
                durationMin: startedAt != null ? Math.max(1, Math.round((arrivedAt - startedAt) / 60000)) : null,
                estimatedMin: Math.round(currentWalkDur + currentTransitDur + (stops.finalWalkMin || 0) + ((!walkOnly && priorTrip && priorTrip.estimatedMin) || 0)),
                distanceKm: roundTo(legs.reduce((sum, l) => sum + l.distanceKm, 0), 1),
                fare: legs.reduce((sum, l) => sum + l.fare, 0),
                mode: walkOnly ? 'walk' : 'jeepney',
                legs: legs.slice(0, 10)
            };
        };

        const triggerArrival = () => {
            stopLiveTracking();
            if (window.CalzadaTransitUI) window.CalzadaTransitUI.hideTransfer();
            sessionStorage.removeItem('calzada_journey');
            if (userMarker) { userMarker.remove(); userMarker = null; }
            if (gpsCircle) { gpsCircle = null; }
            if (originMarker) originMarker.addTo(map);
            map.easeTo({ bearing: 0, pitch: 0, duration: prefersReducedMotion() ? 0 : 500 });

            const trip = buildTrip();
            // States saved before journeyId existed have none: one id for this arrival is enough.
            if (!journeyId) journeyId = newJourneyId();
            // The saved journey was removed above; keep it removed while the ticket is open
            arrivedJourneyId = journeyId;

            // Signed-in accounts keep the trip (once per journey, not awaited so the ticket is
            // never delayed); guests and anonymous users keep nothing.
            const trips = window.CalzadaTrips;
            if (trips && trips.canSave()) {
                const dest = selectedCoords.destination || [];
                trips.saveTrip(trip, journeyId, { lat: dest[0], lng: dest[1], category: destinationCategory() });
            }
            updateRouteHistoryToArrived();

            if (!window.CalzadaTicket) { cancelActiveJourney(); return; }
            window.CalzadaTicket.open(trip, { onClose: () => cancelActiveJourney() });
        };

        // =============================================
        // GET MY LOCATION (Initial)
        // Location permission is NOT requested on load.
        // It is only requested when the user explicitly picks
        // "My Location" as their origin inside the modal.
        // =============================================

        // =============================================
        // MAP PIN PICKER (Modals)
        // =============================================
        const mapCenterPin = document.getElementById('mapCenterPin');
        const mapPickerUI = document.getElementById('mapPickerUI');
        let isMapPicking = false;

        // ── PIN DROP LOCATION RESOLUTION (Nearest Mapped Place + Reverse Geocode) ──
        let pickerKnownPlaces = [];
        const BANNED_PICKER_PLACES = ['moonbucks', 'bahay ni rizal', 'nuvali', 'city college'];

        const isBannedPickerPlace = (name) => {
            if (!name) return false;
            const lower = name.toLowerCase();
            return BANNED_PICKER_PLACES.some(b => lower.includes(b));
        };

        const loadPickerPlaces = async () => {
            if (pickerKnownPlaces.length > 0) return;
            try {
                const res = await fetch('/api/places');
                if (res.ok) {
                    const data = await res.json();
                    if (Array.isArray(data) && data.length > 0) {
                        pickerKnownPlaces = data.filter(p => p.lat && p.lng && !isBannedPickerPlace(p.name));
                        if (typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES)) {
                            const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                            const knownIds = new Set(pickerKnownPlaces.map(p => String(p.id)));
                            const knownNames = new Set(pickerKnownPlaces.map(p => norm(p.name)));
                            for (const fp of window.FALLBACK_PLACES) {
                                if (fp.lat && fp.lng && !isBannedPickerPlace(fp.name)) {
                                    const fpNorm = norm(fp.name);
                                    if (!knownIds.has(String(fp.id)) && !knownNames.has(fpNorm)) {
                                        pickerKnownPlaces.push(fp);
                                    }
                                }
                            }
                        }
                        // If active category chips are open, refresh markers with the loaded places
                        const activeChip = document.querySelector('.map-segment-btn.active');
                        const activeCat = activeChip ? activeChip.getAttribute('data-category') : null;
                        if (activeCat && activeCat !== 'none') {
                            renderCategoryPlaces(activeCat);
                        }
                        return;
                    }
                }
            } catch (_) { }

            const fallback = (typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES) && window.FALLBACK_PLACES.length > 0)
                ? window.FALLBACK_PLACES
                : ((typeof CALAMBA_PLACES_FALLBACK !== 'undefined') ? CALAMBA_PLACES_FALLBACK : []);
            pickerKnownPlaces = fallback.filter(p => p.lat && p.lng && !isBannedPickerPlace(p.name));
        };
        loadPickerPlaces();

        const findNearestKnownPlace = (lat, lng, maxRadiusM = 450) => {
            if (!pickerKnownPlaces || !pickerKnownPlaces.length) return null;
            let closest = null;
            let minDistance = Infinity;

            for (const p of pickerKnownPlaces) {
                const pLat = parseFloat(p.lat);
                const pLng = parseFloat(p.lng);
                if (isNaN(pLat) || isNaN(pLng)) continue;

                const distM = getHaversineDist(lat, lng, pLat, pLng) * 1000;
                if (distM < minDistance) {
                    minDistance = distM;
                    closest = p;
                }
            }

            if (closest && minDistance <= maxRadiusM) {
                return {
                    place: closest,
                    distance: minDistance
                };
            }
            return null;
        };

        const formatReverseAddress = (addr) => {
            if (!addr) return null;
            const street = addr.road || addr.pedestrian || addr.highway || addr.path;
            const area = addr.quarter || addr.suburb || addr.village || addr.neighbourhood || addr.city_district || addr.barangay;
            const town = addr.city || addr.town || addr.municipality || 'Calamba';

            if (street && area && street !== area) {
                return `${street}, ${area}`;
            }
            if (street && town) {
                return `${street}, ${town}`;
            }
            if (area && town) {
                return `${area}, ${town}`;
            }
            return street || area || town || null;
        };

        let currentPickerLabel = 'Move map to select location...';
        let reverseGeocodeTimer = null;
        let reverseGeocodeAbort = null;
        let pickerField = 'destination';
        // The pin counts as "on" a Calzada place only this close; otherwise the street is used
        const PIN_ON_PLACE_M = 35;
        const reverseCache = new Map();
        const placeLabel = (p) => {
            const area = p.barangay ? p.barangay : (p.municipality || 'Calamba');
            return `${p.name}, ${area}`;
        };
        let pickerSettleTimer = null;

        // The spot under the pin tip (screen centre). Not map.getCenter(): the map can carry
        // camera padding from fitBounds/easeTo, which moves its "centre" away from the pin.
        const getPinLngLat = () => {
            const rect = map.getContainer().getBoundingClientRect();
            const x = window.innerWidth / 2 - rect.left;
            const y = window.innerHeight / 2 - rect.top;
            return map.unproject([x, y]);
        };

        const setPickerResolving = (on) => {
            mapPickerUI.classList.toggle('is-resolving', !!on);
            if (mapCenterPin) mapCenterPin.classList.toggle('is-resolving', !!on);
        };

        const updatePickerDisplay = (primaryText, coordsText) => {
            currentPickerLabel = primaryText;
            const primaryEl = document.getElementById('mapPickerPrimaryLabel');
            const coordsEl = document.getElementById('mapPickerCoordsLabel');
            const bubbleEl = document.getElementById('mapPinBubbleText');
            if (primaryEl) primaryEl.textContent = primaryText;
            if (bubbleEl) bubbleEl.textContent = String(primaryText).split(',')[0];
            if (coordsEl && coordsText) coordsEl.textContent = coordsText;
            setPickerResolving(false);
        };

        const mapMovedHandler = () => {
            if (!isMapPicking) return;
            const center = getPinLngLat();
            const coordsStr = `${center.lat.toFixed(4)}, ${center.lng.toFixed(4)}`;

            // 1. Coordinates follow the pin with no delay
            const coordsEl = document.getElementById('mapPickerCoordsLabel');
            if (coordsEl) coordsEl.textContent = coordsStr;

            // 2. Pin right on a Calzada place (within ~35 m): use its name (instant)
            const nearest = findNearestKnownPlace(center.lat, center.lng, PIN_ON_PLACE_M);
            if (nearest) {
                if (reverseGeocodeTimer) clearTimeout(reverseGeocodeTimer);
                if (reverseGeocodeAbort) reverseGeocodeAbort.abort();
                updatePickerDisplay(placeLabel(nearest.place), coordsStr);
                return;
            }
            const cacheKey = `${center.lat.toFixed(4)},${center.lng.toFixed(4)}`;
            if (reverseCache.has(cacheKey)) {
                if (reverseGeocodeTimer) clearTimeout(reverseGeocodeTimer);
                if (reverseGeocodeAbort) reverseGeocodeAbort.abort();
                updatePickerDisplay(reverseCache.get(cacheKey), coordsStr);
                return;
            }

            // 3. No mapped place within 450 m: look the address up (debounced), showing that it is loading
            setPickerResolving(true);
            if (reverseGeocodeTimer) clearTimeout(reverseGeocodeTimer);

            reverseGeocodeTimer = setTimeout(async () => {
                if (!isMapPicking) return;
                const currentCenter = getPinLngLat();
                const checkNear = findNearestKnownPlace(currentCenter.lat, currentCenter.lng, PIN_ON_PLACE_M);
                if (checkNear) {
                    updatePickerDisplay(placeLabel(checkNear.place), `${currentCenter.lat.toFixed(4)}, ${currentCenter.lng.toFixed(4)}`);
                    return;
                }
                const key = `${currentCenter.lat.toFixed(4)},${currentCenter.lng.toFixed(4)}`;

                try {
                    if (reverseGeocodeAbort) reverseGeocodeAbort.abort();
                    reverseGeocodeAbort = new AbortController();

                    const url = `https://nominatim.openstreetmap.org/reverse?lat=${currentCenter.lat}&lon=${currentCenter.lng}&format=json&addressdetails=1&zoom=18`;
                    const res = await fetch(url, {
                        signal: reverseGeocodeAbort.signal,
                        headers: { 'Accept-Language': 'en', 'User-Agent': 'Calambiyahe-App/1.0' }
                    });
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    const data = await res.json();
                    const readableAddr = formatReverseAddress(data.address);
                    // A named building/shop/landmark right at the pin comes first ("Name, Street")
                    const a = data.address || {};
                    const poi = data.name && data.name !== (a.road || '') && /^(amenity|shop|building|tourism|office|leisure|healthcare|place_of_worship|craft)$/.test(data.class || data.category || '')
                        ? data.name : '';
                    const street = a.road || a.pedestrian || a.footway || '';
                    const finalLabel = poi
                        ? (street ? `${poi}, ${street}` : `${poi}, ${(a.quarter || a.suburb || a.village || 'Calamba')}`)
                        : (readableAddr || data.name || t('planner.pinned_location'));
                    reverseCache.set(key, finalLabel);

                    if (isMapPicking) {
                        updatePickerDisplay(finalLabel, `${currentCenter.lat.toFixed(4)}, ${currentCenter.lng.toFixed(4)}`);
                    }
                } catch (err) {
                    if (err.name !== 'AbortError' && isMapPicking) {
                        updatePickerDisplay(t('planner.pinned_location'), `${currentCenter.lat.toFixed(4)}, ${currentCenter.lng.toFixed(4)}`);
                    }
                }
            }, 350);
        };

        // The pin lifts while the map is moving and drops (with a ripple) when it stops
        const pickerMoveStart = () => {
            if (!isMapPicking || !mapCenterPin) return;
            if (pickerSettleTimer) { clearTimeout(pickerSettleTimer); pickerSettleTimer = null; }
            mapCenterPin.classList.remove('is-dropped');
            mapCenterPin.classList.add('is-lifted');
        };
        const pickerMoveEnd = () => {
            if (!isMapPicking || !mapCenterPin) return;
            mapCenterPin.classList.remove('is-lifted');
            void mapCenterPin.offsetWidth; // restart the drop animation
            mapCenterPin.classList.add('is-dropped');
            pickerSettleTimer = setTimeout(() => mapCenterPin.classList.remove('is-dropped'), 700);
        };

        const pickerText = (key, fallback) => {
            const v = t(key);
            return (v && v !== key) ? v : fallback;
        };

        const triggerMapPicker = () => {
            isMapPicking = true;
            pickerField = activeSelectingField === 'origin' ? 'origin' : 'destination';
            loadPickerPlaces();

            const isFrom = pickerField === 'origin';
            document.body.classList.add('is-map-picking');
            document.body.classList.toggle('pick-origin', isFrom);
            document.body.classList.toggle('pick-destination', !isFrom);
            const roleEl = document.getElementById('mapPickerRole');
            if (roleEl) roleEl.textContent = isFrom ? pickerText('planner.pick_from_role', 'Starting point') : pickerText('planner.pick_to_role', 'Destination');
            const hintEl = document.getElementById('mapPickerHintText');
            if (hintEl) hintEl.textContent = isFrom ? pickerText('planner.pick_from_hint', 'Move the map to set where you start') : pickerText('planner.pick_to_hint', 'Move the map to set where you are going');
            const confirmEl = document.getElementById('mapPickerConfirmBtn');
            if (confirmEl) confirmEl.textContent = isFrom ? pickerText('planner.pick_from_confirm', 'Set as starting point') : pickerText('planner.pick_to_confirm', 'Set as destination');
            const cancelEl = document.getElementById('mapPickerCancelBtn');
            if (cancelEl) cancelEl.textContent = pickerText('planner.pick_cancel', 'Cancel');

            mapCenterPin.style.display = '';
            mapPickerUI.style.display = '';
            // A starting point may be outside the 3 barangays: thin the fog so the streets show
            if (isFrom && window.CalzadaScope && typeof window.CalzadaScope.setFogLight === 'function') window.CalzadaScope.setFogLight(map, true);
            const hint = document.getElementById('mapPickerHint');
            if (hint) { hint.style.display = ''; hint.classList.remove('is-gone'); }

            // Pin enters with a drop
            mapCenterPin.classList.remove('is-lifted');
            pickerMoveEnd();

            mapMovedHandler();
            map.on('move', mapMovedHandler);
            map.on('movestart', pickerMoveStart);
            map.on('moveend', pickerMoveEnd);
            map.once('movestart', () => { if (hint) hint.classList.add('is-gone'); });
        };

        document.getElementById('mapPickerConfirmBtn').addEventListener('click', () => {
            const c = getPinLngLat();
            if (pickerField === 'destination') {
                if (window.CalzadaScope && typeof window.CalzadaScope.contains === 'function' && !window.CalzadaScope.contains(c.lat, c.lng)) {
                    const toastMsg = (typeof window.t === 'function')
                        ? window.t('scope.outside_toast')
                        : 'Calzada covers Brgy. Uno, Real and Halang for now.';
                    showToast(toastMsg, 'warning');
                    return;
                }
            }
            const selectedLabel = (currentPickerLabel && currentPickerLabel !== 'Move map to select location...' && !COORDINATE_LIKE.test(currentPickerLabel))
                ? currentPickerLabel
                : t('planner.pinned_location'); // coordinates stay in the picker, never in the label
            activeSelectingField = pickerField;
            if (pickerField === 'origin') {
                currentOriginKind = 'pinned';
                originPlaceId = '';
                currentOriginBarangay = null;
            }
            cancelMapPicking();
            selectLocation(selectedLabel, [c.lat, c.lng]);
        });

        document.getElementById('mapPickerCancelBtn').addEventListener('click', cancelMapPicking);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isMapPicking) cancelMapPicking();
        });

        function cancelMapPicking() {
            isMapPicking = false;
            if (reverseGeocodeTimer) clearTimeout(reverseGeocodeTimer);
            if (reverseGeocodeAbort) reverseGeocodeAbort.abort();
            if (pickerSettleTimer) { clearTimeout(pickerSettleTimer); pickerSettleTimer = null; }
            setPickerResolving(false);
            mapCenterPin.style.display = 'none';
            mapCenterPin.classList.remove('is-lifted', 'is-dropped');
            mapPickerUI.style.display = 'none';
            const hint = document.getElementById('mapPickerHint');
            if (hint) hint.style.display = 'none';
            document.body.classList.remove('is-map-picking', 'pick-origin', 'pick-destination');
            if (window.CalzadaScope && typeof window.CalzadaScope.setFogLight === 'function') window.CalzadaScope.setFogLight(map, false);
            map.off('move', mapMovedHandler);
            map.off('movestart', pickerMoveStart);
            map.off('moveend', pickerMoveEnd);
        }

        // =============================================
        // UTILITIES & EXISTING UI RETAINMENTS
        // =============================================
        // ── TOASTS: one component for every Planner message ─────────────────────
        // showToast(message, type) with type 'info' | 'location' | 'success' | 'error'.
        // Bottom-center, stacked newest-at-bottom (max 3), auto-dismiss after 5s
        // (paused on hover/focus), plus a close button. Returns a handle with
        // dismiss() for messages whose lifetime is tied to something else.
        const showToast = (() => {
            const TOAST_MS = 4000;
            const MAX_TOASTS = 3;
            const LEAVE_MS = 180;
            const ICONS = {
                info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
                location: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
                success: '<circle cx="12" cy="12" r="9"/><path d="M8.5 12.2l2.4 2.4 4.6-5"/>',
                error: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
                loading: '<path class="cz-toast-spinner-path" d="M12 3a9 9 0 1 0 9 9" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>'
            };
            const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const region = document.getElementById('toastRegion');
            const active = [];

            // Keep the stack just above whichever bottom panel is showing (directions
            // sheet, journey guide card, status pill). Measured per frame while toasts
            // are up, so it follows sheet drags/animations with no coupling to them.
            // Panels not spanning the horizontal center (the desktop sidebar) are ignored.
            const PANELS = '#directionsCard, #bottomStatusPill';
            let rafId = null;
            const updateClearance = () => {
                const vw = window.innerWidth, vh = window.innerHeight;
                let top = vh;
                document.querySelectorAll(PANELS).forEach(el => {
                    const r = el.getBoundingClientRect();
                    if (!r.height || r.left > vw / 2 || r.right < vw / 2) return;
                    if (r.top < top && r.top > 80) top = r.top;
                });

                // The map credits ("i" / open pill) at the bottom-left: stack above them when they sit under the toasts
                const attrib = document.querySelector('.maplibregl-ctrl-bottom-left .maplibregl-ctrl-attrib');
                if (attrib && getComputedStyle(attrib.parentElement).visibility !== 'hidden') {
                    const ra = attrib.getBoundingClientRect();
                    const rr = region.getBoundingClientRect();
                    if (ra.height && ra.right > rr.left && ra.left < rr.right && ra.top > 80 && ra.top < top) top = ra.top;
                }

                // In navigation mode on mobile (<1024px):
                // Ensure toast sits above the bottom sheet and does not cover the round map control (#reCenterBtn)
                if (isSheetLayout() && document.body.classList.contains('navigation-active')) {
                    const reCenter = document.getElementById('reCenterBtn');
                    if (reCenter) {
                        const rBtn = reCenter.getBoundingClientRect();
                        if (rBtn.height > 0 && rBtn.top < top && getComputedStyle(reCenter).display !== 'none') {
                            top = rBtn.top;
                        }
                    }
                }

                // C3: Ensure at least 12px clearance below the guide card (#activeGuideCard) and Then strip
                let minTop = 16;
                const guideCard = document.getElementById('activeGuideCard');
                const thenStrip = document.getElementById('mobileGuideFollowing');
                const rGuide = (guideCard && getComputedStyle(guideCard).display !== 'none') ? guideCard.getBoundingClientRect() : null;
                const rThen = (thenStrip && getComputedStyle(thenStrip).display !== 'none') ? thenStrip.getBoundingClientRect() : null;
                const bannerBottom = Math.max(rGuide && rGuide.height > 0 ? rGuide.bottom : 0, rThen && rThen.height > 0 ? rThen.bottom : 0);
                if (bannerBottom > 0) {
                    minTop = Math.max(minTop, bannerBottom + 12);
                }
                // Never over the top bar (buttons + category pills)
                const topBar = document.getElementById('mapTopBar');
                if (topBar && getComputedStyle(topBar).display !== 'none') {
                    const rb = topBar.getBoundingClientRect().bottom;
                    if (rb > 0) minTop = Math.max(minTop, rb + 8);
                }

                const clear = Math.min(vh - Math.min(top, vh) + 12, vh - region.offsetHeight - minTop);
                region.style.setProperty('--toast-clear', `${Math.round(clear)}px`);
                rafId = active.length ? requestAnimationFrame(updateClearance) : null;
            };

            const remove = (item) => {
                const i = active.indexOf(item);
                if (i === -1) return;
                active.splice(i, 1);
                clearTimeout(item.timer);
                const { el } = item;
                if (reducedMotion()) { el.remove(); return; }
                el.classList.add('is-leaving');
                setTimeout(() => el.remove(), LEAVE_MS);
            };

            const startTimer = (item) => {
                clearTimeout(item.timer);
                item.startedAt = Date.now();
                item.timer = setTimeout(() => remove(item), item.remaining);
            };
            const pauseTimer = (item) => {
                clearTimeout(item.timer);
                item.remaining = Math.max(1000, item.remaining - (Date.now() - item.startedAt));
            };

            return (message, type = 'info') => {
                if (!region) return { dismiss() {} };
                const kind = ICONS[type] ? type : 'info';

                // Same message already showing: restart it rather than stacking a copy.
                const dupe = active.find(it => it.message === message);
                if (dupe) { dupe.remaining = TOAST_MS; startTimer(dupe); return { dismiss: () => remove(dupe) }; }

                const el = document.createElement('div');
                el.className = `cz-toast cz-toast--${kind}`;
                el.setAttribute('role', kind === 'error' ? 'alert' : 'status');
                el.innerHTML = `
                    <svg class="cz-toast-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[kind]}</svg>
                    <p class="cz-toast-msg"></p>
                    <button type="button" class="cz-toast-close">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
                    </button>`;
                el.querySelector('.cz-toast-msg').textContent = message;
                const closeBtn = el.querySelector('.cz-toast-close');
                closeBtn.setAttribute('aria-label', t('planner.toast_dismiss'));

                const item = { el, message, remaining: (kind === 'loading' ? 25000 : TOAST_MS), timer: null, startedAt: 0 };
                closeBtn.addEventListener('click', () => remove(item));
                el.addEventListener('keydown', (e) => { if (e.key === 'Escape') remove(item); });
                // Pause only for a real mouse hover or keyboard focus. On phones a tap fires
                // mouseenter/focus with no matching leave, which kept toasts up forever.
                const canHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
                if (canHover) {
                    el.addEventListener('mouseenter', () => pauseTimer(item));
                    el.addEventListener('mouseleave', () => { if (!el.contains(document.activeElement)) startTimer(item); });
                }
                el.addEventListener('focusin', (e) => {
                    let kb = false;
                    try { kb = e.target.matches(':focus-visible'); } catch (_) { kb = false; }
                    if (kb) { item.kbFocus = true; pauseTimer(item); }
                });
                el.addEventListener('focusout', (e) => {
                    if (!item.kbFocus || el.contains(e.relatedTarget)) return;
                    item.kbFocus = false;
                    if (!(canHover && el.matches(':hover'))) startTimer(item);
                });

                active.push(item);
                region.appendChild(el);
                while (active.length > MAX_TOASTS) remove(active[0]);
                startTimer(item);
                if (!rafId) updateClearance();
                return { dismiss: () => remove(item) };
            };
        })();
        window.showToast = showToast;

        // =============================================
        // USER LOCATION DOT (ambient "you are here", Google Maps style)
        // =============================================
        // Display-only: coordinates never leave the browser and are never stored.
        // Kept separate from the journey tracker (startLiveTracking), which owns its
        // own watch + nav cursor; this dot hides itself while navigation is active.
        (() => {
            const GEO_DENIED_KEY = 'calzada_geo_denied';        // sessionStorage: user said no
            const GEO_TOAST_KEY = 'calzada_geo_toast_shown';    // sessionStorage: auto toast shown once
            const LOCATE_ZOOM = 16;
            const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            const ss = {
                get: (k) => { try { return sessionStorage.getItem(k); } catch (_) { return null; } },
                set: (k, v) => { try { sessionStorage.setItem(k, v); } catch (_) { /* private mode */ } },
                del: (k) => { try { sessionStorage.removeItem(k); } catch (_) { /* private mode */ } }
            };

            let dotMarker = null;
            let lastFixInfo = null;      // { lat, lng, acc, ts } of the latest reading
            let watchHandle = null;
            let fix = null;              // { lng, lat } currently rendered
            let hasCentered = false;     // auto-center only on the first fix
            let requesting = false;
            let animFrame = null;
            let locateBtn = null;
            let hintToast = null;

            const geoSupported = () => !!navigator.geolocation && window.isSecureContext !== false;
            const navActive = () => document.body.classList.contains('navigation-active');
            const routeOnMap = () => !!(window._calzadaRouteContext || isTrackingArrival);

            const queryPermission = async () => {
                try {
                    if (!navigator.permissions || !navigator.permissions.query) return 'unknown';
                    const status = await navigator.permissions.query({ name: 'geolocation' });
                    return status.state; // 'granted' | 'denied' | 'prompt'
                } catch (_) { return 'unknown'; }
            };

            // Automatic (non-click) notices appear at most once per session.
            const geoToastType = (key) => (key === 'planner.geo_denied' ? 'location' : 'error');
            const toastOnce = (key) => {
                if (ss.get(GEO_TOAST_KEY)) return;
                ss.set(GEO_TOAST_KEY, '1');
                showToast(t(key), geoToastType(key));
            };

            const render = (f) => {
                const hidden = navActive(); // the journey nav cursor takes over
                if (!dotMarker) {
                    // Wrapper holds the direction beam (behind) and the dot (in front).
                    const el = document.createElement('div');
                    el.className = 'calzada-user-loc';
                    el.setAttribute('aria-hidden', 'true');
                    beamEl = document.createElement('div');
                    beamEl.className = 'calzada-user-beam';
                    const dot = document.createElement('div');
                    dot.className = 'calzada-user-dot';
                    el.append(beamEl, dot);
                    dotMarker = new maplibregl.Marker({ element: el, anchor: 'center' })
                        .setLngLat([f.lng, f.lat])
                        .addTo(map);
                    renderBeam();
                }
                dotMarker.setLngLat([f.lng, f.lat]);
                dotMarker.getElement().style.visibility = hidden ? 'hidden' : '';
                scheduleLocateState();
            };

            // ── Direction beam (which way you are facing, Google Maps style) ─────────
            // Source: GPS heading while moving at 2 m/s or more (riding), else the phone's compass.
            // No heading (laptop, permission denied, relative-only sensor): dot only, as before.
            let beamEl = null;
            let userHeading = null;          // degrees from north, smoothed
            let headingSource = null;        // 'gps' | 'compass'
            let compassUnsure = false;       // iOS reports poor accuracy: wider, lighter beam
            let lastCompassAt = 0;
            let headingListening = false;
            let facingMode = false;          // 2nd locate tap: the map turns with you
            let lastFacingCameraAt = 0;

            const renderBeam = () => {
                if (!beamEl) return;
                const fresh = userHeading !== null && (headingSource === 'gps' || Date.now() - lastCompassAt < 5000);
                beamEl.classList.toggle('is-visible', fresh);
                beamEl.classList.toggle('is-unsure', fresh && headingSource === 'compass' && compassUnsure);
                if (!fresh) return;
                // Turn the short way round (359° → 1° is +2°, not −358°).
                const target = userHeading - map.getBearing();
                beamAngle = (beamAngle === null) ? target : beamAngle + getAngularDiff(target, beamAngle);
                beamEl.style.transform = `rotate(${beamAngle}deg)`;
            };
            let beamAngle = null;
            map.on('rotate', renderBeam);

            // Facing mode: keep the map turned to your heading (at most 4 camera moves a second).
            const applyFacingCamera = (force = false) => {
                if (!facingMode || !fix || userHeading === null || navActive()) return;
                const now = performance.now();
                if (!force && now - lastFacingCameraAt < 250) return;
                lastFacingCameraAt = now;
                map.easeTo({
                    center: [fix.lng, fix.lat],
                    bearing: userHeading,
                    offset: visibleMapCenter().offset,
                    duration: reducedMotion() ? 0 : 200,
                    easing: (k) => k,
                    essential: true
                });
            };

            const setHeading = (deg, source) => {
                if (typeof deg !== 'number' || isNaN(deg)) return;
                deg = ((deg % 360) + 360) % 360;
                userHeading = (headingSource === source) ? smoothHeading(userHeading, deg, 4, 0.25) : deg;
                headingSource = source;
                renderBeam();
                applyFacingCamera();
            };

            const onDotOrientation = (event) => {
                let raw = null;
                if (typeof event.webkitCompassHeading === 'number' && !isNaN(event.webkitCompassHeading)) {
                    raw = event.webkitCompassHeading; // iOS: true compass
                    const acc = event.webkitCompassAccuracy;
                    compassUnsure = typeof acc !== 'number' || acc < 0 || acc > 25;
                } else if ((event.type === 'deviceorientationabsolute' || event.absolute === true)
                    && typeof event.alpha === 'number' && !isNaN(event.alpha)) {
                    raw = (360 - event.alpha) % 360; // Android: absolute alpha
                    compassUnsure = false;
                }
                if (raw === null) return; // relative-only sensor: not a compass
                const screenAngle = (window.screen?.orientation?.angle !== undefined)
                    ? window.screen.orientation.angle
                    : (typeof window.orientation === 'number' ? window.orientation : 0);
                lastCompassAt = Date.now();
                // GPS heading wins while riding
                if (headingSource === 'gps' && lastGpsHeadingAt && Date.now() - lastGpsHeadingAt < 3000) return;
                setHeading(raw + screenAngle, 'compass');
            };
            let lastGpsHeadingAt = 0;

            const startHeading = () => {
                if (headingListening) return;
                headingListening = true;
                window.addEventListener('deviceorientationabsolute', onDotOrientation, { passive: true });
                window.addEventListener('deviceorientation', onDotOrientation, { passive: true });
            };

            // iOS asks for motion access only from a tap; call before any await in the click handler.
            let headingPermissionAsked = false;
            const askHeadingPermission = () => {
                if (headingPermissionAsked) return;
                if (typeof DeviceOrientationEvent === 'undefined' || typeof DeviceOrientationEvent.requestPermission !== 'function') return;
                headingPermissionAsked = true;
                try {
                    DeviceOrientationEvent.requestPermission()
                        .then((res) => { if (res === 'granted') startHeading(); })
                        .catch((e) => console.warn('[Calzada] Compass permission:', e));
                } catch (e) { console.warn('[Calzada] Compass permission:', e); }
            };

            const setFacingMode = (on) => {
                if (facingMode === on) return;
                facingMode = on;
                if (on) {
                    applyFacingCamera(true);
                } else {
                    // Turn back to north around you, so you stay in the middle.
                    const opts = { bearing: 0, duration: reducedMotion() ? 0 : 300, essential: true };
                    if (fix && !navActive()) Object.assign(opts, { center: [fix.lng, fix.lat], offset: visibleMapCenter().offset });
                    map.easeTo(opts);
                }
                scheduleLocateState();
            };
            // Panning the map yourself stops facing mode (the map stays where you put it).
            const stopFacingOnGesture = (e) => {
                if (facingMode && e && e.originalEvent) { facingMode = false; scheduleLocateState(); }
            };
            map.on('dragstart', stopFacingOnGesture);
            map.on('rotatestart', stopFacingOnGesture);

            // Glide the dot to the new fix instead of jumping.
            const moveTo = (next) => {
                if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
                const from = fix;
                if (!from || reducedMotion()) { fix = next; render(fix); return; }
                const start = performance.now(), dur = 600;
                const step = (now) => {
                    const k = Math.min(1, (now - start) / dur);
                    const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
                    fix = {
                        lng: from.lng + (next.lng - from.lng) * e,
                        lat: from.lat + (next.lat - from.lat) * e
                    };
                    render(fix);
                    animFrame = k < 1 ? requestAnimationFrame(step) : null;
                };
                animFrame = requestAnimationFrame(step);
            };

            // Middle of the part of the map the user can see: below the top bar and above the
            // Directions sheet on phones, right of the sidebar on desktop. Uses the sheet's target
            // transform, so it is right even while the sheet is still sliding.
            // Padding that keeps a fitBounds inside the visible part of the map (see visibleMapCenter).
            const visiblePadding = (margin = 24) => {
                const cont = map.getContainer();
                const cr = cont.getBoundingClientRect();
                const c = visibleMapCenter();
                const r = c.rect;
                return {
                    top: Math.max(0, r.top - cr.top) + margin,
                    bottom: Math.max(0, cr.bottom - r.bottom) + margin,
                    left: Math.max(0, r.left - cr.left) + margin,
                    right: Math.max(0, cr.right - r.right) + margin
                };
            };

            const visibleMapCenter = () => {
                const cont = map.getContainer();
                const cr = cont.getBoundingClientRect();
                let top = cr.top, bottom = cr.bottom, left = cr.left, right = cr.right;
                const mobile = isSheetLayout();
                const card = document.getElementById('directionsCard');
                const sheetShown = card && card.getClientRects().length > 0 && card.offsetHeight > 0
                    && !card.classList.contains('journey-active-hidden')
                    && !document.body.classList.contains('is-map-picking');
                if (mobile) {
                    const bar = document.getElementById('mapTopBar');
                    const br = bar ? bar.getBoundingClientRect() : null;
                    if (br && br.height) top = Math.max(top, br.bottom + 8);
                    if (sheetShown) {
                        const m = (card.style.transform || '').match(/translateY\(([-\d.]+)px\)/);
                        const sheetTop = card.offsetTop + (m ? parseFloat(m[1]) : 0);
                        bottom = Math.min(bottom, sheetTop - 8);
                    }
                } else if (sheetShown) {
                    const r = card.getBoundingClientRect();
                    if (r.left <= cr.left + 1 && r.right < cr.right - 200) left = Math.max(left, r.right);
                }
                if (bottom - top < 80) { top = cr.top; bottom = cr.bottom; }
                const x = (left + right) / 2, y = (top + bottom) / 2;
                return {
                    x: x - cr.left,
                    y: y - cr.top,
                    offset: [Math.round(x - (cr.left + cr.right) / 2), Math.round(y - (cr.top + cr.bottom) / 2)],
                    rect: { top, bottom, left, right }
                };
            };

            const centerOn = (f, { keepZoom = false, duration = 700 } = {}) => {
                const zoom = keepZoom ? map.getZoom() : Math.max(map.getZoom(), LOCATE_ZOOM);
                map.easeTo({
                    center: [f.lng, f.lat],
                    zoom,
                    offset: visibleMapCenter().offset,
                    duration: reducedMotion() ? 0 : duration,
                    essential: true
                });
            };

            // Frame Brgy. Uno, Real and Halang in the visible part of the map.
            const frameCoverage = ({ animate = false } = {}) => {
                if (!window.CalzadaScope || typeof window.CalzadaScope.bbox !== 'function') return;
                const b = window.CalzadaScope.bbox();
                map.fitBounds([[b[0], b[1]], [b[2], b[3]]], {
                    padding: visiblePadding(16),
                    duration: (animate && !reducedMotion()) ? 600 : 0,
                    essential: true
                });
            };

            // On open the map shows the 3 barangays, unless something else already moved it
            // (your live location, a route being restored, a place link).
            const START_CENTER = map.getCenter();
            const START_ZOOM = map.getZoom();
            const frameCoverageOnOpen = () => {
                if (hasCentered || routeOnMap() || (selectedCoords.origin && selectedCoords.destination)) return;
                const c = map.getCenter();
                if (Math.abs(c.lng - START_CENTER.lng) > 1e-6 || Math.abs(c.lat - START_CENTER.lat) > 1e-6
                    || Math.abs(map.getZoom() - START_ZOOM) > 1e-6) return;
                frameCoverage();
            };
            {
                const mapReady = new Promise((res) => { if (map.loaded()) res(); else map.once('load', res); });
                const areaReady = (window.CalzadaScope && typeof window.CalzadaScope.load === 'function')
                    ? window.CalzadaScope.load().catch(() => null)
                    : Promise.resolve();
                Promise.all([mapReady, areaReady]).then(() => requestAnimationFrame(frameCoverageOnOpen));
            }

            const setLoading = (on) => {
                requesting = on;
                if (!locateBtn) return;
                locateBtn.classList.toggle('is-loading', on);
                locateBtn.setAttribute('aria-busy', on ? 'true' : 'false');
            };

            const setActive = (on) => { if (locateBtn) locateBtn.classList.toggle('is-active', on); };

            const hideHint = () => {
                if (hintToast) { hintToast.dismiss(); hintToast = null; }
            };

            const showHint = () => {
                if (!hintToast) hintToast = showToast(t('planner.geo_hint'), 'location');
            };

            const onPosition = (pos, { recenter = false } = {}) => {
                const next = { lng: pos.coords.longitude, lat: pos.coords.latitude };
                if (recenter && window.CalzadaScope && typeof window.CalzadaScope.contains === 'function' && !window.CalzadaScope.contains(next.lat, next.lng)) {
                    const outMsg = (window.t ? window.t('scope.your_location_outside') : "You're outside Calzada's area. Pick a starting point inside it.");
                    showToast(outMsg, 'warning');
                }
                lastFixInfo = { lat: next.lat, lng: next.lng, acc: pos.coords.accuracy, ts: Date.now() };
                // Outside the 3 barangays: widen the map's limits so the dot can still be shown.
                const reachable = (window.CalzadaScope && typeof window.CalzadaScope.includeUser === 'function')
                    ? window.CalzadaScope.includeUser(map, next.lat, next.lng)
                    : true;
                const insideArea = !(window.CalzadaScope && typeof window.CalzadaScope.contains === 'function')
                    || window.CalzadaScope.contains(next.lat, next.lng);
                // Riding (2 m/s or more): the GPS heading points the beam.
                const spd = pos.coords.speed, hdg = pos.coords.heading;
                if (typeof spd === 'number' && spd >= 2 && typeof hdg === 'number' && !isNaN(hdg)) {
                    lastGpsHeadingAt = Date.now();
                    setHeading(hdg, 'gps');
                } else if (headingSource === 'gps' && Date.now() - lastGpsHeadingAt > 3000) {
                    headingSource = null; // stopped: the compass takes over on its next reading
                    if (Date.now() - lastCompassAt > 5000) userHeading = null;
                }
                startHeading();
                moveTo(next);
                renderBeam();
                setActive(true);
                const inPreview = () => !!(selectedCoords.origin && selectedCoords.destination);
                const showUser = () => {
                    if (!reachable) { frameCoverage(); return; } // too far away: keep the area in view
                    if (insideArea) { centerOn(next); return; }
                    // Outside the area: frame both the user and the 3 barangays when the user is within
                    // about 3 km of it; farther away, keep the 3 barangays centred (the locate button
                    // still goes to the user). Since the map can be browsed ~27 km out, framing both
                    // zoomed far out and left Calamba in a corner.
                    const b = window.CalzadaScope.bbox();
                    const offLng = Math.max(b[0] - next.lng, 0, next.lng - b[2]);
                    const offLat = Math.max(b[1] - next.lat, 0, next.lat - b[3]);
                    if (Math.hypot(offLng, offLat) > 0.027) { frameCoverage(); return; }
                    map.fitBounds([
                        [Math.min(b[0], next.lng), Math.min(b[1], next.lat)],
                        [Math.max(b[2], next.lng), Math.max(b[3], next.lat)]
                    ], { padding: visiblePadding(32), maxZoom: 16, duration: reducedMotion() ? 0 : 700, essential: true });
                };
                if (facingMode) {
                    applyFacingCamera();
                } else if (recenter) {
                    centerOn(next);
                } else if (!hasCentered && !inPreview() && !routeOnMap()) {
                    showUser();
                }
                hasCentered = true;

                // "My Location" origin from a rough first fix, no destination yet: just move the origin
                {
                    const of = window.__calzadaMyLocOriginFix;
                    if (!isTrackingArrival && !navActive() && isMyLocationOrigin() && selectedCoords.origin && !selectedCoords.destination
                        && of && of.accuracy > 50 && pos.coords.accuracy < of.accuracy * 0.6) {
                        window.__calzadaMyLocOriginFix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
                        selectedCoords.origin = [pos.coords.latitude, pos.coords.longitude];
                        currentLocation = { lat: pos.coords.latitude, lng: pos.coords.longitude };
                        renderPlannerState();
                    }
                }

                // Requirement B: If origin is "My Location", check if live position moved > 30m before START JOURNEY
                if (!isTrackingArrival && !navActive() && isMyLocationOrigin() && selectedCoords.origin && selectedCoords.destination) {
                    const distFromOrigin = getHaversineDist(
                        pos.coords.latitude, pos.coords.longitude,
                        selectedCoords.origin[0], selectedCoords.origin[1]
                    ) * 1000;
                    // Also refine a "My Location" origin that was taken from a rough first fix
                    const originFix = window.__calzadaMyLocOriginFix;
                    const roughOrigin = originFix && originFix.accuracy > 50 && pos.coords.accuracy < originFix.accuracy * 0.6;
                    if (distFromOrigin > 30 || (roughOrigin && distFromOrigin > 10)) {
                        if (roughOrigin) window.__calzadaMyLocOriginFix = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
                        triggerPreviewReplan(pos.coords.latitude, pos.coords.longitude);
                    }
                }
            };

            // Where the user is, if known (the place search shows distances with it); never stored
            window._calzadaGetUserFix = () => (fix ? { lat: fix.lat, lng: fix.lng } : null);
            // The last GPS reading with its accuracy, if it is recent enough ("My Location" uses it at once)
            window._calzadaGetRecentFix = (maxAgeMs) => (lastFixInfo && Date.now() - lastFixInfo.ts <= maxAgeMs ? { ...lastFixInfo } : null);

            window._calzadaSetUserFix = (lng, lat) => {
                const next = { lng, lat };
                moveTo(next);
                setActive(true);
                hasCentered = true;
                startWatch();
            };

            const clearLocation = () => {
                if (watchHandle !== null) { navigator.geolocation.clearWatch(watchHandle); watchHandle = null; }
                if (animFrame) { cancelAnimationFrame(animFrame); animFrame = null; }
                if (dotMarker) { dotMarker.remove(); dotMarker = null; }
                beamEl = null;
                fix = null;
                if (facingMode) setFacingMode(false);
                if (window.CalzadaScope && typeof window.CalzadaScope.includeUser === 'function') {
                    window.CalzadaScope.includeUser(map, null, null);
                }
                setActive(false);
                scheduleLocateState();
            };

            // fromClick: the user asked, so always answer; automatic failures toast once per session.
            const onError = (err, fromClick) => {
                const key = err && err.code === 1 ? 'planner.geo_denied' : 'planner.geo_unavailable';
                if (err && err.code === 1) { ss.set(GEO_DENIED_KEY, '1'); clearLocation(); }
                if (fromClick) showToast(t(key), geoToastType(key));
                else toastOnce(key);
            };

            const startWatch = () => {
                if (watchHandle !== null || !geoSupported() || document.hidden) return;
                watchHandle = navigator.geolocation.watchPosition(
                    (pos) => onPosition(pos),
                    // Timeouts/unavailable mid-watch: keep the last dot quietly.
                    (err) => { if (err && err.code === 1) onError(err, false); },
                    { enableHighAccuracy: true, maximumAge: 10000, timeout: 30000 }
                );
            };

            // One-shot request; watchPosition takes over once it succeeds.
            const requestLocation = ({ fromClick = false } = {}) => {
                if (requesting) return;
                setLoading(true);
                navigator.geolocation.getCurrentPosition(
                    (pos) => {
                        setLoading(false);
                        hideHint();
                        ss.del(GEO_DENIED_KEY);
                        onPosition(pos, { recenter: fromClick });
                        startWatch();
                    },
                    (err) => {
                        setLoading(false);
                        hideHint();
                        onError(err, fromClick);
                    },
                    { enableHighAccuracy: true, maximumAge: 30000, timeout: 12000 }
                );
            };

            let compassBtn = null;
            let compassNeedle = null;
            const updateLocateLocale = () => {
                if (locateBtn) {
                    const label = t('planner.show_my_location');
                    locateBtn.setAttribute('title', label);
                    locateBtn.setAttribute('aria-label', label);
                }
                if (compassBtn) {
                    const label = t('planner.reset_north');
                    compassBtn.setAttribute('title', label);
                    compassBtn.setAttribute('aria-label', label);
                }
            };
            window.addEventListener('calzada_lang_changed', updateLocateLocale);

            // Look of the locate button (what a tap does is unchanged): 'idle' = outline target, the map
            // is not on the user; 'centred' = filled arrow, the map is centred on the user; 'heading' =
            // heading arrow while navigation follows the user's direction.
            let locateState = '';
            const updateLocateState = () => {
                if (!locateBtn) return;
                let state = 'idle';
                if (navActive() || facingMode) {
                    state = 'heading';
                } else if (fix) {
                    const c = visibleMapCenter();
                    const u = map.project([fix.lng, fix.lat]);
                    if (Math.hypot(c.x - u.x, c.y - u.y) <= 24) state = 'centred';
                }
                if (state === locateState) return;
                locateState = state;
                locateBtn.dataset.state = state;
                locateBtn.setAttribute('aria-pressed', state === 'idle' ? 'false' : 'true');
            };
            // The sheet opened, closed or changed height: if the map was on the user, move the dot
            // to the middle of the new visible area (in step with the sheet's slide).
            window._calzadaKeepUserCentred = () => {
                if (!fix || navActive() || routeOnMap()) return;
                if (selectedCoords.origin && selectedCoords.destination) return;
                if (locateState !== 'centred') return;
                centerOn(fix, { keepZoom: true, duration: 420 });
            };
            let locateStateFrame = null;
            const scheduleLocateState = () => {
                if (locateStateFrame) return;
                locateStateFrame = requestAnimationFrame(() => { locateStateFrame = null; updateLocateState(); });
            };
            map.on('move', scheduleLocateState);

            // Compass: the needle points north as the map rotates; a tap turns the map back to north
            const syncCompass = () => {
                if (compassNeedle) compassNeedle.style.transform = `rotate(${-map.getBearing()}deg)`;
            };
            map.on('rotate', syncCompass);
            const onCompassClick = () => {
                if (facingMode) { facingMode = false; scheduleLocateState(); }
                map.easeTo({ bearing: 0, pitch: 0, duration: reducedMotion() ? 0 : 300, essential: true });
            };

            const onLocateClick = async () => {
                // iOS: the compass needs a tap to ask permission (must happen before any await).
                askHeadingPermission();
                if (requesting) return;
                if (fix) {
                    startWatch();
                    startHeading();
                    // Tap by tap, like Google Maps: centre on you → turn the map with you → back to north up.
                    if (facingMode) { setFacingMode(false); return; }
                    if (locateState === 'centred' && !navActive()) {
                        if (userHeading !== null) { setFacingMode(true); return; }
                        showToast(t('planner.no_compass'), 'location');
                        return;
                    }
                    centerOn(fix);
                    return;
                }
                if (!geoSupported()) { showToast(t('planner.geo_unavailable'), 'error'); return; }
                if (await queryPermission() === 'denied') {
                    ss.set(GEO_DENIED_KEY, '1');
                    showToast(t('planner.geo_denied'), 'location');
                    return;
                }
                // Explicit tap: ask again even if an earlier prompt was dismissed.
                requestLocation({ fromClick: true });
            };

            // ── Map buttons: one card, compass on top, locate below ────────────────
            // Deliberately NOT .maplibregl-ctrl-group: the navigation code grabs the first
            // such group in the bottom-right to hide the zoom controls.
            map.addControl({
                onAdd() {
                    this._container = document.createElement('div');
                    this._container.className = 'maplibregl-ctrl calzada-map-card';

                    compassBtn = document.createElement('button');
                    compassBtn.type = 'button';
                    compassBtn.className = 'calzada-map-btn calzada-compass-btn';
                    compassBtn.innerHTML = `
                        <svg class="calzada-compass-needle" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 2.5 15.6 12H8.4Z" fill="#E5484D"/>
                            <path d="M12 21.5 8.4 12h7.2Z" fill="#94A3B8"/>
                        </svg>`;
                    compassNeedle = compassBtn.firstElementChild;
                    compassBtn.addEventListener('click', onCompassClick);

                    const divider = document.createElement('span');
                    divider.className = 'calzada-map-divider';
                    divider.setAttribute('aria-hidden', 'true');

                    locateBtn = document.createElement('button');
                    locateBtn.type = 'button';
                    locateBtn.className = 'calzada-map-btn calzada-locate-btn';
                    locateBtn.innerHTML = `
                        <svg class="calzada-locate-icon calzada-locate-icon--idle" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#475569" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="12" cy="12" r="7"/>
                            <circle cx="12" cy="12" r="2.5"/>
                            <path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>
                        </svg>
                        <svg class="calzada-locate-icon calzada-locate-icon--centred" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M20.6 3.4 3.9 10.3c-.9.4-.8 1.6.1 1.8l6.7 1.4 1.4 6.7c.2.9 1.4 1 1.8.1z" fill="#378ADD"/>
                        </svg>
                        <svg class="calzada-locate-icon calzada-locate-icon--heading" width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 2.5 19.5 20.5 12 16.6 4.5 20.5Z" fill="#378ADD"/>
                        </svg>`;
                    locateBtn.addEventListener('click', onLocateClick);

                    this._container.append(compassBtn, divider, locateBtn);
                    updateLocateLocale();
                    syncCompass();
                    updateLocateState();
                    return this._container;
                },
                onRemove() { this._container.remove(); }
            }, 'bottom-right');

            // Traffic Toggle Control & Legend Card
            map.addControl({
                onAdd(mapInstance) {
                    const container = document.createElement('div');
                    container.className = 'maplibregl-ctrl calzada-traffic-ctrl';

                    const legendCard = document.createElement('div');
                    legendCard.id = 'trafficLegendCard';
                    legendCard.className = 'traffic-legend-card';
                    legendCard.style.display = isTrafficLayerActive() ? 'flex' : 'none';

                    const header = document.createElement('div');
                    header.className = 'traffic-legend-header';
                    header.textContent = 'Live · © TomTom';
                    legendCard.appendChild(header);

                    const states = [
                        { color: '#2EAB30', en: 'Free-flowing', tl: 'Maluwag' },
                        { color: '#F1BF40', en: 'Slow', tl: 'Mabagal' },
                        { color: '#F18237', en: 'Heavy', tl: 'Masikip' },
                        { color: '#E70704', en: 'Stopped', tl: 'Sobrang sikip' }
                    ];

                    states.forEach((st) => {
                        const row = document.createElement('div');
                        row.className = 'traffic-legend-row';
                        const swatch = document.createElement('span');
                        swatch.className = 'traffic-legend-swatch';
                        swatch.style.backgroundColor = st.color;
                        const label = document.createElement('span');
                        label.className = 'traffic-legend-label';
                        const isTl = (window.getCurrentLang && window.getCurrentLang()) === 'tl';
                        label.textContent = isTl ? st.tl : st.en;
                        label.dataset.en = st.en;
                        label.dataset.tl = st.tl;
                        row.append(swatch, label);
                        legendCard.appendChild(row);
                    });

                    const trafficBtn = document.createElement('button');
                    trafficBtn.id = 'trafficToggleBtn';
                    trafficBtn.type = 'button';
                    trafficBtn.className = 'traffic-toggle-chip' + (isTrafficLayerActive() ? ' is-active' : '');
                    trafficBtn.setAttribute('aria-pressed', isTrafficLayerActive() ? 'true' : 'false');
                    trafficBtn.setAttribute('aria-label', 'Toggle traffic layer');

                    const dot = document.createElement('span');
                    dot.className = 'traffic-toggle-indicator';

                    const btnText = document.createElement('span');
                    btnText.className = 'traffic-toggle-text';
                    const isTl = (window.getCurrentLang && window.getCurrentLang()) === 'tl';
                    btnText.textContent = isTl ? 'Trapiko' : 'Traffic';

                    trafficBtn.append(dot, btnText);

                    trafficBtn.addEventListener('click', () => {
                        const newState = !isTrafficLayerActive();
                        setTrafficLayerActive(newState);
                        trafficBtn.classList.toggle('is-active', newState);
                        trafficBtn.setAttribute('aria-pressed', newState ? 'true' : 'false');
                        legendCard.style.display = newState ? 'flex' : 'none';

                        if (mapInstance && mapInstance.getLayer('calzada-traffic-layer')) {
                            mapInstance.setLayoutProperty('calzada-traffic-layer', 'visibility', newState ? 'visible' : 'none');
                        } else if (newState) {
                            initTrafficMapLayer();
                        }
                        setTomTomAttribution(newState);
                        if (newState) {
                            startTrafficTileRefresh();
                        } else {
                            stopTrafficTileRefresh();
                        }
                    });

                    window.addEventListener('calzada_lang_changed', () => {
                        const tlNow = (window.getCurrentLang && window.getCurrentLang()) === 'tl';
                        btnText.textContent = tlNow ? 'Trapiko' : 'Traffic';
                        legendCard.querySelectorAll('.traffic-legend-label').forEach((lbl) => {
                            lbl.textContent = tlNow ? lbl.dataset.tl : lbl.dataset.en;
                        });
                    });

                    container.append(trafficBtn, legendCard);

                    // Sit 8px below the top bar (two rows on phones and tablets) and line up with its
                    // right edge; the bar is fixed above the map, so a set margin hid the chip under it.
                    const placeBelowTopBar = () => {
                        const bar = document.getElementById('mapTopBar');
                        const mc = mapInstance && mapInstance.getContainer();
                        if (!bar || !mc) return;
                        const b = bar.getBoundingClientRect();
                        const m = mc.getBoundingClientRect();
                        if (!(b.height > 0)) {
                            container.style.removeProperty('--cz-traffic-top');
                            container.style.removeProperty('--cz-traffic-right');
                            return;
                        }
                        container.style.setProperty('--cz-traffic-top', `${Math.max(8, Math.round(b.bottom - m.top + 8))}px`);
                        container.style.setProperty('--cz-traffic-right', `${Math.max(8, Math.round(m.right - b.right))}px`);
                    };
                    requestAnimationFrame(placeBelowTopBar);
                    window.addEventListener('resize', placeBelowTopBar);
                    if (typeof ResizeObserver !== 'undefined') {
                        const bar = document.getElementById('mapTopBar');
                        if (bar) new ResizeObserver(placeBelowTopBar).observe(bar);
                    }
                    if (document.fonts && document.fonts.ready) document.fonts.ready.then(placeBelowTopBar).catch(() => {});

                    if (isTrafficLayerActive()) {
                        setTomTomAttribution(true);
                        startTrafficTileRefresh();
                    }

                    return container;
                },
                onRemove() {
                    stopTrafficTileRefresh();
                    setTomTomAttribution(false);
                }
            }, 'top-right');

            // Save battery: stop watching while the tab is hidden, resume on return.
            document.addEventListener('visibilitychange', () => {
                if (document.hidden) {
                    if (watchHandle !== null) { navigator.geolocation.clearWatch(watchHandle); watchHandle = null; }
                } else if (fix) {
                    startWatch();
                }
            });

            // Journey start/stop toggles body.navigation-active; re-render so the dot
            // hides under the nav cursor and comes back afterwards.
            new MutationObserver(() => {
                if (navActive() && facingMode) facingMode = false; // the journey camera takes over
                if (fix) render(fix);
                updateLocateState();
            })
                .observe(document.body, { attributes: true, attributeFilter: ['class'] });

            // ── Auto-request once on Planner open ──────────────────────────────────
            (async () => {
                if (!geoSupported()) { toastOnce('planner.geo_unavailable'); return; }
                const state = await queryPermission();
                if (state === 'denied') {
                    ss.set(GEO_DENIED_KEY, '1');
                    toastOnce('planner.geo_denied');
                    return;
                }
                if (state === 'granted') { requestLocation(); return; }
                // 'prompt' or unknown: stay quiet if the user already declined this session.
                if (ss.get(GEO_DENIED_KEY)) return;
                showHint();
                requestLocation();
            })();
        })();

        // ── DRAWER ACTIVE NAV SYNC ───────────────────────────────────────────────
        // Reduces any page URL - clean ("/about"), legacy ("/pages/about.html") or bare
        // ("about.html") - to one comparable key, so the active nav state keeps working
        // now that pages are served on extension-less URLs. "/" and "/index" mean home.
        const navKey = (value) => {
            const path = String(value || '').split('?')[0].split('#')[0];
            const last = path.split('/').filter(Boolean).pop() || '';
            const key = last.replace(/\.html$/i, '').toLowerCase();
            return (!key || key === 'index') ? 'home' : key;
        };

        const updateActiveDrawerNav = () => {
            const currentKey = navKey(window.location.pathname);

            const drawerItems = document.querySelectorAll('.drawer-nav-item, .drawer-links a');
            drawerItems.forEach(item => {
                const rawHref = item.getAttribute('href') || '';
                if (!rawHref || rawHref === '#' || rawHref.startsWith('javascript:')) {
                    item.classList.remove('active');
                    return;
                }
                const isMatch = navKey(rawHref) === currentKey;
                if (isMatch) {
                    item.classList.add('active');
                } else {
                    item.classList.remove('active');
                }
            });
        };

        const syncDrawerLangState = () => {
            const currentLang = (localStorage.getItem('calzada_lang') || 'en').toLowerCase();
            document.querySelectorAll('.lang-dropdown-item').forEach(item => {
                const itemLang = (item.getAttribute('data-lang') || '').toLowerCase();
                const isActive = itemLang === currentLang;
                if (isActive) {
                    item.classList.add('active');
                    item.setAttribute('aria-checked', 'true');
                } else {
                    item.classList.remove('active');
                    item.setAttribute('aria-checked', 'false');
                }
            });
            document.querySelectorAll('.mobile-lang-toggle').forEach(btn => {
                const active = btn.querySelector('.lang-active');
                if (active) active.textContent = currentLang === 'en' ? 'EN' : 'TL';
                btn.setAttribute('aria-label', currentLang === 'en' ? 'Language: English' : 'Wika: Tagalog');
            });
        };

        const toggleDrawer = (state) => {
            const sd = document.getElementById('sideDrawer');
            const so = document.getElementById('sideDrawerOverlay');
            if (!sd || !so) return;

            // Reset any leftover inline transition/transform/opacity from swipe gesture
            sd.style.transition = '';
            so.style.transition = '';
            sd.style.transform = '';
            so.style.opacity = '';

            // Force reflow to guarantee CSS transition animation reliably executes
            void sd.offsetWidth;

            sd.classList.toggle('open', state);
            so.classList.toggle('visible', state);

            if (state) {
                updateActiveDrawerNav();
                syncDrawerLangState();
            }

            const menuIcon = document.querySelector('#hamburgerBtn .menu-toggle-icon, #mobileMenuBtn .menu-toggle-icon');
            if (menuIcon) {
                menuIcon.classList.toggle('open', state);
            }
        };

        document.getElementById('hamburgerBtn').addEventListener('click', () => toggleDrawer(true));
        document.getElementById('drawerCloseBtn').addEventListener('click', () => toggleDrawer(false));
        document.getElementById('sideDrawerOverlay').addEventListener('click', () => toggleDrawer(false));

        // Close drawer on Escape key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                const sd = document.getElementById('sideDrawer');
                if (sd && sd.classList.contains('open')) {
                    toggleDrawer(false);
                }
            }
        });

        // Initialize active drawer nav state and language checkmark state
        updateActiveDrawerNav();
        syncDrawerLangState();

        window.addEventListener('calzada_lang_changed', () => {
            syncDrawerLangState();
            if (isLocatingOrigin) {
                const origEl = document.getElementById('openOriginModal');
                if (origEl) {
                    const isFil = (localStorage.getItem('calzada_lang') || 'en').toLowerCase() === 'tl';
                    origEl.textContent = isFil ? 'Hinahanap ang lokasyon mo...' : 'Finding your location...';
                }
            }
            if (isTrackingArrival || document.body.classList.contains('navigation-active')) {
                updateGuideStepsUI();
                syncNavDisplays();
            } else if (selectedCoords.origin && selectedCoords.destination) {
                renderItinerary();
                updateSummaryRow();
            }
        });

        // ── SIDE DRAWER SWIPE-TO-CLOSE ────────────────────────────────────────────
        const sideDrawer = document.getElementById('sideDrawer');
        const sideDrawerOverlay = document.getElementById('sideDrawerOverlay');

        let drawerTouchStartX = 0;
        let drawerTouchLastX = 0;
        let drawerVelocityX = 0;
        let drawerLastTime = 0;
        let drawerDragging = false;

        sideDrawer.addEventListener('touchstart', (e) => {
            drawerTouchStartX = e.touches[0].clientX;
            drawerTouchLastX = drawerTouchStartX;
            drawerLastTime = Date.now();
            drawerVelocityX = 0;
            drawerDragging = true;
            sideDrawer.style.transition = 'none';
        }, { passive: true });

        document.addEventListener('touchmove', (e) => {
            if (!drawerDragging || !sideDrawer.classList.contains('open')) return;
            const x = e.touches[0].clientX;
            const now = Date.now();
            drawerVelocityX = (x - drawerTouchLastX) / Math.max(1, now - drawerLastTime);
            drawerTouchLastX = x;
            drawerLastTime = now;

            const delta = Math.max(0, x - drawerTouchStartX); // only rightward movement
            sideDrawer.style.transform = `translateX(${delta}px)`;

            // Dim overlay proportionally
            const drawerWidth = sideDrawer.offsetWidth;
            const progress = delta / drawerWidth;
            sideDrawerOverlay.style.opacity = (1 - progress).toString();
        }, { passive: true });

        document.addEventListener('touchend', () => {
            if (!drawerDragging) return;
            drawerDragging = false;

            const swipedFarRight = drawerTouchLastX - drawerTouchStartX > sideDrawer.offsetWidth * 0.4;
            const flingRight = drawerVelocityX > 0.5;

            sideDrawer.style.transition = 'transform 0.42s cubic-bezier(0.32, 0.72, 0, 1)';
            sideDrawerOverlay.style.transition = 'opacity 0.35s cubic-bezier(0.16, 1, 0.3, 1)';

            if (swipedFarRight || flingRight) {
                // Close
                sideDrawer.classList.remove('open');
                sideDrawerOverlay.classList.remove('visible');
                sideDrawer.style.transform = '';
                sideDrawerOverlay.style.opacity = '';
                setTimeout(() => {
                    sideDrawer.style.transition = '';
                    sideDrawerOverlay.style.transition = '';
                }, 450);
            } else {
                // Snap back open
                sideDrawer.style.transform = 'translateX(0)';
                sideDrawerOverlay.style.opacity = '1';
                setTimeout(() => {
                    sideDrawer.style.transition = '';
                    sideDrawerOverlay.style.transition = '';
                    sideDrawer.style.transform = '';
                    sideDrawerOverlay.style.opacity = '';
                }, 450);
            }
        });

        const remindersModal = document.getElementById('remindersModal');
        const remindersOverlay = document.getElementById('remindersOverlay');
        const remindersPillBtn = document.getElementById('remindersPillBtn');
        const remindersCloseBtn = document.getElementById('remindersCloseBtn');
        const remindersConfirmBtn = document.getElementById('remindersConfirmBtn');

        const openReminders = () => {
            if (!remindersModal) return;
            remindersModal.classList.add('visible');
            if (remindersOverlay) remindersOverlay.classList.add('visible');
            document.body.style.overflow = 'hidden';
            if (remindersCloseBtn) {
                setTimeout(() => remindersCloseBtn.focus(), 50);
            }
        };

        const closeReminders = () => {
            if (!remindersModal || !remindersModal.classList.contains('visible')) return;
            remindersModal.classList.remove('visible');
            if (remindersOverlay) remindersOverlay.classList.remove('visible');
            document.body.style.overflow = '';
            if (remindersPillBtn) {
                remindersPillBtn.focus();
            }
        };

        if (remindersPillBtn) remindersPillBtn.addEventListener('click', openReminders);
        if (remindersCloseBtn) remindersCloseBtn.addEventListener('click', closeReminders);
        if (remindersConfirmBtn) remindersConfirmBtn.addEventListener('click', closeReminders);
        if (remindersOverlay) remindersOverlay.addEventListener('click', closeReminders);

        document.addEventListener('keydown', (e) => {
            if (!remindersModal || !remindersModal.classList.contains('visible')) return;

            if (e.key === 'Escape') {
                e.preventDefault();
                closeReminders();
                return;
            }

            if (e.key === 'Tab') {
                const focusables = [remindersCloseBtn, remindersConfirmBtn].filter(Boolean);
                if (focusables.length === 0) return;

                const firstEl = focusables[0];
                const lastEl = focusables[focusables.length - 1];

                if (e.shiftKey) {
                    if (document.activeElement === firstEl) {
                        e.preventDefault();
                        lastEl.focus();
                    }
                } else {
                    if (document.activeElement === lastEl) {
                        e.preventDefault();
                        firstEl.focus();
                    }
                }
            }
        });

        // =============================================
        // DATETIME PICKER (LEAVE AT / ARRIVE BY) & SCHEDULE TRIGGER
        // =============================================
        // Day buttons (Today, Tomorrow, the next 5 days, Other date up to 30 days), one time box
        // (native <input type="time">: typing on desktop, the phone's own wheel on mobile) with
        // -15 / +15 and "In 15 / 30 min / 1 hour", and a sentence that says exactly what will be set.
        // Output is unchanged: window._calzadaPlannedSchedule = { mode: 'depart'|'arrive', targetTime }.
        const dtOverlay = document.getElementById('dtPickerOverlay');
        const dtModal = document.getElementById('dtPickerModal');
        const dtLeaveBtn = document.getElementById('dtLeaveBtn');
        const dtArriveBtn = document.getElementById('dtArriveBtn');
        const dtNowBtn = document.getElementById('dtNowBtn');
        const dtBackBtn = document.getElementById('dtBackBtn');
        const dtConfirmBtn = document.getElementById('dtConfirmBtn');
        const dtDays = document.getElementById('dtDays');
        const dtDateInput = document.getElementById('dtDateInput');
        const dtTimeInput = document.getElementById('dtTimeInput');
        const dtMinus = document.getElementById('dtMinus');
        const dtPlus = document.getElementById('dtPlus');
        const dtQuick = document.getElementById('dtQuick');
        const dtSummary = document.getElementById('dtSummary');

        const DT_MAX_DAYS = 30;      // same limit as the reminders rule
        const DT_DAY_BUTTONS = 7;    // Today, Tomorrow + 5 more days
        let dtPickerMode = 'depart'; // 'depart' | 'arrive'
        let dtDay = null;            // Date at local midnight
        let dtMinutes = 0;           // minutes after midnight, 0..1439
        let dtLastFocus = null;

        const pad2 = n => String(n).padStart(2, '0');
        const dtT = (key, params) => (window.t ? window.t(key, params) : key);
        const dtLang = () => (localStorage.getItem('calzada_lang') === 'tl' ? 'tl' : 'en');
        const dtLocale = () => (dtLang() === 'tl' ? 'fil-PH' : 'en-US');
        const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
        const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
        const sameDay = (a, b) => a && b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
        const toDateInputValue = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

        function convert12To24Hour(hour12, period) {
            const p = String(period || 'am').trim().toLowerCase();
            let h = parseInt(hour12, 10);
            if (isNaN(h)) h = 12;
            h = h % 12;
            if (p === 'pm') h += 12;
            return h;
        }
        window._calzadaConvert12To24Hour = convert12To24Hour;

        const formatManilaDisplayTime = (d) => {
            if (!d) return '--:--';
            const date = d instanceof Date ? d : new Date(d);
            return new Intl.DateTimeFormat('en-US', {
                timeZone: 'Asia/Manila',
                hour: 'numeric',
                minute: '2-digit',
                hour12: true
            }).format(date);
        };

        // "today" / "tomorrow" / "on Fri, Nov 13" (Tagalog: "ngayon" / "bukas" / "sa Biy, Nob 13")
        const dtDayPhrase = (day) => {
            const today = startOfDay(new Date());
            if (sameDay(day, today)) return dtT('planner.dt_today_lc');
            if (sameDay(day, addDays(today, 1))) return dtT('planner.dt_tomorrow_lc');
            const label = day.toLocaleDateString(dtLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
            return dtT('planner.dt_on_day', { day: label });
        };
        // Short day tag for labels: "" for today, "Tomorrow", "Fri, Nov 13"
        const dtDayTag = (date) => {
            const today = startOfDay(new Date());
            const day = startOfDay(date);
            if (sameDay(day, today)) return '';
            if (sameDay(day, addDays(today, 1))) return dtT('planner.dt_tomorrow');
            return day.toLocaleDateString(dtLocale(), { weekday: 'short', month: 'short', day: 'numeric' });
        };
        window._calzadaDayTag = dtDayTag;

        const dtTarget = () => new Date(dtDay.getFullYear(), dtDay.getMonth(), dtDay.getDate(), Math.floor(dtMinutes / 60), dtMinutes % 60, 0, 0);

        const setDtMode = (mode) => {
            dtPickerMode = mode === 'arrive' ? 'arrive' : 'depart';
            [[dtLeaveBtn, 'depart'], [dtArriveBtn, 'arrive']].forEach(([btn, m]) => {
                if (!btn) return;
                btn.classList.toggle('active', dtPickerMode === m);
                btn.setAttribute('aria-checked', dtPickerMode === m ? 'true' : 'false');
            });
            updateDtSummary();
        };

        const renderDtDays = () => {
            if (!dtDays) return;
            dtDays.textContent = '';
            const today = startOfDay(new Date());
            let picked = false;
            for (let i = 0; i < DT_DAY_BUTTONS; i++) {
                const day = addDays(today, i);
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'dt-day';
                btn.setAttribute('role', 'radio');
                const top = document.createElement('span');
                top.className = 'dt-day-top';
                const main = document.createElement('span');
                main.className = 'dt-day-main';
                if (i === 0) {
                    top.textContent = day.toLocaleDateString(dtLocale(), { month: 'short', day: 'numeric' });
                    main.textContent = dtT('planner.dt_today');
                } else if (i === 1) {
                    top.textContent = day.toLocaleDateString(dtLocale(), { month: 'short', day: 'numeric' });
                    main.textContent = dtT('planner.dt_tomorrow');
                } else {
                    top.textContent = day.toLocaleDateString(dtLocale(), { weekday: 'short' });
                    main.textContent = day.toLocaleDateString(dtLocale(), { month: 'short', day: 'numeric' });
                }
                btn.append(top, main);
                const on = sameDay(day, dtDay);
                if (on) picked = true;
                btn.classList.toggle('active', on);
                btn.setAttribute('aria-checked', on ? 'true' : 'false');
                btn.addEventListener('click', () => {
                    dtDay = day;
                    if (dtDateInput) dtDateInput.hidden = true;
                    renderDtDays();
                    updateDtSummary();
                });
                dtDays.appendChild(btn);
            }
            // "Other date": a later day up to 30 days ahead
            const other = document.createElement('button');
            other.type = 'button';
            other.className = 'dt-day';
            other.setAttribute('role', 'radio');
            const top = document.createElement('span');
            top.className = 'dt-day-top';
            const main = document.createElement('span');
            main.className = 'dt-day-main';
            if (!picked && dtDay) {
                top.textContent = dtDay.toLocaleDateString(dtLocale(), { weekday: 'short' });
                main.textContent = dtDay.toLocaleDateString(dtLocale(), { month: 'short', day: 'numeric' });
            } else {
                // Calendar icon above "Other date"
                top.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>';
                main.textContent = dtT('planner.dt_other_date');
                other.setAttribute('aria-label', dtT('planner.dt_pick_date'));
            }
            other.append(top, main);
            other.classList.toggle('active', !picked);
            other.setAttribute('aria-checked', !picked ? 'true' : 'false');
            other.addEventListener('click', () => {
                if (!dtDateInput) return;
                dtDateInput.min = toDateInputValue(today);
                dtDateInput.max = toDateInputValue(addDays(today, DT_MAX_DAYS));
                dtDateInput.value = toDateInputValue(dtDay || today);
                dtDateInput.hidden = false;
                dtDateInput.focus();
                try { if (typeof dtDateInput.showPicker === 'function') dtDateInput.showPicker(); } catch (_) { /* typing works too */ }
            });
            dtDays.appendChild(other);
        };

        const syncDtTimeInput = () => {
            if (dtTimeInput) dtTimeInput.value = `${pad2(Math.floor(dtMinutes / 60))}:${pad2(dtMinutes % 60)}`;
        };

        const updateDtSummary = () => {
            if (!dtSummary || !dtDay) return;
            const target = dtTarget();
            const time = formatManilaDisplayTime(target);
            const passed = target.getTime() <= Date.now();
            const key = dtPickerMode === 'arrive' ? 'planner.dt_sum_arrive' : 'planner.dt_sum_leave';
            dtSummary.textContent = '';
            if (passed) {
                dtSummary.textContent = dtT('planner.dt_passed');
            } else {
                // "Leave tomorrow at 7:00 AM" with the time in bold
                const sentence = dtT(key, { day: dtDayPhrase(dtDay), time: '\u0000' });
                const [before, after] = sentence.split('\u0000');
                const strong = document.createElement('strong');
                strong.textContent = time;
                dtSummary.append(document.createTextNode(before || ''), strong, document.createTextNode(after || ''));
            }
            dtSummary.classList.toggle('is-warning', passed);
            if (dtConfirmBtn) {
                dtConfirmBtn.disabled = passed;
                dtConfirmBtn.textContent = dtT(dtPickerMode === 'arrive' ? 'planner.dt_set_arrive' : 'planner.dt_set_leave');
            }
            if (dtQuick) {
                dtQuick.querySelectorAll('.dt-quick-btn').forEach(b => {
                    const n = parseInt(b.dataset.add, 10);
                    b.textContent = n >= 60 ? dtT('planner.dt_in_hour') : dtT('planner.dt_in_min', { n });
                });
            }
        };

        // Moves the time; crossing midnight moves the day (within today .. 30 days)
        const shiftDtMinutes = (delta) => {
            const t = new Date(dtTarget().getTime() + delta * 60 * 1000);
            const today = startOfDay(new Date());
            const day = startOfDay(t);
            if (day < today || day > addDays(today, DT_MAX_DAYS)) return;
            dtDay = day;
            dtMinutes = t.getHours() * 60 + t.getMinutes();
            syncDtTimeInput();
            renderDtDays();
            updateDtSummary();
        };

        // "In 15 min" etc.: from now, rounded up to 5 minutes, on today's date
        const setDtFromNow = (addMin) => {
            const t = new Date(Date.now() + addMin * 60 * 1000);
            const rounded = Math.ceil((t.getHours() * 60 + t.getMinutes()) / 5) * 5;
            const day = startOfDay(t);
            dtDay = rounded >= 1440 ? addDays(day, 1) : day;
            dtMinutes = rounded % 1440;
            syncDtTimeInput();
            renderDtDays();
            updateDtSummary();
        };

        const setLeaveNow = () => {
            window._calzadaPlannedSchedule = null;
            const schedTextEl = document.getElementById('scheduleSelectedText');
            if (schedTextEl) schedTextEl.textContent = dtT('planner.leave_now');
            const opts = document.getElementById('scheduleOptions');
            if (opts) opts.querySelectorAll('li').forEach(l => l.classList.toggle('active', l.dataset.value === 'now'));
            if (selectedCoords && selectedCoords.destination) updateSummaryRow();
        };

        const openDtPicker = (mode = 'depart') => {
            const sched = window._calzadaPlannedSchedule;
            if (sched && sched.targetTime && sched.targetTime.getTime() > Date.now()) {
                // Reopen on the time already chosen
                dtDay = startOfDay(sched.targetTime);
                dtMinutes = sched.targetTime.getHours() * 60 + sched.targetTime.getMinutes();
            } else {
                // Leave: about 15 minutes from now. Arrive: about an hour from now.
                const ahead = mode === 'arrive' ? 60 : 15;
                const t = new Date(Date.now() + ahead * 60 * 1000);
                const rounded = Math.ceil((t.getHours() * 60 + t.getMinutes()) / 5) * 5;
                dtDay = rounded >= 1440 ? addDays(startOfDay(t), 1) : startOfDay(t);
                dtMinutes = rounded % 1440;
            }
            if (dtDateInput) dtDateInput.hidden = true;
            syncDtTimeInput();
            renderDtDays();
            setDtMode(mode);
            dtLastFocus = document.activeElement;
            if (dtOverlay) dtOverlay.classList.add('visible');
            if (dtModal) dtModal.classList.add('visible');
            // Focus the Leave/Arrive switch, not the time box (on phones that would pop the time wheel up at once)
            setTimeout(() => {
                const first = dtPickerMode === 'arrive' ? dtArriveBtn : dtLeaveBtn;
                if (first) first.focus({ preventScroll: true });
            }, 60);
        };

        const closeDtPicker = () => {
            if (dtModal) dtModal.classList.remove('visible');
            if (dtOverlay) dtOverlay.classList.remove('visible');
            if (dtLastFocus && typeof dtLastFocus.focus === 'function') {
                try { dtLastFocus.focus({ preventScroll: true }); } catch (_) {}
            }
        };

        if (dtLeaveBtn) dtLeaveBtn.addEventListener('click', (e) => { e.preventDefault(); setDtMode('depart'); });
        if (dtArriveBtn) dtArriveBtn.addEventListener('click', (e) => { e.preventDefault(); setDtMode('arrive'); });
        if (dtMinus) dtMinus.addEventListener('click', () => shiftDtMinutes(-15));
        if (dtPlus) dtPlus.addEventListener('click', () => shiftDtMinutes(15));
        if (dtQuick) {
            dtQuick.addEventListener('click', (e) => {
                const b = e.target.closest('.dt-quick-btn');
                if (b) setDtFromNow(parseInt(b.dataset.add, 10) || 15);
            });
        }
        if (dtTimeInput) {
            const readTime = () => {
                const m = /^(\d{1,2}):(\d{2})/.exec(dtTimeInput.value || '');
                if (!m) return;
                dtMinutes = Math.min(1439, parseInt(m[1], 10) * 60 + parseInt(m[2], 10));
                updateDtSummary();
            };
            dtTimeInput.addEventListener('input', readTime);
            dtTimeInput.addEventListener('change', readTime);
        }
        if (dtDateInput) {
            dtDateInput.addEventListener('change', () => {
                const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dtDateInput.value || '');
                if (!m) return;
                const day = new Date(+m[1], +m[2] - 1, +m[3]);
                const today = startOfDay(new Date());
                if (day < today || day > addDays(today, DT_MAX_DAYS)) return;
                dtDay = day;
                dtDateInput.hidden = true; // the "Other date" button now shows the day
                renderDtDays();
                updateDtSummary();
            });
        }
        if (dtNowBtn) {
            dtNowBtn.addEventListener('click', (e) => {
                e.preventDefault();
                setLeaveNow();
                closeDtPicker();
            });
        }
        if (dtBackBtn) dtBackBtn.addEventListener('click', (e) => { e.preventDefault(); closeDtPicker(); });
        if (dtOverlay) dtOverlay.addEventListener('click', closeDtPicker);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && dtModal && dtModal.classList.contains('visible')) closeDtPicker();
        });
        window.addEventListener('calzada_lang_changed', () => {
            if (dtModal && dtModal.classList.contains('visible')) {
                renderDtDays();
                updateDtSummary();
            }
        });

        if (dtConfirmBtn) {
            dtConfirmBtn.addEventListener('click', (e) => {
                e.preventDefault();
                const targetTime = dtTarget();
                if (targetTime.getTime() <= Date.now()) {
                    updateDtSummary(); // shows "That time has already passed"
                    return;
                }

                window._calzadaPlannedSchedule = {
                    mode: dtPickerMode,
                    targetTime: targetTime
                };

                const prefix = dtPickerMode === 'depart' ? dtT('planner.depart_at_pre') : dtT('planner.arrive_by_pre');
                const timeText = formatManilaDisplayTime(targetTime);
                const tag = dtDayTag(targetTime);
                const label = tag ? `${prefix} ${timeText} · ${tag}` : `${prefix} ${timeText}`;
                const schedTextEl = document.getElementById('scheduleSelectedText');
                if (schedTextEl) schedTextEl.textContent = label;

                closeDtPicker();

                // If a route is already calculated, refresh summary
                if (selectedCoords && selectedCoords.destination) {
                    updateSummaryRow();
                }

                if (typeof window.showToast === 'function') {
                    window.showToast(dtT('planner.dt_toast_set', { label }), 'info');
                }
            });
        }

        // Schedule Dropdown Trigger
        const schedSelect = document.getElementById('scheduleSelected');
        const schedOpts = document.getElementById('scheduleOptions');
        if (schedSelect) schedSelect.addEventListener('click', () => schedOpts.classList.toggle('open'));
        if (schedOpts) {
            schedOpts.addEventListener('click', (e) => {
                const li = e.target.closest('li');
                if (li) {
                    const val = li.dataset.value;
                    schedOpts.classList.remove('open');
                    schedOpts.querySelectorAll('li').forEach(l => l.classList.remove('active'));
                    li.classList.add('active');

                    if (val === 'now') {
                        window._calzadaPlannedSchedule = null;
                        const schedText = document.getElementById('scheduleSelectedText');
                        if (schedText) schedText.textContent = li.textContent;
                        if (selectedCoords && selectedCoords.destination) {
                            updateSummaryRow();
                        }
                        return;
                    }

                    if (val === 'depart') {
                        openDtPicker('depart');
                        return;
                    }

                    if (val === 'arrive') {
                        openDtPicker('arrive');
                        return;
                    }
                }
            });
        }
        window._calzadaOpenDtPicker = openDtPicker;

        // =============================================
        // SMART TRAVEL REMINDERS UI
        // =============================================
        const remindMeBtn = document.getElementById('remindMeBtn');
        const setReminderOverlay = document.getElementById('setReminderOverlay');
        const setReminderModal = document.getElementById('setReminderModal');
        const closeSetReminderBtn = document.getElementById('closeSetReminderBtn');
        const saveReminderBtn = document.getElementById('saveReminderBtn');
        const reminderWhenOptions = document.getElementById('reminderWhenOptions');
        const reminderSignInOverlay = document.getElementById('reminderSignInOverlay');
        const reminderSignInModal = document.getElementById('reminderSignInModal');
        const closeReminderSignInBtn = document.getElementById('closeReminderSignInBtn');

        const closeSetReminder = () => {
            if (setReminderModal) setReminderModal.classList.remove('visible');
            if (setReminderOverlay) setReminderOverlay.classList.remove('visible');
        };

        const closeReminderSignIn = () => {
            if (reminderSignInModal) {
                reminderSignInModal.classList.remove('visible');
                reminderSignInModal.style.display = 'none';
            }
            if (reminderSignInOverlay) reminderSignInOverlay.classList.remove('visible');
        };

        if (closeSetReminderBtn) closeSetReminderBtn.addEventListener('click', closeSetReminder);
        if (setReminderOverlay) setReminderOverlay.addEventListener('click', closeSetReminder);
        if (closeReminderSignInBtn) closeReminderSignInBtn.addEventListener('click', closeReminderSignIn);
        if (reminderSignInOverlay) reminderSignInOverlay.addEventListener('click', closeReminderSignIn);

        if (reminderWhenOptions) {
            reminderWhenOptions.addEventListener('click', (e) => {
                const btn = e.target.closest('.reminder-opt-btn');
                if (btn && !btn.disabled) {
                    reminderWhenOptions.querySelectorAll('.reminder-opt-btn').forEach(b => b.classList.remove('active'));
                    btn.classList.add('active');
                }
            });
        }

        const openSetReminderModal = () => {
            const user = window.CalzadaAuth?.getCurrentUser();
            if (!user || user.isAnonymous) {
                if (reminderSignInOverlay) reminderSignInOverlay.classList.add('visible');
                if (reminderSignInModal) {
                    reminderSignInModal.style.display = 'block';
                    reminderSignInModal.classList.add('visible');
                }
                return;
            }

            const leaveCalc = window._calzadaLeaveCalculation;
            if (!leaveCalc || !leaveCalc.leaveAt) {
                showToast((window.t ? window.t('reminders.error_past') : null) || 'Please select a future schedule.', 'warning');
                return;
            }

            const destEl = document.getElementById('setReminderDest');
            const leaveTextEl = document.getElementById('setReminderLeaveText');
            const emailEl = document.getElementById('setReminderEmail');
            const noticeEl = document.getElementById('setReminderNotice');
            const noticeTextEl = document.getElementById('setReminderNoticeText');
            const badgeEl = document.querySelector('.reminder-channel-badge');

            if (destEl) destEl.textContent = leaveCalc.destName || 'Destination';
            if (leaveTextEl) leaveTextEl.textContent = document.getElementById('leaveTimeHintText')?.textContent || '';
            if (emailEl) emailEl.textContent = user.email || 'your account email';

            // Check email verification status: Google sign-ins count as verified
            const isGoogleUser = Array.isArray(user.providerData) && user.providerData.some(p => p.providerId === 'google.com');
            const isEmailVerified = !!user.emailVerified || isGoogleUser;

            const now = Date.now();
            const leaveMs = leaveCalc.leaveAt.getTime();
            const optBtns = reminderWhenOptions ? Array.from(reminderWhenOptions.querySelectorAll('.reminder-opt-btn')) : [];

            // Find currently active offset
            const currentlyActiveBtn = reminderWhenOptions?.querySelector('.reminder-opt-btn.active');
            const activeOffset = currentlyActiveBtn ? (parseInt(currentlyActiveBtn.dataset.offset, 10) || 0) : 10;

            const validBtns = [];
            optBtns.forEach(btn => {
                const offset = parseInt(btn.dataset.offset, 10) || 0;
                const remindMs = leaveMs - offset * 60 * 1000;
                if (remindMs <= now) {
                    btn.disabled = true;
                    btn.classList.remove('active');
                } else {
                    btn.disabled = false;
                    validBtns.push(btn);
                }
            });

            // Preselect nearest valid option:
            // If the active option is still valid, keep it.
            // Otherwise choose the valid option with the nearest offset.
            let targetBtn = validBtns.find(b => (parseInt(b.dataset.offset, 10) || 0) === activeOffset);
            if (!targetBtn && validBtns.length > 0) {
                targetBtn = validBtns.reduce((closest, curr) => {
                    const currOffset = parseInt(curr.dataset.offset, 10) || 0;
                    const closestOffset = parseInt(closest.dataset.offset, 10) || 0;
                    return Math.abs(currOffset - activeOffset) < Math.abs(closestOffset - activeOffset) ? curr : closest;
                }, validBtns[0]);
            }

            if (targetBtn) {
                optBtns.forEach(b => b.classList.remove('active'));
                targetBtn.classList.add('active');
            }

            let canSave = true;
            let noticeMsg = '';

            if (!isEmailVerified) {
                canSave = false;
                noticeMsg = (window.t ? window.t('reminders.verify_email') : null) || 'Verify your email to get reminders';
                if (badgeEl) {
                    const isTl = (window.currentLang === 'tl' || localStorage.getItem('calzada_lang') === 'tl');
                    badgeEl.textContent = isTl ? 'Hindi na-verify' : 'Unverified';
                    badgeEl.classList.add('unverified');
                }
            } else if (validBtns.length === 0) {
                canSave = false;
                noticeMsg = (window.t ? window.t('reminders.almost_time') : null) || "It's almost time to leave";
                if (badgeEl) {
                    badgeEl.textContent = 'Active';
                    badgeEl.classList.remove('unverified');
                }
            } else {
                if (badgeEl) {
                    badgeEl.textContent = 'Active';
                    badgeEl.classList.remove('unverified');
                }
            }

            if (noticeEl && noticeTextEl) {
                if (noticeMsg) {
                    noticeTextEl.textContent = noticeMsg;
                    noticeEl.style.display = 'flex';
                } else {
                    noticeTextEl.textContent = '';
                    noticeEl.style.display = 'none';
                }
            }

            if (saveReminderBtn) {
                saveReminderBtn.disabled = !canSave;
            }

            if (setReminderOverlay) setReminderOverlay.classList.add('visible');
            if (setReminderModal) setReminderModal.classList.add('visible');
        };

        window._calzadaOpenSetReminderModal = openSetReminderModal;

        window.addEventListener('calzada_lang_changed', () => {
            if (setReminderModal && setReminderModal.classList.contains('visible')) {
                const user = window.CalzadaAuth?.getCurrentUser();
                if (!user) return;
                const isGoogleUser = Array.isArray(user.providerData) && user.providerData.some(p => p.providerId === 'google.com');
                const isEmailVerified = !!user.emailVerified || isGoogleUser;
                const isTl = (window.currentLang === 'tl' || localStorage.getItem('calzada_lang') === 'tl');
                const badgeEl = document.querySelector('.reminder-channel-badge');
                const noticeTextEl = document.getElementById('setReminderNoticeText');
                const optBtns = reminderWhenOptions ? Array.from(reminderWhenOptions.querySelectorAll('.reminder-opt-btn')) : [];
                const validBtns = optBtns.filter(b => !b.disabled);

                if (!isEmailVerified) {
                    if (noticeTextEl) noticeTextEl.textContent = (window.t ? window.t('reminders.verify_email') : null) || 'Verify your email to get reminders';
                    if (badgeEl) {
                        badgeEl.textContent = isTl ? 'Hindi na-verify' : 'Unverified';
                    }
                } else if (validBtns.length === 0) {
                    if (noticeTextEl) noticeTextEl.textContent = (window.t ? window.t('reminders.almost_time') : null) || "It's almost time to leave";
                }
            }
        });

        if (remindMeBtn) {
            remindMeBtn.addEventListener('click', openSetReminderModal);
        }

        if (saveReminderBtn) {
            saveReminderBtn.addEventListener('click', async () => {
                const user = window.CalzadaAuth?.getCurrentUser();
                if (!user || user.isAnonymous) {
                    closeSetReminder();
                    return;
                }

                const isGoogleUser = Array.isArray(user.providerData) && user.providerData.some(p => p.providerId === 'google.com');
                const isEmailVerified = !!user.emailVerified || isGoogleUser;
                if (!isEmailVerified) {
                    showToast((window.t ? window.t('reminders.verify_email') : null) || 'Verify your email to get reminders', 'warning');
                    return;
                }

                const leaveCalc = window._calzadaLeaveCalculation;
                if (!leaveCalc || !leaveCalc.leaveAt) {
                    closeSetReminder();
                    return;
                }

                const activeOpt = reminderWhenOptions?.querySelector('.reminder-opt-btn.active');
                if (!activeOpt || activeOpt.disabled) {
                    showToast((window.t ? window.t('reminders.almost_time') : null) || "It's almost time to leave", 'warning');
                    return;
                }
                const offset = parseInt(activeOpt.dataset.offset, 10) || 0;
                const remindAt = new Date(leaveCalc.leaveAt.getTime() - offset * 60 * 1000);

                if (remindAt.getTime() <= Date.now()) {
                    showToast((window.t ? window.t('reminders.almost_time') : null) || "It's almost time to leave", 'warning');
                    return;
                }

                const spinner = document.getElementById('reminderSpinner');
                saveReminderBtn.disabled = true;
                if (spinner) spinner.style.display = 'inline-block';

                try {
                    if (!window.CalzadaReminders || !window.CalzadaReminders.createReminder) {
                        throw new Error('MODULE_UNAVAILABLE');
                    }

                    const lang = (localStorage.getItem('calzada_lang') === 'tl') ? 'tl' : 'en';

                    const isWalk = leaveCalc.mode === 'walk';
                    let fareReg = isWalk ? 0 : Number(leaveCalc.fareRegular ?? leaveCalc.fare ?? 0);
                    let fareDisc = isWalk ? 0 : Number(leaveCalc.fareDiscounted ?? 0);
                    if (!isWalk && fareReg > 0 && fareDisc <= 0) {
                        fareDisc = Math.round(fareReg * 0.8 * 4) / 4;
                    }

                    await window.CalzadaReminders.createReminder({
                        destName: leaveCalc.destName,
                        destLat: leaveCalc.destCoords ? leaveCalc.destCoords[0] : 0,
                        destLng: leaveCalc.destCoords ? leaveCalc.destCoords[1] : 0,
                        originLabel: leaveCalc.originLabel || 'My Location',
                        mode: leaveCalc.mode || 'jeepney',
                        leaveAt: leaveCalc.leaveAt,
                        arriveBy: leaveCalc.arriveAt,
                        remindAt: remindAt,
                        fareRegular: fareReg,
                        fareDiscounted: fareDisc,
                        lang: lang
                    });

                    closeSetReminder();
                    const timeStr = formatManilaDisplayTime(remindAt);
                    showToast(t('reminders.toast_saved', { time: timeStr }) || `Reminder set! We'll email you at ${timeStr}.`, 'success');
                } catch (err) {
                    console.error('Failed to create reminder:', err);
                    if (err.message === 'LIMIT_REACHED') {
                        showToast(t('reminders.error_limit') || 'Maximum of 10 scheduled reminders reached.', 'warning');
                    } else if (err.message === 'TIME_IN_PAST') {
                        showToast(t('reminders.error_past') || 'Reminder time must be in the future.', 'warning');
                    } else {
                        showToast(t('reminders.error_save') || "Couldn't save reminder. Try again.", 'error');
                    }
                } finally {
                    saveReminderBtn.disabled = false;
                    if (spinner) spinner.style.display = 'none';
                }
            });
        }

        // Chatbot Trigger
        const drawerRoutieBtn = document.getElementById('drawerRoutieLink');
        if (drawerRoutieBtn) {
            drawerRoutieBtn.addEventListener('click', () => {
                toggleDrawer(false);
                if (typeof window.openChat === 'function') {
                    window.openChat();
                } else {
                    const cw = document.getElementById('chatWindow');
                    if (cw) cw.classList.add('open');
                }
            });
        }
        const closeChatBtn = document.getElementById('closeChatBtn');
        if (closeChatBtn) {
            closeChatBtn.addEventListener('click', () => {
                if (typeof window.closeChat === 'function') {
                    window.closeChat();
                } else {
                    const cw = document.getElementById('chatWindow');
                    if (cw) cw.classList.remove('open');
                }
            });
        }

        // =============================================
        // ACTIVE JOURNEY FROM BEFORE A RELOAD
        // =============================================
        // A journey that is still running (saved in this tab, started under 3 hours ago) comes back
        // exactly as it was and wins over URL parameters and the defaults. Ended and cancelled
        // journeys are already removed; older or unreadable ones are removed here.
        const JOURNEY_RESTORE_MAX_AGE_MS = 3 * 60 * 60 * 1000;
        const savedActiveJourney = (() => {
            let state = null;
            try { state = JSON.parse(sessionStorage.getItem(STORAGE_KEY) || 'null'); } catch (_) { state = null; }
            if (!state || !state.isJourneyActive) return null;
            const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
            const startedAt = Number.isFinite(state.startedAt) ? state.startedAt : state.savedAt;
            const ageMs = Date.now() - startedAt;
            if (!(ageMs >= 0 && ageMs < JOURNEY_RESTORE_MAX_AGE_MS) || !isPoint(state.origin) || !isPoint(state.destination)) {
                try { sessionStorage.removeItem(STORAGE_KEY); } catch (_) {}
                return null;
            }
            return state;
        })();

        // =============================================
        // URL PARAMETERS LOGIC
        // =============================================
        // URL PARAMETERS — runs regardless of earlier errors. Skipped while an active journey is
        // restored: the URL still holds the link the planner was opened with.
        try {
            const urlParams = new URLSearchParams(savedActiveJourney ? '' : window.location.search);
            if (urlParams.get('resume') === '1') {
                resumePendingRoute();
            } else {
            // URLSearchParams.get automatically decodes, so no decodeURIComponent needed
            const destName = urlParams.get('destName') || urlParams.get('dest') || '';
            const destLat = parseFloat(urlParams.get('destLat') || urlParams.get('dlat') || '');
            const destLng = parseFloat(urlParams.get('destLng') || urlParams.get('dlng') || '');

            // Origin parameters (e.g. from index.html "Near Me" or direct origin links)
            const origName = urlParams.get('originName') || urlParams.get('origName') || urlParams.get('origin') || '';
            const origLat = parseFloat(urlParams.get('originLat') || urlParams.get('origLat') || urlParams.get('olat') || '');
            const origLng = parseFloat(urlParams.get('originLng') || urlParams.get('origLng') || urlParams.get('olng') || '');

            const hasValidDestCoords = !isNaN(destLat) && !isNaN(destLng) && destLat !== 0 && destLng !== 0;
            const hasValidOrigCoords = !isNaN(origLat) && !isNaN(origLng) && origLat !== 0 && origLng !== 0;

            if (origName || hasValidOrigCoords) {
                originPlaceName = origName || 'Selected Origin';
                if (hasValidOrigCoords) {
                    selectedCoords.origin = [origLat, origLng];
                    if (originMarker) { originMarker.remove(); originMarker = null; }
                    const oEl = document.createElement('div');
                    oEl.innerHTML = `<svg width="28" height="36" viewBox="0 0 28 36" fill="none" xmlns="http://www.w3.org/2000/svg">
                        <path d="M14 0C6.268 0 0 6.268 0 14c0 8.75 14 22 14 22S28 22.75 28 14C28 6.268 21.732 0 14 0z" fill="#3b82f6"/>
                        <circle cx="14" cy="14" r="6" fill="white"/>
                    </svg>`;
                    originMarker = new maplibregl.Marker({
                        element: oEl.firstElementChild || oEl,
                        anchor: 'bottom'
                    }).setLngLat([origLng, origLat]).addTo(map);
                }
            }

            if (destName || hasValidDestCoords) {
                if (hasValidDestCoords) {
                    selectedCoords.destination = [destLat, destLng];
                    destPlaceName = destName || 'Selected Destination';

                    // Match place in shared data to align name and metadata exactly as if chosen from search
                    const allKnown = (typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES) && window.FALLBACK_PLACES.length)
                        ? window.FALLBACK_PLACES
                        : ((typeof CALAMBA_PLACES_FALLBACK !== 'undefined' && Array.isArray(CALAMBA_PLACES_FALLBACK)) ? CALAMBA_PLACES_FALLBACK : []);
                    // Match by name first. Several places share one building (same coordinates),
                    // so a coordinate match only counts when no name was given and exactly one place is there.
                    const byName = destName
                        ? allKnown.find(p => p.name === destName || p.title === destName || p.slug === destName)
                        : null;
                    const atCoords = byName ? [] : allKnown.filter(p =>
                        p.lat && p.lng && Math.abs(p.lat - destLat) < 0.0001 && Math.abs(p.lng - destLng) < 0.0001);
                    const matchedPlace = byName || (!destName && atCoords.length === 1 ? atCoords[0] : null);
                    if (matchedPlace && matchedPlace.name) {
                        destPlaceName = matchedPlace.name;
                    }

                    // Update UI fields & helper text now that selectedCoords.destination is set
                    updateODDisplay();

                    if (destMarker) { destMarker.remove(); destMarker = null; }
                    createDestMarker(selectedCoords.destination);

                    map.flyTo({ center: [destLng, destLat], zoom: 16 });
                    setTimeout(() => map.resize(), 300);

                    // If origin is already present, calculate route immediately; otherwise focus and open origin picker
                    if (selectedCoords.origin && selectedCoords.destination) {
                        executeRouteQuery();
                    } else {
                        setTimeout(() => {
                            const origField = document.getElementById('openOriginModal');
                            if (origField) origField.focus();
                            openLocationModal('origin');
                        }, 400);
                    }
                } else {
                    destPlaceName = destName || 'Selected Destination';
                    updateODDisplay();

                    // Fallback: Name only, no coordinates (legacy / external links)
                    // Automatically resolve destination and then ask for origin
                    activeSelectingField = 'destination';

                    // Slug mapping for in-scope establishments. Coordinates are resolved dynamically
                    // from shared verified places data (places-shared.js) so a fix in places.json applies everywhere.
                    const PLACE_FINDER_SLUGS = {
                        "barangay uno hall, calamba city": "barangay-uno-hall",
                        "barangay uno hall": "barangay-uno-hall",
                        "card sme bank – calamba branch": "card-sme-bank",
                        "card sme bank": "card-sme-bank",
                        "creekside halang": "creekside-halang",
                        "d & a": "d-and-q",
                        "d & q": "d-and-q",
                        "d and q": "d-and-q",
                        "d' fresco": "d-fresco",
                        "d fresco": "d-fresco",
                        "dear hotpot – unlimited japanese hotpot": "dear-hotpot",
                        "dear hotpot": "dear-hotpot",
                        "ding hao": "ding-hao",
                        "halang elementary school": "halang-elementary",
                        "jollibee – real, calamba city": "jollibee-real",
                        "jollibee real": "jollibee-real",
                        "krav cafe": "krav-cafe",
                        "mang inasal – halang, calamba": "mang-inasal-halang",
                        "mang inasal halang": "mang-inasal-halang",
                        "mariz food town": "mariz-food-town",
                        "morales bercasio": "morales-bercasio",
                        "news star": "news-star",
                        "puregold – halang, calamba": "puregold-halang",
                        "puregold halang": "puregold-halang",
                        "rj auto shop": "rj-auto-shop",
                        "rsm lutong bahay – real, calamba": "rsm-lutong-bahay",
                        "rsm lutong bahay": "rsm-lutong-bahay",
                        "saint benilde international school (calamba), inc.": "saint-benilde",
                        "saint benilde international school": "saint-benilde",
                        "sm": "sm-city-calamba",
                        "sm city": "sm-city-calamba",
                        "sm mall": "sm-city-calamba",
                        "sm calamba": "sm-city-calamba",
                        "sm city calamba": "sm-city-calamba",
                        "sm-calamba": "sm-city-calamba",
                        "sm-city-calamba": "sm-city-calamba",
                        "sm city calamba transport terminal": "sm-transport-term",
                        "sm transport terminal": "sm-transport-term",
                        "sm terminal 2": "sm-transport-term",
                        "sm terminal 1": "sm-calamba-inner-rd-terminal",
                        "sm calamba inner rd terminal": "sm-calamba-inner-rd-terminal",
                        "sm calamba inner road terminal": "sm-calamba-inner-rd-terminal",
                        "sm inner rd terminal": "sm-calamba-inner-rd-terminal",
                        "sm inner road terminal": "sm-calamba-inner-rd-terminal",
                        "sti college - calamba": "sti-calamba",
                        "sti college calamba": "sti-calamba",
                        "teng-teng's": "teng-tengs",
                        "teng-tengs": "teng-tengs",
                        "ton-ton's sisig": "ton-tons-sisig",
                        "ton-tons sisig": "ton-tons-sisig",
                        "uncle john's": "uncle-johns",
                        "uncle johns": "uncle-johns",
                        "wilcon depot calamba": "wilcon-depot",
                        "wilcon depot": "wilcon-depot"
                    };

                    const lowerName = destName.toLowerCase().trim();
                    const cleanNorm = lowerName.replace(/[^a-z0-9]/g, '');

                    let matchedSlug = PLACE_FINDER_SLUGS[lowerName];
                    if (!matchedSlug) {
                        const foundKey = Object.keys(PLACE_FINDER_SLUGS).find(k => k.replace(/[^a-z0-9]/g, '') === cleanNorm);
                        if (foundKey) matchedSlug = PLACE_FINDER_SLUGS[foundKey];
                    }

                    // Look up coordinates from shared verified places dataset by slug or normalized name
                    let matchedCoords = null;
                    const sharedPool = (typeof window !== 'undefined' && Array.isArray(window.FALLBACK_PLACES) && window.FALLBACK_PLACES.length > 0)
                        ? window.FALLBACK_PLACES
                        : ((typeof pickerKnownPlaces !== 'undefined' && pickerKnownPlaces.length > 0) ? pickerKnownPlaces : CALAMBA_PLACES_FALLBACK);

                    if (matchedSlug) {
                        const sp = sharedPool.find(p => (p.slug && p.slug.toLowerCase() === matchedSlug) || (p.id && String(p.id).toLowerCase() === matchedSlug));
                        if (sp && sp.lat != null && sp.lng != null) {
                            matchedCoords = [Number(sp.lat), Number(sp.lng)];
                        }
                    }

                    if (!matchedCoords) {
                        const spByName = sharedPool.find(p => {
                            if (!p.name) return false;
                            const pNorm = p.name.toLowerCase().trim();
                            return pNorm === lowerName || pNorm.replace(/[^a-z0-9]/g, '') === cleanNorm;
                        });
                        if (spByName && spByName.lat != null && spByName.lng != null) {
                            matchedCoords = [Number(spByName.lat), Number(spByName.lng)];
                        }
                    }

                    if (matchedCoords) {
                        // Exact match found in local dictionary
                        selectLocation(destName, matchedCoords);
                        if (!selectedCoords.origin) {
                            setTimeout(() => openLocationModal('origin'), 500);
                        }
                    } else {
                        // Fallback to ESRI geocoder if place name is custom/unknown
                        const fallbackCoords = [14.2045, 121.1641]; // Calamba center fallback
                        const esriUrl = `https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?SingleLine=${encodeURIComponent(destName)}&location=121.1641,14.2045&distance=50000&countryCode=PHL&maxLocations=1&f=json`;

                        fetch(esriUrl)
                            .then(res => res.json())
                            .then(data => {
                                if (data.candidates && data.candidates.length > 0) {
                                    selectLocation(destName, [data.candidates[0].location.y, data.candidates[0].location.x]);
                                } else {
                                    selectLocation(destName, fallbackCoords);
                                }
                                if (!selectedCoords.origin) {
                                    setTimeout(() => openLocationModal('origin'), 500);
                                }
                            })
                            .catch(() => {
                                selectLocation(destName, fallbackCoords);
                                if (!selectedCoords.origin) {
                                    setTimeout(() => openLocationModal('origin'), 500);
                                }
                            });
                    }
                }
            }
            }
        } catch (urlErr) {
            console.error('URL param error:', urlErr);
        }


        const switchActiveMode = async (newMode) => {
            if (selectedMode === newMode) return;
            userExplicitMode = true; noJeepOverride = false;
            selectedMode = newMode;
            setModeUI(newMode);

            const journeyOn = isTrackingArrival && document.body.classList.contains('navigation-active');
            // Mid-journey: plan the new mode from where you are now, not from where the trip began
            if (journeyOn && lastFixAt > 0 && currentLocation && selectedCoords.origin) {
                const awayM = getHaversineDist(currentLocation.lat, currentLocation.lng, selectedCoords.origin[0], selectedCoords.origin[1]) * 1000;
                if (awayM > 60) selectedCoords.origin = [currentLocation.lat, currentLocation.lng];
            }

            // Trigger full route recalculation per mode. During a journey the estimate waits for the
            // new route: the selected mode changes before the route does, and mixing the two gave a
            // wrong time (and an arrival time equal to the start time in the route list).
            if (journeyOn) { liveEtaPaused = true; activeLegIndex = 0; }
            try {
                await executeRouteQuery();
            } finally {
                liveEtaPaused = false;
            }

            if (journeyOn && document.body.classList.contains('navigation-active')) {
                activeLegIndex = 0;
                lastMatchedSegmentIndex = 0;
                if (deviationTimer) { clearTimeout(deviationTimer); deviationTimer = null; }
                resetLiveEta();
                liveEtaTick(lastFixAt > 0 && currentLocation ? { lat: currentLocation.lat, lng: currentLocation.lng, speed: currentGpsSpeed } : undefined);
                renderItinerary(); // arrival time from the new estimate
                updatePillFareUI();
                syncNavDisplays(Date.now() - lastMovementTimestamp);
                const pillLegs = document.getElementById('pillItineraryLegs');
                const mainLegs = document.getElementById('itineraryLegs');
                if (pillLegs && mainLegs) pillLegs.innerHTML = mainLegs.innerHTML;
                saveJourneyState();
            }
        };

        // =============================================
        // SESSION RECOVERY — restore the journey or last route on reload
        // =============================================
        // An active journey resumes straight into navigation with everything it had: origin
        // (label and coordinates), destination, mode, route legs, boarding point, start time,
        // journey id and current step. Location fixes after this only move the dot and the camera.
        const isSavedLeg = (leg) => !!leg && Array.isArray(leg.coordinates) && Array.isArray(leg.steps) && Number.isFinite(leg.distance);
        // Restores the route history entry saved with the journey or preview (see saveJourneyState)
        const restoreRouteHistoryState = (state) => {
            const h = state && state.history;
            if (!h || typeof h.id !== 'string' || !/^[A-Za-z0-9]{1,40}$/.test(h.id)) return;
            if (!['planned', 'started'].includes(h.status)) return;
            currentRouteHistoryId = h.id;
            currentRouteHistoryStatus = h.status;
            currentRouteHistoryDest = typeof h.dest === 'string' ? h.dest : null;
            currentRouteHistoryMode = h.mode === 'walk' ? 'walk' : 'jeepney';
            currentRouteHistoryOrigin = typeof h.origin === 'string' ? h.origin : null;
            // A reload of the same plan keeps its entry instead of adding a new one
            currentRouteHistoryPlannedAtMs = h.status === 'planned' ? Date.now() : (Number.isFinite(h.plannedAtMs) ? h.plannedAtMs : 0);
        };

        const resumeSavedJourney = (state) => {
            restoreRouteHistoryState(state);
            selectedCoords.origin = state.origin;
            selectedCoords.destination = state.destination;
            originPlaceName = state.originName || '';
            destPlaceName = state.destName || '';
            selectedMode = state.selectedMode === 'walking' ? 'walking' : 'jeepney';
            userExplicitMode = true; noJeepOverride = false; // no distance-based mode switch, also if the route is fetched again
            journeyStartedAt = Number.isFinite(state.startedAt) ? state.startedAt : null;
            journeyId = typeof state.journeyId === 'string' && /^[A-Za-z0-9]{20}$/.test(state.journeyId) ? state.journeyId : null;
            isTrackingArrival = true; // from here on the preview replan never moves the origin
            setModeUI(selectedMode);
            // Walking, waiting or riding as before the reload (applied when the journey state starts)
            journeyRestore = (state.journey && typeof state.journey.state === 'string') ? state.journey : null;
            journeyWaitedMin = Number.isFinite(state.waitedMin) ? state.waitedMin : null;
            if (Number.isFinite(state.walkKph) && state.walkKph >= 2.5 && state.walkKph <= 7) liveEtaWalkKph = state.walkKph;
            liveTrafficKph = (state.trafficKph && typeof state.trafficKph.key === 'string' && Number.isFinite(state.trafficKph.kph)) ? state.trafficKph : null;

            const resumeNavigation = () => {
                startActiveJourneyUI();
                startCompassListening();
                startLiveTracking();
                // startLiveTracking begins at the first step and leg: put back where the journey was
                const steps = window.activeRouteSteps || [];
                activeLegIndex = selectedMode === 'walking' ? 0 : Math.min(Math.max(state.activeLegIndex | 0, 0), 1);
                window.currentStepIndex = Math.min(Math.max(state.currentStepIndex | 0, 0), Math.max(steps.length - 1, 0));
                updateGuideStepsUI();
                saveJourneyState();
                map.resize();
                showToast(t('planner.toast_resuming').replace('{dest}', state.destName || t('planner.toast_destination')), 'info');
            };

            const route = state.route || {};
            const stats = state.stats || {};
            const hasSavedRoute = isSavedLeg(route.walk) && isSavedLeg(route.transit)
                && (route.walk.coordinates.length >= 2 || route.transit.coordinates.length >= 2)
                && ['walkDist', 'walkDur', 'transitDist', 'transitDur', 'fare'].every(k => Number.isFinite(stats[k]));
            if (hasSavedRoute) {
                // Redraw the saved route: no request to the routing servers
                walkRouteGeojson = route.walk;
                transitRouteGeojson = route.transit;
                window.walkRouteGeojson = walkRouteGeojson;
                window.transitRouteGeojson = transitRouteGeojson;
                currentWalkDist = stats.walkDist;
                currentWalkDur = stats.walkDur;
                currentTransitDist = stats.transitDist;
                currentTransitDur = stats.transitDur;
                currentFare = stats.fare;
                currentWaitMin = Number.isFinite(route.transit.waitMin) ? route.transit.waitMin : Math.round(BOARDING_BUFFER_SEC / 60);
                currentWaitRange = route.transit.wait && Number.isFinite(route.transit.wait.typicalMin) ? route.transit.wait : null;
                pendingTransfer = (state.transfer && state.transfer.jeep && Array.isArray(state.transfer.jeep.coords)) ? state.transfer : null;
                priorTrip = (state.prior && Array.isArray(state.prior.legs)) ? state.prior : null;
                terminalTrip = (state.terminal && Array.isArray(state.terminal.choices)) ? state.terminal : null;
                terminalPinned = (state.terminalPinned && state.terminalPinned.stopId) ? state.terminalPinned : null;
                window.finalWalkRouteGeojson = transitRouteGeojson.finalWalk || null;
                updateRouteSource('next-transit-route', pendingTransfer ? pendingTransfer.jeep.coords.map(c => [c[1], c[0]]) : []);
                ensureOriginMarker();
                ensureDestMarker();
                drawRoutes(walkRouteGeojson.coordinates, transitRouteGeojson.coordinates, transitRouteGeojson.finalWalk?.coordinates);
                drawTransitMarkers();
                updateSummaryRow();
                updatePillFareUI();
                renderItinerary();
                renderPlannerState();
                resumeNavigation();
            } else {
                // Saved before the route was kept: fetch it once, with the same origin and mode
                executeRouteQuery().then(resumeNavigation).catch((e) => {
                    console.error('Journey restore failed:', e);
                    showToast(t('planner.toast_resume_failed'), 'error');
                });
            }
        };

        (() => {
            if (savedActiveJourney) {
                resumeSavedJourney(savedActiveJourney);
                return;
            }

            // No active journey: bring back the last route preview (as before), unless this page was
            // opened with a route link: then the link's trip wins over the stale preview
            try {
                const params = new URL(window.location.href).searchParams;
                if (ROUTE_URL_PARAMS.some(k => params.has(k))) return;
            } catch (_) { /* URL API unavailable: fall back to the saved preview */ }
            const raw = sessionStorage.getItem('calzada_journey');
            if (!raw) return;
            let state;
            try { state = JSON.parse(raw); } catch (e) { return; }
            const ageMs = Date.now() - (state.savedAt || 0);
            if (state.isJourneyActive || ageMs > 7200000) { sessionStorage.removeItem('calzada_journey'); return; } // >2h old
            if (!state.origin || !state.destination) return;

            // Build recovery banner
            const banner = document.createElement('div');
            banner.id = 'recoveryBanner';
            banner.innerHTML = `
            <span class="recovery-banner-text"></span>
            <button id="recoveryDismissBtn" type="button">×</button>
        `;
            // Texts follow the site language, also when it is switched while the banner shows
            const setBannerTexts = () => {
                banner.querySelector('.recovery-banner-text').textContent = t('planner.route_restored_banner');
                const dismiss = banner.querySelector('#recoveryDismissBtn');
                dismiss.title = t('planner.route_restored_dismiss');
                dismiss.setAttribute('aria-label', t('planner.route_restored_dismiss'));
            };
            setBannerTexts();
            window.addEventListener('calzada_lang_changed', setBannerTexts);
            banner.style.cssText = [
                'position:fixed', 'bottom:90px', 'left:50%', 'transform:translateX(-50%)',
                'background:rgba(30,41,59,0.95)', 'color:#f8fafc', 'padding:10px 18px',
                'border-radius:12px', 'font-size:0.88rem', 'z-index:9999',
                'display:flex', 'align-items:center', 'gap:12px',
                'box-shadow:0 4px 20px rgba(0,0,0,0.3)', 'backdrop-filter:blur(8px)'
            ].join(';');
            banner.querySelector('#recoveryDismissBtn').style.cssText =
                'background:none;border:none;color:#94a3b8;font-size:1.1rem;cursor:pointer;padding:0 4px;line-height:1;';
            document.body.appendChild(banner);

            const dismissBanner = () => {
                window.removeEventListener('calzada_lang_changed', setBannerTexts);
                banner.remove();
            };
            banner.querySelector('#recoveryDismissBtn').addEventListener('click', () => {
                sessionStorage.removeItem('calzada_journey');
                dismissBanner();
            });

            journeyStartedAt = null;
            journeyId = null;
            restoreRouteHistoryState(state);

            // Restore OD state
            selectedCoords.origin = state.origin;
            selectedCoords.destination = state.destination;
            originPlaceName = state.originName || '';
            destPlaceName = state.destName || '';
            selectedMode = (state.selectedMode === 'walking' ? 'walking' : 'jeepney');
            // Keep the mode saved with the preview (no re-pick by distance), as the journey restore does.
            // Previews saved without a mode keep the distance-based choice.
            if (state.selectedMode === 'walking' || state.selectedMode === 'jeepney') {
                userExplicitMode = true; noJeepOverride = false;
                setModeUI(selectedMode);
            }
            updateODDisplay();

            // Re-fetch fresh OSRM route for the preview
            executeRouteQuery().then(() => {
                dismissBanner();
                showToast(t('planner.toast_route_restored'), 'success');
            }).catch(() => {
                sessionStorage.removeItem(STORAGE_KEY);
                dismissBanner();
            });
        })();


    }, 0);
});