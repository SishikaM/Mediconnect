const mongoose = require('mongoose');
const { BloodDonor, BloodRequest, Hospital } = require('../models');
const { buildGeoNearPipeline } = require('../models/shared');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { createNotification } = require('../services/notificationService');

exports.getMyDonorProfile = asyncHandler(async (req, res) => {
  const donor = await BloodDonor.findOne({ user: req.user._id }).populate(
    'user',
    'name email phone verificationStatus'
  );
  if (!donor) throw new AppError('Blood donor profile not found.', 404);
  res.json({ success: true, donor });
});

exports.updateDonorProfile = asyncHandler(async (req, res) => {
  const allowed = [
    'bloodGroup',
    'city',
    'state',
    'location',
    'isAvailable',
    'lastDonationDate',
    'consentToShareContact',
  ];
  const updates = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  const donor = await BloodDonor.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, upsert: true, runValidators: true }
  );

  res.json({ success: true, message: 'Blood donor profile updated.', donor });
});

exports.searchDonors = asyncHandler(async (req, res) => {
  const { bloodGroup, city, lng, lat, maxDistanceKm = 30 } = req.query;

  const match = { isAvailable: true, verificationStatus: 'verified' };
  if (bloodGroup) match.bloodGroup = bloodGroup;
  if (city) match.city = { $regex: city, $options: 'i' };

  let donors;
  if (lng !== undefined && lat !== undefined) {
    donors = await BloodDonor.aggregate([
      ...buildGeoNearPipeline({
        longitude: lng,
        latitude: lat,
        maxDistanceMeters: Number(maxDistanceKm) * 1000,
        match,
      }),
      {
        $lookup: {
          from: 'users',
          localField: 'user',
          foreignField: '_id',
          as: 'userDoc',
        },
      },
      { $unwind: '$userDoc' },
      { $limit: 30 },
    ]);
  } else {
    donors = await BloodDonor.find(match).populate('user', 'name phone email').limit(30);
  }

  // Protect donor privacy: only reveal contact info if donor opted into consentToShareContact
  const sanitized = donors.map((d) => {
    const obj = d.toObject ? d.toObject() : d;
    const userObj = obj.userDoc || obj.user || {};
    return {
      _id: obj._id,
      bloodGroup: obj.bloodGroup,
      city: obj.city,
      state: obj.state,
      isAvailable: obj.isAvailable,
      hospitalVerified: obj.hospitalVerified,
      distanceMeters: obj.distanceMeters || null,
      donorName: userObj.name || 'Verified Donor',
      contactInfo: obj.consentToShareContact
        ? { phone: userObj.phone || 'Not provided', email: userObj.email }
        : { protected: true, note: 'Contact hidden until donor accepts blood request.' },
    };
  });

  res.json({ success: true, donors: sanitized });
});

exports.createBloodRequest = asyncHandler(async (req, res) => {
  const { patientName, bloodGroup, unitsRequired, urgency, city, location, notes, hospitalId } =
    req.body;

  let isHospitalVerified = false;
  let linkedHospital = hospitalId || null;
  if (req.user.role === 'hospital') {
    const hospital = await Hospital.findOne({ user: req.user._id });
    if (hospital) {
      linkedHospital = hospital._id;
      isHospitalVerified = hospital.verificationStatus === 'verified';
    }
  }

  const session = await mongoose.startSession();
  let bloodRequest;
  let matchingDonors = [];

  try {
    await session.withTransaction(async () => {
      matchingDonors = await BloodDonor.find({
        bloodGroup,
        isAvailable: true,
        verificationStatus: 'verified',
      })
        .limit(15)
        .session(session);

      const [created] = await BloodRequest.create(
        [
          {
            requester: req.user._id,
            hospital: linkedHospital,
            patientName,
            bloodGroup,
            unitsRequired: Number(unitsRequired) || 1,
            urgency: urgency || 'urgent',
            city: city || '',
            location: location || { type: 'Point', coordinates: [0, 0] },
            notes: notes || '',
            hospitalVerified: isHospitalVerified,
            status: matchingDonors.length > 0 ? 'Matched' : 'Open',
            matchedDonors: matchingDonors.map((d) => ({
              donor: d._id,
              consentStatus: 'requested',
            })),
          },
        ],
        { session }
      );
      bloodRequest = created;
    });
  } finally {
    await session.endSession();
  }

  await Promise.all(
    matchingDonors.map((donor) =>
      createNotification(req.app, {
        recipient: donor.user,
        type: 'blood_request',
        title: `Urgent Blood Request (${bloodGroup})`,
        message: `${unitsRequired || 1} unit(s) of ${bloodGroup} requested in ${city || 'your area'}.`,
        relatedEntity: { model: 'BloodRequest', id: bloodRequest._id },
      })
    )
  );

  res.status(201).json({
    success: true,
    message: `Blood request created and ${matchingDonors.length} compatible donor(s) notified.`,
    bloodRequest,
  });
});

exports.listBloodRequests = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.user.role === 'blood_donor') {
    const donor = await BloodDonor.findOne({ user: req.user._id });
    filter.$or = [{ bloodGroup: donor?.bloodGroup }, { 'matchedDonors.donor': donor?._id }];
  } else if (req.user.role === 'patient') {
    filter.requester = req.user._id;
  }

  const requests = await BloodRequest.find(filter)
    .populate('hospital', 'hospitalName address contactPhone')
    .populate({
      path: 'matchedDonors.donor',
      populate: { path: 'user', select: 'name phone email' },
    })
    .sort({ createdAt: -1 })
    .limit(40);

  // Redact donor contact unless donor accepted
  const safeRequests = requests.map((r) => {
    const obj = r.toObject();
    obj.matchedDonors = (obj.matchedDonors || []).map((m) => {
      const donorUser = m.donor?.user;
      const canShowContact = m.consentStatus === 'accepted' || m.donor?.consentToShareContact;
      return {
        ...m,
        donor: m.donor
          ? {
              _id: m.donor._id,
              bloodGroup: m.donor.bloodGroup,
              city: m.donor.city,
              name: donorUser?.name || 'Donor',
              contact: canShowContact ? { phone: donorUser?.phone, email: donorUser?.email } : null,
            }
          : null,
      };
    });
    return obj;
  });

  res.json({ success: true, bloodRequests: safeRequests });
});

exports.respondToBloodRequest = asyncHandler(async (req, res) => {
  const { consentStatus } = req.body;
  if (!['accepted', 'declined'].includes(consentStatus)) {
    throw new AppError('Consent status must be accepted or declined.', 400);
  }

  const donor = await BloodDonor.findOne({ user: req.user._id });
  if (!donor) throw new AppError('Blood donor profile not found.', 404);

  const request = await BloodRequest.findById(req.params.id);
  if (!request) throw new AppError('Blood request not found.', 404);

  const existing = request.matchedDonors.find((m) => m.donor.toString() === donor._id.toString());
  if (existing) {
    existing.consentStatus = consentStatus;
    existing.respondedAt = new Date();
  } else {
    request.matchedDonors.push({
      donor: donor._id,
      consentStatus,
      respondedAt: new Date(),
    });
  }

  if (consentStatus === 'accepted') {
    request.status = 'Matched';
  }
  await request.save();

  await createNotification(req.app, {
    recipient: request.requester,
    type: 'blood_request',
    title: `Donor ${consentStatus === 'accepted' ? 'Accepted' : 'Responded to'} Blood Request`,
    message: `A ${donor.bloodGroup} donor has ${consentStatus} your request for ${request.patientName}.`,
    relatedEntity: { model: 'BloodRequest', id: request._id },
  });

  res.json({ success: true, message: `Response recorded: ${consentStatus}.`, bloodRequest: request });
});

exports.verifyDonorByHospital = asyncHandler(async (req, res) => {
  const hospital = await Hospital.findOne({ user: req.user._id });
  if (!hospital || hospital.verificationStatus !== 'verified') {
    throw new AppError('Only verified hospitals can verify blood donors.', 403);
  }

  const donor = await BloodDonor.findByIdAndUpdate(
    req.params.donorId,
    { $set: { hospitalVerified: true, verifiedByHospital: hospital._id } },
    { new: true }
  );
  if (!donor) throw new AppError('Blood donor not found.', 404);

  res.json({ success: true, message: 'Blood donor marked as hospital-verified.', donor });
});
