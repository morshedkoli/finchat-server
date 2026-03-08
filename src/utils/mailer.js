const config = require('../config');

/**
 * Send an OTP email via Resend API.
 * Docs: https://resend.com/docs/api-reference/emails/send-email
 */
async function sendOtpEmail(to, code) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.resend.apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: `${config.resend.senderName} <${config.resend.senderEmail}>`,
      to: [to],
      subject: 'FinChat — Your verification code',
      html: `
        <div style="font-family: sans-serif; max-width: 400px; margin: 0 auto;">
          <h2 style="color: #246BFD;">FinChat</h2>
          <p>Your verification code is:</p>
          <div style="font-size: 32px; font-weight: bold; letter-spacing: 6px; padding: 16px 0; color: #246BFD;">${code}</div>
          <p style="color: #666;">This code expires in 5 minutes.<br/>Do not share it with anyone.</p>
        </div>
      `,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Resend API error ${res.status}: ${body}`);
  }
}

module.exports = { sendOtpEmail };
