/**
 * Token Refresh Manager
 * Automatically refreshes expiring Lofty OAuth tokens
 */

const loftyOAuth = require('./oauth');
const db = require('../database/connection');

class TokenRefreshManager {
  constructor() {
    // Refresh tokens 5 minutes before expiry
    this.refreshBufferMs = 5 * 60 * 1000;
  }

  /**
   * Check if token needs refresh
   * @param {Date} expiresAt - Token expiry date
   * @returns {boolean} True if refresh needed
   */
  needsRefresh(expiresAt) {
    if (!expiresAt) return true;
    return new Date(expiresAt).getTime() - Date.now() < this.refreshBufferMs;
  }

  /**
   * Refresh token for a specific tenant
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object>} Refresh result
   */
  async refreshForTenant(tenantId) {
    try {
      // Get current tokens
      const result = await db.query(
        'SELECT access_token, refresh_token, expires_at FROM oauth_tokens WHERE tenant_id = $1',
        [tenantId]
      );

      if (result.rows.length === 0) {
        return { success: false, error: 'no_tokens_found' };
      }

      const tokens = result.rows[0];

      // Check if refresh is needed
      if (!this.needsRefresh(tokens.expires_at)) {
        return { 
          success: true, 
          refreshed: false, 
          message: 'Token still valid' 
        };
      }

      // Attempt refresh
      const refreshResult = await loftyOAuth.refreshAccessToken(tokens.refresh_token);
      
      if (!refreshResult.success) {
        // If refresh failed, mark OAuth as disconnected
        if (refreshResult.error === 'invalid_grant') {
          await this.markDisconnected(tenantId);
        }
        return { 
          success: false, 
          error: refreshResult.error,
          message: refreshResult.message 
        };
      }

      // Save new tokens
      const expiresAt = new Date(Date.now() + refreshResult.expiresIn * 1000);
      
      await db.query(`
        UPDATE oauth_tokens 
        SET access_token = $1, 
            refresh_token = $2, 
            expires_at = $3,
            updated_at = NOW()
        WHERE tenant_id = $4
      `, [
        refreshResult.accessToken,
        refreshResult.refreshToken,
        expiresAt,
        tenantId
      ]);

      // Log successful refresh
      await this.logRefreshEvent(tenantId, 'success');

      return {
        success: true,
        refreshed: true,
        expiresAt: expiresAt
      };

    } catch (error) {
      console.error(`Token refresh error for tenant ${tenantId}:`, error);
      await this.logRefreshEvent(tenantId, 'error', error.message);
      return { 
        success: false, 
        error: 'refresh_exception',
        message: error.message 
      };
    }
  }

  /**
   * Refresh all tokens nearing expiry
   * @returns {Promise<Object>} Batch refresh results
   */
  async refreshAllExpiring() {
    const threshold = new Date(Date.now() + this.refreshBufferMs);
    
    try {
      const result = await db.query(`
        SELECT tenant_id, expires_at 
        FROM oauth_tokens 
        WHERE expires_at <= $1
        ORDER BY expires_at ASC
      `, [threshold]);

      const results = {
        total: result.rows.length,
        successful: 0,
        failed: 0,
        skipped: 0,
        details: []
      };

      for (const row of result.rows) {
        const refreshResult = await this.refreshForTenant(row.tenant_id);
        
        results.details.push({
          tenantId: row.tenant_id,
          ...refreshResult
        });

        if (refreshResult.success && refreshResult.refreshed) {
          results.successful++;
        } else if (refreshResult.success && !refreshResult.refreshed) {
          results.skipped++;
        } else {
          results.failed++;
        }

        // Small delay to avoid rate limiting
        await new Promise(resolve => setTimeout(resolve, 100));
      }

      return results;

    } catch (error) {
      console.error('Batch token refresh error:', error);
      return {
        total: 0,
        successful: 0,
        failed: 0,
        error: error.message
      };
    }
  }

  /**
   * Get valid access token for tenant (auto-refresh if needed)
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<string|null>} Valid access token or null
   */
  async getValidAccessToken(tenantId) {
    try {
      // Check current token
      const result = await db.query(
        'SELECT access_token, expires_at FROM oauth_tokens WHERE tenant_id = $1',
        [tenantId]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const token = result.rows[0];

      // Refresh if needed
      if (this.needsRefresh(token.expires_at)) {
        const refreshResult = await this.refreshForTenant(tenantId);
        if (!refreshResult.success) {
          return null;
        }
        
        // Get updated token
        const updated = await db.query(
          'SELECT access_token FROM oauth_tokens WHERE tenant_id = $1',
          [tenantId]
        );
        return updated.rows[0]?.access_token || null;
      }

      return token.access_token;

    } catch (error) {
      console.error(`Get valid token error for tenant ${tenantId}:`, error);
      return null;
    }
  }

  /**
   * Mark tenant as disconnected
   * @param {string} tenantId - Tenant ID
   */
  async markDisconnected(tenantId) {
    await db.query(`
      UPDATE tenants 
      SET oauth_connected = false, 
          oauth_disconnected_at = NOW(),
          updated_at = NOW()
      WHERE id = $1
    `, [tenantId]);

    await db.query('DELETE FROM oauth_tokens WHERE tenant_id = $1', [tenantId]);
  }

  /**
   * Log refresh event
   * @param {string} tenantId - Tenant ID
   * @param {string} status - Event status
   * @param {string} message - Optional message
   */
  async logRefreshEvent(tenantId, status, message = null) {
    try {
      await db.query(`
        INSERT INTO token_refresh_logs (tenant_id, status, message, created_at)
        VALUES ($1, $2, $3, NOW())
      `, [tenantId, status, message]);
    } catch (error) {
      console.error('Failed to log refresh event:', error);
    }
  }
}

module.exports = new TokenRefreshManager();
