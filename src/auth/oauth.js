/**
 * Lofty OAuth 2.0 Integration
 * Handles authorization code flow for connecting Lofty CRM
 */

const axios = require('axios');
const { v4: uuidv4 } = require('uuid');

class LoftyOAuth {
  constructor() {
    this.clientId = process.env.LOFTY_CLIENT_ID;
    this.clientSecret = process.env.LOFTY_CLIENT_SECRET;
    this.redirectUri = process.env.LOFTY_REDIRECT_URI;
    this.baseUrl = 'https://api.lofty.com/oauth';
    
    if (!this.clientId || !this.clientSecret) {
      throw new Error('Lofty OAuth credentials not configured');
    }
  }

  /**
   * Generate OAuth authorization URL
   * @param {string} tenantId - Tenant identifier for state parameter
   * @param {string} userId - User identifier
   * @returns {Object} Authorization URL and state
   */
  getAuthorizationUrl(tenantId, userId) {
    const state = Buffer.from(JSON.stringify({
      tenantId,
      userId,
      nonce: uuidv4(),
      timestamp: Date.now()
    })).toString('base64url');

    const params = new URLSearchParams({
      client_id: this.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      state: state,
      scope: 'read write'
    });

    return {
      url: `${this.baseUrl}/authorize?${params.toString()}`,
      state: state
    };
  }

  /**
   * Exchange authorization code for access token
   * @param {string} code - Authorization code from callback
   * @returns {Promise<Object>} Token response
   */
  async exchangeCodeForToken(code) {
    try {
      const response = await axios.post(`${this.baseUrl}/token`, {
        grant_type: 'authorization_code',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        code: code,
        redirect_uri: this.redirectUri
      }, {
        headers: {
          'Content-Type': 'application/json'
        }
      });

      return {
        success: true,
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token,
        expiresIn: response.data.expires_in,
        tokenType: response.data.token_type,
        scope: response.data.scope
      };
    } catch (error) {
      console.error('OAuth token exchange failed:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.error || 'token_exchange_failed',
        message: error.response?.data?.error_description || 'Failed to exchange authorization code'
      };
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Valid refresh token
   * @returns {Promise<Object>} New token response
   */
  async refreshAccessToken(refreshToken) {
    try {
      const response = await axios.post(`${this.baseUrl}/token`, {
        grant_type: 'refresh_token',
        client_id: this.clientId,
        client_secret: this.clientSecret,
        refresh_token: refreshToken
      }, {
        headers: {
          'Content-Type': 'application/json'
        }
      });

      return {
        success: true,
        accessToken: response.data.access_token,
        refreshToken: response.data.refresh_token || refreshToken,
        expiresIn: response.data.expires_in,
        tokenType: response.data.token_type
      };
    } catch (error) {
      console.error('Token refresh failed:', error.response?.data || error.message);
      return {
        success: false,
        error: error.response?.data?.error || 'refresh_failed',
        message: error.response?.data?.error_description || 'Failed to refresh token'
      };
    }
  }

  /**
   * Revoke OAuth tokens
   * @param {string} token - Token to revoke
   * @returns {Promise<boolean>} Success status
   */
  async revokeToken(token) {
    try {
      await axios.post(`${this.baseUrl}/revoke`, {
        token: token,
        client_id: this.clientId,
        client_secret: this.clientSecret
      });
      return true;
    } catch (error) {
      console.error('Token revocation failed:', error.message);
      return false;
    }
  }

  /**
   * Validate state parameter to prevent CSRF
   * @param {string} state - State from callback
   * @param {string} expectedTenantId - Expected tenant ID
   * @returns {Object|null} Parsed state or null if invalid
   */
  validateState(state, expectedTenantId) {
    try {
      const decoded = JSON.parse(Buffer.from(state, 'base64url').toString());
      
      // Check timestamp (valid for 10 minutes)
      const maxAge = 10 * 60 * 1000;
      if (Date.now() - decoded.timestamp > maxAge) {
        return null;
      }

      // Verify tenant match
      if (decoded.tenantId !== expectedTenantId) {
        return null;
      }

      return decoded;
    } catch (error) {
      return null;
    }
  }

  /**
   * Make authenticated API request to Lofty
   * @param {string} endpoint - API endpoint
   * @param {string} accessToken - Valid access token
   * @param {Object} options - Request options
   * @returns {Promise<Object>} API response
   */
  async apiRequest(endpoint, accessToken, options = {}) {
    const url = `${process.env.LOFTY_BASE_URL || 'https://api.lofty.com/v1.0'}${endpoint}`;
    
    try {
      const response = await axios({
        url,
        method: options.method || 'GET',
        headers: {
          'Authorization': `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
          'Accept': 'application/json'
        },
        data: options.body,
        params: options.params,
        timeout: 30000
      });

      return {
        success: true,
        data: response.data,
        status: response.status
      };
    } catch (error) {
      if (error.response?.status === 401) {
        return {
          success: false,
          error: 'unauthorized',
          needsRefresh: true
        };
      }

      return {
        success: false,
        error: error.response?.data?.error || 'request_failed',
        message: error.response?.data?.message || error.message,
        status: error.response?.status
      };
    }
  }
}

module.exports = new LoftyOAuth();
