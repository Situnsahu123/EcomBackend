const ROLES = {
    USER: 'user',
    ADMIN: 'admin',
    SUPER_ADMIN: 'super_admin'
};

const CATEGORIES = ['Men', 'Women', 'Kids', 'Footwear', 'Accessories'];

const ORDER_STATUSES = [
    'Pending',
    'Confirmed',
    'Processing',
    'Shipped',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Return Requested',
    'Refunded'
];

const VALID_ORDER_TRANSITIONS = {
    Pending: ['Confirmed', 'Processing', 'Cancelled'],
    Confirmed: ['Processing', 'Shipped', 'Cancelled'],
    Processing: ['Shipped', 'Cancelled'],
    Shipped: ['Out for Delivery', 'Delivered'],
    'Out for Delivery': ['Delivered'],
    Delivered: ['Return Requested'],
    'Return Requested': ['Refunded', 'Delivered'],
    Cancelled: ['Refunded'],
    Refunded: []
};

const SHIPPING_METHODS = {
    standard: { id: 'standard', label: 'Standard Delivery (3-5 days)', fee: 99, freeAbove: 2499 },
    express: { id: 'express', label: 'Express Courier (1-2 days)', fee: 249, freeAbove: 7999 }
};

module.exports = {
    ROLES,
    CATEGORIES,
    ORDER_STATUSES,
    VALID_ORDER_TRANSITIONS,
    SHIPPING_METHODS
};
