/**
 * Tenant Context Middleware
 * Injects tenant isolation into requests
 */

const db = require('./connection');

class TenantMiddleware {
  /**
   * Middleware to extract and validate tenant context
   * @returns {Function} Express middleware
   */
  extractTenant() {
    return async (req, res, next) => {
      try {
        let tenantId = null;

        // Priority 1: From authenticated user
        if (req.user && req.user.tenantId) {
          tenantId = req.user.tenantId;
        }
        // Priority 2: From API key header
        else if (req.headers['x-tenant-id']) {
          tenantId = req.headers['x-tenant-id'];
          
          // Validate API key if present
          if (req.headers['x-api-key']) {
            const valid = await this.validateApiKey(tenantId, req.headers['x-api-key']);
            if (!valid) {
              return res.status(401).json({
                success: false,
                error: 'invalid_api_key',
                message: 'Invalid API key for tenant'
              });
            }
          }
        }
        // Priority 3: From subdomain (e.g., tenant.coo.realestateos.com)
        else if (req.headers.host) {
          const subdomain = req.headers.host.split('.')[0];
          if (subdomain && subdomain !== 'www' && subdomain !== 'app') {
            tenantId = await this.resolveSubdomain(subdomain);
          }
        }

        if (!tenantId) {
          return res.status(400).json({
            success: false,
            error: 'tenant_required',
            message: 'Tenant context is required'
          });
        }

        // Load tenant details
        const tenant = await this.loadTenant(tenantId);
        if (!tenant) {
          return res.status(404).json({
            success: false,
            error: 'tenant_not_found',
            message: 'Tenant not found or inactive'
          });
        }

        // Attach tenant context
        req.tenant = tenant;
        req.tenantId = tenantId;

        next();

      } catch (error) {
        console.error('Tenant middleware error:', error);
        return res.status(500).json({
          success: false,
          error: 'tenant_error',
          message: 'Error processing tenant context'
        });
      }
    };
  }

  /**
   * Load tenant details from database
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object|null>} Tenant or null
   */
  async loadTenant(tenantId) {
    try {
      const result = await db.query(`
        SELECT 
          t.*,
          (SELECT COUNT(*) FROM users WHERE tenant_id = t.id AND active = true) as user_count,
          ot.oauth_connected
        FROM tenants t
        LEFT JOIN oauth_tokens ot ON t.id = ot.tenant_id
        WHERE t.id = $1 AND t.status = 'active'
      `, [tenantId]);

      if (result.rows.length === 0) return null;

      const tenant = result.rows[0];
      
      return {
        id: tenant.id,
        name: tenant.name,
        plan: tenant.plan,
        status: tenant.status,
        settings: tenant.settings || {},
        userCount: parseInt(tenant.user_count),
        oauthConnected: tenant.oauth_connected || false,
        createdAt: tenant.created_at,
        features: this.getPlanFeatures(tenant.plan)
      };

    } catch (error) {
      console.error('Load tenant error:', error);
      return null;
    }
  }

  /**
   * Validate API key for tenant
   * @param {string} tenantId - Tenant ID
   * @param {string} apiKey - API key to validate
   * @returns {Promise<boolean>} Is valid
   */
  async validateApiKey(tenantId, apiKey) {
    try {
      const result = await db.query(`
        SELECT id FROM api_keys 
        WHERE tenant_id = $1 
        AND key_hash = crypt($2, key_hash)
        AND active = true
        AND (expires_at IS NULL OR expires_at > NOW())
      `, [tenantId, apiKey]);

      if (result.rows.length > 0) {
        // Update last used
        await db.query(`
          UPDATE api_keys 
          SET last_used_at = NOW(), usage_count = usage_count + 1
          WHERE id = $1
        `, [result.rows[0].id]);
        
        return true;
      }

      return false;
    } catch (error) {
      console.error('API key validation error:', error);
      return false;
    }
  }

  /**
   * Resolve subdomain to tenant ID
   * @param {string} subdomain - Subdomain
   * @returns {Promise<string|null>} Tenant ID or null
   */
  async resolveSubdomain(subdomain) {
    try {
      const result = await db.query(
        'SELECT id FROM tenants WHERE subdomain = $1 AND status = \'active\'',
        [subdomain]
      );
      return result.rows[0]?.id || null;
    } catch (error) {
      return null;
    }
  }

  /**
   * Get features available for plan
   * @param {string} plan - Plan name
   * @returns {Object} Features
   */
  getPlanFeatures(plan) {
    const plans = {
      free: {
        maxUsers: 1,
        alerts: false,
        advancedReports: false,
        apiAccess: false,
        prioritySupport: false,
        customIntegrations: false
      },
      pro: {
        maxUsers: -1, // Unlimited
        alerts: true,
        advancedReports: true,
        apiAccess: true,
        prioritySupport: false,
        customIntegrations: false
      },
      enterprise: {
        maxUsers: -1,
        alerts: true,
        advancedReports: true,
        apiAccess: true,
        prioritySupport: true,
        customIntegrations: true
      }
    };

    return plans[plan] || plans.free;
  }

  /**
   * Middleware to check plan feature access
   * @param {string} feature - Feature name
   * @returns {Function} Express middleware
   */
  requireFeature(feature) {
    return (req, res, next) => {
      if (!req.tenant || !req.tenant.features[feature]) {
        return res.status(403).json({
          success: false,
          error: 'feature_not_available',
          message: `This feature requires a higher plan`,
          upgradeUrl: '/settings/billing'
        });
      }
      next();
    };
  }
}

module.exports = new TenantMiddleware();
