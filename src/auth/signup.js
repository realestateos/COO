/**
 * User Signup Handler
 * Registration with email/password and tenant creation
 */

const bcrypt = require('bcrypt');
const { v4: uuidv4 } = require('uuid');
const db = require('../database/connection');
const authMiddleware = require('./middleware');
const emailService = require('../notifications/email');

class SignupHandler {
  constructor() {
    this.bcryptRounds = parseInt(process.env.BCRYPT_ROUNDS) || 12;
  }

  /**
   * Register new user and create tenant
   * @param {Object} data - Registration data
   * @returns {Promise<Object>} Registration result
   */
  async signup(data) {
    const { email, password, firstName, lastName, companyName } = data;

    try {
      // Validate input
      const validation = this.validateInput(data);
      if (!validation.valid) {
        return { success: false, error: validation.error };
      }

      // Check if email exists
      const existingUser = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [email.toLowerCase()]
      );

      if (existingUser.rows.length > 0) {
        return {
          success: false,
          error: 'email_exists',
          message: 'An account with this email already exists'
        };
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, this.bcryptRounds);

      // Create tenant and user in transaction
      const result = await db.transaction(async (client) => {
        // Create tenant
        const tenantId = uuidv4();
        const tenantResult = await client.query(`
          INSERT INTO tenants (id, name, plan, status, created_at, updated_at)
          VALUES ($1, $2, $3, $4, NOW(), NOW())
          RETURNING id
        `, [tenantId, companyName || email.split('@')[0], 'free', 'active']);

        // Create user as admin
        const userId = uuidv4();
        const userResult = await client.query(`
          INSERT INTO users (
            id, tenant_id, email, password_hash, 
            first_name, last_name, role, active, 
            email_verified, created_at, updated_at
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
          RETURNING id, email, first_name, last_name, role, tenant_id
        `, [
          userId,
          tenantId,
          email.toLowerCase(),
          passwordHash,
          firstName,
          lastName,
          'admin',
          true,
          false
        ]);

        // Create default KPI targets
        await client.query(`
          INSERT INTO kpi_targets (tenant_id, targets, created_at, updated_at)
          VALUES ($1, $2, NOW(), NOW())
        `, [tenantId, JSON.stringify(this.getDefaultTargets())]);

        // Create onboarding record
        await client.query(`
          INSERT INTO onboarding (tenant_id, step, completed_steps, created_at, updated_at)
          VALUES ($1, $2, $3, NOW(), NOW())
        `, [tenantId, 'account_created', ['account_created']]);

        return {
          user: userResult.rows[0],
          tenant: tenantResult.rows[0]
        };
      });

      // Generate tokens
      const token = authMiddleware.generateToken(result.user);
      const refreshToken = authMiddleware.generateRefreshToken(result.user);

      // Save refresh token
      await db.query(`
        INSERT INTO refresh_tokens (token, user_id, expires_at, created_at)
        VALUES ($1, $2, NOW() + INTERVAL '30 days', NOW())
      `, [refreshToken, result.user.id]);

      // Send welcome email
      await this.sendWelcomeEmail(result.user);

      // Send verification email
      await this.sendVerificationEmail(result.user);

      return {
        success: true,
        user: {
          id: result.user.id,
          email: result.user.email,
          firstName: result.user.first_name,
          lastName: result.user.last_name,
          role: result.user.role
        },
        tenant: {
          id: result.tenant.id,
          plan: 'free'
        },
        token,
        refreshToken,
        nextStep: 'connect_crm'
      };

    } catch (error) {
      console.error('Signup error:', error);
      return {
        success: false,
        error: 'registration_failed',
        message: 'Failed to create account. Please try again.'
      };
    }
  }

  /**
   * Validate registration input
   * @param {Object} data - Input data
   * @returns {Object} Validation result
   */
  validateInput(data) {
    const { email, password, firstName, lastName } = data;

    if (!email || !this.isValidEmail(email)) {
      return { valid: false, error: 'invalid_email', message: 'Please enter a valid email address' };
    }

    if (!password || password.length < 8) {
      return { valid: false, error: 'weak_password', message: 'Password must be at least 8 characters' };
    }

    if (!firstName || firstName.trim().length < 2) {
      return { valid: false, error: 'invalid_firstname', message: 'Please enter your first name' };
    }

    if (!lastName || lastName.trim().length < 2) {
      return { valid: false, error: 'invalid_lastname', message: 'Please enter your last name' };
    }

    return { valid: true };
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

  /**
   * Get default KPI targets
   * @returns {Object} Default targets
   */
  getDefaultTargets() {
    return {
      inside_sales: {
        dials_per_day: 100,
        contacts_per_day: 30,
        appointments_set_per_week: 5,
        lead_response_time_minutes: 5
      },
      conversion: {
        lead_to_appointment: 15,
        appointment_to_showing: 70,
        showing_to_contract: 30,
        contract_to_close: 85
      },
      marketing: {
        leads_per_month: 100,
        cost_per_lead: 50,
        website_conversion_rate: 2
      },
      finance: {
        monthly_revenue_target: 50000,
        average_commission: 10000,
        profit_margin: 30
      }
    };
  }

  /**
   * Send welcome email
   * @param {Object} user - User object
   */
  async sendWelcomeEmail(user) {
    try {
      await emailService.send({
        to: user.email,
        subject: 'Welcome to COO Command Center!',
        template: 'welcome',
        data: {
          firstName: user.first_name,
          loginUrl: `${process.env.APP_URL}/login`
        }
      });
    } catch (error) {
      console.error('Welcome email failed:', error);
    }
  }

  /**
   * Send email verification
   * @param {Object} user - User object
   */
  async sendVerificationEmail(user) {
    try {
      const token = uuidv4();
      
      await db.query(`
        INSERT INTO verification_tokens (token, user_id, type, expires_at, created_at)
        VALUES ($1, $2, 'email', NOW() + INTERVAL '24 hours', NOW())
      `, [token, user.id]);

      await emailService.send({
        to: user.email,
        subject: 'Verify your email address',
        template: 'verify-email',
        data: {
          firstName: user.first_name,
          verifyUrl: `${process.env.APP_URL}/verify-email?token=${token}`
        }
      });
    } catch (error) {
      console.error('Verification email failed:', error);
    }
  }

  /**
   * Verify email address
   * @param {string} token - Verification token
   * @returns {Promise<Object>} Result
   */
  async verifyEmail(token) {
    try {
      const result = await db.query(`
        SELECT vt.*, u.email 
        FROM verification_tokens vt
        JOIN users u ON vt.user_id = u.id
        WHERE vt.token = $1 
        AND vt.type = 'email'
        AND vt.expires_at > NOW()
        AND vt.used_at IS NULL
      `, [token]);

      if (result.rows.length === 0) {
        return { success: false, error: 'invalid_token', message: 'Invalid or expired verification link' };
      }

      const { user_id } = result.rows[0];

      await db.transaction(async (client) => {
        await client.query(
          'UPDATE users SET email_verified = true, updated_at = NOW() WHERE id = $1',
          [user_id]
        );
        await client.query(
          'UPDATE verification_tokens SET used_at = NOW() WHERE token = $1',
          [token]
        );
      });

      return { success: true, message: 'Email verified successfully' };

    } catch (error) {
      console.error('Email verification error:', error);
      return { success: false, error: 'verification_failed' };
    }
  }
}

module.exports = new SignupHandler();
