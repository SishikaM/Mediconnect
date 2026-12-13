const mongoose = require('mongoose');
const { EmergencyRequest, Appointment, Medicine } = require('../models');

const startChangeStreams = (io) => {
  if (!io || mongoose.connection.readyState !== 1) return [];

  const streams = [];

  try {
    const emergencyStream = EmergencyRequest.watch([], { fullDocument: 'updateLookup' });
    emergencyStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;
      io.to(`user:${doc.requestedByUser}`).emit('emergency:updated', doc);
      io.to('role:ambulance').emit('emergency:updated', doc);
      io.to('role:hospital').emit('emergency:updated', doc);
      io.to('role:admin').emit('emergency:updated', doc);
    });
    emergencyStream.on('error', (err) => {
      console.warn('[ChangeStream] Emergency stream warning:', err.message);
    });
    streams.push(emergencyStream);

    const appointmentStream = Appointment.watch([], { fullDocument: 'updateLookup' });
    appointmentStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;
      io.emit('appointment:changed', {
        appointmentId: doc._id,
        status: doc.status,
        appointmentDate: doc.appointmentDate,
        timeSlot: doc.timeSlot,
      });
    });
    appointmentStream.on('error', (err) => {
      console.warn('[ChangeStream] Appointment stream warning:', err.message);
    });
    streams.push(appointmentStream);

    const medicineStream = Medicine.watch([], { fullDocument: 'updateLookup' });
    medicineStream.on('change', (change) => {
      const doc = change.fullDocument;
      if (!doc) return;
      io.to('role:pharmacy').emit('inventory:changed', {
        medicineId: doc._id,
        pharmacyId: doc.pharmacy,
        stockQuantity: doc.stockQuantity,
        expiryDate: doc.expiryDate,
      });
    });
    medicineStream.on('error', (err) => {
      console.warn('[ChangeStream] Medicine stream warning:', err.message);
    });
    streams.push(medicineStream);

    console.log('[MongoDB Atlas Change Streams] Active for EmergencyRequest, Appointment, and Medicine.');
  } catch (err) {
    console.warn('[MongoDB Change Streams] Not started (requires replica set / Atlas):', err.message);
  }

  return streams;
};

module.exports = { startChangeStreams };
