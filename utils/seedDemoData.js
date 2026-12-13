/**
 * Seed realistic DEMO DATA into MongoDB Atlas for academic evaluation and testing.
 * All provider/inventory entities created here are explicitly flagged with `isDemo: true`.
 */
require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const {
  User,
  Patient,
  Doctor,
  Hospital,
  Pharmacy,
  Medicine,
  Ambulance,
  BloodDonor,
  HealthRecord,
} = require('../models');

const DEMO_PASSWORD = 'DemoUser@123';

const seedDemoData = async () => {
  await connectDB();
  console.log('[Seed DEMO DATA] Connected to MongoDB Atlas.');

  const demoAccounts = [
    { name: 'Admin Demo', email: 'admin@mediconnect.demo', role: 'admin', verificationStatus: 'verified' },
    { name: 'Arjun Kumar (DEMO)', email: 'patient@mediconnect.demo', role: 'patient', verificationStatus: 'verified' },
    { name: 'Dr. Priya Nair (DEMO)', email: 'doctor@mediconnect.demo', role: 'doctor', verificationStatus: 'verified' },
    { name: 'Apollo City Care (DEMO Hospital)', email: 'hospital@mediconnect.demo', role: 'hospital', verificationStatus: 'verified' },
    { name: 'MedPlus Central (DEMO Pharmacy)', email: 'pharmacy@mediconnect.demo', role: 'pharmacy', verificationStatus: 'verified' },
    { name: 'RapidAid 108 (DEMO Ambulance)', email: 'ambulance@mediconnect.demo', role: 'ambulance', verificationStatus: 'verified' },
    { name: 'Karthik Raj (DEMO Donor)', email: 'donor@mediconnect.demo', role: 'blood_donor', verificationStatus: 'verified' },
  ];

  const usersByRole = {};
  for (const acc of demoAccounts) {
    let user = await User.findOne({ email: acc.email });
    if (!user) {
      user = await User.create({ ...acc, password: DEMO_PASSWORD, phone: '+91-9876543210', isEmailVerified: true });
    }
    usersByRole[acc.role] = user;
  }

  const hospital = await Hospital.findOneAndUpdate(
    { user: usersByRole.hospital._id },
    {
      user: usersByRole.hospital._id,
      hospitalName: 'Apollo City Care Hospital [DEMO DATA]',
      registrationNumber: 'DEMO-HOSP-001',
      contactPhone: '+91-44-28290200',
      address: { street: '21 Greams Lane', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600006' },
      location: { type: 'Point', coordinates: [80.2519, 13.0631] },
      departments: ['Cardiology', 'Emergency', 'General Medicine', 'Orthopedics'],
      beds: {
        generalTotal: 120,
        generalAvailable: 34,
        icuTotal: 24,
        icuAvailable: 6,
        lastUpdatedAt: new Date(),
      },
      emergencyAdmissionEnabled: true,
      verificationStatus: 'verified',
      isDemo: true,
    },
    { upsert: true, new: true }
  );

  await Doctor.findOneAndUpdate(
    { user: usersByRole.doctor._id },
    {
      user: usersByRole.doctor._id,
      qualification: 'MBBS, MD (General Medicine)',
      specialization: 'Internal Medicine',
      licenseNumber: 'DEMO-MCI-88421',
      experienceYears: 9,
      hospitalAffiliation: hospital._id,
      hospitalName: hospital.hospitalName,
      consultationFee: 500,
      languages: ['English', 'Tamil'],
      availabilitySchedule: [
        { dayOfWeek: 1, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 30 },
        { dayOfWeek: 3, startTime: '09:00', endTime: '13:00', slotDurationMinutes: 30 },
        { dayOfWeek: 5, startTime: '14:00', endTime: '18:00', slotDurationMinutes: 30 },
      ],
      verificationStatus: 'verified',
      isDemo: true,
    },
    { upsert: true, new: true }
  );

  const patient = await Patient.findOneAndUpdate(
    { user: usersByRole.patient._id },
    {
      user: usersByRole.patient._id,
      gender: 'male',
      bloodGroup: 'O+',
      address: { street: '14 Anna Salai', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600002' },
      location: { type: 'Point', coordinates: [80.2625, 13.0674] },
      allergies: ['Penicillin'],
      existingConditions: ['Mild Hypertension'],
      emergencyContact: { name: 'Meera Kumar', relationship: 'Spouse', phone: '+91-9876501234' },
    },
    { upsert: true, new: true }
  );

  const existingRecords = await HealthRecord.countDocuments({ patient: patient._id });
  if (existingRecords === 0) {
    await HealthRecord.create([
      {
        patient: patient._id,
        recordedBy: usersByRole.patient._id,
        source: 'manual_user_entry',
        isVerifiedDeviceReading: false,
        vitals: { systolicBP: 124, diastolicBP: 82, bloodSugarFasting: 96, heartRate: 74, temperatureC: 36.7, oxygenSaturation: 98 },
        notes: 'DEMO DATA manual morning reading',
        recordedAt: new Date(Date.now() - 2 * 86400000),
      },
      {
        patient: patient._id,
        recordedBy: usersByRole.patient._id,
        source: 'manual_user_entry',
        isVerifiedDeviceReading: false,
        vitals: { systolicBP: 128, diastolicBP: 84, bloodSugarFasting: 101, heartRate: 76, temperatureC: 36.8, oxygenSaturation: 98 },
        notes: 'DEMO DATA manual follow-up reading',
        recordedAt: new Date(Date.now() - 86400000),
      },
    ]);
  }

  const pharmacy = await Pharmacy.findOneAndUpdate(
    { user: usersByRole.pharmacy._id },
    {
      user: usersByRole.pharmacy._id,
      pharmacyName: 'MedPlus Central Pharmacy [DEMO DATA]',
      licenseNumber: 'DEMO-PHARM-552',
      contactPhone: '+91-44-24341122',
      address: { street: '45 T. Nagar', city: 'Chennai', state: 'Tamil Nadu', postalCode: '600017' },
      location: { type: 'Point', coordinates: [80.2337, 13.0418] },
      is24Hours: true,
      verificationStatus: 'verified',
      isDemo: true,
    },
    { upsert: true, new: true }
  );

  const existingMedCount = await Medicine.countDocuments({ pharmacy: pharmacy._id });
  if (existingMedCount === 0) {
    await Medicine.create([
      {
        pharmacy: pharmacy._id,
        name: 'Paracetamol 500mg [DEMO]',
        genericName: 'Acetaminophen',
        brandName: 'Dolo 500',
        category: 'Analgesic',
        batchNumber: 'DEMO-B101',
        manufacturingDate: new Date('2026-01-10'),
        expiryDate: new Date('2028-01-10'),
        stockQuantity: 120,
        lowStockThreshold: 20,
        unitPrice: 25,
        isDemo: true,
      },
      {
        pharmacy: pharmacy._id,
        name: 'Metformin 500mg [DEMO]',
        genericName: 'Metformin Hydrochloride',
        brandName: 'Glycomet',
        category: 'Antidiabetic',
        batchNumber: 'DEMO-B102',
        manufacturingDate: new Date('2025-06-01'),
        expiryDate: new Date(Date.now() + 20 * 86400000),
        stockQuantity: 10,
        lowStockThreshold: 15,
        unitPrice: 48,
        requiresPrescription: true,
        isDemo: true,
      },
    ]);
  }

  await Ambulance.findOneAndUpdate(
    { user: usersByRole.ambulance._id },
    {
      user: usersByRole.ambulance._id,
      serviceName: 'RapidAid Emergency Services [DEMO DATA]',
      vehicleNumber: 'TN09DEMO108',
      driverName: 'Suresh Babu',
      driverPhone: '+91-9840010800',
      vehicleType: 'ALS',
      baseCity: 'Chennai',
      isAvailable: true,
      currentLocation: { type: 'Point', coordinates: [80.245, 13.058] },
      verificationStatus: 'verified',
      isDemo: true,
    },
    { upsert: true, new: true }
  );

  await BloodDonor.findOneAndUpdate(
    { user: usersByRole.blood_donor._id },
    {
      user: usersByRole.blood_donor._id,
      bloodGroup: 'O+',
      city: 'Chennai',
      state: 'Tamil Nadu',
      location: { type: 'Point', coordinates: [80.255, 13.07] },
      isAvailable: true,
      consentToShareContact: false,
      verificationStatus: 'verified',
      hospitalVerified: true,
      verifiedByHospital: hospital._id,
      isDemo: true,
    },
    { upsert: true, new: true }
  );

  console.log('[Seed DEMO DATA] Completed. Demo password for all demo accounts:', DEMO_PASSWORD);
  await disconnectDB();
};

seedDemoData().catch((err) => {
  console.error('[Seed DEMO DATA] Failed:', err.message);
  process.exit(1);
});
