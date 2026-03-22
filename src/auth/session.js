/**
 * Session Management
 * Handle user sessions, activity tracking, and session cleanup
 */

const db = require('../database/connection');

class SessionManager {
  constructor() {
    this.sessionTimeout = 30 * 24 * 60 * 60 * 1000; // 30 days
    this.inactivityTimeout = 24 * 60 * 60 * 1000; // 24 hours
  }

  /**
   * Create new session
   * @param {Object} data - Session data
   * @returns {Promise<Object>} Session info
   */
  async createSession(data) {
    const { userId, tenantId, ipAddress, userAgent } = data;
    
    try {
      const result = await db.query(`
        INSERT INTO user_sessions (
          user_id, tenant_id, ip_address, user_agent, 
          started_at, last_activity_at, expires_at
        ) VALUES ($1, $2, $3, $4, NOW(), NOW(), NOW() + INTERVAL '30 days')
        RETURNING id
      `, [userId, tenantId, ipAddress, userAgent]);

      return {
        success: true,
        sessionId: result.rows[0].id
      };
    } catch (error) {
      console.error('Session creation error:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Update session activity
   * @param {string} sessionId - Session ID
   */
  async updateActivity(sessionId) {
    try {
      await db.query(`
        UPDATE user_sessions 
        SET last_activity_at = NOW()
        WHERE id = $1 AND expires_at > NOW()
      `, [sessionId]);
    } catch (error) {
      console.error('Session update error:', error);
    }
  }

  /**
   * Get active sessions for user
   * @param {string} userId - User ID
   * @returns {Promise<Array>} Active sessions
   */
  async getUserSessions(userId) {
    try {
      const result = await db.query(`
        SELECT 
          id, ip_address, user_agent, 
          started_at, last_activity_at
        FROM user_sessions
        WHERE user_id = $1 
        AND expires_at > NOW()
        AND ended_at IS NULL
        ORDER BY last_activity_at DESC
      `, [userId]);

      return result.rows.map(session => ({
        id: session.id,
        ipAddress: this.maskIp(session.ip_address),
        device: this.parseUserAgent(session.user_agent),
        startedAt: session.started_at,
        lastActivityAt: session.last_activity_at,
        isCurrent: false // Will be set by caller
      }));
    } catch (error) {
      console.error('Get sessions error:', error);
      return [];
    }
  }

  /**
   * End specific session
   * @param {string} sessionId - Session ID
   * @param {string} userId - User ID (for verification)
   * @returns {Promise<boolean>} Success status
   */
  async endSession(sessionId, userId) {
    try {
      const result = await db.query(`
        UPDATE user_sessions 
        SET ended_at = NOW(), ended_reason = 'user_logout'
        WHERE id = $1 AND user_id = $2
      `, [sessionId, userId]);

      return result.rowCount > 0;
    } catch (error) {
      console.error('End session error:', error);
      return false;
    }
  }

  /**
   * End all sessions for user except current
   * @param {string} userId - User ID
   * @param {string} currentSessionId - Current session to keep
   * @returns {Promise<number>} Number of sessions ended
   */
  async endOtherSessions(userId, currentSessionId) {
    try {
      const result = await db.query(`
        UPDATE user_sessions 
        SET ended_at = NOW(), ended_reason = 'security_logout_all'
        WHERE user_id = $1 
        AND id != $2
        AND ended_at IS NULL
      `, [userId, currentSessionId]);

      return result.rowCount;
    } catch (error) {
      console.error('End other sessions error:', error);
      return 0;
    }
  }

  /**
   * Cleanup expired sessions
   * @returns {Promise<number>} Number of sessions cleaned
   */
  async cleanupExpiredSessions() {
    try {
      const result = await db.query(`
        UPDATE user_sessions 
        SET ended_at = NOW(), ended_reason = 'expired'
        WHERE expires_at < NOW() 
        AND ended_at IS NULL
      `);

      return result.rowCount;
    } catch (error) {
      console.error('Session cleanup error:', error);
      return 0;
    }
  }

  /**
   * Get session statistics for tenant
   * @param {string} tenantId - Tenant ID
   * @returns {Promise<Object>} Session stats
   */
  async getTenantSessionStats(tenantId) {
    try {
      const result = await db.query(`
        SELECT 
          COUNT(*) FILTER (WHERE ended_at IS NULL AND expires_at > NOW()) as active_sessions,
          COUNT(*) FILTER (WHERE DATE(started_at) = CURRENT_DATE) as sessions_today,
          COUNT(DISTINCT user_id) FILTER (WHERE ended_at IS NULL AND expires_at > NOW()) as active_users
        FROM user_sessions
        WHERE tenant_id = $1
      `, [tenantId]);

      return result.rows[0];
    } catch (error) {
      console.error('Session stats error:', error);
      return { active_sessions: 0, sessions_today: 0, active_users: 0 };
    }
  }

  /**
   * Mask IP address for privacy
   * @param {string} ip - IP address
   * @returns {string} Masked IP
   */
  maskIp(ip) {
    if (!ip) return 'Unknown';
    const parts = ip.split('.');
    if (parts.length === 4) {
      return `${parts[0]}.${parts[1]}.*.*`;
    }
    return ip.substring(0, ip.lastIndexOf(':')) + ':*';
  }

  /**
   * Parse user agent string
   * @param {string} userAgent - User agent
   * @returns {string} Device description
   */
  parseUserAgent(userAgent) {
    if (!userAgent) return 'Unknown Device';
    
    if (userAgent.includes('Mobile')) {
      if (userAgent.includes('iPhone')) return 'iPhone';
      if (userAgent.includes('Android')) return 'Android Phone';
      return 'Mobile Device';
    }
    
    if (userAgent.includes('iPad')) return 'iPad';
    if (userAgent.includes('Tablet')) return 'Tablet';
    if (userAgent.includes('Macintosh') || userAgent.includes('Mac OS X')) return 'Mac';
    if (userAgent.includes('Windows')) return 'Windows PC';
    if (userAgent.includes('Linux')) return 'Linux PC';
    
    return 'Web Browser';
  }
}

module.exports = new SessionManager();
