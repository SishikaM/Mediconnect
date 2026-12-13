const test = require('node:test');
const assert = require('node:assert/strict');
const { USER_ROLES, BLOOD_GROUPS, buildGeoNearPipeline } = require('../models/shared');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');

test('Shared constants include all 7 required roles and 8 blood groups', () => {
  assert.deepEqual(USER_ROLES, [
    'patient',
    'doctor',
    'pharmacy',
    'hospital',
    'ambulance',
    'blood_donor',
    'admin',
  ]);
  assert.equal(BLOOD_GROUPS.length, 8);
});

test('Pagination utility clamps limits and builds metadata accurately', () => {
  const { page, limit, skip } = parsePagination({ page: '2', limit: '15' });
  assert.equal(page, 2);
  assert.equal(limit, 15);
  assert.equal(skip, 15);

  const response = buildPaginatedResponse(['a', 'b'], 32, page, limit);
  assert.equal(response.pagination.totalPages, 3);
  assert.equal(response.pagination.hasNextPage, true);
  assert.equal(response.pagination.hasPrevPage, true);
});

test('Geospatial helper builds a valid $geoNear aggregation stage', () => {
  const pipeline = buildGeoNearPipeline({
    longitude: 80.25,
    latitude: 13.06,
    maxDistanceMeters: 10000,
    match: { verificationStatus: 'verified' },
  });
  assert.equal(pipeline[0].$geoNear.spherical, true);
  assert.deepEqual(pipeline[0].$geoNear.near.coordinates, [80.25, 13.06]);
});
