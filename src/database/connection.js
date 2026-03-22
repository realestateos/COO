/**
 * Database Connection Manager
 * PostgreSQL connection pool with tenant isolation support
 */

const { Pool } = require('pg');

class DatabaseConnection {
  constructor() {
    this.pool = null;
    this.isConnected = false;
  }

  /**
   * Initialize connection pool
   */
  connect() {
    if (this.pool) return;

    const config = {
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
      max: 20, // Maximum pool size
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 5000,
    };

    this.pool = new Pool(config);

    this.pool.on('error', (err) => {
      console.error('Unexpected database error:', err);
    });

    this.isConnected = true;
    console.log('Database connection pool initialized');
  }

  /**
   * Execute query with automatic client release
   * @param {string} text - SQL query
   * @param {Array} params - Query parameters
   * @returns {Promise<Object>} Query result
   */
  async query(text, params) {
    if (!this.pool) this.connect();

    const start = Date.now();
    try {
      const result = await this.pool.query(text, params);
      const duration = Date.now() - start;
      
      if (process.env.NODE_ENV === 'development') {
        console.log('Query executed:', { text: text.substring(0, 100), duration, rows: result.rowCount });
      }

      return result;
    } catch (error) {
      console.error('Database query error:', error);
      throw error;
    }
  }

  /**
   * Get client for transactions
   * @returns {Promise<Object>} Database client
   */
  async getClient() {
    if (!this.pool) this.connect();
    return await this.pool.connect();
  }

  /**
   * Execute transaction with automatic rollback on error
   * @param {Function} callback - Transaction callback
   * @returns {Promise<any>} Transaction result
   */
  async transaction(callback) {
    const client = await this.getClient();
    
    try {
      await client.query('BEGIN');
      const result = await callback(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Execute query with tenant context (RLS)
   * @param {string} tenantId - Tenant ID for RLS
   * @param {string} text - SQL query
   * @param {Array} params - Query parameters
   * @returns {Promise<Object>} Query result
   */
  async queryWithTenant(tenantId, text, params) {
    const client = await this.getClient();
    
    try {
      // Set tenant context for Row Level Security
      await client.query('SET app.current_tenant = $1', [tenantId]);
      
      const result = await client.query(text, params);
      return result;
    } finally {
      // Reset tenant context
      await client.query('RESET app.current_tenant');
      client.release();
    }
  }

  /**
   * Check database health
   * @returns {Promise<Object>} Health status
   */
  async healthCheck() {
    try {
      const start = Date.now();
      await this.query('SELECT 1');
      return {
        healthy: true,
        responseTime: Date.now() - start,
        timestamp: new Date().toISOString()
      };
    } catch (error) {
      return {
        healthy: false,
        error: error.message,
        timestamp: new Date().toISOString()
      };
    }
  }

  /**
   * Close all connections
   */
  async close() {
    if (this.pool) {
      await this.pool.end();
      this.pool = null;
      this.isConnected = false;
      console.log('Database connection pool closed');
    }
  }

  /**
   * Get connection pool stats
   * @returns {Object} Pool statistics
   */
  getStats() {
    if (!this.pool) return { total: 0, idle: 0, waiting: 0 };
    
    return {
      total: this.pool.totalCount,
      idle: this.pool.idleCount,
      waiting: this.pool.waitingCount
    };
  }
}

// Singleton instance
module.exports = new DatabaseConnection();
