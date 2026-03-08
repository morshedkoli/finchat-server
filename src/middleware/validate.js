const validator = require('validator');

/**
 * Returns a middleware that validates req.body against a schema object.
 *   schema: { fieldName: { required?: boolean, type?: string, message?: string } }
 */
function validate(schema) {
  return (req, res, next) => {
    const errors = [];
    for (const [field, rules] of Object.entries(schema)) {
      const value = req.body[field];
      if (rules.required && (value === undefined || value === null || value === '')) {
        errors.push({ field, message: rules.message || `${field} is required` });
        continue;
      }
      if (value !== undefined && value !== null) {
        if (rules.type === 'number' && typeof value !== 'number') {
          errors.push({ field, message: `${field} must be a number` });
        }
        if (rules.type === 'string' && typeof value !== 'string') {
          errors.push({ field, message: `${field} must be a string` });
        }
        if (rules.isPhone && typeof value === 'string' && !validator.isMobilePhone(value, 'any')) {
          errors.push({ field, message: `${field} is not a valid phone number` });
        }
        if (rules.isEmail && typeof value === 'string' && !validator.isEmail(value)) {
          errors.push({ field, message: `${field} is not a valid email` });
        }
        if (rules.min !== undefined && typeof value === 'number' && value < rules.min) {
          errors.push({ field, message: `${field} must be at least ${rules.min}` });
        }
        if (rules.enum && !rules.enum.includes(value)) {
          errors.push({ field, message: `${field} must be one of: ${rules.enum.join(', ')}` });
        }
      }
    }
    if (errors.length) {
      return res.status(400).json({ message: 'Validation failed', errors });
    }
    next();
  };
}

module.exports = validate;
