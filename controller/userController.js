const crypto = require('crypto');
const bcrypt = require('bcrypt');
const Admin = require('../model/adminModel');
const Notification = require('../model/notificationModel');
const User = require('../model/userModel');
const env = require('../config/env');
const { ensureAdminRecord } = require('../db/seed');
const { generateToken } = require('../middleware/jwt');
const { notifyUser } = require('../services/emailService');
const AppError = require('../utils/AppError');
const asyncHandler = require('../utils/asyncHandler');

function isConfiguredAdminEmail(email) {
    if (!env.adminEmail || !email) return false;
    return email.toLowerCase().trim() === env.adminEmail.toLowerCase().trim();
}

const createuser = asyncHandler(async (req, res) => {
    const { name, age, email, password, phone } = req.body;
    const normalizedEmail = email.toLowerCase().trim();
    const existingUser = await User.findByEmail(normalizedEmail, { includeAddresses: false });

    if (existingUser) {
        throw new AppError('Email already registered', 409, 'EMAIL_EXISTS');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const role = isConfiguredAdminEmail(normalizedEmail) ? 'admin' : 'user';

    const newUser = await User.createUser({
        name: name.trim(),
        age,
        email: normalizedEmail,
        password: hashedPassword,
        phone: phone || '',
        role
    });

    if (role === 'admin') {
        await ensureAdminRecord(newUser);
    }

    await notifyUser({
        userId: newUser.id,
        to: newUser.email,
        type: 'registration',
        title: 'Welcome to Situn Collation',
        subject: 'Welcome to Situn Collation',
        message: `Hi ${newUser.name}, your Situn Collation account is ready.`
    });

    return res.status(201).json({
        success: true,
        message: 'User created successfully',
        userId: newUser.id,
        role: newUser.role
    });
});

const getlogin = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    if (!email || !password) {
        throw new AppError('Email and password are required', 400, 'VALIDATION_ERROR');
    }

    let existingUser = await User.findByEmail(email, { includeAddresses: true });

    if (!existingUser) {
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (existingUser.status === 'suspended') {
        throw new AppError('Account has been suspended', 403, 'ACCOUNT_SUSPENDED');
    }

    const isMatch = await bcrypt.compare(password, existingUser.password);
    if (!isMatch) {
        throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    if (isConfiguredAdminEmail(existingUser.email) && existingUser.role !== 'admin') {
        await User.setRole(existingUser.id, 'admin');
        existingUser.role = 'admin';
    }

    if (['admin', 'super_admin'].includes(existingUser.role)) {
        await ensureAdminRecord(existingUser);
    }

    const token = generateToken(existingUser);

    return res.status(200).json({
        success: true,
        message: 'Login successful',
        token,
        user: {
            id: existingUser.id,
            name: existingUser.name,
            email: existingUser.email,
            phone: existingUser.phone,
            avatar: existingUser.avatar,
            role: existingUser.role,
            addresses: existingUser.addresses
        }
    });
});

const forgotPassword = asyncHandler(async (req, res) => {
    const { email } = req.body;
    if (!email) {
        throw new AppError('Email is required', 400, 'VALIDATION_ERROR');
    }

    const user = await User.findByEmail(email, { includeAddresses: false });
    if (!user) {
        return res.status(200).json({
            success: true,
            message: 'If that email exists, a password reset token has been issued.'
        });
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    await User.setResetToken(user.id, tokenHash, new Date(Date.now() + 15 * 60 * 1000));

    const resetUrl = `${env.clientUrl}/reset-password?token=${rawToken}`;
    const emailResult = await notifyUser({
        userId: user.id,
        to: user.email,
        type: 'password_reset',
        title: 'Password Reset Requested',
        subject: 'Situn Collation Password Reset',
        message: `Use this link to reset your password (expires in 15 minutes): ${resetUrl}`
    });

    return res.status(200).json({
        success: true,
        message: 'Password reset instructions generated.',
        ...(env.nodeEnv !== 'production' && !emailResult.emailSent
            ? { devResetToken: rawToken }
            : {})
    });
});

const resetPassword = asyncHandler(async (req, res) => {
    const { token, newPassword } = req.body;
    if (!token || !newPassword || String(newPassword).length < 6) {
        throw new AppError('Valid reset token and password (6+ chars) are required', 400, 'VALIDATION_ERROR');
    }

    const tokenHash = crypto.createHash('sha256').update(String(token)).digest('hex');
    const user = await User.findByValidResetToken(tokenHash);

    if (!user) {
        throw new AppError('Reset token is invalid or expired', 400, 'INVALID_TOKEN');
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await User.updatePassword(user.id, hashedPassword);

    return res.status(200).json({
        success: true,
        message: 'Password has been reset successfully. You can now log in.'
    });
});

const getMe = asyncHandler(async (req, res) => {
    return res.status(200).json({
        success: true,
        user: req.user
    });
});

const updateProfile = asyncHandler(async (req, res) => {
    const { name, phone, avatar } = req.body;
    const updates = {};
    if (name && String(name).trim().length >= 2) updates.name = name.trim();
    if (phone !== undefined) updates.phone = String(phone).trim();
    if (avatar !== undefined) updates.avatar = String(avatar).trim();

    const updated = await User.updateProfile(req.user.id, updates);

    return res.status(200).json({
        success: true,
        message: 'Profile updated',
        user: updated
    });
});

const changePassword = asyncHandler(async (req, res) => {
    const { currentPassword, newPassword } = req.body;
    if (!currentPassword || !newPassword || String(newPassword).length < 6) {
        throw new AppError('Current password and a new password (6+ chars) are required', 400, 'VALIDATION_ERROR');
    }

    const user = await User.findById(req.user.id, { includeAddresses: false });
    const matches = await bcrypt.compare(currentPassword, user.password);
    if (!matches) {
        throw new AppError('Current password is incorrect', 401, 'INVALID_CREDENTIALS');
    }

    const hashed = await bcrypt.hash(newPassword, 10);
    await User.updatePassword(user.id, hashed);

    return res.status(200).json({
        success: true,
        message: 'Password updated successfully'
    });
});

const addAddress = asyncHandler(async (req, res) => {
    const addresses = await User.addAddress(req.user.id, req.body);
    return res.status(201).json({
        success: true,
        message: 'Address saved',
        data: addresses
    });
});

const updateAddress = asyncHandler(async (req, res) => {
    const addresses = await User.updateAddress(req.user.id, req.params.addressId, req.body);
    if (!addresses) {
        throw new AppError('Address not found', 404, 'NOT_FOUND');
    }
    return res.status(200).json({
        success: true,
        message: 'Address updated',
        data: addresses
    });
});

const deleteAddress = asyncHandler(async (req, res) => {
    const addresses = await User.deleteAddress(req.user.id, req.params.addressId);
    if (!addresses) {
        throw new AppError('Address not found', 404, 'NOT_FOUND');
    }
    return res.status(200).json({
        success: true,
        message: 'Address deleted',
        data: addresses
    });
});

const getMyNotifications = asyncHandler(async (req, res) => {
    const items = await Notification.findByUser(req.user.id, 20);
    return res.status(200).json({ success: true, data: items });
});

const markNotificationsRead = asyncHandler(async (req, res) => {
    await Notification.markAllRead(req.user.id);
    return res.status(200).json({ success: true, message: 'Notifications marked read' });
});

const getuser = asyncHandler(async (req, res) => {
    const users = await User.findAllPublic();
    return res.status(200).json({
        success: true,
        data: users
    });
});

const getAdminProfile = asyncHandler(async (req, res) => {
    let adminDoc = await Admin.findByUserId(req.user.id);
    if (!adminDoc) {
        const dbUser = await User.findById(req.user.id, { includeAddresses: false });
        await ensureAdminRecord(dbUser);
        adminDoc = await Admin.findByUserId(req.user.id);
    }

    return res.status(200).json({
        success: true,
        data: adminDoc
    });
});

const updateAdminProfile = asyncHandler(async (req, res) => {
    const { company, name } = req.body;
    let adminDoc = await Admin.updateByUserId(req.user.id, { company, name });

    if (!adminDoc) {
        const dbUser = await User.findById(req.user.id, { includeAddresses: false });
        await ensureAdminRecord(dbUser);
        adminDoc = await Admin.updateByUserId(req.user.id, { company, name });
    }

    return res.status(200).json({
        success: true,
        message: 'Admin company profile updated',
        data: adminDoc
    });
});

const setUserRole = asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { role } = req.body;

    if (!['user', 'admin', 'super_admin'].includes(role)) {
        throw new AppError('Role must be user, admin, or super_admin', 400, 'VALIDATION_ERROR');
    }

    if (id === req.user.id && role === 'user') {
        throw new AppError('You cannot remove your own admin access', 400, 'SELF_DEMOTION');
    }

    const updatedUser = await User.setRole(id, role);
    if (!updatedUser) {
        throw new AppError('User not found', 404, 'NOT_FOUND');
    }

    if (['admin', 'super_admin'].includes(role)) {
        await ensureAdminRecord(updatedUser);
    }

    return res.status(200).json({
        success: true,
        message: `User role updated to ${role}`,
        data: updatedUser
    });
});

module.exports = {
    createuser,
    getlogin,
    forgotPassword,
    resetPassword,
    getMe,
    updateProfile,
    changePassword,
    addAddress,
    updateAddress,
    deleteAddress,
    getMyNotifications,
    markNotificationsRead,
    getuser,
    getAdminProfile,
    updateAdminProfile,
    setUserRole
};
