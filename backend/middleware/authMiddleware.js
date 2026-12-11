const mongoose = require('mongoose');
const { clerkMiddleware, clerkClient, getAuth } = require('@clerk/express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const fallbackUsers = require('../utils/fallbackUsers');

const JWT_SECRET = process.env.JWT_SECRET || 'splitgo_super_secret_jwt_key_2026_safe_fallback';

const isDbConnected = () => mongoose.connection.readyState === 1;

// Safe Clerk middleware — never crashes public routes with 500 if Clerk keys are missing
const publishableKey = process.env.CLERK_PUBLISHABLE_KEY || process.env.VITE_CLERK_PUBLISHABLE_KEY;
const secretKey = process.env.CLERK_SECRET_KEY;

const rawClerkMiddleware =
  publishableKey && secretKey ? clerkMiddleware({ publishableKey, secretKey }) : null;

function clerkAuth(req, res, next) {
  if (!rawClerkMiddleware) return next();
  try {
    return rawClerkMiddleware(req, res, (err) => {
      if (err) {
        console.warn('Clerk middleware notice:', err.message);
      }
      next();
    });
  } catch (err) {
    console.warn('Clerk middleware caught:', err.message);
    return next();
  }
}

const normalizePhone = (p) => {
  if (!p) return '';
  const digitsOnly = String(p).replace(/\D/g, '');
  return digitsOnly.length >= 10 ? digitsOnly.slice(-10) : String(p).trim();
};

// Find or create MongoDB / fallback user for a Clerk userId
async function resolveUserFromClerk(clerkUserId) {
  let name = 'SplitGo Rider';
  let email = '';
  let phone = '';
  let gender = 'male';
  let isPhoneVerified = false;
  let isEmailVerified = false;

  if (!isDbConnected()) {
    const existingLocal = fallbackUsers.findUser({ clerkId: clerkUserId });
    if (existingLocal) return existingLocal;
  } else {
    const existingMongo = await User.findOne({ clerkId: clerkUserId });
    if (existingMongo) return existingMongo;
  }

  try {
    const cu = await clerkClient.users.getUser(clerkUserId);
    const fullName = [cu.firstName, cu.lastName].filter(Boolean).join(' ').trim();
    name = fullName || cu.unsafeMetadata?.fullName || 'SplitGo Rider';
    email = cu.primaryEmailAddress?.emailAddress || cu.emailAddresses?.[0]?.emailAddress || '';
    const rawPhone =
      cu.primaryPhoneNumber?.phoneNumber ||
      cu.phoneNumbers?.[0]?.phoneNumber ||
      cu.unsafeMetadata?.phone ||
      '';
    phone = normalizePhone(rawPhone);
    gender = cu.unsafeMetadata?.gender === 'female' ? 'female' : 'male';
    isPhoneVerified = cu.primaryPhoneNumber?.verification?.status === 'verified' || Boolean(phone);
    isEmailVerified = cu.primaryEmailAddress?.verification?.status === 'verified';
  } catch (err) {
    console.warn('Clerk getUser lookup warning:', err.message);
  }

  if (!isDbConnected()) {
    return fallbackUsers.upsertUser({
      clerkId: clerkUserId,
      name,
      email,
      phone,
      gender,
      isPhoneVerified,
      isEmailVerified,
    });
  }

  const orQueries = [];
  if (phone) {
    orQueries.push({ phone }, { phone: `+91${phone}` }, { phone: `+91 ${phone}` });
  }
  if (email) {
    orQueries.push({ email: email.toLowerCase() });
  }

  if (orQueries.length > 0) {
    const existingByContact = await User.findOne({ $or: orQueries });
    if (existingByContact) {
      existingByContact.clerkId = clerkUserId;
      if (name && name !== 'SplitGo Rider') existingByContact.name = name;
      if (gender) existingByContact.gender = gender;
      if (phone && !existingByContact.phone) existingByContact.phone = phone;
      if (email && !existingByContact.email) existingByContact.email = email;
      await existingByContact.save();
      return existingByContact;
    }
  }

  const newUserData = {
    clerkId: clerkUserId,
    name,
    email,
    gender,
    isPhoneVerified,
    isEmailVerified,
  };
  if (phone) {
    newUserData.phone = phone;
  }

  return User.create(newUserData);
}

// Protect route — must be signed in via Clerk OR valid SplitGo JWT
async function protect(req, res, next) {
  try {
    let clerkAuthObj = null;
    try {
      clerkAuthObj = getAuth(req);
    } catch (e) {
      clerkAuthObj = null;
    }

    if (clerkAuthObj && clerkAuthObj.userId) {
      const resolvedUser = await resolveUserFromClerk(clerkAuthObj.userId);
      req.user = { id: resolvedUser._id, clerkId: clerkAuthObj.userId };
      req.mongoUser = resolvedUser;
      return next();
    }

    // SplitGo JWT verification
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded?.id) {
          req.user = { id: decoded.id };
          if (!isDbConnected()) {
            req.mongoUser = fallbackUsers.findUser({ id: decoded.id });
          }
          return next();
        }
      } catch (jwtErr) {
        // Ignore and return 401 below
      }
    }

    return res.status(401).json({ message: 'Not authorized. Please sign in.' });
  } catch (err) {
    console.error('Auth middleware error:', err.message);
    return res.status(401).json({ message: 'Not authorized. Please sign in.' });
  }
}

module.exports = protect;
module.exports.clerkAuth = clerkAuth;
