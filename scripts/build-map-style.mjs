import fs from 'node:fs';
import path from 'node:path';
import { layers, namedFlavor } from '@protomaps/basemaps';

const baseFlavor = namedFlavor('light');

// Refined light cartographic palette harmonizing with Basra Medical Directory
// while preserving crisp standard digital street map readability.
const customFlavor = {
  ...baseFlavor,
  background: '#EFF3F6',
  earth: '#F6F8FA',
  water: '#B6DFF7',
  park_a: '#DCEFD9',
  park_b: '#D3EAD0',
  hospital: '#FCE7E9',
  buildings: '#E6ECF1',
  highway: '#F5C478',
  highway_casing: '#D89E4A',
  major: '#FFFFFF',
  major_casing: '#CBD5E1',
  medium: '#FFFFFF',
  medium_casing: '#D5DEE7',
  minor_a: '#FFFFFF',
  minor_b: '#FFFFFF',
  minor_casing: '#DFE6EE',
  boundaries: '#94A3B8',
};

const basemapLayers = layers('protomaps', customFlavor, { lang: 'ar' });

const style = {
  version: 8,
  name: 'Basra Medical Directory Offline Basemap (OpenStreetMap)',
  sprite: '/maps/sprites/light',
  glyphs: '/maps/fonts/{fontstack}/{range}.pbf',
  sources: {
    protomaps: {
      type: 'vector',
      url: 'pmtiles:///maps/basra.pmtiles',
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: basemapLayers,
};

const outPath = path.resolve('public/maps/basra-style.json');
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(style, null, 2), 'utf8');

const raw = fs.readFileSync(outPath, 'utf8');
const hasExternalUrl = /https?:\/\//i.test(raw);
console.log(
  `Generated ${outPath} (${basemapLayers.length} layers, ${(Buffer.byteLength(raw) / 1024).toFixed(1)} KB, externalUrls=${hasExternalUrl})`
);
if (hasExternalUrl) {
  console.error('ERROR: External URL detected in basra-style.json!');
  process.exit(1);
}
