const nodemailer = require('nodemailer');
const env = require('../config/env');

let transporter = null;

const getTransporter = () => {
  if (transporter) return transporter;
  if (!env.smtpHost || !env.smtpUser || !env.smtpPass || env.smtpUser === 'your_email@example.com') {
    return null;
  }
  transporter = nodemailer.createTransport({
    host: env.smtpHost,
    port: env.smtpPort,
    secure: env.smtpPort === 465,
    auth: {
      user: env.smtpUser,
      pass: env.smtpPass,
    },
  });
  return transporter;
};

const sendEmail = async ({ to, subject, html, text }) => {
  const mailer = getTransporter();
  if (!mailer) {
    return { delivered: false, reason: 'SMTP not configured in environment' };
  }

  await mailer.sendMail({
    from: env.emailFrom,
    to,
    subject,
    text,
    html,
  });

  return { delivered: true };
};

module.exports = { sendEmail };
