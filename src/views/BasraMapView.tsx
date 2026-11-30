import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import type { FeatureCollection, Point } from 'geojson';
import { Protocol } from 'pmtiles';
import {
  AlertTriangle,
  ChevronLeft,
  Compass,
  Crosshair,
  Info,
  Layers,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import type {
  DirectoryStats,
  EnrichedRecord,
  LocationQuality,
  MainCategoryId,
} from '../types/directory';
import { BASRA_AREAS } from '../data/basraGeo';
import { CATEGORY_DEFINITIONS, CATEGORY_MAP } from '../utils/classifier';
import { formatArabicNumber, formatPhoneDisplay, normalizeArabic } from '../utils/arabic';
import { extractValidWhatsAppNumbers } from '../utils/whatsapp';
import {
  buildDirectoryMapGeoJson,
  createCategoryMarkerImage,
  loadAndVerifyLocalBasraMap,
  LOCAL_RTL_PLUGIN_PATH,
  LOCAL_WORKER_PATH,
  type MapLocationGroup,
} from '../utils/offlineMap';

interface BasraMapViewProps {
  records: EnrichedRecord[];
  stats: DirectoryStats;
  focusedRecordId: string | null;
  customGeoJsonFeatures?: FeatureCollection | null;
  mapSettings?: {
    defaultCenterKey: string;
    defaultZoom: number;
    showExactMarkers: boolean;
    showApproximateMarkers: boolean;
    showAreaLabels: boolean;
  };
  onClearFocusedRecord: () => void;
  onSelectRecord: (recordId: string) => void;
  onOpenWhatsApp: (record: EnrichedRecord, phone: string) => void;
  onOpenDirectory: () => void;
}

// MapLibre uses [lng, lat] order — centered directly on Basra City (Ashar, Breiha, Jazair, Shatt al-Arab)
const BASRA_CITY_CENTER: [number, number] = [47.826, 30.508];
const BASRA_CITY_ZOOM = 12.6;
const BASRA_GOV_CENTER: [number, number] = [47.79, 30.52];
const BASRA_GOV_ZOOM = 9.5;
const BASRA_MAX_BOUNDS: [[number, number], [number, number]] = [
  [46.55, 29.85],
  [48.68, 31.25],
];

function resolveConfiguredCenter(centerKey?: string): [number, number] {
  if (!centerKey || centerKey === 'basra-city') return BASRA_CITY_CENTER;
  if (centerKey === 'basra-gov') return BASRA_GOV_CENTER;
  const area = BASRA_AREAS.find((a) => a.id === centerKey);
  return area ? [area.center[1], area.center[0]] : BASRA_CITY_CENTER;
}

// Singleton PMTiles protocol & local RTL text plugin registration
let pmtilesProtocolInstance: Protocol | null = null;
let rtlPluginRegistered = false;

function ensureMapLibreLocalProtocols(): Protocol {
  if (typeof window !== 'undefined') {
    maplibregl.setWorkerUrl(`${window.location.origin}${LOCAL_WORKER_PATH}`);
  }
  if (!pmtilesProtocolInstance) {
    pmtilesProtocolInstance = new Protocol();
    maplibregl.addProtocol('pmtiles', pmtilesProtocolInstance.tile);
  }
  if (!rtlPluginRegistered && typeof window !== 'undefined') {
    rtlPluginRegistered = true;
    try {
      const status = maplibregl.getRTLTextPluginStatus();
      if (status === 'unavailable') {
        void maplibregl.setRTLTextPlugin(
          `${window.location.origin}${LOCAL_RTL_PLUGIN_PATH}`,
          false
        );
      }
    } catch {
      // Already registered by a prior render
    }
  }
  return pmtilesProtocolInstance;
}

const EMPTY_FEATURE_COLLECTION: FeatureCollection<Point> = {
  type: 'FeatureCollection',
  features: [],
};

export const BasraMapView: React.FC<BasraMapViewProps> = ({
  records,
  stats,
  focusedRecordId,
  customGeoJsonFeatures,
  mapSettings,
  onClearFocusedRecord,
  onSelectRecord,
  onOpenWhatsApp,
  onOpenDirectory,
}) => {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const groupsByKeyRef = useRef<Map<string, MapLocationGroup>>(new Map());

  const initialCenter = useMemo(
    () => resolveConfiguredCenter(mapSettings?.defaultCenterKey),
    [mapSettings?.defaultCenterKey]
  );
  const initialZoom = mapSettings?.defaultZoom ?? BASRA_CITY_ZOOM;

  const [mapStatus, setMapStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [mapErrorAr, setMapErrorAr] = useState<string | null>(null);

  const [selectedCategory, setSelectedCategory] = useState<MainCategoryId | 'all'>('all');
  const [selectedAreaId, setSelectedAreaId] = useState<string>('all');
  const [precisionFilter, setPrecisionFilter] = useState<'all' | 'exact' | 'approximate'>(() => {
    if (mapSettings && !mapSettings.showApproximateMarkers && mapSettings.showExactMarkers) {
      return 'exact';
    }
    if (mapSettings && !mapSettings.showExactMarkers && mapSettings.showApproximateMarkers) {
      return 'approximate';
    }
    return 'all';
  });
  const [mapQuery, setMapQuery] = useState('');
  const [activeRecordId, setActiveRecordId] = useState<string | null>(focusedRecordId);
  const [activeGroupKey, setActiveGroupKey] = useState<string | null>(null);
  const [groupFilterText, setGroupFilterText] = useState('');
  const [showLegend, setShowLegend] = useState(false);

  // Sync focused record when navigating from RecordDetailView
  useEffect(() => {
    if (focusedRecordId) {
      setActiveRecordId(focusedRecordId);
      setActiveGroupKey(null);
      setSelectedCategory('all');
      setSelectedAreaId('all');
      setPrecisionFilter('all');
      setMapQuery('');
    }
  }, [focusedRecordId]);

  // Only records with verified or reliably matched neighborhood coordinates appear on the map
  const mappedRecords = useMemo(
    () =>
      records.filter(
        (r) =>
          r.metadata.locationQuality !== 'unavailable' &&
          typeof r.metadata.lat === 'number' &&
          typeof r.metadata.lng === 'number'
      ),
    [records]
  );

  const supportedCategories = useMemo(() => {
    const counts = new Map<MainCategoryId, number>();
    for (const r of mappedRecords) {
      counts.set(r.metadata.mainCategory, (counts.get(r.metadata.mainCategory) ?? 0) + 1);
    }
    return CATEGORY_DEFINITIONS.filter((c) => (counts.get(c.id) ?? 0) > 0).map((c) => ({
      ...c,
      mappedCount: counts.get(c.id) ?? 0,
    }));
  }, [mappedRecords]);

  const areasWithCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const r of mappedRecords) {
      if (r.metadata.areaId) {
        counts.set(r.metadata.areaId, (counts.get(r.metadata.areaId) ?? 0) + 1);
      }
    }
    return BASRA_AREAS.filter((a) => (counts.get(a.id) ?? 0) > 0)
      .map((a) => ({ ...a, count: counts.get(a.id) ?? 0 }))
      .sort((a, b) => b.count - a.count);
  }, [mappedRecords]);

  // Basra neighborhood search quick-jump matches
  const matchingNeighborhoods = useMemo(() => {
    const q = normalizeArabic(mapQuery);
    if (q.length < 2) return [];
    return BASRA_AREAS.filter(
      (a) =>
        normalizeArabic(a.nameAr).includes(q) ||
        normalizeArabic(a.districtAr).includes(q) ||
        a.aliases.some((al) => normalizeArabic(al).includes(q))
    ).slice(0, 6);
  }, [mapQuery]);

  const filteredMapRecords = useMemo(() => {
    const normQ = normalizeArabic(mapQuery);
    const digitsQ = mapQuery.replace(/\D/g, '');
    return mappedRecords.filter((r) => {
      if (selectedCategory !== 'all' && r.metadata.mainCategory !== selectedCategory) return false;
      if (selectedAreaId !== 'all' && r.metadata.areaId !== selectedAreaId) return false;
      if (precisionFilter !== 'all' && r.metadata.locationQuality !== precisionFilter) return false;
      if (normQ) {
        const textMatch = r.searchBlob.includes(normQ);
        const phoneMatch = digitsQ.length >= 3 && r.phoneDigitsBlob.includes(digitsQ);
        if (!textMatch && !phoneMatch) return false;
      }
      return true;
    });
  }, [mappedRecords, selectedCategory, selectedAreaId, precisionFilter, mapQuery]);

  // Build geographically honest GeoJSON layers (zero fabricated offsets)
  const mapGeoJson = useMemo(
    () => buildDirectoryMapGeoJson(filteredMapRecords),
    [filteredMapRecords]
  );

  useEffect(() => {
    groupsByKeyRef.current = mapGeoJson.groupsByKey;
  }, [mapGeoJson]);

  const activeRecord = useMemo(
    () => (activeRecordId ? records.find((r) => r.id === activeRecordId) ?? null : null),
    [activeRecordId, records]
  );

  const activeGroup = useMemo(
    () => (activeGroupKey ? mapGeoJson.groupsByKey.get(activeGroupKey) ?? null : null),
    [activeGroupKey, mapGeoJson]
  );

  const filteredGroupRecords = useMemo(() => {
    if (!activeGroup) return [];
    const q = normalizeArabic(groupFilterText);
    const digits = groupFilterText.replace(/\D/g, '');
    if (!q && digits.length < 3) return activeGroup.records;
    return activeGroup.records.filter(
      (r) =>
        (q && r.searchBlob.includes(q)) || (digits.length >= 3 && r.phoneDigitsBlob.includes(digits))
    );
  }, [activeGroup, groupFilterText]);

  // Initialize MapLibre GL JS + locally bundled OpenStreetMap Basra PMTiles
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container) return;

    let cancelled = false;
    let mapInstance: maplibregl.Map | null = null;

    const init = async () => {
      setMapStatus('loading');
      setMapErrorAr(null);

      const protocol = ensureMapLibreLocalProtocols();
      const loaded = await loadAndVerifyLocalBasraMap(window.location.origin);

      if (cancelled) return;

      if (!loaded.ok) {
        setMapStatus('unavailable');
        setMapErrorAr(loaded.reasonAr);
        return;
      }

      protocol.add(loaded.pmtilesArchive);

      try {
        mapInstance = new maplibregl.Map({
          container,
          style: loaded.style,
          center: initialCenter,
          zoom: initialZoom,
          minZoom: 8.5,
          maxZoom: 17.5,
          maxBounds: BASRA_MAX_BOUNDS,
          attributionControl: false,
          dragRotate: false,
          pitchWithRotate: false,
          fadeDuration: 0,
        });

        mapInstance.addControl(
          new maplibregl.AttributionControl({
            compact: false,
            customAttribution: '© OpenStreetMap contributors (ODbL) · خريطة محلية بدون إنترنت',
          }),
          'bottom-left'
        );

        mapInstance.once('style.load', () => {
          if (cancelled || !mapInstance) return;

          // Register crisp local Canvas icons for every medical category
          for (const cat of CATEGORY_DEFINITIONS) {
            const imgId = `cat-${cat.id}`;
            if (!mapInstance.hasImage(imgId)) {
              const rendered = createCategoryMarkerImage(cat.markerColor, cat.id);
              if (rendered) {
                mapInstance.addImage(imgId, rendered, { pixelRatio: 2 });
              }
            }
          }

          // Optional user-imported local GeoJSON overlay
          mapInstance.addSource('custom-geojson', {
            type: 'geojson',
            data: EMPTY_FEATURE_COLLECTION,
          });
          mapInstance.addLayer({
            id: 'custom-geojson-fill',
            type: 'fill',
            source: 'custom-geojson',
            filter: ['==', '$type', 'Polygon'],
            paint: {
              'fill-color': '#0D9488',
              'fill-opacity': 0.14,
            },
          });
          mapInstance.addLayer({
            id: 'custom-geojson-line',
            type: 'line',
            source: 'custom-geojson',
            paint: {
              'line-color': '#0D9488',
              'line-width': 2,
            },
          });

          // 1. Approximate Neighborhood-Level Markers (strictly at verified neighborhood centers)
          mapInstance.addSource('approx-neighborhoods', {
            type: 'geojson',
            data: EMPTY_FEATURE_COLLECTION,
          });

          mapInstance.addLayer({
            id: 'approx-halo',
            type: 'circle',
            source: 'approx-neighborhoods',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                9,
                ['interpolate', ['linear'], ['get', 'count'], 1, 7, 120, 12],
                11.8,
                ['interpolate', ['linear'], ['get', 'count'], 1, 14, 30, 19, 120, 25],
              ],
              'circle-color': 'rgba(197, 164, 109, 0.22)',
              'circle-stroke-color': '#A9864D',
              'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1.2, 12, 2],
            },
          });

          mapInstance.addLayer({
            id: 'approx-core',
            type: 'circle',
            source: 'approx-neighborhoods',
            paint: {
              'circle-radius': [
                'interpolate',
                ['linear'],
                ['zoom'],
                9,
                ['interpolate', ['linear'], ['get', 'count'], 1, 4.5, 120, 7.5],
                11.8,
                ['interpolate', ['linear'], ['get', 'count'], 1, 10, 30, 13, 120, 16],
              ],
              'circle-color': '#FFFFFF',
              'circle-stroke-color': ['get', 'markerColor'],
              'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 9, 1.5, 12, 2.5],
            },
          });

          mapInstance.addLayer({
            id: 'approx-count',
            type: 'symbol',
            source: 'approx-neighborhoods',
            minzoom: 10.6,
            layout: {
              'text-field': ['to-string', ['get', 'count']],
              'text-font': ['Noto Sans Medium'],
              'text-size': ['interpolate', ['linear'], ['zoom'], 10.6, 9, 12.2, 11],
              'text-allow-overlap': true,
              'text-ignore-placement': true,
            },
            paint: {
              'text-color': '#102A43',
            },
          });

          mapInstance.addLayer({
            id: 'approx-label',
            type: 'symbol',
            source: 'approx-neighborhoods',
            minzoom: 10.8,
            layout: {
              'text-field': ['concat', ['get', 'areaNameAr'], ' (تقريبي)'],
              'text-font': ['Noto Sans Medium'],
              'text-size': 11,
              'text-offset': [0, 1.95],
              'text-anchor': 'top',
              'text-optional': true,
            },
            paint: {
              'text-color': '#785A28',
              'text-halo-color': 'rgba(255, 255, 255, 0.96)',
              'text-halo-width': 2,
            },
          });

          // 2. Verified / Exact Medical Locations (Hospital landmarks & custom verified coordinates)
          mapInstance.addSource('exact-locations', {
            type: 'geojson',
            data: EMPTY_FEATURE_COLLECTION,
          });

          mapInstance.addLayer({
            id: 'exact-icons',
            type: 'symbol',
            source: 'exact-locations',
            layout: {
              'icon-image': ['get', 'iconId'],
              'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.52, 12, 0.86, 14, 0.98],
              'icon-allow-overlap': true,
              'icon-ignore-placement': true,
              'text-field': ['step', ['zoom'], '', 13.2, ['get', 'titleAr']],
              'text-font': ['Noto Sans Medium'],
              'text-size': 11.5,
              'text-offset': [0, 1.65],
              'text-anchor': 'top',
              'text-max-width': 11,
            },
            paint: {
              'text-color': '#102A43',
              'text-halo-color': 'rgba(255, 255, 255, 0.96)',
              'text-halo-width': 2,
            },
          });

          mapInstance.addLayer({
            id: 'exact-multi-badge',
            type: 'circle',
            source: 'exact-locations',
            minzoom: 11.2,
            filter: ['>', ['get', 'count'], 1],
            paint: {
              'circle-radius': 8.5,
              'circle-color': '#102A43',
              'circle-stroke-color': '#FFFFFF',
              'circle-stroke-width': 1.5,
              'circle-translate': [12, -12],
            },
          });

          mapInstance.addLayer({
            id: 'exact-multi-count',
            type: 'symbol',
            source: 'exact-locations',
            minzoom: 11.2,
            filter: ['>', ['get', 'count'], 1],
            layout: {
              'text-field': ['to-string', ['get', 'count']],
              'text-font': ['Noto Sans Medium'],
              'text-size': 9.5,
              'text-allow-overlap': true,
              'text-ignore-placement': true,
              'text-offset': [1.25, -1.25],
            },
            paint: {
              'text-color': '#FFFFFF',
            },
          });

          // 3. Active Highlight Ring
          mapInstance.addSource('active-highlight', {
            type: 'geojson',
            data: EMPTY_FEATURE_COLLECTION,
          });

          mapInstance.addLayer({
            id: 'active-highlight-ring',
            type: 'circle',
            source: 'active-highlight',
            paint: {
              'circle-radius': 24,
              'circle-color': 'rgba(197, 164, 109, 0.28)',
              'circle-stroke-color': '#C5A46D',
              'circle-stroke-width': 3,
            },
          });

          // Interactive cursor & click handlers
          const clickableLayers = [
            'exact-icons',
            'exact-multi-badge',
            'approx-halo',
            'approx-core',
            'approx-count',
          ];

          for (const layerId of clickableLayers) {
            mapInstance.on('mouseenter', layerId, () => {
              if (mapInstance) mapInstance.getCanvas().style.cursor = 'pointer';
            });
            mapInstance.on('mouseleave', layerId, () => {
              if (mapInstance) mapInstance.getCanvas().style.cursor = '';
            });
          }

          mapInstance.on('click', (e: maplibregl.MapMouseEvent) => {
            if (!mapInstance) return;
            // Prioritize exact verified locations over approximate neighborhood hubs
            const exactHits = mapInstance.queryRenderedFeatures(e.point, {
              layers: ['exact-icons', 'exact-multi-badge'],
            });
            if (exactHits.length > 0) {
              const gKey = exactHits[0].properties?.groupKey as string | undefined;
              const group = gKey ? groupsByKeyRef.current.get(gKey) : undefined;
              if (group) {
                setGroupFilterText('');
                if (group.records.length === 1) {
                  setActiveGroupKey(null);
                  setActiveRecordId(group.records[0].id);
                } else {
                  setActiveRecordId(null);
                  setActiveGroupKey(group.groupKey);
                }
                return;
              }
            }

            const approxHits = mapInstance.queryRenderedFeatures(e.point, {
              layers: ['approx-core', 'approx-halo', 'approx-count'],
            });
            if (approxHits.length > 0) {
              const gKey = approxHits[0].properties?.groupKey as string | undefined;
              const group = gKey ? groupsByKeyRef.current.get(gKey) : undefined;
              if (group) {
                setGroupFilterText('');
                if (group.records.length === 1) {
                  setActiveGroupKey(null);
                  setActiveRecordId(group.records[0].id);
                } else {
                  setActiveRecordId(null);
                  setActiveGroupKey(group.groupKey);
                }
                mapInstance.flyTo({
                  center: [group.lng, group.lat],
                  zoom: Math.max(mapInstance.getZoom(), 13.5),
                  duration: 600,
                });
              }
            }
          });

          mapRef.current = mapInstance;
          setMapStatus('ready');

          // Warm browser Cache Storage with full PMTiles + style + fonts + sprites once initial viewport settles
          mapInstance.once('idle', () => {
            if (!cancelled) {
              loaded.warmOfflineCache();
            }
          });
        });

        mapInstance.on('error', (ev: maplibregl.ErrorEvent) => {
          // Only flag fatal map initialization errors; ignore transient aborted tile requests during rapid pan
          const msg = ev?.error?.message ?? '';
          if (msg.includes('Failed to initialize WebGL')) {
            setMapStatus('unavailable');
            setMapErrorAr(
              'المتصفح الحالي لا يدعم عرض الخرائط المتجهية (WebGL). يمكنك استخدام الدليل الطبي والبحث بشكل طبيعي.'
            );
          }
        });
      } catch {
        if (!cancelled) {
          setMapStatus('unavailable');
          setMapErrorAr(
            'تعذر تشغيل محرك الخريطة المتجهية المحلي (WebGL). يبقى الدليل الطبي والبحث متاحين بالكامل.'
          );
        }
      }
    };

    void init();

    return () => {
      cancelled = true;
      if (mapInstance) {
        mapInstance.remove();
        mapInstance = null;
      }
      mapRef.current = null;
    };
  }, []);

  // Push live filtered GeoJSON data into MapLibre sources whenever filters or records change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;

    const exactSource = map.getSource('exact-locations') as maplibregl.GeoJSONSource | undefined;
    const approxSource = map.getSource('approx-neighborhoods') as
      | maplibregl.GeoJSONSource
      | undefined;

    exactSource?.setData(mapGeoJson.exactGeoJson);
    approxSource?.setData(mapGeoJson.approxGeoJson);
  }, [mapGeoJson, mapStatus]);

  // Sync optional local GeoJSON overlay from Settings
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;
    const customSource = map.getSource('custom-geojson') as maplibregl.GeoJSONSource | undefined;
    if (customSource) {
      customSource.setData(customGeoJsonFeatures ?? EMPTY_FEATURE_COLLECTION);
    }
  }, [customGeoJsonFeatures, mapStatus]);

  // Sync area label visibility from Manager Map Settings
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;
    const showLabels = mapSettings?.showAreaLabels ?? true;
    if (map.getLayer('approx-label')) {
      map.setLayoutProperty('approx-label', 'visibility', showLabels ? 'visible' : 'none');
    }
  }, [mapSettings?.showAreaLabels, mapStatus]);

  // Highlight active record or group & fly smoothly to its real coordinate
  useEffect(() => {
    const map = mapRef.current;
    if (!map || mapStatus !== 'ready') return;

    const highlightSource = map.getSource('active-highlight') as
      | maplibregl.GeoJSONSource
      | undefined;

    if (activeRecord && activeRecord.metadata.lat != null && activeRecord.metadata.lng != null) {
      const { lat, lng, locationQuality } = activeRecord.metadata;
      highlightSource?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [lng, lat] },
            properties: {},
          },
        ],
      });
      map.flyTo({
        center: [lng, lat],
        zoom: Math.max(map.getZoom(), locationQuality === 'exact' ? 14.5 : 13.5),
        duration: 650,
      });
      return;
    }

    if (activeGroup) {
      highlightSource?.setData({
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [activeGroup.lng, activeGroup.lat] },
            properties: {},
          },
        ],
      });
      return;
    }

    highlightSource?.setData(EMPTY_FEATURE_COLLECTION);
  }, [activeRecord, activeGroup, mapStatus]);

  const handleAreaChange = (areaId: string) => {
    setSelectedAreaId(areaId);
    setActiveRecordId(null);
    setActiveGroupKey(null);
    const map = mapRef.current;
    if (!map) return;
    if (areaId === 'all') {
      map.flyTo({ center: BASRA_CITY_CENTER, zoom: BASRA_CITY_ZOOM, duration: 600 });
      return;
    }
    const found = BASRA_AREAS.find((a) => a.id === areaId);
    if (found) {
      map.flyTo({ center: [found.center[1], found.center[0]], zoom: 14, duration: 650 });
    }
  };

  const handleJumpToNeighborhood = (areaId: string) => {
    const found = BASRA_AREAS.find((a) => a.id === areaId);
    if (!found) return;
    setSelectedAreaId(areaId);
    setMapQuery('');
    setActiveRecordId(null);
    setActiveGroupKey(null);
    mapRef.current?.flyTo({
      center: [found.center[1], found.center[0]],
      zoom: 14,
      duration: 650,
    });
  };

  const handleResetView = () => {
    setSelectedCategory('all');
    setSelectedAreaId('all');
    setPrecisionFilter('all');
    setMapQuery('');
    setActiveRecordId(null);
    setActiveGroupKey(null);
    onClearFocusedRecord();
    mapRef.current?.flyTo({ center: BASRA_CITY_CENTER, zoom: BASRA_CITY_ZOOM, duration: 600 });
  };

  const handleCloseOverlays = () => {
    setActiveRecordId(null);
    setActiveGroupKey(null);
    onClearFocusedRecord();
  };

  const precisionLabel = (q: LocationQuality) =>
    q === 'exact' ? 'موقع معلم طبي موثّق' : 'موقع تقريبي على مستوى الحي';

  return (
    <div className="space-y-4 pb-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-[#102A43] dark:text-white">
            خريطة الخدمات الطبية في البصرة
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            خريطة جغرافية حقيقية لمحافظة البصرة (OpenStreetMap) تعمل بالكامل بدون إنترنت — تعرض{' '}
            <span className="font-bold text-[#102A43] dark:text-white tabular-nums">
              {formatArabicNumber(filteredMapRecords.length)}
            </span>{' '}
            من أصل{' '}
            <span className="font-bold text-[#102A43] dark:text-white tabular-nums">
              {formatArabicNumber(stats.mappedRecordsCount)}
            </span>{' '}
            سجلاً ذا موقع موثّق أو مطابق لحي في البصرة
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowLegend((v) => !v)}
            aria-expanded={showLegend}
            className={`min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
              showLegend
                ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-[#102A43] dark:border-[#0D9488]'
                : 'bg-white dark:bg-[#132238] text-[#102A43] dark:text-slate-100 border-[#E9EFF4] dark:border-slate-700 hover:border-[#0D9488]'
            }`}
          >
            <Layers className={`w-4 h-4 ${showLegend ? 'text-[#5EEAD4]' : 'text-[#0D9488]'}`} />
            <span>دليل الخريطة</span>
          </button>
          <button
            type="button"
            onClick={handleResetView}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-200 hover:text-[#102A43] dark:hover:text-white hover:border-[#102A43]/30 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>إعادة ضبط</span>
          </button>
        </div>
      </div>

      {/* Filter & Neighborhood Search Bar */}
      <div className="rounded-2xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-800 p-3.5 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5">
          {/* Search Records & Basra Neighborhoods */}
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={mapQuery}
              onChange={(e) => setMapQuery(e.target.value)}
              placeholder="ابحث عن حي في البصرة أو طبيب أو مستشفى..."
              aria-label="البحث عن حي أو خدمة طبية على الخريطة"
              className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 pr-10 pl-3 text-sm text-[#1E293B] dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0D9488]"
            />
          </div>

          {/* Neighborhood Selector */}
          <div className="md:col-span-4">
            <select
              value={selectedAreaId}
              onChange={(e) => handleAreaChange(e.target.value)}
              aria-label="تصفية حسب منطقة البصرة"
              className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            >
              <option value="all">
                جميع مناطق البصرة ({formatArabicNumber(stats.mappedRecordsCount)})
              </option>
              {areasWithCounts.map((area) => (
                <option key={area.id} value={area.id}>
                  {area.nameAr} — {area.districtAr} ({formatArabicNumber(area.count)})
                </option>
              ))}
            </select>
          </div>

          {/* Location Precision Filter */}
          <div className="md:col-span-3">
            <select
              value={precisionFilter}
              onChange={(e) =>
                setPrecisionFilter(e.target.value as 'all' | 'exact' | 'approximate')
              }
              aria-label="دقة الموقع"
              className="w-full min-h-[42px] rounded-xl bg-[#F8FAFC] dark:bg-[#0F1E31] border border-[#E9EFF4] dark:border-slate-700 px-3 text-sm text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
            >
              <option value="all">جميع المواقع المحددة</option>
              <option value="exact">
                مواقع معالم موثّقة فقط ({formatArabicNumber(stats.exactLocationsCount)})
              </option>
              <option value="approximate">
                مواقع تقريبية على مستوى الحي ({formatArabicNumber(stats.approximateLocationsCount)})
              </option>
            </select>
          </div>
        </div>

        {/* Instant Basra Neighborhood Jump Results when typing */}
        {matchingNeighborhoods.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-semibold flex items-center gap-1">
              <Navigation className="w-3.5 h-3.5 text-[#0D9488]" />
              <span>انتقل مباشرة إلى الحي:</span>
            </span>
            {matchingNeighborhoods.map((area) => (
              <button
                key={area.id}
                type="button"
                onClick={() => handleJumpToNeighborhood(area.id)}
                className="min-h-[30px] rounded-lg bg-[#0D9488]/10 border border-[#0D9488]/25 px-2.5 py-1 font-bold text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#0D9488] hover:text-white transition-colors"
              >
                {area.nameAr} ({area.districtAr})
              </button>
            ))}
          </div>
        )}

        {/* Medical Category Filter Bar */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
              selectedCategory === 'all'
                ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-[#102A43] dark:border-[#0D9488]'
                : 'bg-[#F8FAFC] dark:bg-[#0F1E31] text-[#1E293B] dark:text-slate-200 border-[#E9EFF4] dark:border-slate-700 hover:border-[#0D9488]'
            }`}
          >
            الكل ({formatArabicNumber(mappedRecords.length)})
          </button>
          {supportedCategories.map((cat) => {
            const active = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border ${
                  active
                    ? 'bg-[#102A43] dark:bg-[#0D9488] text-white border-[#102A43] dark:border-[#0D9488]'
                    : 'bg-[#F8FAFC] dark:bg-[#0F1E31] text-[#1E293B] dark:text-slate-200 border-[#E9EFF4] dark:border-slate-700 hover:border-[#0D9488]'
                }`}
              >
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cat.markerColor }}
                />
                <span>{cat.shortLabelAr}</span>
                <span className="tabular-nums opacity-80">
                  ({formatArabicNumber(cat.mappedCount)})
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Arabic Map Legend */}
      {showLegend && (
        <div className="rounded-2xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-800 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-[#102A43] dark:text-white">دليل رموز وألوان الخريطة</span>
            <button
              type="button"
              onClick={() => setShowLegend(false)}
              aria-label="إغلاق دليل الخريطة"
              className="p-1 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-[#F8FAFC] dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-[#1E293B] dark:text-slate-200">
            <div className="flex items-center gap-2">
              <span className="inline-block w-4 h-4 rounded-full bg-[#0D9488] border-2 border-[#102A43] shrink-0" />
              <span>أيقونة ملونة بإطار كحلي: موقع معلم طبي موثّق / إحداثيات دقيقة</span>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-block w-4 h-4 rounded-full bg-[#C5A46D]/25 border-2 border-[#A9864D] shrink-0" />
              <span>دائرة ذهبية مع عدد السجلات: موقع تقريبي على مستوى الحي (دون اختلاق إحداثيات عشوائية)</span>
            </div>
          </div>
          <div className="pt-2.5 border-t border-[#E9EFF4] dark:border-slate-800 flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
            {supportedCategories.map((cat) => (
              <div key={cat.id} className="inline-flex items-center gap-1.5">
                <span
                  className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: cat.markerColor }}
                />
                <span className="text-slate-700 dark:text-slate-300">{cat.shortLabelAr}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* MapLibre GL JS Offline Geographic Map Container */}
      <div className="relative rounded-2xl overflow-hidden border border-[#E9EFF4] dark:border-slate-800 bg-[#EFF3F6] dark:bg-[#0F1E31] shadow-xs">
        {mapStatus === 'unavailable' ? (
          <div className="w-full min-h-[420px] flex flex-col items-center justify-center p-8 text-center bg-white dark:bg-[#132238]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
              <AlertTriangle className="w-7 h-7" />
            </div>
            <h2 className="mt-4 text-lg font-extrabold text-[#102A43] dark:text-white">
              بيانات الخريطة الجغرافية غير متوفرة حالياً
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {mapErrorAr ||
                'تعذر تحميل الخريطة الجغرافية المحلية لمحافظة البصرة. لا يعرض التطبيق خرائط بديلة وهمية حفاظاً على الدقة الجغرافية.'}
            </p>
            <button
              type="button"
              onClick={onOpenDirectory}
              className="mt-5 min-h-[42px] rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-5 py-2 text-sm font-bold text-white hover:bg-[#1B3B5A]"
            >
              تصفح الدليل الطبي والبحث
            </button>
          </div>
        ) : (
          <>
            <div
              ref={mapContainerRef}
              data-testid="basra-map-canvas"
              data-map-status={mapStatus}
              className="w-full h-[60vh] min-h-[440px] max-h-[700px]"
              aria-label="خريطة محافظة البصرة الجغرافية المحلية"
            />

            {mapStatus === 'loading' && (
              <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#EFF3F6]/90 backdrop-blur-xs">
                <div className="h-9 w-9 rounded-full border-3 border-[#E9EFF4] border-t-[#0D9488] animate-spin" />
                <p className="mt-3 text-sm font-bold text-[#102A43]">
                  جارٍ تحميل الخريطة الجغرافية المحلية لمحافظة البصرة...
                </p>
              </div>
            )}

            {/* Custom Accessible RTL Map Navigation Controls */}
            {mapStatus === 'ready' && (
              <div className="absolute top-3 left-3 z-20 flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomIn({ duration: 250 })}
                  aria-label="تكبير الخريطة"
                  title="تكبير"
                  className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 text-[#102A43] shadow-sm border border-[#E9EFF4] hover:bg-white transition-colors"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => mapRef.current?.zoomOut({ duration: 250 })}
                  aria-label="تصغير الخريطة"
                  title="تصغير"
                  className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 text-[#102A43] shadow-sm border border-[#E9EFF4] hover:bg-white transition-colors"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mapRef.current?.flyTo({
                      center: BASRA_CITY_CENTER,
                      zoom: BASRA_CITY_ZOOM,
                      duration: 600,
                    })
                  }
                  aria-label="العودة إلى مركز مدينة البصرة"
                  title="مركز مدينة البصرة"
                  className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 text-[#0D9488] shadow-sm border border-[#E9EFF4] hover:bg-white transition-colors"
                >
                  <Crosshair className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    mapRef.current?.flyTo({
                      center: BASRA_GOV_CENTER,
                      zoom: BASRA_GOV_ZOOM,
                      duration: 650,
                    })
                  }
                  aria-label="عرض كامل محافظة البصرة"
                  title="عرض كامل محافظة البصرة"
                  className="h-10 w-10 flex items-center justify-center rounded-xl bg-white/95 text-[#102A43] shadow-sm border border-[#E9EFF4] hover:bg-white transition-colors"
                >
                  <Compass className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Selected Single Record Floating Info Card */}
            {activeRecord && (
              <div className="absolute bottom-8 right-3 left-3 sm:left-auto sm:w-[400px] z-20 rounded-2xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 shadow-xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-[#0D9488] dark:text-[#5EEAD4]">
                      {CATEGORY_MAP.get(activeRecord.metadata.mainCategory)?.labelAr}
                    </div>
                    <h2 className="text-base font-extrabold text-[#102A43] dark:text-white leading-snug mt-0.5">
                      {activeRecord.name}
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{activeRecord.specialty}</p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseOverlays}
                    aria-label="إغلاق بطاقة الموقع"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 dark:text-slate-300 hover:bg-[#F8FAFC] dark:hover:bg-slate-800 hover:text-[#102A43] dark:hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                  <div className="flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#0D9488] shrink-0 mt-0.5" />
                    <span className="leading-relaxed">
                      {activeRecord.address || 'العنوان غير مذكور'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                    <Info
                      className={`w-3.5 h-3.5 shrink-0 ${
                        activeRecord.metadata.locationQuality === 'exact'
                          ? 'text-[#0D9488]'
                          : 'text-[#A9864D]'
                      }`}
                    />
                    <span
                      className={
                        activeRecord.metadata.locationQuality === 'exact'
                          ? 'text-[#0F766E] dark:text-[#5EEAD4]'
                          : 'text-[#92703A] dark:text-[#E5C98E]'
                      }
                    >
                      {precisionLabel(activeRecord.metadata.locationQuality)}
                      {activeRecord.metadata.areaNameAr
                        ? ` · ${activeRecord.metadata.areaNameAr}`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="mt-3.5 pt-3 border-t border-[#E9EFF4] dark:border-slate-700 flex items-center flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectRecord(activeRecord.id)}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#102A43] dark:bg-[#0D9488] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#1B3B5A] dark:hover:bg-[#0F766E] transition-colors whitespace-nowrap"
                  >
                    <span>عرض التفاصيل</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  {(() => {
                    const waPhone = extractValidWhatsAppNumbers(
                      activeRecord.metadata.extractedPhones
                    )[0];
                    return waPhone ? (
                      <button
                        type="button"
                        onClick={() => onOpenWhatsApp(activeRecord, waPhone.original)}
                        aria-label={`حجز واتساب مع ${activeRecord.name}`}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#16A34A] px-3 py-2 text-xs font-bold text-white hover:bg-[#15803D] transition-colors whitespace-nowrap shrink-0"
                      >
                        <MessageCircle className="w-3.5 h-3.5 shrink-0" />
                        <span>واتساب</span>
                      </button>
                    ) : null;
                  })()}

                  {activeRecord.metadata.extractedPhones[0] && (
                    <a
                      href={`tel:${activeRecord.metadata.extractedPhones[0]}`}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#0D9488]/10 px-3 py-2 text-xs font-bold text-[#0F766E] dark:text-[#5EEAD4] hover:bg-[#0D9488]/20 transition-colors whitespace-nowrap shrink-0 tabular-nums"
                      dir="ltr"
                    >
                      <Phone className="w-3.5 h-3.5 shrink-0" />
                      <span>{formatPhoneDisplay(activeRecord.metadata.extractedPhones[0])}</span>
                    </a>
                  )}
                </div>
              </div>
            )}

            {/* Multi-Record Verified Hospital or Approximate Neighborhood Sheet */}
            {!activeRecord && activeGroup && (
              <div className="absolute bottom-8 right-3 left-3 sm:left-auto sm:w-[420px] max-h-[68%] flex flex-col z-20 rounded-2xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 shadow-xl overflow-hidden">
                <div className="px-4 py-3 bg-[#102A43] text-white flex items-start justify-between gap-2 shrink-0">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#C5A46D]">
                      {activeGroup.locationQuality === 'exact'
                        ? 'معلم طبي موثّق'
                        : 'موقع تقريبي على مستوى الحي'}
                      {' · '}
                      {formatArabicNumber(activeGroup.records.length)} سجل
                    </div>
                    <h2 className="text-sm sm:text-base font-extrabold text-white truncate mt-0.5">
                      {activeGroup.titleAr}
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseOverlays}
                    aria-label="إغلاق قائمة سجلات الموقع"
                    className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {activeGroup.records.length > 5 && (
                  <div className="px-3.5 py-2 border-b border-[#E9EFF4] dark:border-slate-700 bg-[#F8FAFC] dark:bg-[#0F1E31] shrink-0">
                    <input
                      type="search"
                      value={groupFilterText}
                      onChange={(e) => setGroupFilterText(e.target.value)}
                      placeholder={`تصفية ضمن ${activeGroup.titleAr}...`}
                      aria-label="تصفية سجلات هذا الموقع"
                      className="w-full min-h-[36px] rounded-lg bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-700 px-3 text-xs text-[#1E293B] dark:text-slate-100 focus:outline-none focus:border-[#0D9488]"
                    />
                  </div>
                )}

                <div className="flex-1 overflow-y-auto divide-y divide-[#E9EFF4] dark:divide-slate-800">
                  {filteredGroupRecords.slice(0, 60).map((rec) => {
                    const cat = CATEGORY_MAP.get(rec.metadata.mainCategory);
                    const waPhone = extractValidWhatsAppNumbers(rec.metadata.extractedPhones)[0];
                    return (
                      <div key={rec.id} className="p-3 space-y-2 hover:bg-[#F8FAFC]/80 dark:hover:bg-slate-800/40">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span
                                className="inline-block w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: cat?.markerColor ?? '#0D9488' }}
                              />
                              <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                                {cat?.shortLabelAr} · {rec.specialty}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectRecord(rec.id)}
                              className="text-right text-sm font-bold text-[#102A43] dark:text-white hover:text-[#0D9488] transition-colors leading-snug mt-0.5 block"
                            >
                              {rec.name}
                            </button>
                            {rec.address && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1 mt-0.5">
                                {rec.address}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => onSelectRecord(rec.id)}
                            className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#102A43] dark:bg-[#0D9488] px-2.5 text-[11px] font-bold text-white hover:bg-[#1B3B5A]"
                          >
                            <span>التفاصيل</span>
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>

                          {waPhone && (
                            <button
                              type="button"
                              onClick={() => onOpenWhatsApp(rec, waPhone.original)}
                              className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#16A34A] px-2.5 text-[11px] font-bold text-white hover:bg-[#15803D]"
                            >
                              <MessageCircle className="w-3 h-3" />
                              <span>واتساب</span>
                            </button>
                          )}

                          {rec.metadata.extractedPhones[0] && (
                            <a
                              href={`tel:${rec.metadata.extractedPhones[0]}`}
                              dir="ltr"
                              className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-[#0D9488]/10 px-2.5 text-[11px] font-bold text-[#0F766E] dark:text-[#5EEAD4] tabular-nums"
                            >
                              <Phone className="w-3 h-3" />
                              <span>{formatPhoneDisplay(rec.metadata.extractedPhones[0])}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  {filteredGroupRecords.length > 60 && (
                    <div className="p-2.5 text-center text-[11px] text-slate-500 dark:text-slate-400 bg-[#F8FAFC] dark:bg-[#0F1E31]">
                      يُعرض أول 60 سجلاً — استخدم مربع التصفية أعلاه للوصول السريع
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Transparency & OpenStreetMap Licensing Footer */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl bg-white dark:bg-[#132238] border border-[#E9EFF4] dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
        <div className="flex items-start gap-2">
          <Info className="w-4 h-4 text-[#0D9488] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            تستخدم الخريطة بيانات جغرافية حقيقية لمحافظة البصرة مشتقة من{' '}
            <strong className="text-[#102A43] dark:text-white">OpenStreetMap (PMTiles)</strong> مدمجة محلياً بالكامل.
            تُعرض المعالم الموثّقة بدقة، بينما تُجمع العناوين المعروفة على مستوى الحي في مركز الحي
            الموثّق بعلامة «تقريبي» دون توليد إحداثيات عشوائية.
            {stats.unavailableLocationsCount > 0 && (
              <>
                {' '}
                يوجد{' '}
                <strong className="text-[#102A43] dark:text-white tabular-nums">
                  {formatArabicNumber(stats.unavailableLocationsCount)}
                </strong>{' '}
                سجل غير معروض على الخريطة لعدم توفر منطقة كافية في العنوان.
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenDirectory}
            className="text-xs font-bold text-[#0D9488] dark:text-[#5EEAD4] hover:text-[#0F766E] whitespace-nowrap"
          >
            تصفح كافة السجلات
          </button>
          <span className="text-slate-300 dark:text-slate-600">|</span>
          <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap" dir="ltr">
            © OpenStreetMap contributors (ODbL)
          </span>
        </div>
      </div>
    </div>
  );
};
