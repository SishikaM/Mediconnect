const mongoose = require('mongoose');

const geoPointSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['Point'],
      default: 'Point',
    },
    coordinates: {
      type: [Number],
      default: [0, 0],
      validate: {
        validator: (coords) =>
          Array.isArray(coords) &&
          coords.length === 2 &&
          coords[0] >= -180 &&
          coords[0] <= 180 &&
          coords[1] >= -90 &&
          coords[1] <= 90,
        message: 'Location coordinates must be [longitude, latitude] within valid bounds.',
      },
    },
  },
  { _id: false }
);

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const VERIFICATION_STATUSES = ['pending', 'verified', 'rejected'];
const USER_ROLES = [
  'patient',
  'doctor',
  'pharmacy',
  'hospital',
  'ambulance',
  'blood_donor',
  'admin',
];

const buildGeoNearPipeline = ({ longitude, latitude, maxDistanceMeters = 25000, match = {} }) => [
  {
    $geoNear: {
      near: { type: 'Point', coordinates: [Number(longitude), Number(latitude)] },
      distanceField: 'distanceMeters',
      maxDistance: Number(maxDistanceMeters),
      spherical: true,
      query: match,
    },
  },
];

module.exports = {
  geoPointSchema,
  BLOOD_GROUPS,
  VERIFICATION_STATUSES,
  USER_ROLES,
  buildGeoNearPipeline,
};
