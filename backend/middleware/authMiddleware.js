const { clerkMiddleware, getAuth } = require('@clerk/express');

// Clerk middleware to attach auth to every request
const clerkAuth = clerkMiddleware();

// Protect route — must be signed in via Clerk
function protect(req, res, next) {
  const { userId } = getAuth(req);
  if (!userId) {
    return res.status(401).json({ message: 'Not authorized. Please sign in.' });
  }
  req.user = { id: userId };
  next();
}

module.exports = protect;
module.exports.clerkAuth = clerkAuth;
