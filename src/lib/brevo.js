/**
 * Brevo Transactional Email API helper (zero external dependencies).
 * Uses BREVO_API_KEY from environment and verified sender tech.jurilingo@outlook.com.
 * Enforces a 10-second timeout and never logs API keys, OTP codes, or sensitive fields.
 */

const BREVO_API_ENDPOINT = "https://api.brevo.com/v3/smtp/email";
const SENDER_EMAIL = "tech.jurilingo@outlook.com";
const SENDER_NAME = "JuriLingo";
const BREVO_REQUEST_TIMEOUT_MS = 10_000;

function escapeHtml(value = "") {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a 6-digit registration verification OTP email via Brevo REST API.
 */
export async function sendRegistrationOtpEmail({
  toEmail,
  toName,
  otp,
  expiryMinutes = 10,
}) {
  const apiKey = process.env.BREVO_API_KEY;

  if (!apiKey || typeof apiKey !== "string" || !apiKey.trim()) {
    console.error("BREVO_API_KEY is not configured");
    throw new Error("EMAIL_SERVICE_UNCONFIGURED");
  }

  const safeName = escapeHtml(toName ? String(toName).trim() : "there");
  const safeOtp = escapeHtml(String(otp));

  const htmlContent = `
    <div style="font-family: Arial, Helvetica, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background-color: #F5F5F0; border-radius: 10px;">
      <div style="background-color: #ffffff; border-radius: 8px; padding: 28px; border: 1px solid #e5e7eb;">
        <h2 style="color: #005F63; margin: 0 0 8px 0; text-align: center; font-size: 24px;">JuriLingo</h2>
        <p style="color: #C59D5F; text-align: center; margin: 0 0 24px 0; font-size: 13px; font-weight: bold;">Unlocking the Language of Justice</p>

        <p style="color: #002B36; font-size: 15px; line-height: 1.6;">Hello ${safeName},</p>
        <p style="color: #374151; font-size: 15px; line-height: 1.6;">
          Use the verification code below to verify your email address and complete your JuriLingo registration:
        </p>

        <div style="text-align: center; margin: 28px 0;">
          <div style="display: inline-block; background-color: #F5F5F0; border: 2px solid #005F63; border-radius: 8px; padding: 14px 28px; font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #002B36; font-family: 'Courier New', Courier, monospace;">
            ${safeOtp}
          </div>
        </div>

        <p style="color: #374151; font-size: 14px; line-height: 1.6;">
          This code will expire in <strong>${expiryMinutes} minutes</strong> and can only be used once.
        </p>
        <p style="color: #6b7280; font-size: 13px; line-height: 1.5; margin-top: 20px; border-top: 1px solid #e5e7eb; padding-top: 16px;">
          If you did not request this code, you can safely ignore this email. Never share your verification code with anyone.
        </p>
      </div>
    </div>
  `;

  const textContent = `Hello ${toName ? String(toName).trim() : "there"},\n\nYour JuriLingo email verification code is: ${otp}\n\nThis code expires in ${expiryMinutes} minutes and can only be used once.\n\nIf you did not request this code, please ignore this email.\n\n— JuriLingo`;

  let response;
  try {
    response = await fetch(BREVO_API_ENDPOINT, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        "api-key": apiKey.trim(),
      },
      signal: AbortSignal.timeout(BREVO_REQUEST_TIMEOUT_MS),
      body: JSON.stringify({
        sender: {
          name: SENDER_NAME,
          email: SENDER_EMAIL,
        },
        to: [
          {
            email: toEmail,
            ...(toName ? { name: String(toName).trim().slice(0, 100) } : {}),
          },
        ],
        subject: "Your JuriLingo Verification Code",
        htmlContent,
        textContent,
      }),
    });
  } catch (err) {
    if (err?.name === "TimeoutError" || err?.name === "AbortError") {
      console.error("Brevo transactional email request timed out");
    } else {
      console.error("Brevo transactional email network error");
    }
    throw new Error("EMAIL_DELIVERY_FAILED");
  }

  if (!response.ok) {
    // Log status code only; never log API keys, headers, or OTP codes
    console.error(
      `Brevo transactional email failed with HTTP ${response.status}`
    );
    throw new Error("EMAIL_DELIVERY_FAILED");
  }

  return { sent: true };
}
