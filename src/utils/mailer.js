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
      subject: 'Your FinChat verification code',
      html: `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"></head>
<body style="margin:0;padding:0;background-color:#f0f2f5;font-family:'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f0f2f5;padding:40px 20px;">
    <tr><td align="center">
      <table role="presentation" width="420" cellpadding="0" cellspacing="0" style="background-color:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.06);">

        <!-- Header -->
        <tr>
          <td style="background:linear-gradient(135deg,#246BFD 0%,#5B8FFE 100%);padding:32px 32px 28px;text-align:center;">
            <div style="font-size:28px;font-weight:700;color:#ffffff;letter-spacing:-0.5px;">Fin<span style="opacity:0.85;">Chat</span></div>
            <div style="margin-top:6px;font-size:13px;color:rgba(255,255,255,0.75);font-weight:400;">Secure Verification</div>
          </td>
        </tr>

        <!-- Body -->
        <tr>
          <td style="padding:36px 32px 12px;text-align:center;">
            <div style="font-size:15px;color:#555;line-height:1.5;">Use the code below to verify your account.</div>
          </td>
        </tr>

        <!-- OTP Code -->
        <tr>
          <td style="padding:20px 32px;text-align:center;">
            <div style="display:inline-block;background-color:#f0f4ff;border:2px dashed #246BFD;border-radius:12px;padding:18px 36px;">
              <span style="font-size:36px;font-weight:700;letter-spacing:10px;color:#246BFD;font-family:'Courier New',monospace;">${code}</span>
            </div>
          </td>
        </tr>

        <!-- Expiry Notice -->
        <tr>
          <td style="padding:8px 32px 32px;text-align:center;">
            <div style="display:inline-block;background-color:#fff8ed;border-radius:8px;padding:10px 20px;">
              <span style="font-size:13px;color:#b47a1b;">&#9200; This code expires in <strong>5 minutes</strong></span>
            </div>
          </td>
        </tr>

        <!-- Divider -->
        <tr>
          <td style="padding:0 32px;">
            <div style="border-top:1px solid #eee;"></div>
          </td>
        </tr>

        <!-- Footer -->
        <tr>
          <td style="padding:24px 32px 32px;text-align:center;">
            <div style="font-size:12px;color:#999;line-height:1.6;">
              If you didn&rsquo;t request this code, you can safely ignore this email.<br/>
              Never share your verification code with anyone.
            </div>
          </td>
        </tr>

      </table>

      <!-- Sub-footer -->
      <table role="presentation" width="420" cellpadding="0" cellspacing="0">
        <tr>
          <td style="padding:20px 32px;text-align:center;">
            <div style="font-size:11px;color:#aaa;">&copy; ${new Date().getFullYear()} FinChat. All rights reserved.</div>
          </td>
        </tr>
      </table>

    </td></tr>
  </table>
</body>
</html>
      `,
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error(`[mailer] Resend API error ${res.status}:`, body);
    throw new Error(`Resend API error ${res.status}: ${body}`);
  }

  const data = await res.json();
  console.log('[mailer] Email sent successfully, id:', data.id);
}

module.exports = { sendOtpEmail };
