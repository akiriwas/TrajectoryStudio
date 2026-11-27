import { feature, mesh } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { Feature, FeatureCollection, Geometry, MultiLineString } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';

interface WorldTopology extends Topology {
  objects: {
    land: GeometryCollection;
    countries: GeometryCollection;
  };
}

const topology = worldAtlas as unknown as WorldTopology;

/**
 * Real Natural Earth 110m public-domain land polygons (decoded once from bundled TopoJSON).
 * 100% offline, zero external network requests.
 */
export const EARTH_LAND_GEOJSON: Feature | FeatureCollection<Geometry> = feature(
  topology,
  topology.objects.land
);

/**
 * Real Natural Earth 110m interior country borders (decoded once from bundled TopoJSON).
 */
export const EARTH_BORDERS_GEOJSON: MultiLineString = mesh(
  topology,
  topology.objects.countries,
  (a, b) => a !== b
);
