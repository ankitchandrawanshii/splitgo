const fs = require('fs');
const path = require('path');

const STORE_PATH = path.join(__dirname, '..', '.splitgo_users.json');

function loadUsers() {
  try {
    if (fs.existsSync(STORE_PATH)) {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      return JSON.parse(raw);
    }
  } catch (e) {
    // ignore corrupt/empty store
  }
  return [];
}

function saveUsers(users) {
  try {
    fs.writeFileSync(STORE_PATH, JSON.stringify(users, null, 2), 'utf8');
  } catch (e) {
    console.warn('Fallback user store write warning:', e.message);
  }
}

function normalizePhone(p) {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-10) : String(p).trim();
}

function findUser({ id, clerkId, phone, email }) {
  const users = loadUsers();
  const cleanPhone = phone ? normalizePhone(phone) : '';
  const cleanEmail = email ? String(email).trim().toLowerCase() : '';

  return (
    users.find(
      (u) =>
        (id && String(u._id) === String(id)) ||
        (clerkId && u.clerkId === clerkId) ||
        (cleanPhone && u.phone && normalizePhone(u.phone) === cleanPhone) ||
        (cleanEmail && u.email && String(u.email).toLowerCase() === cleanEmail)
    ) || null
  );
}

function upsertUser(data) {
  const users = loadUsers();
  const cleanPhone = data.phone ? normalizePhone(data.phone) : '';
  const cleanEmail = data.email ? String(data.email).trim().toLowerCase() : '';

  const idx = users.findIndex(
    (u) =>
      (data._id && String(u._id) === String(data._id)) ||
      (data.clerkId && u.clerkId === data.clerkId) ||
      (cleanPhone && u.phone && normalizePhone(u.phone) === cleanPhone) ||
      (cleanEmail && u.email && String(u.email).toLowerCase() === cleanEmail)
  );

  if (idx >= 0) {
    users[idx] = {
      ...users[idx],
      ...data,
      phone: cleanPhone || users[idx].phone || '',
      email: cleanEmail || users[idx].email || '',
      updatedAt: new Date().toISOString(),
    };
    saveUsers(users);
    return users[idx];
  }

  const created = {
    _id: data._id || `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    clerkId: data.clerkId || undefined,
    name: data.name || 'SplitGo Rider',
    phone: cleanPhone,
    email: cleanEmail,
    password: data.password || '',
    role: data.role || 'rider',
    gender: data.gender || 'male',
    rating: 5.0,
    ratingCount: 0,
    isPhoneVerified: Boolean(data.isPhoneVerified),
    isEmailVerified: Boolean(data.isEmailVerified),
    isGovtIdVerified: true,
    aadhaarNumber: data.aadhaarNumber || '',
    walletBalance: data.walletBalance ?? 0.0,
    vehicleDetails: data.vehicleDetails || {
      vehicleType: 'scooty',
      nickname: '',
      brand: '',
      model: '',
      mileage: '',
      number: '',
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  users.push(created);
  saveUsers(users);
  return created;
}

module.exports = { findUser, upsertUser, normalizePhone };
