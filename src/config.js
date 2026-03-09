require('dotenv').config();

module.exports = {
  port: parseInt(process.env.PORT, 10) || 3000,

  mongo: {
    uri: process.env.MONGO_URI || 'mongodb://localhost:27017/finchat',
  },

  jwt: {
    secret: process.env.JWT_SECRET || 'dev_jwt_secret',
    refreshSecret: process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret',
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
    refreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
  },

  resend: {
    apiKey: process.env.RESEND_API_KEY || '',
    senderName: process.env.RESEND_SENDER_NAME || 'FinChat',
    senderEmail: process.env.RESEND_SENDER_EMAIL || 'onboarding@resend.dev',
  },
    brevo: {
      smtpHost: process.env.BREVO_SMTP_HOST || 'smtp-relay.brevo.com',
      smtpPort: parseInt(process.env.BREVO_SMTP_PORT, 10) || 587,
      smtpUser: process.env.BREVO_SMTP_USER || '',
      smtpPass: process.env.BREVO_SMTP_PASS || '',
      senderName: process.env.BREVO_SENDER_NAME || 'FinChat',
      senderEmail: process.env.BREVO_SENDER_EMAIL || '',
    },
    gmail: {
      smtpHost: process.env.GMAIL_SMTP_HOST || 'smtp.gmail.com',
      smtpPort: parseInt(process.env.GMAIL_SMTP_PORT, 10) || 465,
      smtpUser: process.env.GMAIL_SMTP_USER || '',
      smtpPass: process.env.GMAIL_SMTP_PASS || '',
      senderName: process.env.GMAIL_SENDER_NAME || 'FinChat',
      senderEmail: process.env.GMAIL_SENDER_EMAIL || '',
    },
};
