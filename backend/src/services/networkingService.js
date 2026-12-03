import { prisma } from "../config/prismaClient.js";
import { AppError } from "../middleware/errorHandler.js";
import {
  getCurrentMonthKey,
  getCurrentWeekStart,
  getMonthRange,
  getWeekStart,
  getYearRange,
} from "../utils/weekUtils.js";
import { notifyAdmins, notifyUser } from "./notificationService.js";

const memberSelect = {
  id: true,
  email: true,
  memberProfile: { select: { fullName: true, profilePhoto: true, businessName: true } },
};

const displayName = (user) => user?.memberProfile?.fullName || user?.fullName || user?.email || "Member";

const ensureMember = async (userId, label = "Member") => {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: memberSelect });
  if (!user || !user.memberProfile) throw new AppError(`${label} not found.`, 404);
  return user;
};

const money = (value) => Number(value || 0);

const mapReferral = (item) => ({
  id: item.id,
  amount: money(item.amount),
  description: item.description,
  weekStart: item.weekStart,
  createdAt: item.createdAt,
  receiverType: item.receiverType?.toLowerCase?.() || item.receiverType,
  receiver:
    item.receiverType === "EXTERNAL"
      ? {
          userId: null,
          fullName: item.externalName,
          profilePhoto: null,
          businessName: item.externalBusiness,
          contact: item.externalContact,
        }
      : {
          userId: item.receiver?.id,
          fullName: displayName(item.receiver),
          profilePhoto: item.receiver?.memberProfile?.profilePhoto,
          businessName: item.receiver?.memberProfile?.businessName,
        },
});

const mapBusiness = (item) => ({
  id: item.id,
  amount: money(item.amount),
  description: item.description,
  weekStart: item.weekStart,
  createdAt: item.createdAt,
  referrerType: item.referrerType?.toLowerCase?.() || item.referrerType,
  referrer:
    item.referrerType === "EXTERNAL"
      ? {
          userId: null,
          fullName: item.externalName,
          profilePhoto: null,
          businessName: item.externalBusiness,
          contact: item.externalContact,
        }
      : {
          userId: item.referrer?.id,
          fullName: displayName(item.referrer),
          profilePhoto: item.referrer?.memberProfile?.profilePhoto,
          businessName: item.referrer?.memberProfile?.businessName,
        },
});

const apiPartyToPrisma = (type) => (type === "external" ? "EXTERNAL" : "MEMBER");

export const logReferralGiven = async ({
  giverId,
  receiverType = "member",
  receiverId,
  externalName,
  externalBusiness,
  externalContact,
  amount,
  description,
}) => {
  if (receiverType === "member" && giverId === receiverId) {
    throw new AppError("Choose another member for the referral.", 400);
  }

  const giver = await ensureMember(giverId, "Giver");
  const receiver = receiverType === "member" ? await ensureMember(receiverId, "Receiver") : null;

  const referral = await prisma.referralGiven.create({
    data: {
      giverId,
      receiverType: apiPartyToPrisma(receiverType),
      receiverId: receiverType === "member" ? receiverId : null,
      externalName: receiverType === "external" ? externalName : null,
      externalBusiness: receiverType === "external" ? externalBusiness || null : null,
      externalContact: receiverType === "external" ? externalContact || null : null,
      amount,
      description,
      weekStart: getCurrentWeekStart(),
    },
  });

  const notifications = [
    notifyAdmins({
      type: "REFERRAL_GIVEN",
      title: "Referral logged",
      message:
        receiverType === "member"
          ? `${displayName(giver)} gave a referral to ${displayName(receiver)}.`
          : `${displayName(giver)} gave a referral to ${externalName}.`,
      relatedUserId: giverId,
      link: "/admin/leaderboard",
    }),
  ];

  if (receiverType === "member") {
    notifications.push(notifyUser({
      userId: receiverId,
      type: "REFERRAL_GIVEN",
      title: "You received a referral",
      message: `You received a referral from ${displayName(giver)}.`,
      relatedUserId: giverId,
      link: "/networking",
    }));
  }

  await Promise.all(notifications);

  return { id: referral.id };
};

export const logBusinessReceived = async ({
  receiverId,
  referrerType = "member",
  referrerId,
  externalName,
  externalBusiness,
  externalContact,
  amount,
  description,
}) => {
  if (referrerType === "member" && receiverId === referrerId) {
    throw new AppError("Choose another member as the referrer.", 400);
  }

  const receiver = await ensureMember(receiverId, "Receiver");
  const referrer = referrerType === "member" ? await ensureMember(referrerId, "Referrer") : null;

  const business = await prisma.businessReceived.create({
    data: {
      receiverId,
      referrerType: apiPartyToPrisma(referrerType),
      referrerId: referrerType === "member" ? referrerId : null,
      externalName: referrerType === "external" ? externalName : null,
      externalBusiness: referrerType === "external" ? externalBusiness || null : null,
      externalContact: referrerType === "external" ? externalContact || null : null,
      amount,
      description,
      weekStart: getCurrentWeekStart(),
    },
  });

  const notifications = [
    notifyAdmins({
      type: "BUSINESS_RECEIVED",
      title: "Business received logged",
      message:
        referrerType === "member"
          ? `${displayName(receiver)} logged business received from ${displayName(referrer)}.`
          : `${displayName(receiver)} logged business received from ${externalName}.`,
      relatedUserId: receiverId,
      link: "/admin/leaderboard",
    }),
  ];

  if (referrerType === "member") {
    notifications.push(notifyUser({
      userId: referrerId,
      type: "BUSINESS_RECEIVED",
      title: "Business credit logged",
      message: `${displayName(receiver)} credited you for business received.`,
      relatedUserId: receiverId,
      link: "/networking",
    }));
  }

  await Promise.all(notifications);

  return { id: business.id };
};

export const getMyReferralsGiven = async (userId) => {
  const items = await prisma.referralGiven.findMany({
    where: { giverId: userId },
    include: { receiver: { select: memberSelect } },
    orderBy: { createdAt: "desc" },
  });
  return items.map(mapReferral);
};

export const getMyBusinessReceived = async (userId) => {
  const items = await prisma.businessReceived.findMany({
    where: { receiverId: userId },
    include: { referrer: { select: memberSelect } },
    orderBy: { createdAt: "desc" },
  });
  return items.map(mapBusiness);
};

const hydrateLeaderboard = async (rows, userField) => {
  const users = await prisma.user.findMany({
    where: { id: { in: rows.map((row) => row[userField]).filter(Boolean) } },
    select: {
      ...memberSelect,
      memberProfile: { select: { fullName: true, profilePhoto: true, businessName: true, hub: { select: { id: true, name: true } } } },
    },
  });
  const userMap = new Map(users.map((user) => [user.id, user]));

  return rows
    .map((row) => {
      const user = userMap.get(row[userField]);
      return {
        userId: row[userField],
        fullName: displayName(user),
        profilePhoto: user?.memberProfile?.profilePhoto || null,
        businessName: user?.memberProfile?.businessName || null,
        hubId: user?.memberProfile?.hub?.id || null,
        hubName: user?.memberProfile?.hub?.name || "-",
        count: row._count?._all || 0,
        total: money(row._sum.amount),
      };
    })
    .sort((a, b) => b.total - a.total);
};

export const resolveLeaderboardRange = ({ period = "week", value } = {}) => {
  if (period === "month") {
    const month = value || getCurrentMonthKey();
    return { period, value: month, ...getMonthRange(month) };
  }
  if (period === "year") {
    const year = value || String(new Date().getFullYear());
    return { period, value: year, ...getYearRange(year) };
  }

  const start = getWeekStart(value ? new Date(value) : getCurrentWeekStart());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return { period: "week", value: start.toISOString().slice(0, 10), start, end };
};

const hubUserWhere = (userField, hub) =>
  hub && hub !== "all" ? { [userField]: { memberProfile: { is: { hubId: hub } } } } : {};

export const buildWeeklyAwardTotals = (manualEntries, referrals, business) => {
  const weekKey = (date) => date.toISOString().slice(0, 10);
  const totals = new Map();
  const totalFor = (userId, weekStart) => {
    const key = `${userId}:${weekKey(weekStart)}`;
    if (!totals.has(key)) {
      totals.set(key, {
        userId,
        weekStart: weekKey(weekStart),
        referralAmount: 0,
        referralCount: 0,
        businessAmount: 0,
        businessCount: 0,
      });
    }
    return totals.get(key);
  };
  const amountOf = (row) => Number(row._sum?.amount ?? row.amount ?? 0);
  const countOf = (row) => Number(row._count?._all ?? row.count ?? 1);

  referrals.forEach((row) => {
    if (row.receiverType && row.receiverType !== "MEMBER") return;
    const total = totalFor(row.giverId, row.weekStart);
    total.referralAmount += amountOf(row);
    total.referralCount += countOf(row);
  });
  business.forEach((row) => {
    if (row.referrerType && row.referrerType !== "MEMBER") return;
    const total = totalFor(row.receiverId, row.weekStart);
    total.businessAmount += amountOf(row);
    total.businessCount += countOf(row);
  });
  manualEntries.forEach((entry) => {
    const total = totalFor(entry.userId, entry.weekStart);
    total.referralAmount = Number(entry.referralAmount || 0);
    total.referralCount = Number(entry.referralCount || 0);
    total.businessAmount = Number(entry.businessAmount || 0);
    total.businessCount = Number(entry.businessCount || 0);
  });

  return [...totals.values()];
};

export const selectLeaderboardRows = (memberTotals, amountKey, countKey, { winnersOnly = false, limit = 10 } = {}) => {
  const rows = memberTotals.filter((row) => row[amountKey] > 0);
  if (winnersOnly && rows.length) {
    const highestAmount = Math.max(...rows.map((row) => row[amountKey]));
    return rows
      .filter((row) => row[amountKey] === highestAmount)
      .sort((a, b) => a.userId.localeCompare(b.userId))
      .slice(0, 1)
      .map((row) => ({
        [amountKey === "referralAmount" ? "giverId" : "receiverId"]: row.userId,
        _sum: { amount: row[amountKey] },
        _count: { _all: row[countKey] },
      }));
  }
  return rows
    .sort((a, b) => b[amountKey] - a[amountKey])
    .slice(0, limit || undefined)
    .map((row) => ({
      [amountKey === "referralAmount" ? "giverId" : "receiverId"]: row.userId,
      _sum: { amount: row[amountKey] },
      _count: { _all: row[countKey] },
    }));
};

export const getLeaderboard = async ({ period = "week", value, hub = "all", limit = 10, winnersOnly = false } = {}) => {
  const range = resolveLeaderboardRange({ period, value });
  const [manualEntries, referrals, business] = await Promise.all([
    prisma.manualWeeklyAwardEntry.findMany({
      where: {
        weekStart: { gte: range.start, lt: range.end },
        ...hubUserWhere("user", hub),
      },
      select: {
        userId: true,
        weekStart: true,
        referralCount: true,
        referralAmount: true,
        businessCount: true,
        businessAmount: true,
      },
    }),
    prisma.referralGiven.groupBy({
      by: ["giverId", "weekStart"],
      where: {
        receiverType: "MEMBER",
        weekStart: { gte: range.start, lt: range.end },
        ...hubUserWhere("giver", hub),
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.businessReceived.groupBy({
      by: ["receiverId", "weekStart"],
      where: {
        referrerType: "MEMBER",
        weekStart: { gte: range.start, lt: range.end },
        ...hubUserWhere("receiver", hub),
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
  ]);
  const weeklyTotals = buildWeeklyAwardTotals(manualEntries, referrals, business);
  const memberTotals = new Map();
  weeklyTotals.forEach((week) => {
    if (!memberTotals.has(week.userId)) {
      memberTotals.set(week.userId, {
        userId: week.userId,
        giverId: week.userId,
        receiverId: week.userId,
        referralAmount: 0,
        referralCount: 0,
        businessAmount: 0,
        businessCount: 0,
      });
    }
    const total = memberTotals.get(week.userId);
    total.referralAmount += week.referralAmount;
    total.referralCount += week.referralCount;
    total.businessAmount += week.businessAmount;
    total.businessCount += week.businessCount;
  });
  const options = { winnersOnly, limit };
  const referralRows = selectLeaderboardRows([...memberTotals.values()], "referralAmount", "referralCount", options);
  const businessRows = selectLeaderboardRows([...memberTotals.values()], "businessAmount", "businessCount", options);

  return {
    period: range.period,
    value: range.value,
    start: range.start,
    end: range.end,
    referralsGiven: await hydrateLeaderboard(referralRows, "giverId"),
    businessReceived: await hydrateLeaderboard(businessRows, "receiverId"),
  };
};

export const getWeeklyLeaderboard = async (weekStart) =>
  getLeaderboard({ period: "week", value: weekStart ? new Date(weekStart).toISOString().slice(0, 10) : undefined });

export const getMonthlyLeaderboard = async (month) => getLeaderboard({ period: "month", value: month });

export const getAdminLeaderboard = async ({ period, value, hub } = {}) => {
  const range = resolveLeaderboardRange({ period, value });
  const manualWhere = {
    weekStart: { gte: range.start, lt: range.end },
    ...hubUserWhere("user", hub),
  };
  const activityWhere = (userField) => ({
    weekStart: { gte: range.start, lt: range.end },
    ...hubUserWhere(userField, hub),
  });
  const manualEntrySelect = {
    id: true,
    userId: true,
    weekStart: true,
    referralCount: true,
    referralAmount: true,
    businessCount: true,
    businessAmount: true,
    createdAt: true,
    user: {
      select: {
        email: true,
        memberProfile: {
          select: {
            fullName: true,
            businessName: true,
            hubId: true,
            hub: { select: { name: true } },
          },
        },
      },
    },
  };
  const activityMemberSelect = {
    select: {
      email: true,
      memberProfile: {
        select: {
          fullName: true,
          businessName: true,
          hubId: true,
          hub: { select: { name: true } },
        },
      },
    },
  };
  const [periodManualEntries, referrals, business] = await Promise.all([
    prisma.manualWeeklyAwardEntry.findMany({
      where: manualWhere,
      select: manualEntrySelect,
    }),
    prisma.referralGiven.findMany({
      where: activityWhere("giver"),
      select: {
        id: true,
        giverId: true,
        receiverType: true,
        amount: true,
        weekStart: true,
        createdAt: true,
        giver: activityMemberSelect,
      },
    }),
    prisma.businessReceived.findMany({
      where: activityWhere("receiver"),
      select: {
        id: true,
        receiverId: true,
        referrerType: true,
        amount: true,
        weekStart: true,
        createdAt: true,
        receiver: activityMemberSelect,
      },
    }),
  ]);

  const weeklyTotals = buildWeeklyAwardTotals(periodManualEntries, referrals, business);

  const winnerCandidates = [];
  for (const [activityType, amountKey] of [
    ["Business Giver", "referralAmount"],
    ["Business Achiever", "businessAmount"],
  ]) {
    const byWeek = new Map();
    for (const total of weeklyTotals) {
      if (total[amountKey] <= 0) continue;
      const current = byWeek.get(total.weekStart) || [];
      current.push(total);
      byWeek.set(total.weekStart, current);
    }
    for (const [weekStart, totals] of byWeek) {
      const highestAmount = Math.max(...totals.map((total) => total[amountKey]));
      const topMembers = totals.filter((total) => total[amountKey] === highestAmount);
      winnerCandidates.push(...topMembers.map((total) => ({
        userId: total.userId,
        weekStart,
        activityType,
        amount: total[amountKey],
      })));
    }
  }

  const winnerIds = [...new Set(winnerCandidates.map((winner) => winner.userId))];
  const winnerUsers = winnerIds.length
    ? await prisma.user.findMany({
        where: { id: { in: winnerIds } },
        select: {
          ...memberSelect,
          memberProfile: {
            select: {
              fullName: true,
              profilePhoto: true,
              businessName: true,
              hub: { select: { id: true, name: true } },
            },
          },
        },
      })
    : [];
  const winnerUserMap = new Map(winnerUsers.map((user) => [user.id, user]));
  const winners = winnerCandidates.map((winner) => {
    const user = winnerUserMap.get(winner.userId);
    return {
      userId: winner.userId,
      fullName: displayName(user),
      profilePhoto: user?.memberProfile?.profilePhoto || null,
      businessName: user?.memberProfile?.businessName || null,
      hubId: user?.memberProfile?.hub?.id || null,
      hubName: user?.memberProfile?.hub?.name || "-",
      count: 1,
      total: winner.amount,
      ...winner,
    };
  });

  const mapMember = (user) => ({
    fullName: displayName(user),
    businessName: user?.memberProfile?.businessName || "",
    hubId: user?.memberProfile?.hubId || "",
    hubName: user?.memberProfile?.hub?.name || "-",
  });
  const manualActivity = periodManualEntries.map((entry) => ({
    id: entry.id,
    userId: entry.userId,
    ...mapMember(entry.user),
    weekStart: entry.weekStart,
    createdAt: entry.createdAt,
    source: "Admin",
    hubId: entry.user.memberProfile?.hubId || "",
    referralAmount: Number(entry.referralAmount),
    businessAmount: Number(entry.businessAmount),
    isManual: true,
  }));
  const referralActivity = referrals.map((entry) => ({
    id: `referral-${entry.id}`,
    recordId: entry.id,
    activityType: "referral",
    userId: entry.giverId,
    ...mapMember(entry.giver),
    weekStart: entry.weekStart,
    createdAt: entry.createdAt,
    source: "Member portal",
    referralAmount: Number(entry.amount),
    businessAmount: 0,
    isManual: false,
  }));
  const businessActivity = business.map((entry) => ({
    id: `business-${entry.id}`,
    recordId: entry.id,
    activityType: "business",
    userId: entry.receiverId,
    ...mapMember(entry.receiver),
    weekStart: entry.weekStart,
    createdAt: entry.createdAt,
    source: "Member portal",
    referralAmount: 0,
    businessAmount: Number(entry.amount),
    isManual: false,
  }));
  const activityEntries = [...manualActivity, ...referralActivity, ...businessActivity]
    .sort((a, b) => new Date(b.weekStart) - new Date(a.weekStart) || new Date(b.createdAt) - new Date(a.createdAt));

  return {
    period: range.period,
    value: range.value,
    start: range.start,
    end: range.end,
    activityEntries,
    winners: winners.sort((a, b) => new Date(b.weekStart) - new Date(a.weekStart) || a.activityType.localeCompare(b.activityType)),
    lifetimeBusinessTotals: await getLifetimeBusinessTotals(),
  };
};

export const getLifetimeBusinessTotals = async () => {
  const [referralWeeks, businessWeeks, manualAwardWeeks] = await Promise.all([
    prisma.referralGiven.groupBy({ by: ["giverId", "weekStart"], _sum: { amount: true } }),
    prisma.businessReceived.groupBy({ by: ["receiverId", "weekStart"], _sum: { amount: true } }),
    prisma.manualWeeklyAwardEntry.findMany({
      select: { userId: true, weekStart: true, referralAmount: true, businessAmount: true },
    }),
  ]);

  // Manual weekly entries replace portal activity for that member and week.
  const weeklyBusiness = new Map();
  const weekKey = (userId, weekStart) => `${userId}:${weekStart.toISOString().slice(0, 10)}`;
  referralWeeks.forEach(({ giverId, weekStart, _sum }) => {
    weeklyBusiness.set(weekKey(giverId, weekStart), {
      referralAmount: Number(_sum.amount || 0),
      businessAmount: 0,
    });
  });
  businessWeeks.forEach(({ receiverId, weekStart, _sum }) => {
    const key = weekKey(receiverId, weekStart);
    const totals = weeklyBusiness.get(key) || { referralAmount: 0, businessAmount: 0 };
    totals.businessAmount = Number(_sum.amount || 0);
    weeklyBusiness.set(key, totals);
  });
  manualAwardWeeks.forEach(({ userId, weekStart, referralAmount, businessAmount }) => {
    weeklyBusiness.set(weekKey(userId, weekStart), {
      referralAmount: Number(referralAmount || 0),
      businessAmount: Number(businessAmount || 0),
    });
  });

  return [...weeklyBusiness.values()].reduce((totals, week) => ({
    totalBusinessGiven: totals.totalBusinessGiven + week.referralAmount,
    totalBusinessAchieved: totals.totalBusinessAchieved + week.businessAmount,
  }), { totalBusinessGiven: 0, totalBusinessAchieved: 0 });
};

export const getManualWeeklyAwardActivity = async ({ userId, weekStart }) => {
  const start = new Date(`${weekStart}T00:00:00.000Z`);
  const [referrals, business] = await Promise.all([
    prisma.referralGiven.aggregate({
      where: { giverId: userId, receiverType: "MEMBER", weekStart: start },
      _count: { _all: true },
      _sum: { amount: true },
    }),
    prisma.businessReceived.aggregate({
      where: { receiverId: userId, referrerType: "MEMBER", weekStart: start },
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);
  const summarize = (result) => ({ count: result._count._all, amount: Number(result._sum.amount || 0) });
  return { referrals: summarize(referrals), business: summarize(business) };
};

export const saveManualWeeklyAward = async ({ hubId, userId, weekStart, referralAmount, businessAmount }) => {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      role: "MEMBER",
      status: { not: "DELETED" },
      memberProfile: { is: { hubId } },
    },
    select: { id: true },
  });
  if (!user) throw new AppError("Selected member does not belong to the selected hub.", 400);

  const start = new Date(`${weekStart}T00:00:00.000Z`);
  return prisma.manualWeeklyAwardEntry.upsert({
    where: { userId_weekStart: { userId, weekStart: start } },
    update: { referralAmount, businessAmount },
    create: { userId, weekStart: start, referralAmount, businessAmount },
  });
};

export const updateManualWeeklyAward = async (id, { hubId, userId, weekStart, referralAmount, businessAmount }) => {
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      role: "MEMBER",
      status: { not: "DELETED" },
      memberProfile: { is: { hubId } },
    },
    select: { id: true },
  });
  if (!user) throw new AppError("Selected member does not belong to the selected hub.", 400);

  const existing = await prisma.manualWeeklyAwardEntry.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError("Award entry not found.", 404);

  const start = new Date(`${weekStart}T00:00:00.000Z`);
  const duplicate = await prisma.manualWeeklyAwardEntry.findFirst({
    where: { userId, weekStart: start, NOT: { id } },
    select: { id: true },
  });
  if (duplicate) throw new AppError("An award entry already exists for this member and week.", 409);

  return prisma.manualWeeklyAwardEntry.update({
    where: { id },
    data: { userId, weekStart: start, referralAmount, businessAmount },
  });
};

export const deleteManualWeeklyAward = async (id) => {
  const existing = await prisma.manualWeeklyAwardEntry.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError("Award entry not found.", 404);
  await prisma.manualWeeklyAwardEntry.delete({ where: { id } });
  return { id };
};

export const updateMemberAwardActivity = async (type, id, { hubId, userId, weekStart, amount }) => {
  const model = type === "referral" ? prisma.referralGiven : prisma.businessReceived;
  const existing = await model.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError("Award activity entry not found.", 404);
  const user = await prisma.user.findFirst({
    where: {
      id: userId,
      role: "MEMBER",
      status: { not: "DELETED" },
      memberProfile: { is: { hubId } },
    },
    select: { id: true },
  });
  if (!user) throw new AppError("Selected member does not belong to the selected hub.", 400);

  return model.update({
    where: { id },
    data: {
      [type === "referral" ? "giverId" : "receiverId"]: userId,
      weekStart: new Date(`${weekStart}T00:00:00.000Z`),
      amount,
    },
  });
};

export const deleteMemberAwardActivity = async (type, id) => {
  const model = type === "referral" ? prisma.referralGiven : prisma.businessReceived;
  const existing = await model.findUnique({ where: { id }, select: { id: true } });
  if (!existing) throw new AppError("Award activity entry not found.", 404);
  await model.delete({ where: { id } });
  return { id };
};

export const getLeaderboardYears = async () => {
  const [referral, business] = await Promise.all([
    prisma.referralGiven.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    prisma.businessReceived.findFirst({ orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
  ]);
  const currentYear = new Date().getFullYear();
  const earliest = [referral?.createdAt, business?.createdAt]
    .filter(Boolean)
    .map((date) => date.getFullYear())
    .sort((a, b) => a - b)[0] || currentYear;

  return Array.from({ length: currentYear - earliest + 1 }, (_, index) => currentYear - index);
};
