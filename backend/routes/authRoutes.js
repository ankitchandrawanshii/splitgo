const express = require('express');
const router = express.Router();
const { register, login, sendOTP, verifyOTP, getMe, clerkSync, updateProfile, changePassword, verifyGovtId } = require('../controllers/authController');
const protect = require('../middleware/authMiddleware');

router.post('/register', register);
router.post('/login', login);
router.post('/send-otp', sendOTP);
router.post('/verify-otp', verifyOTP);
router.post('/clerk-sync', protect, clerkSync);
router.get('/me', protect, getMe);
router.patch('/profile', protect, updateProfile);
router.post('/verify-govtid', protect, verifyGovtId);
router.patch('/change-password', protect, changePassword);

module.exports = router;
