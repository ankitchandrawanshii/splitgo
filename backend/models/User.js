const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    clerkId: { type: String, unique: true, sparse: true },
    name: { type: String, required: true, default: 'SplitGo Rider' },
    phone: { type: String, unique: true, sparse: true },
    email: { type: String, default: '' },
    password: { type: String, default: '' },
    role: { type: String, enum: ['rider', 'driver'], default: 'rider' },
    gender: { type: String, enum: ['female', 'male', 'other'], default: 'male' },
    rating: { type: Number, default: 5.0 },
    ratingCount: { type: Number, default: 0 },
    isPhoneVerified: { type: Boolean, default: false },
    isEmailVerified: { type: Boolean, default: false },
    isGovtIdVerified: { type: Boolean, default: true },
    aadhaarNumber: { type: String, default: '' },
    walletBalance: { type: Number, default: 0.0 },
    sosContacts: [{ type: String }],
    referralCode: { type: String, default: '' },
    referredBy: { type: String, default: '' },
    vehicleDetails: {
      vehicleType: { type: String, default: 'scooty' },
      nickname: { type: String, default: '' },
      brand: { type: String, default: '' },
      model: { type: String, default: '' },
      mileage: { type: String, default: '' },
      number: { type: String, default: '' },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);
