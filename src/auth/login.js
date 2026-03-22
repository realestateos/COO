/**
 * User Login Handler
 * Authenticate users with email/password
 */

const bcrypt = require('bcrypt');
const db = require('../database/connection');
const authMiddleware = require('./middleware');

class LoginHandler {
  /**
   * Authenticate user
   * @param {Object} credentials - Login credentials
   * @returns {Promise<Object>} Login result
   */
  async login(credentials) {
    const { email, password, rememberMe } = credentials;

    try {
      // Validate input
      if (!email || !password) {
        return {
          success: false,
          error: 'missing_credentials',
          message: 'Email and password are required'
        };
      }

      // Find user with tenant info
      const result = await db.query(`
        SELECT 
          u.*,
          t.name as tenant_name,
          t.plan as tenant_plan,
          t.status as tenant_status,
          t.oauth_connected,
          o.step as onboarding_step,
          o.completed_steps
        FROM users u
        JOIN tenants t ON u.tenant_id = t.id
        LEFT JOIN onboarding o ON t.id = o.tenant_id
        WHERE u.email = $1
      `, [email.toLowerCase()]);

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'invalid_credentials',
          message: 'Invalid email or password'
        };
      }

      const user = result.rows[0];

      // Check if user is active
      if (!user.active) {
        return {
          success: false,
          error: 'account_inactive',
          message: 'This account has been deactivated'
        };
      }

      // Check tenant status
      if (user.tenant_status !== 'active') {
        return {
          success: false,
          error: 'tenant_inactive',
          message: 'Your organization account is not active'
        };
      }

      // Verify password
      const passwordValid = await bcrypt.compare(password, user.password_hash);
      if (!passwordValid) {
        // Log failed attempt
        await this.logLoginAttempt(user.id, false, 'invalid_password');
        
        return {
          success: false,
          error: 'invalid_credentials',
          message: 'Invalid email or password'
        };
      }

      // Log successful login
      await this.logLoginAttempt(user.id, true);

      // Update last login
      await db.query(
        'UPDATE users SET last_login_at = NOW(), updated_at = NOW() WHERE id = $1',
        [user.id]
      );

      // Generate tokens
      const token = authMiddleware.generateToken(user);
      const refreshToken = authMiddleware.generateRefreshToken(user);

      // Save refresh token
      const expiresIn = rememberMe ? '30 days' : '7 days';
      await db.query(`
        INSERT INTO refresh_tokens (token, user_id, expires_at, created_at)
        VALUES ($1, $2, NOW() + INTERVAL '${expiresIn}', NOW())
      `, [refreshToken, user.id]);

      // Determine onboarding status
      const onboardingStatus = this.getOnboardingStatus(user);

      return {
        success: true,
        user: {
          id: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          role: user.role,
          emailVerified: user.email_verified
        },
        tenant: {
          id: user.tenant_id,
          name: user.tenant_name,
          plan: user.tenant_plan,
          oauthConnected: user.oauth_connected
        },
        token,
        refreshToken,
        onboarding: onboardingStatus
      };

    } catch (error) {
      console.error('Login error:', error);
      return {
        success: false,
        error: 'login_failed',
        message: 'An error occurred during login. Please try again.'
      };
    }
  }

  /**
   * Refresh access token using refresh token
   * @param {string} refreshToken - Refresh token
   * @returns {Promise<Object>} New tokens
   */
  async refreshToken(refreshToken) {
    try {
      // Verify refresh token in database
      const result = await db.query(`
        SELECT rt.*, u.*, t.plan as tenant_plan, t.status as tenant_status
        FROM refresh_tokens rt
        JOIN users u ON rt.user_id = u.id
        JOIN tenants t ON u.tenant_id = t.id
        WHERE rt.token = $1 
        AND rt.expires_at > NOW()
        AND rt.revoked_at IS NULL
        AND u.active = true
        AND t.status = 'active'
      `, [refreshToken]);

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'invalid_refresh_token',
          message: 'Invalid or expired refresh token'
        };
      }

      const user = result.rows[0];

      // Generate new tokens
      const newToken = authMiddleware.generateToken(user);
      const newRefreshToken = authMiddleware.generateRefreshToken(user);

      // Revoke old refresh token
      await db.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE token = $1',
        [refreshToken]
      );

      // Save new refresh token
      await db.query(`
        INSERT INTO refresh_tokens (token, user_id, expires_at, created_at)
        VALUES ($1, $2, NOW() + INTERVAL '30 days', NOW())
      `, [newRefreshToken, user.id]);

      return {
        success: true,
        token: newToken,
        refreshToken: newRefreshToken
      };

    } catch (error) {
      console.error('Token refresh error:', error);
      return {
        success: false,
        error: 'refresh_failed',
        message: 'Failed to refresh token'
      };
    }
  }

  /**
   * Logout user
   * @param {string} userId - User ID
   * @param {string} token - Current token to revoke
   * @returns {Promise<boolean>} Success status
   */
  async logout(userId, token) {
    try {
      // Revoke refresh tokens for user
      await db.query(
        'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1',
        [userId]
      );

      // Add token to blacklist (optional, for immediate invalidation)
      await db.query(`
        INSERT INTO token_blacklist (token, expires_at, created_at)
        VALUES ($1, NOW() + INTERVAL '7 days', NOW())
      `, [token]);

      return true;
    } catch (error) {
      console.error('Logout error:', error);
      return false;
    }
  }

  /**
   * Log login attempt
   * @param {string} userId - User ID
   * @param {boolean} success - Success status
   * @param {string} reason - Failure reason (if any)
   */
  async logLoginAttempt(userId, success, reason = null) {
    try {
      await db.query(`
        INSERT INTO login_logs (user_id, success, reason, created_at)
        VALUES ($1, $2, $3, NOW())
      `, [userId, success, reason]);
    } catch (error) {
      console.error('Login log error:', error);
    }
  }

  /**
   * Get onboarding status
   * @param {Object} user - User with onboarding data
   * @returns {Object} Onboarding status
   */
  getOnboardingStatus(user) {
    const completedSteps = user.completed_steps || [];
    
    if (!user.oauth_connected) {
      return {
        complete: false,
        currentStep: 'connect_crm',
        completedSteps,
        nextUrl: '/onboarding/connect.html'
      };
    }

    if (!completedSteps.includes('team_setup')) {
      return {
        complete: false,
        currentStep: 'team_setup',
        completedSteps,
        nextUrl: '/onboarding/team-setup.html'
      };
    }

    return {
      complete: true,
      currentStep: 'complete',
      completedSteps,
      nextUrl: '/dashboard'
    };
  }
}

module.exports = new LoginHandler();
