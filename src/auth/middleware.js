/**
 * JWT Authentication Middleware
 * Protects API routes and injects user context
 */

const jwt = require('jsonwebtoken');
const db = require('../database/connection');

class AuthMiddleware {
  constructor() {
    this.jwtSecret = process.env.JWT_SECRET;
    this.jwtExpiresIn = process.env.JWT_EXPIRES_IN || '7d';
    
    if (!this.jwtSecret) {
      throw new Error('JWT_SECRET environment variable is required');
    }
  }

  /**
   * Generate JWT token for user
   * @param {Object} user - User object
   * @returns {string} JWT token
   */
  generateToken(user) {
    const payload = {
      userId: user.id,
      email: user.email,
      tenantId: user.tenant_id,
      role: user.role
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: this.jwtExpiresIn,
      issuer: 'coo-saas',
      audience: 'coo-api'
    });
  }

  /**
   * Generate refresh token
   * @param {Object} user - User object
   * @returns {string} Refresh token
   */
  generateRefreshToken(user) {
    const payload = {
      userId: user.id,
      type: 'refresh'
    };

    return jwt.sign(payload, this.jwtSecret, {
      expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '30d',
      issuer: 'coo-saas',
      audience: 'coo-api'
    });
  }

  /**
   * Verify and decode JWT token
   * @param {string} token - JWT token
   * @returns {Object|null} Decoded payload or null
   */
  verifyToken(token) {
    try {
      return jwt.verify(token, this.jwtSecret, {
        issuer: 'coo-saas',
        audience: 'coo-api'
      });
    } catch (error) {
      return null;
    }
  }

  /**
   * Express middleware to require authentication
   * @param {Object} options - Middleware options
   * @returns {Function} Express middleware
   */
  requireAuth(options = {}) {
    return async (req, res, next) => {
      try {
        // Get token from header or cookie
        const token = this.extractToken(req);
        
        if (!token) {
          return res.status(401).json({
            success: false,
            error: 'unauthorized',
            message: 'Authentication required'
          });
        }

        // Verify token
        const decoded = this.verifyToken(token);
        if (!decoded) {
          return res.status(401).json({
            success: false,
            error: 'invalid_token',
            message: 'Invalid or expired token'
          });
        }

        // Load user from database
        const userResult = await db.query(`
          SELECT u.*, t.name as tenant_name, t.plan, t.status as tenant_status
          FROM users u
          JOIN tenants t ON u.tenant_id = t.id
          WHERE u.id = $1 AND u.active = true
        `, [decoded.userId]);

        if (userResult.rows.length === 0) {
          return res.status(401).json({
            success: false,
            error: 'user_not_found',
            message: 'User not found or inactive'
          });
        }

        const user = userResult.rows[0];

        // Check tenant status
        if (user.tenant_status !== 'active') {
          return res.status(403).json({
            success: false,
            error: 'tenant_inactive',
            message: 'Tenant account is not active'
          });
        }

        // Check role requirements
        if (options.roles && !options.roles.includes(user.role)) {
          return res.status(403).json({
            success: false,
            error: 'insufficient_permissions',
            message: 'Insufficient permissions for this action'
          });
        }

        // Inject user and tenant context into request
        req.user = {
          id: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          role: user.role,
          tenantId: user.tenant_id,
          tenantName: user.tenant_name,
          tenantPlan: user.plan
        };

        req.tenant = {
          id: user.tenant_id,
          name: user.tenant_name,
          plan: user.plan
        };

        next();

      } catch (error) {
        console.error('Auth middleware error:', error);
        return res.status(500).json({
          success: false,
          error: 'auth_error',
          message: 'Authentication processing error'
        });
      }
    };
  }

  /**
   * Optional auth middleware - sets user if token exists
   * @returns {Function} Express middleware
   */
  optionalAuth() {
    return async (req, res, next) => {
      try {
        const token = this.extractToken(req);
        
        if (token) {
          const decoded = this.verifyToken(token);
          if (decoded) {
            const userResult = await db.query(`
              SELECT u.*, t.name as tenant_name, t.plan
              FROM users u
              JOIN tenants t ON u.tenant_id = t.id
              WHERE u.id = $1 AND u.active = true
            `, [decoded.userId]);

            if (userResult.rows.length > 0) {
              const user = userResult.rows[0];
              req.user = {
                id: user.id,
                email: user.email,
                role: user.role,
                tenantId: user.tenant_id
              };
            }
          }
        }

        next();
      } catch (error) {
        next();
      }
    };
  }

  /**
   * Extract token from request
   * @param {Object} req - Express request
   * @returns {string|null} Token or null
   */
  extractToken(req) {
    // Check Authorization header
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      return authHeader.substring(7);
    }

    // Check cookie
    if (req.cookies && req.cookies.token) {
      return req.cookies.token;
    }

    return null;
  }

  /**
   * Middleware to require specific tenant plan
   * @param {string[]} plans - Allowed plans
   * @returns {Function} Express middleware
   */
  requirePlan(plans) {
    return (req, res, next) => {
      if (!req.user || !plans.includes(req.user.tenantPlan)) {
        return res.status(403).json({
          success: false,
          error: 'plan_required',
          message: `This feature requires one of: ${plans.join(', ')}`
        });
      }
      next();
    };
  }
}

module.exports = new AuthMiddleware();
