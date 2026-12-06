const { verifyToken } = require('./jwt');
const User = require('../model/userModel');

const authMiddleware = async (req, res, next) => {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({
                success: false,
                message: 'Authentication token is required'
            });
        }

        const token = authHeader.split(' ')[1];
        const decoded = verifyToken(token);

        const user = await User.findById(decoded.id, { includeAddresses: true });
        if (!user) {
            return res.status(401).json({
                success: false,
                message: 'User account no longer exists'
            });
        }

        if (user.status === 'suspended') {
            return res.status(403).json({
                success: false,
                message: 'Account has been suspended'
            });
        }

        req.user = User.toPublicUser(user);
        next();
    } catch {
        return res.status(401).json({
            success: false,
            message: 'Invalid or expired token'
        });
    }
};

module.exports = authMiddleware;
