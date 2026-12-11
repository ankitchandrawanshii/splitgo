const mongoose = require('mongoose');
const dns = require('dns');

// Force Node.js to use IPv4 first & Google/Cloudflare public DNS for SRV resolution
if (dns.setDefaultResultOrder) {
  dns.setDefaultResultOrder('ipv4first');
}
try {
  dns.setServers(['8.8.8.8', '1.1.1.1', '8.8.4.4']);
} catch (e) {
  // Fallback to system default DNS if setServers is restricted
}

const connectDB = async () => {
  const uri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/splitgo';
  try {
    const conn = await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 5000,
    });
    console.log(`MongoDB Connected: ${conn.connection.host}`);
  } catch (error) {
    console.warn(`MongoDB Connection Warning: ${error.message}`);
    console.log('Running with persistent local JSON user store fallback until MongoDB is available.');
  }
};

module.exports = connectDB;
