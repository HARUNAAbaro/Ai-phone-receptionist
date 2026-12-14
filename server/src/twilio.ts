import twilio from "twilio";

export function twilioClient() {
  const sid = process.env.TWILIO_ACCOUNT_SID;
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error("TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN are required");
  return twilio(sid, token);
}

export function validateTwilioWebhook(authToken: string, signature: string, url: string, params: Record<string, unknown>) {
  return twilio.validateRequest(authToken, signature, url, params);
}

