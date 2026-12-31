import { createHash, randomBytes } from "node:crypto";
import { Readable } from "node:stream";
import express, { type NextFunction, type Request, type RequestHandler, type Response, type Router } from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { rateLimit } from "express-rate-limit";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { BookingStatus, MediaCategory, MediaType, Prisma, UserRole } from "@prisma/client";
import { z, ZodError } from "zod";
import { authenticate, authenticateCouple, establishSession, requireRole, revokeRefreshToken, rotateRefreshToken } from "./auth.js";
import type { AuthenticatedRequest } from "./auth.js";
import { config } from "./config.js";
import { prisma } from "./db.js";
import {
  cancelCalendarBooking,
  createCalendarBooking,
  createDriveEventFolder,
  createUploadUrl,
  getGoogleAuthorizationUrl,
  getGoogleIdentity,
  calendarBlocksSlot,
  listCalendarBusyPeriods,
  sendEmail,
  sendSms,
  sendWhatsApp,
  rescheduleCalendarBooking,
  verifyUploadedObject,
} from "./services/integrations.js";

const app = express();
const api = express.Router();
const cookieName = "atelier_refresh";
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
const adminOnly = [authenticate, requireRole(UserRole.ADMIN)];
const authRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 12, standardHeaders: "draft-7", legacyHeaders: false });
const guestGalleryRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 30, standardHeaders: "draft-7", legacyHeaders: false });
const enquiryRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: "draft-7", legacyHeaders: false });
const timeSlots = ["09:00-13:00", "14:00-18:00", "18:00-22:00"] as const;
const defaultStudioSettings = {
  studioName: "Akanksha Studio",
  logoLabel: "A",
  brandColor: "#D4AF37",
  contactEmail: "contact@akankshastudio.com",
  studioPhone: "8429744685",
  personalEmail: "akankshastudioakb@gmail.com",
  studioAddress: "Baskhari Road RAMABAI P.G. COLLEGE Shreenathpur Akbarpur Ambedkar Nagar",
  mapUrl: "",
  instagramUrl: "",
  youtubeUrl: "",
  reelsUrl: "",
  clientFeedback: "",
  demoMode: false,
  tagline: "Wedding Stories, Artfully Told",
  heroEyebrow: "Wedding photography & cinema",
  heroTitle: "A love like",
  heroAccent: "no other.",
  heroDescription: "Honest, artful stories of the people and moments you will carry with you — made slowly, and made to last.",
  heroImageUrl: "/media/01-jpg.webp",
  portfolioEyebrow: "A few of our favorites",
  portfolioTitle: "Stories that stay.",
  experienceEyebrow: "The Akanksha Studio approach",
  experienceTitle: "Presence over poses.",
};
const studioSettingsSchema = z.object({
  studioName: z.string().trim().min(2).max(80),
  logoLabel: z.string().trim().min(1).max(6),
  brandColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  contactEmail: z.union([z.literal(""), z.string().email().max(254)]),
  studioPhone: z.string().trim().max(30),
  personalEmail: z.union([z.literal(""), z.string().email().max(254)]),
  studioAddress: z.string().trim().max(300),
  mapUrl: z.union([z.literal(""), z.string().url().max(2048)]),
  instagramUrl: z.union([z.literal(""), z.string().url().max(2048)]),
  youtubeUrl: z.union([z.literal(""), z.string().url().max(2048)]),
  reelsUrl: z.union([z.literal(""), z.string().url().max(2048)]),
  clientFeedback: z.string().trim().max(8000).default(""),
  demoMode: z.boolean(),
  tagline: z.string().trim().min(2).max(160),
  heroEyebrow: z.string().trim().min(2).max(100),
  heroTitle: z.string().trim().min(2).max(120),
  heroAccent: z.string().trim().min(2).max(80),
  heroDescription: z.string().trim().min(2).max(500),
  heroImageUrl: z.union([z.literal(""), z.string().url().max(2048), z.string().regex(/^\/media\/[A-Za-z0-9._/-]+$/)]),
  portfolioEyebrow: z.string().trim().min(2).max(100),
  portfolioTitle: z.string().trim().min(2).max(120),
  experienceEyebrow: z.string().trim().min(2).max(100),
  experienceTitle: z.string().trim().min(2).max(120),
});

function parseDateOnly(value: string): Date | null {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? date : null;
}

function catchAsyncRoutes(router: Router): void {
  const methods = ["get", "post", "patch", "delete"] as const;
  for (const method of methods) {
    const register = router[method].bind(router) as (path: string, ...handlers: RequestHandler[]) => Router;
    Object.defineProperty(router, method, {
      configurable: true,
      value: (path: string, ...handlers: RequestHandler[]) => register(
        path,
        ...handlers.map((handler): RequestHandler => (request, response, next) => {
          try {
            Promise.resolve(handler(request, response, next)).catch(next);
          } catch (error) {
            next(error);
          }
        }),
      ),
    });
  }
}
catchAsyncRoutes(api);

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: config.FRONTEND_ORIGIN, credentials: true, methods: ["GET", "POST", "PATCH", "DELETE"], allowedHeaders: ["Content-Type", "Authorization"] }));
app.use(express.json({ limit: "10mb" }));
app.use(cookieParser());
app.set("json replacer", (_key: string, value: unknown) => typeof value === "bigint" ? value.toString() : value);
app.get("/healthz", (_request, response) => response.json({ status: "ok" }));

api.post("/auth/register", authRateLimit, async (request, response) => {
  const input = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()),
    phone: z.string().trim().max(40).optional(),
    password: z.string().min(12).max(128),
  }).parse(request.body);
  const token = randomBytes(32).toString("base64url");
  try {
    const user = await prisma.user.create({
      data: {
        name: input.name,
        email: input.email,
        phone: input.phone,
        passwordHash: await bcrypt.hash(input.password, 12),
        emailTokens: {
          create: {
            tokenHash: hash(token),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        },
      },
      select: { id: true, name: true, email: true },
    });
    await sendEmail(
      user.email,
      "Verify your Akanksha Studio account",
      `Complete your registration: ${config.FRONTEND_ORIGIN}/verify-email?token=${encodeURIComponent(token)}`,
    );
    response.status(201).json({ message: "Account created. Check your email to verify it.", user });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      response.status(409).json({ error: "An account with this email already exists." });
      return;
    }
    throw error;
  }
});

api.get("/settings", async (_request, response) => {
  const record = await prisma.studioSettings.findUnique({ where: { id: "default" } });
  const savedSettings = record?.settings;
  const parsed = studioSettingsSchema.safeParse(savedSettings);
  response.json({ settings: parsed.success ? parsed.data : defaultStudioSettings });
});

api.post("/enquiries", enquiryRateLimit, async (request, response) => {
  const input = z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().email().max(254).transform((value) => value.toLowerCase()),
    phone: z.union([z.literal(""), z.string().regex(/^\+?[1-9]\d{7,14}$/)]).optional(),
    celebration: z.string().trim().max(160).optional(),
    message: z.string().trim().min(5).max(4000),
  }).parse(request.body);
  const enquiry = await prisma.enquiry.create({
    data: {
      name: input.name,
      email: input.email,
      phone: input.phone || null,
      celebration: input.celebration || null,
      message: input.message,
    },
  });
  const settingsRecord = await prisma.studioSettings.findUnique({ where: { id: "default" } });
  const settings = studioSettingsSchema.safeParse(settingsRecord?.settings);
  const studio = settings.success ? settings.data : defaultStudioSettings;
  const whatsappConfigured = Boolean(config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID);
  const studioRecipient = studio.studioPhone.replace(/\D/g, "");
  const guestRecipient = input.phone?.replace(/\D/g, "") ?? "";
  const notification = `New Akanksha Studio enquiry\nName: ${input.name}\nEmail: ${input.email}\nPhone: ${input.phone || "Not provided"}\nCelebration: ${input.celebration || "Not specified"}\nMessage: ${input.message}`;
  const acknowledgements = await Promise.allSettled([
    ...(whatsappConfigured && studioRecipient
      ? [sendWhatsApp(studioRecipient, notification)]
      : []),
    ...(whatsappConfigured && guestRecipient
      ? [sendWhatsApp(guestRecipient, `Thank you, ${input.name}. We received your Akanksha Studio enquiry and will contact you shortly.`)]
      : []),
  ]);
  const emailSent = studio.contactEmail
    ? await sendEmail(studio.contactEmail, `New Akanksha Studio enquiry from ${input.name}`, notification)
      .then(() => true)
      .catch((error) => {
        console.error("Enquiry email notification failed.", error);
        return false;
      })
    : false;
  const whatsappSent = acknowledgements.some((result) => result.status === "fulfilled");
  if (whatsappSent) await prisma.enquiry.update({ where: { id: enquiry.id }, data: { whatsappSent: true } });
  response.status(201).json({
    enquiry: { id: enquiry.id },
    whatsappConfigured,
    whatsappSent,
    emailSent,
  });
});

api.get("/admin/settings", ...adminOnly, async (_request, response) => {
  const record = await prisma.studioSettings.findUnique({ where: { id: "default" } });
  const parsed = studioSettingsSchema.safeParse(record?.settings);
  response.json({ settings: parsed.success ? parsed.data : defaultStudioSettings });
});

api.patch("/admin/settings", ...adminOnly, async (request, response) => {
  const settings = studioSettingsSchema.parse(request.body);
  await prisma.studioSettings.upsert({
    where: { id: "default" },
    create: { id: "default", settings },
    update: { settings },
  });
  response.json({ settings });
});

api.get("/admin/integrations", ...adminOnly, async (_request, response) => {
  response.json({
    integrations: {
      storage: Boolean(config.S3_BUCKET),
      google: Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET && config.GOOGLE_REFRESH_TOKEN),
      email: Boolean(config.SMTP_HOST && config.SMTP_USER && config.SMTP_PASSWORD),
      sms: Boolean(config.TWILIO_ACCOUNT_SID && config.TWILIO_AUTH_TOKEN && config.TWILIO_FROM),
      whatsapp: Boolean(
        (config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID)
        || (config.TWILIO_ACCOUNT_SID && config.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM),
      ),
    },
  });
});

api.post("/auth/login", authRateLimit, async (request, response) => {
  const input = z.object({ email: z.string().email().transform((value) => value.toLowerCase()), password: z.string().min(1).max(128) }).parse(request.body);
  const user = await prisma.user.findUnique({ where: { email: input.email } });
  if (!user?.passwordHash || !(await bcrypt.compare(input.password, user.passwordHash))) {
    response.status(401).json({ error: "Email or password is incorrect." });
    return;
  }
  if (!user.emailVerified) {
    response.status(403).json({ error: "Verify your email before signing in." });
    return;
  }
  await establishSession(response, { id: user.id, role: user.role });
});

api.post("/auth/refresh", async (request, response) => {
  const user = await rotateRefreshToken(request.cookies[cookieName] as string | undefined, response);
  if (!user) {
    response.status(401).json({ error: "Refresh session is invalid or expired." });
    return;
  }
  response.json({ user: { id: user.id, role: user.role } });
});

api.post("/auth/logout", async (request, response) => {
  await revokeRefreshToken(request.cookies[cookieName] as string | undefined, response);
  response.status(204).end();
});

api.post("/auth/verify-email", async (request, response) => {
  const { token } = z.object({ token: z.string().min(20).max(200) }).parse(request.body);
  const verification = await prisma.emailVerificationToken.findUnique({ where: { tokenHash: hash(token) } });
  if (!verification || verification.usedAt || verification.expiresAt <= new Date()) {
    response.status(400).json({ error: "Verification token is invalid or expired." });
    return;
  }
  const verified = await prisma.$transaction(async (transaction) => {
    const consumed = await transaction.emailVerificationToken.updateMany({
      where: { id: verification.id, usedAt: null, expiresAt: { gt: new Date() } },
      data: { usedAt: new Date() },
    });
    if (consumed.count !== 1) return false;
    await transaction.user.update({ where: { id: verification.userId }, data: { emailVerified: new Date() } });
    return true;
  });
  if (!verified) {
    response.status(400).json({ error: "Verification token is invalid or expired." });
    return;
  }
  response.json({ message: "Email verified. You can now sign in." });
});

api.get("/auth/google", (_request, response) => {
  const state = randomBytes(24).toString("base64url");
  response.cookie("atelier_oauth_state", state, {
    httpOnly: true,
    secure: config.COOKIE_SECURE === "true" || config.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 10 * 60 * 1000,
    path: "/api/auth/google",
  });
  response.redirect(getGoogleAuthorizationUrl(state));
});

api.get("/auth/google/callback", async (request, response) => {
  const state = z.string().min(16).parse(request.query.state);
  const code = z.string().min(1).parse(request.query.code);
  if (!request.cookies.atelier_oauth_state || request.cookies.atelier_oauth_state !== state) {
    response.status(400).json({ error: "OAuth state validation failed." });
    return;
  }
  response.clearCookie("atelier_oauth_state", { path: "/api/auth/google" });
  const identity = await getGoogleIdentity(code);
  const user = await prisma.user.upsert({
    where: { email: identity.email.toLowerCase() },
    update: { googleId: identity.googleId, emailVerified: new Date() },
    create: {
      name: identity.name,
      email: identity.email.toLowerCase(),
      googleId: identity.googleId,
      emailVerified: new Date(),
    },
    select: { id: true, role: true },
  });
  const rawToken = randomBytes(48).toString("base64url");
  await prisma.refreshToken.create({
    data: { userId: user.id, tokenHash: hash(rawToken), expiresAt: new Date(Date.now() + 30 * 86400000) },
  });
  response.cookie(cookieName, rawToken, {
    httpOnly: true,
    secure: config.COOKIE_SECURE === "true" || config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth",
    maxAge: 30 * 86400000,
  });
  const accessToken = jwt.sign({ role: user.role }, config.JWT_ACCESS_SECRET, { subject: user.id, expiresIn: "15m", issuer: "atelier-api", audience: "atelier-web" });
  response.cookie("atelier_access", accessToken, {
    httpOnly: true,
    secure: config.COOKIE_SECURE === "true" || config.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api",
    maxAge: 15 * 60 * 1000,
  });
  response.redirect(`${config.FRONTEND_ORIGIN}/portal`);
});

api.get("/me", authenticate, async (request: AuthenticatedRequest, response) => {
  const user = await prisma.user.findUnique({
    where: { id: request.auth!.userId },
    select: { id: true, name: true, email: true, phone: true, role: true, emailVerified: true, notificationPrefs: true },
  });
  if (!user) {
    response.status(404).json({ error: "Account not found." });
    return;
  }
  response.json({ user });
});

api.patch("/me/notifications", authenticate, async (request: AuthenticatedRequest, response) => {
  const prefs = z.object({ email: z.boolean(), sms: z.boolean() }).parse(request.body);
  const user = await prisma.user.update({
    where: { id: request.auth!.userId },
    data: { notificationPrefs: prefs },
    select: { notificationPrefs: true },
  });
  response.json(user);
});

api.get("/packages", async (_request, response) => {
  const packages = await prisma.servicePackage.findMany({
    where: { isActive: true },
    orderBy: [{ category: "asc" }, { subcategory: "asc" }, { price: "asc" }],
  });
  response.json({ packages });
});

api.get("/bookings/availability", async (request, response) => {
  const month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/).parse(request.query.month);
  const start = new Date(`${month}-01T00:00:00.000Z`);
  if (Number.isNaN(start.getTime())) throw new Error("Invalid month.");
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const [bookings, blocks, calendarBusy] = await Promise.all([
    prisma.booking.findMany({
      where: { eventDate: { gte: start, lt: end }, status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] } },
      select: { eventDate: true, timeSlot: true, status: true },
    }),
    prisma.blockedDate.findMany({ where: { date: { gte: start, lt: end } }, select: { date: true, reason: true } }),
    listCalendarBusyPeriods(start, end),
  ]);
  const calendarBusySlots: Array<{ date: string; timeSlot: string }> = [];
  if (calendarBusy) {
    for (let cursor = new Date(start); cursor < end; cursor.setUTCDate(cursor.getUTCDate() + 1)) {
      const date = cursor.toISOString().slice(0, 10);
      for (const timeSlot of timeSlots) {
        if (calendarBlocksSlot(calendarBusy, date, timeSlot)) calendarBusySlots.push({ date, timeSlot });
      }
    }
  }
  response.json({
    blockedDates: blocks.map((block) => ({ date: block.date.toISOString().slice(0, 10), reason: block.reason })),
    bookedSlots: bookings.map((booking) => ({ date: booking.eventDate.toISOString().slice(0, 10), timeSlot: booking.timeSlot, status: booking.status })),
    calendarBusySlots,
    googleCalendarConfigured: calendarBusy !== null,
  });
});

api.post("/bookings", authenticate, async (request: AuthenticatedRequest, response) => {
  const input = z.object({
    packageId: z.string().uuid(),
    selectedServiceIds: z.array(z.string().uuid()).max(24).default([]),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: z.enum(timeSlots),
    venue: z.string().trim().min(2).max(300),
    notes: z.string().trim().max(4000).optional(),
    suggestedPrice: z.union([
      z.literal(""),
      z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).refine((value) => Number(value) > 0, "Enter an amount above zero."),
    ]).optional(),
  }).parse(request.body);
  const eventDate = parseDateOnly(input.eventDate);
  if (!eventDate || input.eventDate < new Date().toISOString().slice(0, 10)) {
    response.status(400).json({ error: "Choose a valid future event date." });
    return;
  }
  const booking = await prisma.$transaction(async (transaction) => {
    const lockKey = `${input.eventDate}:${input.timeSlot}`;
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const [blocked, existing, servicePackage, addOns] = await Promise.all([
      transaction.blockedDate.findFirst({ where: { date: eventDate } }),
      transaction.booking.findFirst({
        where: { eventDate, timeSlot: input.timeSlot, status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] } },
      }),
      transaction.servicePackage.findFirst({ where: { id: input.packageId, isActive: true, isAddOn: false } }),
      input.selectedServiceIds.length
        ? transaction.servicePackage.findMany({
          where: { id: { in: input.selectedServiceIds }, isActive: true, isAddOn: true },
          select: { id: true, title: true, category: true, subcategory: true, price: true },
        })
        : Promise.resolve([]),
    ]);
    const calendarBusy = await listCalendarBusyPeriods(eventDate, new Date(eventDate.getTime() + 24 * 60 * 60 * 1000));
    if (blocked || existing || !servicePackage || addOns.length !== new Set(input.selectedServiceIds).size || calendarBlocksSlot(calendarBusy, input.eventDate, input.timeSlot)) return null;
    return transaction.booking.create({
      data: {
        userId: request.auth!.userId,
        packageId: servicePackage.id,
        eventDate,
        timeSlot: input.timeSlot,
        venue: input.venue,
        notes: input.notes,
        suggestedPrice: input.suggestedPrice ? new Prisma.Decimal(input.suggestedPrice) : null,
        requestedServicesJson: addOns.map((item) => ({
          id: item.id,
          title: item.title,
          category: item.category,
          subcategory: item.subcategory,
          price: item.price.toString(),
        })),
      },
      include: { package: true },
    });
  });
  if (!booking) {
    response.status(409).json({ error: "That date or time is unavailable, or the selected package is inactive." });
    return;
  }
  response.status(201).json({ booking });
});

api.get("/bookings/mine", authenticate, async (request: AuthenticatedRequest, response) => {
  const bookings = await prisma.booking.findMany({
    where: { userId: request.auth!.userId },
    include: { package: { select: { title: true, price: true } } },
    orderBy: { eventDate: "desc" },
  });
  response.json({ bookings });
});

api.patch("/bookings/:id/cancel", authenticate, async (request: AuthenticatedRequest, response) => {
  const id = z.string().uuid().parse(request.params.id);
  const booking = await prisma.booking.findFirst({ where: { id, userId: request.auth!.userId } });
  if (!booking || (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED)) {
    response.status(404).json({ error: "Active booking not found." });
    return;
  }
  if (booking.status === BookingStatus.CONFIRMED && booking.googleCalendarEventId) {
    await cancelCalendarBooking(booking.googleCalendarEventId);
  }
  await prisma.booking.update({ where: { id }, data: { status: BookingStatus.CANCELLED } });
  response.status(204).end();
});

api.patch("/bookings/:id/reschedule", authenticate, async (request: AuthenticatedRequest, response) => {
  const id = z.string().uuid().parse(request.params.id);
  const input = z.object({
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeSlot: z.enum(timeSlots),
  }).parse(request.body);
  const eventDate = parseDateOnly(input.eventDate);
  if (!eventDate || input.eventDate < new Date().toISOString().slice(0, 10)) {
    response.status(400).json({ error: "Choose a valid future event date." });
    return;
  }
  const booking = await prisma.booking.findFirst({ where: { id, userId: request.auth!.userId }, include: { user: true, package: true } });
  if (!booking || (booking.status !== BookingStatus.PENDING && booking.status !== BookingStatus.CONFIRMED)) {
    response.status(404).json({ error: "Active booking not found." });
    return;
  }
  if (booking.eventDate.toISOString().slice(0, 10) === input.eventDate && booking.timeSlot === input.timeSlot) {
    response.json({
      booking: {
        id: booking.id,
        userId: booking.userId,
        packageId: booking.packageId,
        eventDate: booking.eventDate,
        timeSlot: booking.timeSlot,
        venue: booking.venue,
        status: booking.status,
        googleCalendarEventId: booking.googleCalendarEventId,
        notes: booking.notes,
        createdAt: booking.createdAt,
        updatedAt: booking.updatedAt,
      },
    });
    return;
  }
  const updated = await prisma.$transaction(async (transaction) => {
    const lockKey = `${input.eventDate}:${input.timeSlot}`;
    await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;
    const [blocked, conflict] = await Promise.all([
      transaction.blockedDate.findFirst({ where: { date: eventDate } }),
      transaction.booking.findFirst({
        where: {
          id: { not: booking.id },
          eventDate,
          timeSlot: input.timeSlot,
          status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
        },
      }),
    ]);
    const calendarBusy = await listCalendarBusyPeriods(eventDate, new Date(eventDate.getTime() + 24 * 60 * 60 * 1000));
    if (blocked || conflict || calendarBlocksSlot(calendarBusy, input.eventDate, input.timeSlot)) return null;
    if (booking.status === BookingStatus.CONFIRMED && booking.googleCalendarEventId) {
      await rescheduleCalendarBooking({
        calendarEventId: booking.googleCalendarEventId,
        title: `${booking.package.title} — ${booking.user.name}`,
        venue: booking.venue,
        eventDate,
        timeSlot: input.timeSlot,
      });
    }
    return transaction.booking.update({ where: { id }, data: { eventDate, timeSlot: input.timeSlot } });
  });
  if (!updated) {
    response.status(409).json({ error: "That date or time is unavailable." });
    return;
  }
  response.json({ booking: updated });
});

api.patch("/admin/bookings/:id/status", ...adminOnly, async (request, response) => {
  const id = z.string().uuid().parse(request.params.id);
  const { status } = z.object({ status: z.enum(["CONFIRMED", "REJECTED", "COMPLETED", "CANCELLED"]) }).parse(request.body);
  const booking = await prisma.booking.findUnique({ where: { id }, include: { user: true, package: true } });
  if (!booking) {
    response.status(404).json({ error: "Booking not found." });
    return;
  }
  if (status === "CONFIRMED" && booking.status !== BookingStatus.PENDING) {
    response.status(409).json({ error: "Only pending bookings can be confirmed." });
    return;
  }
  if (status === "CONFIRMED") {
    const calendarId = await createCalendarBooking({
      title: `${booking.package.title} — ${booking.user.name}`,
      venue: booking.venue,
      eventDate: booking.eventDate,
      timeSlot: booking.timeSlot,
      notes: booking.notes,
    });
    const updated = await prisma.booking.update({
      where: { id },
      data: { status, googleCalendarEventId: calendarId },
      include: {
        user: { select: { id: true, name: true, email: true, phone: true, role: true, notificationPrefs: true } },
        package: true,
      },
    });
    const prefs = updated.user.notificationPrefs as { email?: boolean; sms?: boolean };
    const results = await Promise.allSettled([
      ...(prefs.email
        ? [sendEmail(updated.user.email, "Your Akanksha Studio booking is confirmed", `${updated.package.title} on ${updated.eventDate.toISOString().slice(0, 10)} at ${updated.venue}.`)]
        : []),
      ...(updated.user.phone && prefs.sms
        ? [sendSms(updated.user.phone, `Your Akanksha Studio booking is confirmed for ${updated.eventDate.toISOString().slice(0, 10)}.`)]
        : []),
    ]);
    const failures = results.filter((result) => result.status === "rejected");
    if (failures.length) {
      failures.forEach((failure) => console.error("Booking notification failed.", failure.status === "rejected" ? failure.reason : undefined));
      response.status(502).json({ booking: updated, warning: "Booking confirmed, but one or more notifications failed. Check server logs." });
      return;
    }
    response.json({ booking: updated });
    return;
  }
  if ((status === BookingStatus.CANCELLED || status === BookingStatus.REJECTED) && booking.googleCalendarEventId) {
    await cancelCalendarBooking(booking.googleCalendarEventId);
  }
  const updated = await prisma.booking.update({ where: { id }, data: { status } });
  response.json({ booking: updated });
});

api.patch("/admin/bookings/:id/payment", ...adminOnly, async (request, response) => {
  const id = z.string().uuid().parse(request.params.id);
  const input = z.object({
    agreedPrice: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/).nullable(),
    amountPaid: z.string().regex(/^\d{1,8}(?:\.\d{1,2})?$/),
    paymentDueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }).parse(request.body);
  const booking = await prisma.booking.findUnique({
    where: { id },
    include: { user: { select: { name: true, phone: true } }, package: true },
  });
  if (!booking) {
    response.status(404).json({ error: "Booking not found." });
    return;
  }
  const agreedPrice = input.agreedPrice === null ? null : new Prisma.Decimal(input.agreedPrice);
  const amountPaid = new Prisma.Decimal(input.amountPaid);
  const paymentDueDate = input.paymentDueDate ? parseDateOnly(input.paymentDueDate) : null;
  if (input.paymentDueDate && !paymentDueDate) {
    response.status(400).json({ error: "Choose a valid payment due date." });
    return;
  }
  if ((agreedPrice === null && !amountPaid.isZero()) || (agreedPrice !== null && amountPaid.gt(agreedPrice))) {
    response.status(400).json({ error: "The recorded payment must not exceed the agreed total." });
    return;
  }
  const updated = await prisma.booking.update({
    where: { id },
    data: { agreedPrice, amountPaid, paymentDueDate },
  });
  let quotationSent = false;
  let warning: string | undefined;
  if (agreedPrice !== null && booking.user.phone) {
    const recipient = booking.user.phone.replace(/\D/g, "");
    const addOns = Array.isArray(booking.requestedServicesJson)
      ? (booking.requestedServicesJson as Array<{ subcategory?: string; price?: string | number }>)
      : [];
    const addOnText = addOns.length
      ? `\nAdd-ons: ${addOns.map((item) => `${item.subcategory || "Service"} (Rs. ${Number(item.price).toLocaleString("en-IN")})`).join(", ")}`
      : "";
    const quotation = `Akanksha Studio quotation\n${booking.package.title}\nEvent: ${booking.eventDate.toISOString().slice(0, 10)}\nVenue: ${booking.venue}${addOnText}\nAgreed total: Rs. ${agreedPrice.toFixed(2)}\nAmount paid: Rs. ${amountPaid.toFixed(2)}${paymentDueDate ? `\nPayment due: ${paymentDueDate.toISOString().slice(0, 10)}` : ""}\nPlease reply to this WhatsApp message if you have any questions.`;
    try {
      await sendWhatsApp(recipient, quotation);
      quotationSent = true;
    } catch (error) {
      warning = error instanceof Error ? error.message : "Quotation could not be sent via WhatsApp.";
      console.error("Automatic quotation WhatsApp delivery failed.", error);
    }
  }
  response.json({ booking: updated, quotationSent, warning });
});

api.post("/admin/blocked-dates", ...adminOnly, async (request, response) => {
  const input = z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), reason: z.string().trim().min(2).max(300) }).parse(request.body);
  const date = parseDateOnly(input.date);
  if (!date) {
    response.status(400).json({ error: "Choose a valid calendar date." });
    return;
  }
  const blocked = await prisma.blockedDate.create({ data: { date, reason: input.reason, source: "ADMIN" } });
  response.status(201).json({ blockedDate: blocked });
});

api.post("/admin/packages", ...adminOnly, async (request, response) => {
  const input = z.object({
    title: z.string().trim().min(2).max(120),
    category: z.string().trim().min(2).max(80),
    subcategory: z.string().trim().min(2).max(80).default("General"),
    isAddOn: z.boolean().default(false),
    price: z.number().positive().max(1_000_000),
    durationHours: z.number().int().positive().max(72),
    deliverablesJson: z.array(z.string().trim().min(1).max(200)).min(1).max(40),
  }).parse(request.body);
  const servicePackage = await prisma.servicePackage.create({ data: input });
  response.status(201).json({ package: servicePackage });
});

api.patch("/admin/packages/:packageId", ...adminOnly, async (request, response) => {
  const packageId = z.string().uuid().parse(request.params.packageId);
  const input = z.object({
    title: z.string().trim().min(2).max(120).optional(),
    category: z.string().trim().min(2).max(80).optional(),
    subcategory: z.string().trim().min(2).max(80).optional(),
    isAddOn: z.boolean().optional(),
    price: z.number().positive().max(1_000_000).optional(),
    durationHours: z.number().int().positive().max(72).optional(),
    deliverablesJson: z.array(z.string().trim().min(1).max(200)).min(1).max(40).optional(),
    isActive: z.boolean().optional(),
  }).refine((value) => Object.keys(value).length > 0).parse(request.body);
  const servicePackage = await prisma.servicePackage.update({ where: { id: packageId }, data: input });
  response.json({ package: servicePackage });
});

api.get("/admin/packages", ...adminOnly, async (_request, response) => {
  const packages = await prisma.servicePackage.findMany({ orderBy: [{ isActive: "desc" }, { category: "asc" }, { subcategory: "asc" }, { price: "asc" }] });
  response.json({ packages });
});

api.post("/admin/events", ...adminOnly, async (request, response) => {
  const input = z.object({
    title: z.string().trim().min(2).max(180),
    coupleNames: z.string().trim().min(2).max(180),
    coupleWhatsappNumber: z.union([z.literal(""), z.string().regex(/^\+?[1-9]\d{7,14}$/)]).optional(),
    marriageDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    isPublished: z.boolean().default(false),
  }).parse(request.body);
  const marriageDate = parseDateOnly(input.marriageDate);
  if (!marriageDate) {
    response.status(400).json({ error: "Choose a valid marriage date." });
    return;
  }
  const slugBase = input.coupleNames.toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70);
  const slug = `${slugBase || "event"}-${randomBytes(3).toString("hex")}`;
  const passcode = randomBytes(5).toString("base64url");
  const savedSettings = await prisma.studioSettings.findUnique({ where: { id: "default" }, select: { settings: true } });
  const demoMode = studioSettingsSchema.safeParse(savedSettings?.settings).success
    ? studioSettingsSchema.parse(savedSettings?.settings).demoMode
    : defaultStudioSettings.demoMode;
  const googleConfigured = Boolean(config.GOOGLE_CLIENT_ID && config.GOOGLE_CLIENT_SECRET && config.GOOGLE_REFRESH_TOKEN);
  const folderId = googleConfigured ? await createDriveEventFolder(input.title) : undefined;
  if (!googleConfigured && !demoMode) {
    response.status(503).json({ error: "Google Drive is not configured. Configure Google or enable demo mode before creating events." });
    return;
  }
  const event = await prisma.weddingEvent.create({
    data: {
      ...input,
      coupleWhatsappNumber: input.coupleWhatsappNumber || null,
      marriageDate,
      slug,
      passcodeHash: await bcrypt.hash(passcode, 12),
      googleDriveFolderId: folderId,
    },
    select: { id: true, title: true, coupleNames: true, coupleWhatsappNumber: true, marriageDate: true, slug: true, isPublished: true, coverImageUrl: true },
  });
  response.status(201).json({ event, couplePasscode: passcode, guestUrl: `${config.FRONTEND_ORIGIN}/guest/${slug}` });
});

api.post("/admin/events/:eventId/send-couple-whatsapp", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const { passcode } = z.object({ passcode: z.string().min(4).max(64) }).parse(request.body);
  const event = await prisma.weddingEvent.findUnique({
    where: { id: eventId },
    select: { title: true, coupleNames: true, marriageDate: true, slug: true, passcodeHash: true, coupleWhatsappNumber: true },
  });
  if (!event || !event.coupleWhatsappNumber || !(await bcrypt.compare(passcode, event.passcodeHash))) {
    response.status(404).json({ error: "Event invitation could not be verified." });
    return;
  }
  const message = [
    `Hello ${event.coupleNames}, your private ${event.title} gallery is ready.`,
    `Event code: ${event.slug}`,
    `Wedding date: ${event.marriageDate.toISOString().slice(0, 10)}`,
    `Passcode: ${passcode}`,
    `Open your gallery: ${config.FRONTEND_ORIGIN}/couple-portal`,
    "Keep this message private. Your passcode gives access to your event gallery.",
  ].join("\n");
  await sendWhatsApp(event.coupleWhatsappNumber, message);
  response.json({ sent: true });
});

api.get("/admin/events", ...adminOnly, async (_request, response) => {
  const events = await prisma.weddingEvent.findMany({
    select: {
      id: true,
      title: true,
      coupleNames: true,
      marriageDate: true,
      slug: true,
      isPublished: true,
      coverImageUrl: true,
      selectionsSubmittedAt: true,
      _count: { select: { media: true, guestEnrollments: true } },
    },
    orderBy: { marriageDate: "desc" },
  });
  response.json({ events });
});

api.get("/admin/events/:eventId", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const event = await prisma.weddingEvent.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      title: true,
      coupleNames: true,
      marriageDate: true,
      slug: true,
      isPublished: true,
      coverImageUrl: true,
      selectionsSubmittedAt: true,
      media: { orderBy: { sortOrder: "asc" } },
      faceClusters: { orderBy: { label: "asc" }, select: { id: true, label: true, representativeCropUrl: true } },
    },
  });
  if (!event) {
    response.status(404).json({ error: "Event not found." });
    return;
  }
  response.json({ event });
});

api.post("/admin/events/:eventId/sync", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const workerResponse = await fetch(`${config.AI_WORKER_URL}/sync-folder`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
    body: JSON.stringify({ eventId }),
    signal: AbortSignal.timeout(8000),
  });
  if (!workerResponse.ok) {
    response.status(502).json({ error: `AI worker rejected the folder sync (${workerResponse.status}).` });
    return;
  }
  response.status(202).json(await workerResponse.json());
});

api.post("/admin/events/:eventId/recluster", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const workerResponse = await fetch(`${config.AI_WORKER_URL}/cluster-event`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
    body: JSON.stringify({ eventId }),
    signal: AbortSignal.timeout(8000),
  });
  if (!workerResponse.ok) {
    response.status(502).json({ error: `AI worker rejected the reclustering job (${workerResponse.status}).` });
    return;
  }
  response.status(202).json(await workerResponse.json());
});

api.patch("/admin/events/:eventId", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const input = z.object({ isPublished: z.boolean().optional(), coverImageUrl: z.string().url().nullable().optional() }).refine((value) => Object.keys(value).length > 0).parse(request.body);
  const event = await prisma.weddingEvent.update({
    where: { id: eventId },
    data: input,
    select: { id: true, title: true, coupleNames: true, marriageDate: true, slug: true, isPublished: true, coverImageUrl: true },
  });
  response.json({ event });
});

api.post("/admin/events/:eventId/reopen-selections", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const reopened = await prisma.weddingEvent.updateMany({
    where: { id: eventId, selectionsSubmittedAt: { not: null } },
    data: { selectionsSubmittedAt: null },
  });
  if (!reopened.count) {
    const event = await prisma.weddingEvent.findUnique({ where: { id: eventId }, select: { id: true } });
    response.status(event ? 409 : 404).json({ error: event ? "Album selections have not been submitted." : "Event not found." });
    return;
  }
  response.json({ reopened: true });
});

api.get("/admin/events/:eventId/selections.csv", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const media = await prisma.mediaAsset.findMany({
    where: { eventId, isCoupleSelected: true },
    select: { originalFilename: true, coupleNote: true },
    orderBy: { sortOrder: "asc" },
  });
  const csvEscape = (value: string) => `"${value.replaceAll('"', '""')}"`;
  const csv = ["filename,note", ...media.map((item) => `${csvEscape(item.originalFilename)},${csvEscape(item.coupleNote ?? "")}`)].join("\r\n");
  response.type("text/csv").attachment(`selections-${eventId}.csv`).send(csv);
});

api.get("/admin/users", ...adminOnly, async (_request, response) => {
  const users = await prisma.user.findMany({
    select: { id: true, name: true, email: true, phone: true, role: true, emailVerified: true, createdAt: true },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
  response.json({ users });
});

api.patch("/admin/users/:userId/role", ...adminOnly, async (request: AuthenticatedRequest, response) => {
  const userId = z.string().uuid().parse(request.params.userId);
  const { role } = z.object({ role: z.nativeEnum(UserRole) }).parse(request.body);
  if (userId === request.auth!.userId && role !== UserRole.ADMIN) {
    response.status(400).json({ error: "You cannot remove your own administrator role." });
    return;
  }
  const user = await prisma.user.update({ where: { id: userId }, data: { role }, select: { id: true, name: true, email: true, role: true } });
  response.json({ user });
});

api.get("/portfolio", async (_request, response) => {
  const media = await prisma.mediaAsset.findMany({
    where: { isPortfolio: true, event: { isPublished: true } },
    include: { event: { select: { title: true, slug: true } } },
    orderBy: [{ eventId: "asc" }, { sortOrder: "asc" }],
    take: 120,
  });
  response.json({ media });
});

api.get("/events/:slug", async (request, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const event = await prisma.weddingEvent.findFirst({
    where: { slug, isPublished: true },
    select: { id: true, title: true, coupleNames: true, coverImageUrl: true, marriageDate: true },
  });
  if (!event) {
    response.status(404).json({ error: "Gallery not found." });
    return;
  }
  response.json({ event });
});

api.post("/events/:slug/couple-login", authRateLimit, async (request, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const { marriageDate, passcode } = z.object({
    marriageDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    passcode: z.string().min(4).max(64),
  }).parse(request.body);
  const event = await prisma.weddingEvent.findFirst({ where: { slug }, select: { id: true, marriageDate: true, passcodeHash: true, isPublished: true } });
  if (!event || event.marriageDate.toISOString().slice(0, 10) !== marriageDate || !(await bcrypt.compare(passcode, event.passcodeHash))) {
    response.status(401).json({ error: "Event details or passcode are incorrect." });
    return;
  }
  const accessToken = jwt.sign(
    { role: UserRole.COUPLE },
    config.JWT_ACCESS_SECRET,
    { subject: event.id, expiresIn: "8h", issuer: "atelier-api", audience: "atelier-couple" },
  );
  response.cookie("atelier_couple", accessToken, {
    httpOnly: true,
    secure: config.COOKIE_SECURE === "true" || config.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api/events",
    maxAge: 8 * 60 * 60 * 1000,
  });
  response.json({ eventId: event.id });
});

api.post("/events/:slug/couple-selections/submit", authenticateCouple, async (request: AuthenticatedRequest, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const event = await prisma.weddingEvent.findFirst({ where: { id: request.auth!.userId, slug } });
  if (!event) {
    response.status(404).json({ error: "Couple gallery not found." });
    return;
  }
  const submittedAt = new Date();
  const selectionCount = await prisma.$transaction(async (transaction) => {
    const submitted = await transaction.weddingEvent.updateMany({
      where: { id: event.id, selectionsSubmittedAt: null },
      data: { selectionsSubmittedAt: submittedAt },
    });
    if (!submitted.count) return null;
    return transaction.mediaAsset.count({
      where: { eventId: event.id, isCoupleSelected: true },
    });
  });
  if (selectionCount === null) {
    response.status(409).json({ error: "Album selections are already submitted. Ask your studio to reopen the gallery if you need changes." });
    return;
  }
  response.json({ submittedAt, selectionCount });
});

api.get("/events/:slug/couple-gallery", authenticateCouple, async (request: AuthenticatedRequest, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const event = await prisma.weddingEvent.findFirst({
    where: { id: request.auth!.userId, slug },
    select: {
      id: true,
      title: true,
      coupleNames: true,
      marriageDate: true,
      selectionsSubmittedAt: true,
      media: {
        orderBy: { sortOrder: "asc" },
        select: {
          id: true,
          originalFilename: true,
          s3Url: true,
          thumbnailUrl: true,
          mediaType: true,
          isCoupleSelected: true,
          coupleNote: true,
          faceMappings: { select: { faceClusterId: true, faceCluster: { select: { id: true, label: true } } } },
        },
      },
    },
  });
  if (!event) {
    response.status(404).json({ error: "Couple gallery not found." });
    return;
  }
  response.json({ event });
});

api.patch("/events/:slug/media/:mediaId/selection", authenticateCouple, async (request: AuthenticatedRequest, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const mediaId = z.string().uuid().parse(request.params.mediaId);
  const input = z.object({ isCoupleSelected: z.boolean(), coupleNote: z.string().max(1000).nullable() }).parse(request.body);
  const asset = await prisma.mediaAsset.findFirst({ where: { id: mediaId, event: { id: request.auth!.userId, slug } }, select: { id: true } });
  if (!asset) {
    response.status(404).json({ error: "Gallery image not found." });
    return;
  }
  const updatedCount = await prisma.mediaAsset.updateMany({
    where: { id: mediaId, event: { is: { id: request.auth!.userId, slug, selectionsSubmittedAt: null } } },
    data: { isCoupleSelected: input.isCoupleSelected, coupleNote: input.coupleNote },
  });
  if (!updatedCount.count) {
    response.status(409).json({ error: "Album selections are locked after submission. Ask your studio to reopen the gallery if you need changes." });
    return;
  }
  const updated = await prisma.mediaAsset.findUniqueOrThrow({ where: { id: mediaId } });
  response.json({ media: updated });
});

api.post("/events/:slug/match-selfie", guestGalleryRateLimit, async (request, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const { imageBase64, enrollmentId } = z.object({
    imageBase64: z.string().min(100).max(8_000_000),
    enrollmentId: z.string().uuid(),
    consent: z.literal(true),
  }).parse(request.body);
  const event = await prisma.weddingEvent.findFirst({ where: { slug, isPublished: true }, select: { id: true } });
  if (!event) {
    response.status(404).json({ error: "Gallery not found." });
    return;
  }
  const enrollment = await prisma.guestEnrollment.findFirst({ where: { id: enrollmentId, eventId: event.id } });
  if (!enrollment) {
    response.status(404).json({ error: "Register for this event gallery before searching for photos." });
    return;
  }
  const workerResponse = await fetch(`${config.AI_WORKER_URL}/match-selfie`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
    body: JSON.stringify({ eventId: event.id, imageBase64 }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!workerResponse.ok) {
    console.error("AI worker selfie match failed.", { status: workerResponse.status });
    response.status(502).json({ error: "Face matching is temporarily unavailable." });
    return;
  }
  const result = z.object({
    matched: z.boolean(),
    clusterId: z.string().uuid().optional(),
    label: z.string().optional(),
    similarity: z.number().optional(),
    matches: z.array(z.object({
      id: z.string(),
      originalFilename: z.string(),
      s3Url: z.string().url(),
      thumbnailUrl: z.string().url().nullable().optional(),
      mediaType: z.string().optional(),
    })),
    reason: z.string().optional(),
  }).parse(await workerResponse.json());
  if (result.matched) {
    if (!result.clusterId || !await prisma.faceCluster.findFirst({ where: { id: result.clusterId, eventId: event.id }, select: { id: true } })) {
      response.status(502).json({ error: "The matching service returned an invalid event match." });
      return;
    }
    await prisma.guestEnrollment.update({ where: { id: enrollment.id }, data: { matchedClusterId: result.clusterId } });
  }
  response.json(result);
});

api.post("/events/:slug/guest-enrollment", guestGalleryRateLimit, async (request, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const input = z.object({
    guestName: z.string().trim().min(2).max(120),
    whatsappNumber: z.string().trim().regex(/^\+?[1-9]\d{7,14}$/),
  }).parse(request.body);
  const event = await prisma.weddingEvent.findFirst({ where: { slug, isPublished: true }, select: { id: true } });
  if (!event) {
    response.status(404).json({ error: "Gallery not found." });
    return;
  }
  const enrollment = await prisma.guestEnrollment.create({
    data: {
      eventId: event.id,
      guestName: input.guestName,
      whatsappNumber: input.whatsappNumber,
      whatsappStatus: "REGISTERED",
    },
    select: { id: true },
  });
  response.status(201).json({ enrollmentId: enrollment.id });
});

api.post("/events/:slug/guest-delivery", authRateLimit, async (request, response) => {
  const slug = z.string().min(1).max(100).parse(request.params.slug);
  const input = z.object({
    guestName: z.string().trim().max(120).optional(),
    whatsappNumber: z.string().trim().min(8).max(32),
    clusterId: z.string().uuid(),
    enrollmentId: z.string().uuid(),
  }).parse(request.body);
  const event = await prisma.weddingEvent.findFirst({ where: { slug, isPublished: true } });
  if (!event) {
    response.status(404).json({ error: "Gallery not found." });
    return;
  }
  const cluster = await prisma.faceCluster.findFirst({ where: { id: input.clusterId, eventId: event.id } });
  if (!cluster) {
    response.status(400).json({ error: "The selected match does not belong to this event." });
    return;
  }
  const enrollment = await prisma.guestEnrollment.findFirst({ where: { id: input.enrollmentId, eventId: event.id } });
  if (!enrollment || enrollment.whatsappNumber !== input.whatsappNumber || enrollment.matchedClusterId !== cluster.id) {
    response.status(404).json({ error: "Guest registration not found for this event." });
    return;
  }
  const shareToken = jwt.sign(
    { eventId: event.id, clusterId: cluster.id },
    config.JWT_ACCESS_SECRET,
    { subject: enrollment.id, expiresIn: "24h", issuer: "atelier-api", audience: "atelier-guest-gallery" },
  );
  const driveShareLink = `${config.FRONTEND_ORIGIN}/guest/${slug}?share=${encodeURIComponent(shareToken)}`;
  const whatsappConfigured = Boolean(
    (config.WHATSAPP_ACCESS_TOKEN && config.WHATSAPP_PHONE_NUMBER_ID)
    || (config.TWILIO_ACCOUNT_SID && config.TWILIO_AUTH_TOKEN && process.env.TWILIO_WHATSAPP_FROM),
  );
  try {
    await prisma.guestEnrollment.update({
      where: { id: enrollment.id },
      data: { guestName: input.guestName ?? enrollment.guestName, whatsappNumber: input.whatsappNumber, matchedClusterId: cluster.id, driveShareLink, whatsappStatus: whatsappConfigured ? "PENDING" : "NOT_CONFIGURED" },
    });
    if (!whatsappConfigured) {
      response.status(202).json({ status: "READY", whatsappQueued: false, driveShareLink });
      return;
    }
    const workerResponse = await fetch(`${config.AI_WORKER_URL}/deliver-whatsapp`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
      body: JSON.stringify({ enrollmentId: enrollment.id }),
      signal: AbortSignal.timeout(8000),
    });
    if (!workerResponse.ok) throw new Error(`Worker rejected delivery job (${workerResponse.status}).`);
    const task = await workerResponse.json() as { taskId?: string };
    response.status(202).json({ status: "PENDING", whatsappQueued: true, taskId: task.taskId, driveShareLink });
  } catch (error) {
    await prisma.guestEnrollment.update({ where: { id: enrollment.id }, data: { whatsappStatus: "FAILED" } });
    console.error("WhatsApp gallery delivery failed.", error);
    response.status(202).json({
      status: "READY",
      whatsappQueued: false,
      driveShareLink,
      warning: "Your gallery is ready, but WhatsApp delivery failed. You can use the private link here.",
    });
  }
});

api.get("/guest-share/:token", guestGalleryRateLimit, async (request, response) => {
  const token = z.string().min(20).max(4000).parse(request.params.token);
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: "atelier-api",
      audience: "atelier-guest-gallery",
    }) as jwt.JwtPayload;
  } catch {
    response.status(401).json({ error: "This guest gallery link is invalid or expired." });
    return;
  }
  if (typeof claims.sub !== "string" || typeof claims.eventId !== "string" || typeof claims.clusterId !== "string") {
    response.status(401).json({ error: "This guest gallery link is invalid." });
    return;
  }
  const enrollment = await prisma.guestEnrollment.findFirst({
    where: { id: claims.sub, eventId: claims.eventId, matchedClusterId: claims.clusterId },
    select: { event: { select: { slug: true, isPublished: true } } },
  });
  if (!enrollment?.event.isPublished) {
    response.status(404).json({ error: "Guest gallery not found." });
    return;
  }
  const media = await prisma.mediaAsset.findMany({
    where: { faceMappings: { some: { faceClusterId: claims.clusterId } } },
    select: { id: true, originalFilename: true, s3Url: true, thumbnailUrl: true, mediaType: true },
    orderBy: { sortOrder: "asc" },
  });
  response.json({ eventSlug: enrollment.event.slug, media });
});

api.get("/guest-share/:token/download.zip", guestGalleryRateLimit, async (request, response, next) => {
  const token = z.string().min(20).max(4000).parse(request.params.token);
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(token, config.JWT_ACCESS_SECRET, {
      issuer: "atelier-api",
      audience: "atelier-guest-gallery",
    }) as jwt.JwtPayload;
  } catch {
    response.status(401).json({ error: "This guest gallery link is invalid or expired." });
    return;
  }
  if (typeof claims.sub !== "string" || typeof claims.eventId !== "string" || typeof claims.clusterId !== "string") {
    response.status(401).json({ error: "This guest gallery link is invalid." });
    return;
  }
  const enrollment = await prisma.guestEnrollment.findFirst({
    where: { id: claims.sub, eventId: claims.eventId, matchedClusterId: claims.clusterId, event: { isPublished: true } },
    select: { event: { select: { title: true } } },
  });
  if (!enrollment) {
    response.status(404).json({ error: "Guest gallery not found." });
    return;
  }
  try {
    const workerResponse = await fetch(`${config.AI_WORKER_URL}/download-zip`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
      body: JSON.stringify({ eventId: claims.eventId, clusterId: claims.clusterId }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!workerResponse.ok || !workerResponse.body) {
      response.status(502).json({ error: "The download is temporarily unavailable." });
      return;
    }
    response.setHeader("content-type", "application/zip");
    response.setHeader("content-disposition", `attachment; filename="atelier-gallery-${claims.eventId}.zip"`);
    const body = workerResponse.body;
    const zipStream = Readable.from((async function* () {
      const reader = body.getReader();
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) return;
          yield Buffer.from(value);
        }
      } finally {
        reader.releaseLock();
      }
    })());
    zipStream.on("error", next).pipe(response);
  } catch (error) {
    next(error);
  }
});

api.post("/admin/events/:eventId/uploads/presign", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const input = z.object({
    filename: z.string().min(1).max(240),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4", "image/x-canon-cr2", "image/x-nikon-nef", "image/x-sony-arw"]),
    mediaType: z.nativeEnum(MediaType),
    category: z.nativeEnum(MediaCategory),
    fileSizeBytes: z.number().int().positive().max(5_000_000_000),
    isPortfolio: z.boolean().default(false),
  }).parse(request.body);
  if ((input.mediaType === MediaType.IMAGE) !== input.contentType.startsWith("image/")) {
    response.status(400).json({ error: "Media type and content type do not match." });
    return;
  }
  const event = await prisma.weddingEvent.findUnique({ where: { id: eventId }, select: { id: true } });
  if (!event) {
    response.status(404).json({ error: "Event not found." });
    return;
  }
  const upload = await createUploadUrl({
    eventId,
    filename: input.filename,
    contentType: input.contentType,
    fileSizeBytes: input.fileSizeBytes,
  });
  response.status(201).json({ ...upload, ...input });
});

api.post("/admin/site-images/presign", ...adminOnly, async (request, response) => {
  const input = z.object({
    filename: z.string().min(1).max(240),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    fileSizeBytes: z.number().int().min(1).max(20 * 1024 * 1024),
  }).parse(request.body);
  const upload = await createUploadUrl({ eventId: "website", ...input });
  response.status(201).json(upload);
});

api.post("/admin/site-images/complete", ...adminOnly, async (request, response) => {
  const input = z.object({
    key: z.string().min(1).max(500),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
    fileSizeBytes: z.number().int().min(1).max(20 * 1024 * 1024),
  }).parse(request.body);
  if (!input.key.startsWith("events/website/")) {
    response.status(400).json({ error: "The image upload key is invalid." });
    return;
  }
  await verifyUploadedObject(input);
  const assetUrl = config.CDN_BASE_URL
    ? `${config.CDN_BASE_URL.replace(/\/$/, "")}/${input.key}`
    : `https://${config.S3_BUCKET}.s3.${config.S3_REGION}.amazonaws.com/${input.key}`;
  response.json({ assetUrl });
});

api.post("/admin/events/:eventId/uploads/complete", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const input = z.object({
    key: z.string().min(1).max(500),
    filename: z.string().min(1).max(240),
    contentType: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4", "image/x-canon-cr2", "image/x-nikon-nef", "image/x-sony-arw"]),
    mediaType: z.nativeEnum(MediaType),
    category: z.nativeEnum(MediaCategory),
    fileSizeBytes: z.number().int().positive().max(5_000_000_000),
    isPortfolio: z.boolean().default(false),
  }).parse(request.body);
  if (!input.key.startsWith(`events/${eventId}/`)) {
    response.status(400).json({ error: "Upload key does not belong to this event." });
    return;
  }
  await verifyUploadedObject({ key: input.key, contentType: input.contentType, fileSizeBytes: input.fileSizeBytes });
  const event = await prisma.weddingEvent.findUnique({ where: { id: eventId }, select: { id: true } });
  if (!event) {
    response.status(404).json({ error: "Event not found." });
    return;
  }
  const s3Url = config.CDN_BASE_URL
    ? `${config.CDN_BASE_URL.replace(/\/$/, "")}/${input.key}`
    : `https://${config.S3_BUCKET}.s3.${config.S3_REGION}.amazonaws.com/${input.key}`;
  const media = await prisma.mediaAsset.create({
    data: {
      eventId,
      originalFilename: input.filename,
      s3Url,
      mediaType: input.mediaType,
      category: input.category,
      fileSizeBytes: BigInt(input.fileSizeBytes),
      isPortfolio: input.isPortfolio,
      processingStatus: input.mediaType === MediaType.IMAGE ? "QUEUED" : "READY",
    },
  });
  if (input.mediaType === MediaType.IMAGE) {
    try {
      const taskResponse = await fetch(`${config.AI_WORKER_URL}/process-upload`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
        body: JSON.stringify({ eventId, assetId: media.id, key: input.key, filename: input.filename }),
        signal: AbortSignal.timeout(8000),
      });
      if (!taskResponse.ok) throw new Error(`Worker rejected image-processing job (${taskResponse.status}).`);
      const task = await taskResponse.json() as { taskId?: string };
      response.status(202).json({ media, taskId: task.taskId });
      return;
    } catch (error) {
      await prisma.mediaAsset.update({ where: { id: media.id }, data: { processingStatus: "FAILED" } });
      console.error("Could not queue image-processing job.", error);
      response.status(502).json({ error: "Upload completed, but image processing could not be queued." });
      return;
    }
  }
  response.status(201).json({ media });
});

api.patch("/admin/events/:eventId/reorder", ...adminOnly, async (request, response) => {
  const eventId = z.string().uuid().parse(request.params.eventId);
  const { mediaIds } = z.object({ mediaIds: z.array(z.string().uuid()).min(1).max(500) }).parse(request.body);
  const uniqueIds = new Set(mediaIds);
  if (uniqueIds.size !== mediaIds.length) {
    response.status(400).json({ error: "Media IDs must not contain duplicates." });
    return;
  }
  const existing = await prisma.mediaAsset.count({ where: { eventId, id: { in: mediaIds } } });
  if (existing !== mediaIds.length) {
    response.status(400).json({ error: "Every media item must belong to this event." });
    return;
  }
  await prisma.$transaction(mediaIds.map((id, sortOrder) => prisma.mediaAsset.update({ where: { id }, data: { sortOrder } })));
  response.json({ ok: true });
});

api.get("/admin/dashboard", ...adminOnly, async (_request, response) => {
  const alertThrough = new Date();
  alertThrough.setUTCHours(0, 0, 0, 0);
  const today = new Date(alertThrough);
  alertThrough.setUTCDate(alertThrough.getUTCDate() + 7);
  const [revenueRows, upcomingBookings, bookingRecords, paymentCandidates, events, mediaCount, storage] = await Promise.all([
    prisma.$queryRaw<Array<{ revenue: string }>>`
      SELECT COALESCE(SUM(package."price"), 0)::text AS revenue
      FROM "Booking" booking
      JOIN "ServicePackage" package ON package."id" = booking."packageId"
      WHERE booking."status" IN ('CONFIRMED', 'COMPLETED')
    `,
    prisma.booking.findMany({ where: { status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] }, eventDate: { gte: today } }, include: { package: true, user: { select: { name: true } } }, orderBy: { eventDate: "asc" }, take: 8 }),
    prisma.booking.findMany({ include: { package: true, user: { select: { name: true } } }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.booking.findMany({
      where: {
        status: { in: [BookingStatus.PENDING, BookingStatus.CONFIRMED] },
        agreedPrice: { not: null },
        paymentDueDate: { lte: alertThrough },
      },
      include: { package: { select: { title: true } }, user: { select: { name: true } } },
      orderBy: { paymentDueDate: "asc" },
      take: 20,
    }),
    prisma.weddingEvent.count(),
    prisma.mediaAsset.count(),
    prisma.mediaAsset.aggregate({ _sum: { fileSizeBytes: true } }),
  ]);
  const worker = await fetch(`${config.AI_WORKER_URL}/hardware`, {
    headers: { authorization: `Bearer ${config.AI_WORKER_API_KEY}` },
    signal: AbortSignal.timeout(4000),
  }).then(async (result) => result.ok ? result.json() : { status: "unavailable" }).catch(() => ({ status: "unavailable" }));
  response.json({
    revenue: revenueRows[0]?.revenue ?? "0",
    upcomingBookings,
    bookingRecords,
    paymentAlerts: paymentCandidates.filter((booking) => booking.agreedPrice !== null && booking.amountPaid.lt(booking.agreedPrice)),
    events,
    mediaCount,
    storageBytes: (storage._sum?.fileSizeBytes ?? 0n).toString(),
    worker,
  });
});

app.use("/api", api);

app.use((error: unknown, _request: Request, response: Response, _next: NextFunction) => {
  if (error instanceof ZodError) {
    response.status(400).json({ error: "Request validation failed.", details: error.issues.map(({ path, message }) => ({ path, message })) });
    return;
  }
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    response.status(409).json({ error: "A conflicting record already exists." });
    return;
  }
  console.error("Unhandled API error.", error);
  response.status(500).json({ error: "An unexpected server error occurred." });
});

const server = app.listen(config.API_PORT, () => {
  console.info(`Akanksha Studio API listening on port ${config.API_PORT}.`);
});

async function shutdown(signal: string) {
  console.info(`${signal} received; shutting down API.`);
  server.close(async (error) => {
    await prisma.$disconnect();
    if (error) {
      console.error("API shutdown failed.", error);
      process.exitCode = 1;
    }
  });
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));