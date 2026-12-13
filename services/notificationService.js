const { Notification } = require('../models');

const createNotification = async (app, { recipient, type, title, message, relatedEntity = null }) => {
  if (!recipient) return null;

  const notification = await Notification.create({
    recipient,
    type,
    title,
    message,
    relatedEntity: relatedEntity || { model: '', id: null },
  });

  const io = app?.get('io');
  if (io) {
    io.to(`user:${recipient.toString()}`).emit('notification:new', notification);
  }

  return notification;
};

const emitRoleEvent = (app, role, eventName, payload) => {
  const io = app?.get('io');
  if (io && role) {
    io.to(`role:${role}`).emit(eventName, payload);
  }
};

module.exports = { createNotification, emitRoleEvent };
