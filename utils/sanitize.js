function sanitizeValue(value) {
    if (Array.isArray(value)) {
        return value.map(sanitizeValue);
    }
    if (value && typeof value === 'object') {
        const cleaned = {};
        for (const [key, val] of Object.entries(value)) {
            if (key.startsWith('$') || key.includes('.')) {
                continue;
            }
            cleaned[key] = sanitizeValue(val);
        }
        return cleaned;
    }
    if (typeof value === 'string') {
        return value.replace(/[<>]/g, (ch) => (ch === '<' ? '&lt;' : '&gt;'));
    }
    return value;
}

function sanitizeInput(req, res, next) {
    if (req.body && typeof req.body === 'object') {
        req.body = sanitizeValue(req.body);
    }
    if (req.params && typeof req.params === 'object') {
        req.params = sanitizeValue(req.params);
    }
    if (req.query && typeof req.query === 'object') {
        const cleanedQuery = sanitizeValue(req.query);
        for (const key of Object.keys(req.query)) {
            if (!(key in cleanedQuery)) delete req.query[key];
            else req.query[key] = cleanedQuery[key];
        }
    }
    next();
}

module.exports = {
    sanitizeValue,
    sanitizeInput
};
