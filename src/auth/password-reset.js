/**
 * Password Reset Handler
 * Forgot password and reset functionality
 */

const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/connection');
const emailService = require('../notifications/email');

class PasswordResetHandler {
  constructor() {
    this.bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
    this.tokenExpiryHours = 1;
  }

  /**
   * Request password reset
   * @param {string} email - User email
   * @returns {Promise<Object>} Result (always success to prevent email enumeration)
   */
  async requestReset(email) {
    try {
      if (!email || !this.isValidEmail(email)) {
        return {
          success: false,
          error: 'invalid_email',
          message: 'Please enter a valid email address'
        };
      }

      // Find user
      const result = await db.query(
        'SELECT id, email, first_name FROM users WHERE email = $1 AND active = true',
        [email.toLowerCase()]
      );

      if (result.rows.length === 0) {
        // Return success even if email not found (security)
        return {
          success: true,
          message: 'If an account exists with this email, you will receive reset instructions'
        };
      }

      const user = result.rows[0];

      // Generate reset token
      const token = uuidv4();
      
      // Invalidate any existing reset tokens for this user
      await db.query(`
        UPDATE verification_tokens 
        SET used_at = NOW() 
        WHERE user_id = $1 
        AND type = 'password_reset'
        AND used_at IS NULL
      `, [user.id]);

      // Save new token
      await db.query(`
        INSERT INTO verification_tokens (token, user_id, type, expires_at, created_at)
        VALUES ($1, $2, 'password_reset', NOW() + INTERVAL '1 hour', NOW())
      `, [token, user.id]);

      // Send reset email
      await this.sendResetEmail(user, token);

      return {
        success: true,
        message: 'If an account exists with this email, you will receive reset instructions'
      };

    } catch (error) {
      console.error('Password reset request error:', error);
      return {
        success: true, // Still return success for security
        message: 'If an account exists with this email, you will receive reset instructions'
      };
    }
  }

  /**
   * Validate reset token
   * @param {string} token - Reset token
   * @returns {Promise<Object>} Validation result
   */
  async validateToken(token) {
    try {
      if (!token) {
        return { valid: false, error: 'missing_token' };
      }

      const result = await db.query(`
        SELECT vt.*, u.email, u.first_name
        FROM verification_tokens vt
        JOIN users u ON vt.user_id = u.id
        WHERE vt.token = $1
        AND vt.type = 'password_reset'
        AND vt.expires_at > NOW()
        AND vt.used_at IS NULL
        AND u.active = true
      `, [token]);

      if (result.rows.length === 0) {
        return { valid: false, error: 'invalid_token', message: 'Invalid or expired reset link' };
      }

      return {
        valid: true,
        userId: result.rows[0].user_id,
        email: result.rows[0].email
      };

    } catch (error) {
      console.error('Token validation error:', error);
      return { valid: false, error: 'validation_error' };
    }
  }

  /**
   * Reset password with token
   * @param {string} token - Reset token
   * @param {string} newPassword - New password
   * @returns {Promise<Object>} Result
   */
  async resetPassword(token, newPassword) {
    try {
      // Validate password
      if (!newPassword || newPassword.length < 8) {
        return {
          success: false,
          error: 'weak_password',
          message: 'Password must be at least 8 characters long'
        };
      }

      // Validate token
      const validation = await this.validateToken(token);
      if (!validation.valid) {
        return {
          success: false,
          error: validation.error,
          message: validation.message || 'Invalid or expired reset link'
        };
      }

      // Hash new password
      const passwordHash = await bcrypt.hash(newPassword, this.bcryptRounds);

      // Update password and mark token used
      await db.transaction(async (client) => {
        await client.query(`
          UPDATE users 
          SET password_hash = $1, updated_at = NOW(), password_changed_at = NOW()
          WHERE id = $2
        `, [passwordHash, validation.userId]);

        await client.query(`
          UPDATE verification_tokens 
          SET used_at = NOW() 
          WHERE token = $1
        `, [token]);

        // Revoke all refresh tokens for security
        await client.query(`
          UPDATE refresh_tokens 
          SET revoked_at = NOW() 
          WHERE user_id = $1 AND revoked_at IS NULL
        `, [validation.userId]);
      });

      // Send confirmation email
      await this.sendConfirmationEmail(validation.email);

      return {
        success: true,
        message: 'Password reset successfully. Please log in with your new password.'
      };

    } catch (error) {
      console.error('Password reset error:', error);
      return {
        success: false,
        error: 'reset_failed',
        message: 'Failed to reset password. Please try again.'
      };
    }
  }

  /**
   * Change password (authenticated user)
   * @param {string} userId - User ID
   * @param {string} currentPassword - Current password
   * @param {string} newPassword - New password
   * @returns {Promise<Object>} Result
   */
  async changePassword(userId, currentPassword, newPassword) {
    try {
      // Validate new password
      if (!newPassword || newPassword.length < 8) {
        return {
          success: false,
          error: 'weak_password',
          message: 'New password must be at least 8 characters long'
        };
      }

      // Get current password hash
      const result = await db.query(
        'SELECT password_hash FROM users WHERE id = $1 AND active = true',
        [userId]
      );

      if (result.rows.length === 0) {
        return {
          success: false,
          error: 'user_not_found',
          message: 'User not found'
        };
      }

      // Verify current password
      const valid = await bcrypt.compare(currentPassword, result.rows[0].password_hash);
      if (!valid) {
        return {
          success: false,
          error: 'invalid_password',
          message: 'Current password is incorrect'
        };
      }

      // Hash and update new password
      const passwordHash = await bcrypt.hash(newPassword, this.bcryptRounds);
      
      await db.query(`
        UPDATE users 
        SET password_hash = $1, updated_at = NOW(), password_changed_at = NOW()
        WHERE id = $2
      `, [passwordHash, userId]);

      // Revoke all refresh tokens
      await db.query(`
        UPDATE refresh_tokens 
        SET revoked_at = NOW() 
        WHERE user_id = $1 AND revoked_at IS NULL
      `, [userId]);

      return {
        success: true,
        message: 'Password changed successfully'
      };

    } catch (error) {
      console.error('Change password error:', error);
      return {
        success: false,
        error: 'change_failed',
        message: 'Failed to change password'
      };
    }
  }

  /**
   * Send password reset email
   * @param {Object} user - User object
   * @param {string} token - Reset token
   */
  async sendResetEmail(user, token) {
    try {
      await emailService.send({
        to: user.email,
        subject: 'Reset your COO Command Center password',
        template: 'password-reset',
        data: {
          firstName: user.first_name,
          resetUrl: `${process.env.APP_URL}/reset-password?token=${token}`,
          expiresIn: '1 hour'
        }
      });
    } catch (error) {
      console.error('Reset email failed:', error);
    }
  }

  /**
   * Send password changed confirmation
   * @param {string} email - User email
   */
  async sendConfirmationEmail(email) {
    try {
      await emailService.send({
        to: email,
        subject: 'Your password has been changed',
        template: 'password-changed',
        data: {
          loginUrl: `${process.env.APP_URL}/login`,
          timestamp: new Date().toLocaleString()
        }
      });
    } catch (error) {
      console.error('Confirmation email failed:', error);
    }
  }

  /**
   * Validate email format
   * @param {string} email - Email to validate
   * @returns {boolean} Is valid
   */
  isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }
}

module.exports = new PasswordResetHandler();
