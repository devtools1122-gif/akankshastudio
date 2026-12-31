import { randomUUID } from "node:crypto";
import { S3Client, HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { google } from "googleapis";
import nodemailer from "nodemailer";
import { config } from "../config.js";

const s3 = new S3Client({
  region: config.S3_REGION,
  endpoint: config.S3_ENDPOINT,
  forcePathStyle: Boolean(config.S3_ENDPOINT),
  credentials: config.S3_ACCESS_KEY_ID && config.S3_SECRET_ACCESS_KEY
    ? { accessKeyId: config.S3_ACCESS_KEY_ID, secretAccessKey: config.S3_SECRET_ACCESS_KEY }
    : undefined,
});

export async function createUploadUrl(input: {
  eventId: string;
  filename: string;
  contentType: string;
  fileSizeBytes: number;
}): Promise<{ key: string; uploadUrl: string; assetUrl: string }> {
  const safeFilename = input.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120);
  const key = `events/${input.eventId}/${randomUUID()}-${safeFilename}`;
  const uploadUrl = await getSignedUrl(
    s3,
    new PutObjectCommand({
      Bucket: config.S3_BUCKET,
      Key: key,
      ContentType: input.contentType,
      ContentLength: input.fileSizeBytes,
    }),
    { expiresIn: 300 },
  );
  const assetUrl = config.CDN_BASE_URL
    ? `${config.CDN_BASE_URL.replace(/\/$/, "")}/${key}`
    : `https://${config.S3_BUCKET}.s3.${config.S3_REGION}.amazonaws.com/${key}`;
  return { key, uploadUrl, assetUrl };
}

export async function verifyUploadedObject(input: {
  key: string;
  contentType: string;
  fileSizeBytes: number;
}): Promise<void> {
  const result = await s3.send(new HeadObjectCommand({ Bucket: config.S3_BUCKET, Key: input.key }));
  if (result.ContentType !== input.contentType || result.ContentLength !== input.fileSizeBytes) {
    throw new Error("Uploaded file metadata does not match the authorized upload.");
  }
}

function googleOAuth() {
  if (!config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET || !config.GOOGLE_REDIRECT_URI) {
    throw new Error("Google OAuth is not configured.");
  }
  return new google.auth.OAuth2(
    config.GOOGLE_CLIENT_ID,
    config.GOOGLE_CLIENT_SECRET,
    config.GOOGLE_REDIRECT_URI,
  );
}

export function getGoogleAuthorizationUrl(state: string): string {
  return googleOAuth().generateAuthUrl({
    access_type: "offline",
    include_granted_scopes: true,
    scope: ["openid", "email", "profile"],
    state,
  });
}

export async function getGoogleIdentity(code: string) {
  const auth = googleOAuth();
  const { tokens } = await auth.getToken(code);
  if (!tokens.id_token) throw new Error("Google did not return an identity token.");
  const ticket = await auth.verifyIdToken({ idToken: tokens.id_token, audience: config.GOOGLE_CLIENT_ID });
  const profile = ticket.getPayload();
  if (!profile?.sub || !profile.email || !profile.email_verified) {
    throw new Error("A verified Google email account is required.");
  }
  return { googleId: profile.sub, email: profile.email, name: profile.name ?? profile.email };
}

function googleService() {
  if (!config.GOOGLE_REFRESH_TOKEN || !config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) {
    throw new Error("Google Calendar and Drive integrations are not configured.");
  }
  const auth = googleOAuth();
  auth.setCredentials({ refresh_token: config.GOOGLE_REFRESH_TOKEN });
  return auth;
}

export async function createCalendarBooking(input: {
  title: string;
  venue: string;
  eventDate: Date;
  timeSlot: string;
  notes?: string | null;
}): Promise<string> {
  const calendar = google.calendar({ version: "v3", auth: googleService() });
  const { start, end } = getCalendarTimes(input.eventDate, input.timeSlot);
  const response = await calendar.events.insert({
    calendarId: "primary",
    requestBody: {
      summary: input.title,
      location: input.venue,
      description: input.notes ?? undefined,
      start: { dateTime: start, timeZone: config.STUDIO_TIMEZONE },
      end: { dateTime: end, timeZone: config.STUDIO_TIMEZONE },
    },
  });
  if (!response.data.id) throw new Error("Google Calendar did not return an event ID.");
  return response.data.id;
}

function getCalendarTimes(eventDate: Date, timeSlot: string) {
  const [startTime, endTime] = timeSlot.split("-");
  if (!startTime || !endTime || !/^\d{2}:\d{2}$/.test(startTime) || !/^\d{2}:\d{2}$/.test(endTime)) {
    throw new Error("Booking time slot must use HH:mm-HH:mm format.");
  }
  const date = eventDate.toISOString().slice(0, 10);
  const start = `${date}T${startTime}:00`;
  const end = `${date}T${endTime}:00`;
  if (new Date(`${start}Z`).getTime() >= new Date(`${end}Z`).getTime()) {
    throw new Error("Booking time slot is invalid.");
  }
  return { start, end };
}

export async function listCalendarBusyPeriods(start: Date, end: Date): Promise<Array<{ start: Date; end: Date }> | null> {
  if (!config.GOOGLE_REFRESH_TOKEN || !config.GOOGLE_CLIENT_ID || !config.GOOGLE_CLIENT_SECRET) return null;
  const calendar = google.calendar({ version: "v3", auth: googleService() });
  const result = await calendar.freebusy.query({
    requestBody: {
      timeMin: new Date(start.getTime() - 24 * 60 * 60 * 1000).toISOString(),
      timeMax: new Date(end.getTime() + 24 * 60 * 60 * 1000).toISOString(),
      timeZone: config.STUDIO_TIMEZONE,
      items: [{ id: "primary" }],
    },
  });
  const periods = result.data.calendars?.primary?.busy ?? [];
  return periods.flatMap((period) => period.start && period.end
    ? [{ start: new Date(period.start), end: new Date(period.end) }]
    : []);
}

export function calendarBlocksSlot(
  periods: Array<{ start: Date; end: Date }> | null,
  date: string,
  slot: string,
): boolean {
  if (!periods) return false;
  const wallMinutes = (value: Date): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: config.STUDIO_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(value);
    const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
    return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day), Number(values.hour), Number(values.minute)) / 60000;
  };
  const [slotStart, slotEnd] = slot.split("-");
  if (!slotStart || !slotEnd) return true;
  const startDate = new Date(`${date}T00:00:00.000Z`);
  const slotStartMinutes = startDate.getTime() / 60000 + Number(slotStart.slice(0, 2)) * 60 + Number(slotStart.slice(3, 5));
  const slotEndMinutes = startDate.getTime() / 60000 + Number(slotEnd.slice(0, 2)) * 60 + Number(slotEnd.slice(3, 5));
  return periods.some((period) => wallMinutes(period.start) < slotEndMinutes && wallMinutes(period.end) > slotStartMinutes);
}

export async function rescheduleCalendarBooking(input: {
  calendarEventId: string;
  title: string;
  venue: string;
  eventDate: Date;
  timeSlot: string;
}): Promise<void> {
  const calendar = google.calendar({ version: "v3", auth: googleService() });
  const { start, end } = getCalendarTimes(input.eventDate, input.timeSlot);
  await calendar.events.patch({
    calendarId: "primary",
    eventId: input.calendarEventId,
    requestBody: {
      summary: input.title,
      location: input.venue,
      start: { dateTime: start, timeZone: config.STUDIO_TIMEZONE },
      end: { dateTime: end, timeZone: config.STUDIO_TIMEZONE },
    },
  });
}

export async function cancelCalendarBooking(calendarEventId: string): Promise<void> {
  const calendar = google.calendar({ version: "v3", auth: googleService() });
  await calendar.events.delete({ calendarId: "primary", eventId: calendarEventId });
}

export async function createDriveEventFolder(name: string): Promise<string> {
  const drive = google.drive({ version: "v3", auth: googleService() });
  const response = await drive.files.create({
    requestBody: {
      name,
      mimeType: "application/vnd.google-apps.folder",
      parents: config.GOOGLE_DRIVE_ROOT_FOLDER_ID ? [config.GOOGLE_DRIVE_ROOT_FOLDER_ID] : undefined,
    },
    fields: "id",
  });
  if (!response.data.id) throw new Error("Google Drive did not return a folder ID.");
  return response.data.id;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  if (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASSWORD) {
    throw new Error("Email delivery is not configured.");
  }
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: config.SMTP_PORT === 465,
    auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD },
  });
  await transport.sendMail({ from: config.SMTP_FROM, to, subject, text });
}

export async function sendSms(to: string, body: string): Promise<void> {
  if (!config.TWILIO_ACCOUNT_SID || !config.TWILIO_AUTH_TOKEN || !config.TWILIO_FROM) {
    throw new Error("SMS delivery is not configured.");
  }
  const credentials = Buffer.from(`${config.TWILIO_ACCOUNT_SID}:${config.TWILIO_AUTH_TOKEN}`).toString("base64");
  const form = new URLSearchParams({ To: to, From: config.TWILIO_FROM, Body: body });
  const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${config.TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: "POST",
    headers: { authorization: `Basic ${credentials}`, "content-type": "application/x-www-form-urlencoded" },
    body: form,
  });
  if (!response.ok) throw new Error(`SMS delivery failed (${response.status}).`);
}

export async function sendWhatsApp(to: string, body: string): Promise<void> {
  if (!config.WHATSAPP_ACCESS_TOKEN || !config.WHATSAPP_PHONE_NUMBER_ID) {
    throw new Error("WhatsApp delivery is not configured.");
  }
  const recipient = to.replace(/\D/g, "");
  if (!/^[1-9]\d{7,14}$/.test(recipient)) throw new Error("WhatsApp recipient is not a valid international number.");
  const template = config.WHATSAPP_TEMPLATE_NAME;
  const response = await fetch(`https://graph.facebook.com/v21.0/${config.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.WHATSAPP_ACCESS_TOKEN}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(template
      ? {
        messaging_product: "whatsapp",
        to: recipient,
        type: "template",
        template: {
          name: template,
          language: { code: config.WHATSAPP_TEMPLATE_LANGUAGE },
          components: [{ type: "body", parameters: [{ type: "text", text: body }] }],
        },
      }
      : {
        messaging_product: "whatsapp",
        to: recipient,
        type: "text",
        text: { body },
      }),
  });
  if (!response.ok) throw new Error(`WhatsApp delivery failed (${response.status}).`);
}