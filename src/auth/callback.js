/**
 * OAuth Callback Handler
 * Processes Lofty OAuth callback and saves tokens
 */

const loftyOAuth = require('./oauth');
const db = require('../database/connection');

class OAuthCallbackHandler {
  /**
   * Handle OAuth callback from Lofty
   * @param {Object} req - Express request
   * @param {Object} res - Express response
   */
  async handleCallback(req, res) {
    const { code, state, error, error_description } = req.query;

    try {
      // Handle OAuth errors
      if (error) {
        console.error('OAuth error:', error, error_description);
        return res.redirect(`${process.env.APP_URL}/onboarding/connect.html?error=${error}&message=${encodeURIComponent(error_description || 'Authorization failed')}`);
      }

      if (!code) {
        return res.redirect(`${process.env.APP_URL}/onboarding/connect.html?error=missing_code&message=No authorization code received`);
      }

      // Parse and validate state
      const stateData = this.parseState(state);
      if (!stateData) {
        return res.redirect(`${process.env.APP_URL}/onboarding/connect.html?error=invalid_state&message=Invalid or expired session`);
      }

      // Exchange code for tokens
      const tokenResult = await loftyOAuth.exchangeCodeForToken(code);
      if (!tokenResult.success) {
        return res.redirect(`${process.env.APP_URL}/onboarding/connect.html?error=${tokenResult.error}&message=${encodeURIComponent(tokenResult.message)}`);
      }

      // Save tokens to database
      await this.saveTokens(stateData.tenantId, tokenResult);

      // Update tenant OAuth status
      await this.updateTenantStatus(stateData.tenantId, {
        oauth_connected: true,
        oauth_connected_at: new Date().toISOString(),
        oauth_scope: tokenResult.scope
      });

      // Log successful connection
      await this.logOAuthEvent(stateData.tenantId, stateData.userId, 'connected');

      // Redirect to team setup or complete
      return res.redirect(`${process.env.APP_URL}/onboarding/team-setup.html?connected=true`);

    } catch (err) {
      console.error('OAuth callback error:', err);
      return res.redirect(`${process.env.APP_URL}/onboarding/connect.html?error=server_error&message=${encodeURIComponent(err.message)}`);
    }
  }

  /**
   * Parse and validate state parameter
   * @param {string} state - Base64 encoded state
   * @returns {Object|null} Parsed state data
   */
  parseState(state) {
    try {
      if (!state) return null;
      const decoded = JSON.parse(Buffer.from(state, 'base64url').toString());
      
      // Validate required fields
      if (!decoded.tenantId || !decoded.userId) {
        return null;
      }

      // Check timestamp (10 minute expiry)
      const maxAge = 10 * 60 * 1000;
      if (Date.now() - decoded.timestamp > maxAge) {
        return null;
      }

      return decoded;
    } catch (error) {
      console.error('State parsing error:', error);
      return null;
    }
  }

  /**
   * Save OAuth tokens to database
   * @param {string} tenantId - Tenant ID
   * @param {Object} tokens - Token data from OAuth exchange
   */
  async saveTokens(tenantId, tokens) {
    const expiresAt = new Date(Date.now() + tokens.expiresIn * 1000);

    await db.query(`
      INSERT INTO oauth_tokens (
        tenant_id, 
        access_token, 
        refresh_token, 
        expires_at, 
        scope, 
        token_type,
        created_at,
        updated_at
      ) 
      VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
      ON CONFLICT (tenant_id) 
      DO UPDATE SET
        access_token = EXCLUDED.access_token,
        refresh_token = EXCLUDED.refresh_token,
        expires_at = EXCLUDED.expires_at,
        scope = EXCLUDED.scope,
        updated_at = NOW()
    `, [
      tenantId,
      tokens.accessToken,
      tokens.refreshToken,
      expiresAt,
      tokens.scope,
      tokens.tokenType
    ]);
  }

  /**
   * Update tenant OAuth connection status
   * @param {string} tenantId - Tenant ID
   * @param {Object} updates - Status updates
   */
  async updateTenantStatus(tenantId, updates) {
    const fields = Object.keys(updates);
    const values = Object.values(updates);
    const setClause = fields.map((f, i) => `${f} = $${i + 2}`).join(', ');

    await db.query(`
      UPDATE tenants 
      SET ${setClause}, updated_at = NOW()
      WHERE id = $1
    `, [tenantId, ...values]);
  }

  /**
   * Log OAuth event for auditing
   * @param {string} tenantId - Tenant ID
   * @param {string} userId - User ID
   * @param {string} event - Event type
   */
  async logOAuthEvent(tenantId, userId, event) {
    await db.query(`
      INSERT INTO oauth_logs (tenant_id, user_id, event, created_at)
      VALUES ($1, $2, $3, NOW())
    `, [tenantId, userId, event]);
  }

  /**
   * Disconnect Lofty OAuth for a tenant
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<boolean>} Success status
   */
  async disconnect(tenantId) {
    try {
      // Get current tokens
      const result = await db.query(
        'SELECT access_token, refresh_token FROM oauth_tokens WHERE tenant_id = $1',
        [tenantId]
      );

      if (result.rows.length > 0) {
        const tokens = result.rows[0];
        
        // Revoke tokens with Lofty
        await loftyOAuth.revokeToken(tokens.access_token);
        if (tokens.refresh_token) {
          await loftyOAuth.revokeToken(tokens.refresh_token);
        }
      }

      // Delete tokens from database
      await db.query('DELETE FROM oauth_tokens WHERE tenant_id = $1', [tenantId]);

      // Update tenant status
      await this.updateTenantStatus(tenantId, {
        oauth_connected: false,
        oauth_connected_at: null,
        oauth_scope: null,
        oauth_disconnected_at: new Date().toISOString()
      });

      return true;
    } catch (error) {
      console.error('OAuth disconnect error:', error);
      return false;
    }
  }
}

module.exports = new OAuthCallbackHandler();
