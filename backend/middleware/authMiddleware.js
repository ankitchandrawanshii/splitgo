const { clerkMiddleware, clerkClient, getAuth } = require('@clerk/express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');

const JWT_SECRET = process.env.JWT_SECRET || 'splitgo_super_secret_jwt_key_2026_safe_fallback';

// Clerk middleware to attach auth to every request
const clerkAuth = clerkMiddleware();

const normalizePhone = (p) => {
  if (!p) return '';
  const digitsOnly = String(p).replace(/\D/g, '');
  return digitsOnly.length >= 10 ? digitsOnly.slice(-10) : String(p).trim();
};

// Find or create MongoDB user for a Clerk userId
async function resolveMongoUserFromClerk(clerkUserId) {
  let mongoUser = await User.findOne({ clerkId: clerkUserId });
  if (mongoUser) return mongoUser;

  let name = 'SplitGo Rider';
  let email = '';
  let phone = '';
  let gender = 'male';
  let isPhoneVerified = false;
  let isEmailVerified = false;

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

  // Link to existing legacy user by phone or email if already registered
  const orQueries = [];
  if (phone) {
    orQueries.push({ phone }, { phone: `+91${phone}` }, { phone: `+91 ${phone}` });
  }
  if (email) {
    orQueries.push({ email: email.toLowerCase() });
  }

  if (orQueries.length > 0) {
    mongoUser = await User.findOne({ $or: orQueries });
    if (mongoUser) {
      mongoUser.clerkId = clerkUserId;
      if (name && name !== 'SplitGo Rider') mongoUser.name = name;
      if (gender) mongoUser.gender = gender;
      if (phone && !mongoUser.phone) mongoUser.phone = phone;
      if (email && !mongoUser.email) mongoUser.email = email;
      await mongoUser.save();
      return mongoUser;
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

  mongoUser = await User.create(newUserData);
  return mongoUser;
}

// Protect route — must be signed in via Clerk (or valid JWT fallback)
async function protect(req, res, next) {
  try {
    const auth = getAuth(req);
    if (auth && auth.userId) {
      const mongoUser = await resolveMongoUserFromClerk(auth.userId);
      req.user = { id: mongoUser._id, clerkId: auth.userId };
      req.mongoUser = mongoUser;
      return next();
    }

    // Legacy JWT fallback
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET);
        if (decoded?.id) {
          req.user = { id: decoded.id };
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
