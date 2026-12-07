import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { FastifyInstance } from "fastify";
import { prisma } from "@skyhop/database";
import { GameSimulation } from "@skyhop/game-core";
import type { ModePhysicsConfig } from "@skyhop/shared";
import { seedDatabase } from "../../../packages/database/prisma/seed.js";
import { buildApp } from "../src/app.js";
import { resetEnvCache } from "../src/config/env.js";
import { clearDevOutbox, getDevOutbox, sendMail } from "../src/services/mailer.js";

// Point integration tests to isolated test database
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgresql://skyhop:skyhop_dev_password@localhost:5432/skyhop_test?schema=public";
process.env.NODE_ENV = "test";
process.env.COOKIE_SECURE = "false";

function extractCookieHeader(setCookie: string | string[] | undefined): string {
  if (!setCookie) return "";
  const list = Array.isArray(setCookie) ? setCookie : [setCookie];
  return list.map((c) => c.split(";")[0]!).join("; ");
}

function generateWinningReplay(seed: string, config: ModePhysicsConfig, targetScore: number) {
  const sim = new GameSimulation(seed, config);
  const flapTicks: number[] = [];

  for (let tick = 0; tick < 60 * 90; tick++) {
    const st = sim.getState();
    if (!st.alive) break;
    if (st.score >= targetScore) {
      sim.step(false);
      continue;
    }
    const upcoming = st.obstacles.find((o) => o.x + o.width > st.birdX - 14);
    const desiredY = upcoming ? upcoming.gapCenterY + upcoming.gapHeight * 0.18 : 280;
    const flapApex = (config.flapVelocity * config.flapVelocity) / (2 * config.gravity);
    const insideOrNear = upcoming ? upcoming.x < st.birdX + 36 : false;
    const safeTop = upcoming && insideOrNear ? upcoming.gapCenterY - upcoming.gapHeight / 2 + 13 : 36;
    const shouldFlap = st.birdY > desiredY && st.birdY - flapApex > safeTop;
    const res = sim.step(shouldFlap);
    if (res.flapped) flapTicks.push(tick);
  }
  const final = sim.getState();
  return { flapTicks, totalTicks: final.tick, score: final.score };
}

describe("SKYHOP API End-to-End Integration Suite", () => {
  let app: FastifyInstance;
  let playerCookie = "";
  let playerCsrf = "";
  let playerId = "";
  let player2Cookie = "";
  let player2Csrf = "";
  let adminCookie = "";
  let adminCsrf = "";

  beforeAll(async () => {
    // Clean test DB tables and seed fresh catalog + admin
    await prisma.auditLog.deleteMany();
    await prisma.moderationAction.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.currencyTransaction.deleteMany();
    await prisma.gameResult.deleteMany();
    await prisma.gameSession.deleteMany();
    await prisma.userMission.deleteMany();
    await prisma.userAchievement.deleteMany();
    await prisma.userInventory.deleteMany();
    await prisma.friendRequest.deleteMany();
    await prisma.friendship.deleteMany();
    await prisma.blockedUser.deleteMany();
    await prisma.authSession.deleteMany();
    await prisma.emailVerificationToken.deleteMany();
    await prisma.passwordResetToken.deleteMany();
    await prisma.user.deleteMany();

    await seedDatabase(prisma);
    clearDevOutbox();
    app = await buildApp({ logger: false, rateLimitMax: 2000 });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it("registers a new player, grants 100 welcome coins, verifies email, and enforces CSRF", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        email: "ace@example.com",
        username: "AcePilot",
        password: "Password123",
        guestMigration: { localClassicBest: 42 },
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    expect(body.user.username).toBe("AcePilot");
    expect(body.user.walletBalance).toBe(100);
    expect(body.user.emailVerified).toBe(false);
    expect(body.devVerificationToken).toBeTruthy();

    playerCookie = extractCookieHeader(res.headers["set-cookie"]);
    playerCsrf = body.csrfToken;
    playerId = body.user.id;

    // Guest migration MUST NOT inject unverified scores into competitive leaderboard
    const lbBefore = await app.inject({ method: "GET", url: "/api/leaderboards?board=all_time" });
    expect(lbBefore.json().entries).toHaveLength(0);

    // CSRF protection rejects authenticated mutations missing X-CSRF-Token
    const noCsrf = await app.inject({
      method: "PATCH",
      url: "/api/users/me/profile",
      headers: { cookie: playerCookie },
      payload: { bio: "hacked" },
    });
    expect(noCsrf.statusCode).toBe(403);
    expect(noCsrf.json().error.code).toBe("INVALID_CSRF_TOKEN");

    // Verify email with issued token
    const verifyRes = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email",
      payload: { token: body.devVerificationToken },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().emailVerified).toBe(true);

    // Reusing the same verification token must fail
    const reuseRes = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email",
      payload: { token: body.devVerificationToken },
    });
    expect(reuseRes.statusCode).toBe(400);
  });

  it("verifies deterministic gameplay sessions, awards coins/XP/leaderboard rank, and blocks replay abuse", async () => {
    // Start Classic session
    const startRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/start",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { mode: "classic" },
    });
    expect(startRes.statusCode).toBe(201);
    const session = startRes.json().session;

    // Backdate session.startedAt by 40s so wall-clock check sees realistic elapsed duration without sleeping
    await prisma.gameSession.update({
      where: { id: session.sessionId },
      data: { startedAt: new Date(Date.now() - 45000) },
    });

    const replay = generateWinningReplay(session.seed, session.physicsConfig, 12);
    expect(replay.score).toBeGreaterThanOrEqual(12);

    // Submit replay claiming fake 999 score — backend MUST ignore claimed score, compute verified score, and flag!
    const submitRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: session.sessionId,
        flapTicks: replay.flapTicks,
        totalTicks: replay.totalTicks,
        clientClaimedScore: 999,
      },
    });
    expect(submitRes.statusCode).toBe(200);
    const summary = submitRes.json().summary;
    expect(summary.verifiedScore).toBe(replay.score);
    expect(summary.verifiedScore).not.toBe(999);
    expect(summary.flagged).toBe(true);
    expect(summary.coinsBreakdown.firstGameOfDay).toBe(10);
    expect(summary.coinsBreakdown.personalRecord).toBe(15);
    expect(summary.coinsBreakdown.obstacles).toBe(Math.floor(replay.score / 5));
    expect(summary.xpAwarded).toBeGreaterThan(0);

    // Duplicate session submission MUST be rejected (409)
    const dupRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: session.sessionId,
        flapTicks: replay.flapTicks,
        totalTicks: replay.totalTicks,
      },
    });
    expect(dupRes.statusCode).toBe(409);

    // Speedhack rejection: brand new session submitting 15 seconds of sim ticks immediately
    const fastStart = await app.inject({
      method: "POST",
      url: "/api/game/sessions/start",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { mode: "classic" },
    });
    const fastSess = fastStart.json().session;
    const fastReplay = generateWinningReplay(fastSess.seed, fastSess.physicsConfig, 10);
    const speedhackRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: fastSess.sessionId,
        flapTicks: fastReplay.flapTicks,
        totalTicks: fastReplay.totalTicks,
      },
    });
    expect(speedhackRes.statusCode).toBe(400);
    expect(speedhackRes.json().error.code).toBe("INVALID_REPLAY");

    // Player appears on Classic All-Time Leaderboard with verified score
    const lbRes = await app.inject({
      method: "GET",
      url: "/api/leaderboards?board=all_time",
      headers: { cookie: playerCookie },
    });
    expect(lbRes.statusCode).toBe(200);
    expect(lbRes.json().entries).toHaveLength(1);
    expect(lbRes.json().entries[0].username).toBe("AcePilot");
    expect(lbRes.json().entries[0].score).toBe(replay.score);
    expect(lbRes.json().personalEntry.rank).toBe(1);
  });

  it("ensures Zen mode never affects competitive rankings", async () => {
    const startRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/start",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { mode: "zen" },
    });
    const sess = startRes.json().session;
    await prisma.gameSession.update({
      where: { id: sess.sessionId },
      data: { startedAt: new Date(Date.now() - 60000) },
    });
    const replay = generateWinningReplay(sess.seed, sess.physicsConfig, 25);
    const submitRes = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: sess.sessionId,
        flapTicks: replay.flapTicks,
        totalTicks: replay.totalTicks,
      },
    });
    expect(submitRes.statusCode).toBe(200);

    const lbRes = await app.inject({ method: "GET", url: "/api/leaderboards?board=all_time" });
    expect(lbRes.json().entries[0].score).toBeLessThan(25);
  });

  it("handles atomic concurrent purchases without negative balances, enforces ownership on equip", async () => {
    // Attempting to equip unowned cosmetic MUST be forbidden
    const unownedEquip = await app.inject({
      method: "POST",
      url: "/api/inventory/equip",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { category: "BIRD_SKIN", cosmeticSlug: "bluebird" },
    });
    expect(unownedEquip.statusCode).toBe(403);
    expect(unownedEquip.json().error.code).toBe("COSMETIC_NOT_OWNED");

    // Set wallet to exact 100 coins and fire 5 simultaneous purchases of Bluebird (100 coins)
    await prisma.wallet.update({ where: { userId: playerId }, data: { balance: 100 } });

    const attempts = await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        app.inject({
          method: "POST",
          url: "/api/shop/purchase",
          headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
          payload: { cosmeticSlug: "bluebird", idempotencyKey: `race-test-${i}-${Date.now()}` },
        })
      )
    );

    const succeeded = attempts.filter((r) => r.statusCode === 201);
    expect(succeeded).toHaveLength(1);

    const walletAfter = await prisma.wallet.findUniqueOrThrow({ where: { userId: playerId } });
    expect(walletAfter.balance).toBe(0);

    // Now equipping Bluebird succeeds!
    const equipRes = await app.inject({
      method: "POST",
      url: "/api/inventory/equip",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { category: "BIRD_SKIN", cosmeticSlug: "bluebird" },
    });
    expect(equipRes.statusCode).toBe(200);
    expect(equipRes.json().equipped.birdSkin).toBe("bluebird");

    // Buying an expensive item with 0 coins fails cleanly with INSUFFICIENT_COINS
    const poorRes = await app.inject({
      method: "POST",
      url: "/api/shop/purchase",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { cosmeticSlug: "cosmic-dragon" },
    });
    expect(poorRes.statusCode).toBe(400);
    expect(poorRes.json().error.code).toBe("INSUFFICIENT_COINS");
  });

  it("prevents duplicate achievement claims and supports friend requests & friends leaderboard", async () => {
    // Claim unlocked "first-flight" achievement
    const claim1 = await app.inject({
      method: "POST",
      url: "/api/achievements/first-flight/claim",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
    });
    expect(claim1.statusCode).toBe(200);
    expect(claim1.json().coinsAwarded).toBe(15);

    // Second claim MUST fail
    const claim2 = await app.inject({
      method: "POST",
      url: "/api/achievements/first-flight/claim",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
    });
    expect(claim2.statusCode).toBe(400);
    expect(claim2.json().error.code).toBe("ALREADY_CLAIMED");

    // Register second player and test friend workflow
    const reg2 = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email: "wingmate@example.com", username: "WingMate", password: "Password123" },
    });
    expect(reg2.statusCode).toBe(201);
    player2Cookie = extractCookieHeader(reg2.headers["set-cookie"]);
    player2Csrf = reg2.json().csrfToken;

    const sendReq = await app.inject({
      method: "POST",
      url: "/api/friends/requests",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { username: "WingMate" },
    });
    expect(sendReq.statusCode).toBe(201);

    const p2Friends = await app.inject({
      method: "GET",
      url: "/api/friends",
      headers: { cookie: player2Cookie },
    });
    const reqId = p2Friends.json().incomingRequests[0].id;

    const acceptRes = await app.inject({
      method: "POST",
      url: `/api/friends/requests/${reqId}/accept`,
      headers: { cookie: player2Cookie, "x-csrf-token": player2Csrf },
    });
    expect(acceptRes.statusCode).toBe(200);

    const friendsLb = await app.inject({
      method: "GET",
      url: "/api/leaderboards?board=friends",
      headers: { cookie: player2Cookie },
    });
    expect(friendsLb.statusCode).toBe(200);
    expect(friendsLb.json().entries.some((e: { username: string }) => e.username === "AcePilot")).toBe(true);
  });

  it("enforces admin RBAC, supports audited currency adjustments, score invalidation, and config versioning", async () => {
    // Regular user CANNOT access admin endpoints
    const nonAdmin = await app.inject({
      method: "GET",
      url: "/api/admin/analytics",
      headers: { cookie: playerCookie },
    });
    expect(nonAdmin.statusCode).toBe(403);

    // Admin logs in
    const adminLogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: {
        identifier: process.env.ADMIN_USERNAME ?? "skyadmin",
        password: process.env.ADMIN_PASSWORD ?? "ChangeMeAdmin123!",
      },
    });
    expect(adminLogin.statusCode).toBe(200);
    adminCookie = extractCookieHeader(adminLogin.headers["set-cookie"]);
    adminCsrf = adminLogin.json().csrfToken;

    // Fetch real analytics
    const analytics = await app.inject({
      method: "GET",
      url: "/api/admin/analytics",
      headers: { cookie: adminCookie },
    });
    expect(analytics.statusCode).toBe(200);
    expect(analytics.json().analytics.totalUsers).toBeGreaterThanOrEqual(3);

    // Audited currency grant
    const adj = await app.inject({
      method: "POST",
      url: `/api/admin/users/${playerId}/currency`,
      headers: { cookie: adminCookie, "x-csrf-token": adminCsrf },
      payload: { amount: 500, reason: "Tournament prize payout" },
    });
    expect(adj.statusCode).toBe(200);
    expect(adj.json().balance).toBeGreaterThanOrEqual(500);

    // Inspect flagged replay and invalidate it -> removes score from leaderboard!
    const replaysRes = await app.inject({
      method: "GET",
      url: "/api/admin/replays?flaggedOnly=true",
      headers: { cookie: adminCookie },
    });
    expect(replaysRes.statusCode).toBe(200);
    const flaggedId = replaysRes.json().replays[0].id;

    const invRes = await app.inject({
      method: "POST",
      url: `/api/admin/results/${flaggedId}/invalidate`,
      headers: { cookie: adminCookie, "x-csrf-token": adminCsrf },
      payload: { reason: "Tampered client score mismatch confirmed" },
    });
    expect(invRes.statusCode).toBe(200);

    // Leaderboard is now clean after invalidation
    const lbAfter = await app.inject({ method: "GET", url: "/api/leaderboards?board=all_time" });
    expect(lbAfter.json().entries).toHaveLength(0);

    // Audit log recorded admin actions
    const auditRes = await app.inject({
      method: "GET",
      url: "/api/admin/audit-logs",
      headers: { cookie: adminCookie },
    });
    expect(auditRes.statusCode).toBe(200);
    expect(auditRes.json().logs.some((l: { action: string }) => l.action === "ADMIN_INVALIDATE_RESULT")).toBe(true);

    // Duplicate invalidation returns 409 instead of re-logging
    const dupInvRes = await app.inject({
      method: "POST",
      url: `/api/admin/results/${flaggedId}/invalidate`,
      headers: { cookie: adminCookie, "x-csrf-token": adminCsrf },
      payload: { reason: "Duplicate attempt" },
    });
    expect(dupInvRes.statusCode).toBe(409);
    expect(dupInvRes.json().error.code).toBe("ALREADY_INVALIDATED");

    // Admin currency adjustment on non-existent user returns clean 404 (not 500)
    const missingWalletRes = await app.inject({
      method: "POST",
      url: "/api/admin/users/nonexistent-user-id/currency",
      headers: { cookie: adminCookie, "x-csrf-token": adminCsrf },
      payload: { amount: 50, reason: "Missing user check" },
    });
    expect(missingWalletRes.statusCode).toBe(404);

    // Admin cannot publish dangerous physics config (baseSpeed: 0 would cause NaN/div-by-zero)
    const badCfgRes = await app.inject({
      method: "POST",
      url: "/api/admin/configurations",
      headers: { cookie: adminCookie, "x-csrf-token": adminCsrf },
      payload: { modeSlug: "classic", physicsConfig: { baseSpeed: 0 } },
    });
    expect(badCfgRes.statusCode).toBe(400);
    expect(badCfgRes.json().error.code).toBe("VALIDATION_ERROR");
  });

  it("evaluates Daily Challenge runs atomically, awards once-per-day completion bonus, and updates daily leaderboard", async () => {
    const dcBefore = await app.inject({
      method: "GET",
      url: "/api/game/daily-challenge",
      headers: { cookie: playerCookie },
    });
    expect(dcBefore.statusCode).toBe(200);
    expect(dcBefore.json().dailyChallenge.userCompletedToday).toBe(false);

    // Start Daily Challenge session
    const start1 = await app.inject({
      method: "POST",
      url: "/api/game/sessions/start",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { mode: "daily_challenge" },
    });
    expect(start1.statusCode).toBe(201);
    const sess1 = start1.json().session;
    expect(sess1.dailyChallenge).toBeTruthy();

    await prisma.gameSession.update({
      where: { id: sess1.sessionId },
      data: { startedAt: new Date(Date.now() - 45_000) },
    });

    const replay1 = generateWinningReplay(sess1.seed, sess1.physicsConfig, sess1.dailyChallenge.targetScore + 2);
    expect(replay1.score).toBeGreaterThanOrEqual(sess1.dailyChallenge.targetScore);

    const submit1 = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: sess1.sessionId,
        flapTicks: replay1.flapTicks,
        totalTicks: replay1.totalTicks,
        clientClaimedScore: replay1.score,
      },
    });
    expect(submit1.statusCode).toBe(200);
    const sum1 = submit1.json().summary;
    expect(sum1.verifiedScore).toBe(replay1.score);
    expect(sum1.dailyChallengeCompleted).toBe(true);
    expect(sum1.coinsBreakdown.dailyChallenge).toBe(25);
    expect(sum1.newlyUnlockedAchievements.some((a: { slug: string }) => a.slug === "daily-challenger")).toBe(true);

    // Second Daily Challenge run on same UTC day must NOT double-award completion coins
    const start2 = await app.inject({
      method: "POST",
      url: "/api/game/sessions/start",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: { mode: "daily_challenge" },
    });
    expect(start2.statusCode).toBe(201);
    const sess2 = start2.json().session;
    expect(sess2.seed).toBe(sess1.seed);

    await prisma.gameSession.update({
      where: { id: sess2.sessionId },
      data: { startedAt: new Date(Date.now() - 45_000) },
    });

    const submit2 = await app.inject({
      method: "POST",
      url: "/api/game/sessions/submit",
      headers: { cookie: playerCookie, "x-csrf-token": playerCsrf },
      payload: {
        sessionId: sess2.sessionId,
        flapTicks: replay1.flapTicks,
        totalTicks: replay1.totalTicks,
        clientClaimedScore: replay1.score,
      },
    });
    expect(submit2.statusCode).toBe(200);
    expect(submit2.json().summary.dailyChallengeCompleted).toBe(false);
    expect(submit2.json().summary.coinsBreakdown.dailyChallenge).toBe(0);

    // Daily Challenge status & leaderboard reflect verified completion
    const dcAfter = await app.inject({
      method: "GET",
      url: "/api/game/daily-challenge",
      headers: { cookie: playerCookie },
    });
    expect(dcAfter.statusCode).toBe(200);
    expect(dcAfter.json().dailyChallenge.userCompletedToday).toBe(true);
    expect(dcAfter.json().dailyChallenge.userBestToday).toBe(replay1.score);

    const dcLb = await app.inject({
      method: "GET",
      url: "/api/leaderboards?board=daily_challenge",
      headers: { cookie: playerCookie },
    });
    expect(dcLb.statusCode).toBe(200);
    expect(dcLb.json().entries).toHaveLength(1);
    expect(dcLb.json().entries[0].username).toBe("AcePilot");
    expect(dcLb.json().personalEntry.rank).toBe(1);

    // Batched missions and achievements endpoints load cleanly after gameplay
    const [missionsRes, achRes] = await Promise.all([
      app.inject({ method: "GET", url: "/api/missions", headers: { cookie: playerCookie } }),
      app.inject({ method: "GET", url: "/api/achievements", headers: { cookie: playerCookie } }),
    ]);
    expect(missionsRes.statusCode).toBe(200);
    expect(missionsRes.json().missions).toHaveLength(6);
    expect(achRes.statusCode).toBe(200);
    expect(achRes.json().achievements.some((a: { slug: string; unlocked: boolean }) => a.slug === "daily-challenger" && a.unlocked)).toBe(true);
  });

  it("enforces friend privacy/block checks, pending-only rejection, and auto-lifts expired suspensions on login", async () => {
    // Rejecting an already-accepted friend request fails with 400
    const acceptedReq = await prisma.friendRequest.findFirstOrThrow({
      where: { status: "ACCEPTED" },
    });
    const rejectAccepted = await app.inject({
      method: "POST",
      url: `/api/friends/requests/${acceptedReq.id}/reject`,
      headers: { cookie: player2Cookie, "x-csrf-token": player2Csrf },
    });
    expect(rejectAccepted.statusCode).toBe(400);
    expect(rejectAccepted.json().error.code).toBe("REQUEST_NOT_PENDING");

    // Blocking a player prevents head-to-head stat comparison
    const blockRes = await app.inject({
      method: "POST",
      url: "/api/friends/block",
      headers: { cookie: player2Cookie, "x-csrf-token": player2Csrf },
      payload: { username: "AcePilot" },
    });
    expect(blockRes.statusCode).toBe(201);

    const blockedCompare = await app.inject({
      method: "GET",
      url: "/api/friends/compare/WingMate",
      headers: { cookie: playerCookie },
    });
    expect(blockedCompare.statusCode).toBe(404);

    // Expired temporary suspension auto-lifts cleanly during login
    await prisma.user.update({
      where: { id: playerId },
      data: {
        status: "SUSPENDED",
        suspendedUntil: new Date(Date.now() - 60_000),
      },
    });
    const relogin = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { identifier: "AcePilot", password: "Password123" },
    });
    expect(relogin.statusCode).toBe(200);
    expect(relogin.json().user.status).toBe("ACTIVE");
  });

  it("supports 6-digit email verification & password reset OTPs with attempt lockouts and Resend HTTP transport", async () => {
    clearDevOutbox();

    // Register a new user and verify via 6-digit OTP
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: {
        email: "otppilot@example.com",
        username: "OtpPilot",
        password: "Password123",
      },
    });
    expect(reg.statusCode).toBe(201);
    const regBody = reg.json();
    expect(regBody.devVerificationCode).toMatch(/^\d{6}$/);
    expect(regBody.emailSent).toBe(true);
    const otpCookie = extractCookieHeader(reg.headers["set-cookie"]);
    const otpCsrf = regBody.csrfToken;

    // Outbox email includes the 6-digit OTP
    const outbox = getDevOutbox();
    expect(outbox.some((m) => m.to === "otppilot@example.com" && m.otpCode === regBody.devVerificationCode)).toBe(true);

    // 5 wrong OTP guesses trigger lockout (429 OTP_MAX_ATTEMPTS)
    const wrongCode = regBody.devVerificationCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 4; i++) {
      const bad = await app.inject({
        method: "POST",
        url: "/api/auth/verify-email",
        headers: { cookie: otpCookie, "x-csrf-token": otpCsrf },
        payload: { code: wrongCode },
      });
      expect(bad.statusCode).toBe(400);
      expect(bad.json().error.code).toBe("INVALID_OTP");
    }
    const fifth = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email",
      headers: { cookie: otpCookie, "x-csrf-token": otpCsrf },
      payload: { code: wrongCode },
    });
    expect(fifth.statusCode).toBe(429);
    expect(fifth.json().error.code).toBe("OTP_MAX_ATTEMPTS");

    // Resend issues a fresh 6-digit OTP and verifies cleanly (even with spaces)
    const resend = await app.inject({
      method: "POST",
      url: "/api/auth/resend-verification",
      headers: { cookie: otpCookie, "x-csrf-token": otpCsrf },
    });
    expect(resend.statusCode).toBe(200);
    const freshCode: string = resend.json().devVerificationCode;
    expect(freshCode).toMatch(/^\d{6}$/);

    const spacedCode = `${freshCode.slice(0, 3)} ${freshCode.slice(3)}`;
    const verifyOk = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email",
      headers: { cookie: otpCookie, "x-csrf-token": otpCsrf },
      payload: { code: spacedCode },
    });
    expect(verifyOk.statusCode).toBe(200);
    expect(verifyOk.json().emailVerified).toBe(true);

    // Reusing the verified OTP fails
    const verifyReuse = await app.inject({
      method: "POST",
      url: "/api/auth/verify-email",
      headers: { cookie: otpCookie, "x-csrf-token": otpCsrf },
      payload: { code: freshCode },
    });
    expect(verifyReuse.statusCode).toBe(400);

    // Password reset via 6-digit OTP
    const forgot = await app.inject({
      method: "POST",
      url: "/api/auth/forgot-password",
      payload: { email: "otppilot@example.com" },
    });
    expect(forgot.statusCode).toBe(200);
    const resetCode: string = forgot.json().devResetCode;
    expect(resetCode).toMatch(/^\d{6}$/);

    const resetRes = await app.inject({
      method: "POST",
      url: "/api/auth/reset-password",
      payload: {
        email: "otppilot@example.com",
        code: resetCode,
        newPassword: "NewPassword456",
      },
    });
    expect(resetRes.statusCode).toBe(200);

    // Login succeeds with the new password
    const loginNew = await app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { identifier: "OtpPilot", password: "NewPassword456" },
    });
    expect(loginNew.statusCode).toBe(200);

    // Verify Resend HTTPS transport payload & headers without hitting external network
    const origResendKey = process.env.RESEND_API_KEY;
    const origEmailFrom = process.env.EMAIL_FROM;
    const origNodeEnv = process.env.NODE_ENV;
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ id: "re_test_123" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    );

    try {
      process.env.RESEND_API_KEY = "re_test_key_value";
      process.env.EMAIL_FROM = "SKYHOP Arcade <noreply@skyhop.test>";
      resetEnvCache();

      const resendResult = await sendMail({
        to: "otppilot@example.com",
        subject: "123456 is your code",
        text: "Code: 123456",
        html: "<p>123456</p>",
        otpCode: "123456",
        idempotencyKey: "verify-test-1",
        kind: "VERIFY_EMAIL",
      });
      expect(resendResult).toEqual({
        delivered: true,
        provider: "resend",
        messageId: "re_test_123",
      });
      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(url).toBe("https://api.resend.com/emails");
      const headers = init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe("Bearer re_test_key_value");
      expect(headers["User-Agent"]).toBe("skyhop-arcade/1.0");
      expect(headers["Idempotency-Key"]).toBe("verify-test-1");

      // Resend 403 sandbox restriction maps cleanly to 502 EMAIL_DOMAIN_UNVERIFIED (not 500)
      process.env.RESEND_API_KEY = "re_test_key_value";
      process.env.SMTP_HOST = "";
      process.env.NODE_ENV = "test";
      resetEnvCache();
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: 403,
            name: "validation_error",
            message:
              "You can only send testing emails to your own email address (owner@example.com). To send emails to other recipients, please verify a domain at resend.com/domains.",
          }),
          { status: 403, headers: { "content-type": "application/json" } }
        )
      );

      const sandboxUser = await app.inject({
        method: "POST",
        url: "/api/auth/register",
        payload: {
          email: "otheruser@example.com",
          username: "SandboxPilot",
          password: "Password123",
        },
      });
      expect(sandboxUser.statusCode).toBe(201);
      expect(sandboxUser.json().emailSent).toBe(false);
      expect(sandboxUser.json().emailError).toMatch(/verify a custom domain/i);

      const sbCookie = extractCookieHeader(sandboxUser.headers["set-cookie"]);
      const sbCsrf = sandboxUser.json().csrfToken;

      // Verification status reports ready (unsent token was cleaned up so no false cooldown)
      const statusRes = await app.inject({
        method: "GET",
        url: "/api/auth/verification-status",
        headers: { cookie: sbCookie },
      });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.json().emailVerified).toBe(false);
      expect(statusRes.json().resendCooldownSeconds).toBe(0);

      // Resending while Resend returns 403 sandbox error returns 502 EMAIL_DOMAIN_UNVERIFIED (never 500)
      fetchSpy.mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            statusCode: 403,
            name: "validation_error",
            message: "You can only send testing emails to your own email address.",
          }),
          { status: 403, headers: { "content-type": "application/json" } }
        )
      );
      const resendFail = await app.inject({
        method: "POST",
        url: "/api/auth/resend-verification",
        headers: { cookie: sbCookie, "x-csrf-token": sbCsrf },
      });
      expect(resendFail.statusCode).toBe(502);
      expect(resendFail.json().error.code).toBe("EMAIL_DOMAIN_UNVERIFIED");

      // After a successful send in non-test mode, status reports cooldown and early resend returns 429 + Retry-After
      process.env.NODE_ENV = "development";
      resetEnvCache();
      fetchSpy.mockResolvedValueOnce(
        new Response(JSON.stringify({ id: "re_ok_cooldown" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
      );
      const resendOk = await app.inject({
        method: "POST",
        url: "/api/auth/resend-verification",
        headers: { cookie: sbCookie, "x-csrf-token": sbCsrf },
      });
      expect(resendOk.statusCode).toBe(200);
      expect(resendOk.json().emailSent).toBe(true);
      expect(resendOk.json().cooldownSeconds).toBe(60);

      const cooldownStatus = await app.inject({
        method: "GET",
        url: "/api/auth/verification-status",
        headers: { cookie: sbCookie },
      });
      expect(cooldownStatus.statusCode).toBe(200);
      expect(cooldownStatus.json().resendCooldownSeconds).toBeGreaterThan(0);
      expect(cooldownStatus.json().resendCooldownSeconds).toBeLessThanOrEqual(60);

      const tooSoon = await app.inject({
        method: "POST",
        url: "/api/auth/resend-verification",
        headers: { cookie: sbCookie, "x-csrf-token": sbCsrf },
      });
      expect(tooSoon.statusCode).toBe(429);
      expect(tooSoon.json().error.code).toBe("RESEND_COOLDOWN");
      expect(tooSoon.json().error.details.retryAfterSeconds).toBeGreaterThan(0);
      expect(Number(tooSoon.headers["retry-after"])).toBeGreaterThan(0);

      // Unconfigured production mode reports unconfigured without throwing
      process.env.RESEND_API_KEY = "";
      process.env.SMTP_HOST = "";
      process.env.NODE_ENV = "production";
      resetEnvCache();
      const unconf = await sendMail({
        to: "otppilot@example.com",
        subject: "test",
        text: "test",
        html: "<p>test</p>",
        kind: "VERIFY_EMAIL",
      });
      expect(unconf).toEqual({ delivered: false, provider: "unconfigured" });
    } finally {
      fetchSpy.mockRestore();
      if (origResendKey === undefined) delete process.env.RESEND_API_KEY;
      else process.env.RESEND_API_KEY = origResendKey;
      if (origEmailFrom === undefined) delete process.env.EMAIL_FROM;
      else process.env.EMAIL_FROM = origEmailFrom;
      process.env.NODE_ENV = origNodeEnv ?? "test";
      resetEnvCache();
    }
  });
});
