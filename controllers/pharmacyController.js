const mongoose = require('mongoose');
const { Pharmacy, Medicine } = require('../models');
const { buildGeoNearPipeline } = require('../models/shared');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildPaginatedResponse } = require('../utils/pagination');
const { createNotification } = require('../services/notificationService');

exports.listPharmacies = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, lng, lat, maxDistanceKm = 25 } = req.query;

  if (lng !== undefined && lat !== undefined) {
    const nearby = await Pharmacy.aggregate([
      ...buildGeoNearPipeline({
        longitude: lng,
        latitude: lat,
        maxDistanceMeters: Number(maxDistanceKm) * 1000,
        match: { verificationStatus: 'verified' },
      }),
      { $skip: skip },
      { $limit: limit },
    ]);
    return res.json({ success: true, items: nearby, geospatial: true });
  }

  const filter = { verificationStatus: 'verified' };
  if (search) filter.$text = { $search: search };

  const [items, total] = await Promise.all([
    Pharmacy.find(filter)
      .populate('user', 'name email phone verificationStatus')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit),
    Pharmacy.countDocuments(filter),
  ]);

  res.json({ success: true, ...buildPaginatedResponse(items, total, page, limit) });
});

exports.getMyPharmacyProfile = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id }).populate(
    'user',
    'name email phone verificationStatus'
  );
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);
  res.json({ success: true, pharmacy });
});

exports.updatePharmacyProfile = asyncHandler(async (req, res) => {
  const allowed = ['pharmacyName', 'address', 'contactPhone', 'operatingHours', 'is24Hours', 'location'];
  const updates = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) updates[field] = req.body[field];
  }

  const pharmacy = await Pharmacy.findOneAndUpdate(
    { user: req.user._id },
    { $set: updates },
    { new: true, runValidators: true }
  );
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  res.json({ success: true, message: 'Pharmacy profile updated.', pharmacy });
});

exports.searchMedicines = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const { search, category, inStockOnly = 'true', pharmacyId } = req.query;

  const filter = {};
  if (pharmacyId) {
    filter.pharmacy = pharmacyId;
  } else {
    const verifiedPharmacies = await Pharmacy.find({ verificationStatus: 'verified' }).select('_id');
    filter.pharmacy = { $in: verifiedPharmacies.map((p) => p._id) };
  }

  if (inStockOnly === 'true') filter.stockQuantity = { $gt: 0 };
  if (category) filter.category = category;
  if (search) {
    filter.$or = [
      { name: { $regex: search, $options: 'i' } },
      { genericName: { $regex: search, $options: 'i' } },
      { brandName: { $regex: search, $options: 'i' } },
    ];
  }

  const [items, total] = await Promise.all([
    Medicine.find(filter)
      .populate('pharmacy', 'pharmacyName address contactPhone operatingHours verificationStatus location')
      .sort({ stockQuantity: -1, expiryDate: 1 })
      .skip(skip)
      .limit(limit),
    Medicine.countDocuments(filter),
  ]);

  res.json({ success: true, ...buildPaginatedResponse(items, total, page, limit) });
});

exports.getMyInventory = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id });
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  const medicines = await Medicine.find({ pharmacy: pharmacy._id }).sort({ expiryDate: 1 });
  const now = new Date();
  const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const alerts = {
    lowStock: medicines.filter((m) => m.stockQuantity <= m.lowStockThreshold),
    expiringSoon: medicines.filter((m) => m.expiryDate > now && m.expiryDate <= thirtyDaysLater),
    expired: medicines.filter((m) => m.expiryDate <= now),
  };

  res.json({ success: true, medicines, alerts });
});

exports.addMedicine = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id });
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  const medicine = await Medicine.create({
    ...req.body,
    pharmacy: pharmacy._id,
  });

  if (medicine.stockQuantity <= medicine.lowStockThreshold) {
    await createNotification(req.app, {
      recipient: req.user._id,
      type: 'low_stock',
      title: 'Low Stock Alert',
      message: `${medicine.name} (Batch ${medicine.batchNumber}) has low stock: ${medicine.stockQuantity} units.`,
      relatedEntity: { model: 'Medicine', id: medicine._id },
    });
  }

  res.status(201).json({ success: true, message: 'Medicine added to inventory.', medicine });
});

exports.updateMedicine = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id });
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  const session = await mongoose.startSession();
  let updatedMedicine;

  try {
    await session.withTransaction(async () => {
      const med = await Medicine.findOne({ _id: req.params.id, pharmacy: pharmacy._id }).session(session);
      if (!med) throw new AppError('Medicine record not found in your inventory.', 404);

      const allowed = [
        'name',
        'genericName',
        'brandName',
        'category',
        'batchNumber',
        'manufacturingDate',
        'expiryDate',
        'stockQuantity',
        'lowStockThreshold',
        'unitPrice',
        'requiresPrescription',
      ];
      for (const field of allowed) {
        if (req.body[field] !== undefined) med[field] = req.body[field];
      }

      updatedMedicine = await med.save({ session });
    });
  } finally {
    await session.endSession();
  }

  if (updatedMedicine.stockQuantity <= updatedMedicine.lowStockThreshold) {
    await createNotification(req.app, {
      recipient: req.user._id,
      type: 'low_stock',
      title: 'Low Stock Alert',
      message: `${updatedMedicine.name} stock is ${updatedMedicine.stockQuantity} (threshold: ${updatedMedicine.lowStockThreshold}).`,
      relatedEntity: { model: 'Medicine', id: updatedMedicine._id },
    });
  }

  const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
  if (updatedMedicine.expiryDate <= thirtyDaysLater) {
    await createNotification(req.app, {
      recipient: req.user._id,
      type: 'medicine_expiry',
      title: 'Medicine Expiry Notification',
      message: `${updatedMedicine.name} (Batch ${updatedMedicine.batchNumber}) expires on ${new Date(updatedMedicine.expiryDate).toLocaleDateString()}.`,
      relatedEntity: { model: 'Medicine', id: updatedMedicine._id },
    });
  }

  res.json({ success: true, message: 'Medicine updated.', medicine: updatedMedicine });
});

exports.deleteMedicine = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id });
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  const deleted = await Medicine.findOneAndDelete({ _id: req.params.id, pharmacy: pharmacy._id });
  if (!deleted) throw new AppError('Medicine record not found.', 404);

  res.json({ success: true, message: 'Medicine removed from inventory.' });
});

exports.getPharmacyAnalytics = asyncHandler(async (req, res) => {
  const pharmacy = await Pharmacy.findOne({ user: req.user._id });
  if (!pharmacy) throw new AppError('Pharmacy profile not found.', 404);

  const now = new Date();
  const thirtyDaysLater = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

  const [byCategory, expiryReport] = await Promise.all([
    Medicine.aggregate([
      { $match: { pharmacy: pharmacy._id } },
      {
        $group: {
          _id: '$category',
          totalItems: { $sum: 1 },
          totalUnits: { $sum: '$stockQuantity' },
          lowStockCount: {
            $sum: { $cond: [{ $lte: ['$stockQuantity', '$lowStockThreshold'] }, 1, 0] },
          },
        },
      },
      { $sort: { totalUnits: -1 } },
    ]),
    Medicine.aggregate([
      { $match: { pharmacy: pharmacy._id } },
      {
        $project: {
          name: 1,
          batchNumber: 1,
          expiryDate: 1,
          stockQuantity: 1,
          expiryStatus: {
            $cond: [
              { $lte: ['$expiryDate', now] },
              'Expired',
              { $cond: [{ $lte: ['$expiryDate', thirtyDaysLater] }, 'Expiring Soon', 'Valid'] },
            ],
          },
        },
      },
      {
        $group: {
          _id: '$expiryStatus',
          count: { $sum: 1 },
          units: { $sum: '$stockQuantity' },
        },
      },
    ]),
  ]);

  res.json({ success: true, analytics: { byCategory, expiryReport } });
});
