/**
 * Database Migration Runner
 * Execute SQL migrations in order
 */

const fs = require('fs');
const path = require('path');
const db = require('../src/database/connection');

class MigrationRunner {
  constructor() {
    this.migrationsDir = path.join(__dirname);
  }

  async run() {
    console.log('Starting database migrations...');
    
    try {
      // Ensure migrations table exists
      await this.ensureMigrationsTable();

      // Get list of migration files
      const files = this.getMigrationFiles();
      
      // Get applied migrations
      const applied = await this.getAppliedMigrations();
      const appliedNames = new Set(applied.map(m => m.name));

      // Run pending migrations
      for (const file of files) {
        if (!appliedNames.has(file)) {
          await this.runMigration(file);
        } else {
          console.log(`  ✓ ${file} (already applied)`);
        }
      }

      console.log('Migrations complete!');
      return true;

    } catch (error) {
      console.error('Migration failed:', error);
      process.exit(1);
    } finally {
      await db.close();
    }
  }

  /**
   * Ensure migrations tracking table exists
   */
  async ensureMigrationsTable() {
    await db.query(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        id SERIAL PRIMARY KEY,
        name VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP DEFAULT NOW()
      )
    `);
  }

  /**
   * Get list of migration files
   * @returns {Array} Sorted migration files
   */
  getMigrationFiles() {
    const files = fs.readdirSync(this.migrationsDir)
      .filter(f => f.endsWith('.sql'))
      .sort();
    return files;
  }

  /**
   * Get already applied migrations
   * @returns {Promise<Array>} Applied migrations
   */
  async getAppliedMigrations() {
    const result = await db.query('SELECT name FROM schema_migrations ORDER BY id');
    return result.rows;
  }

  /**
   * Run a single migration
   * @param {string} filename - Migration filename
   */
  async runMigration(filename) {
    console.log(`  → Running ${filename}...`);
    
    const filepath = path.join(this.migrationsDir, filename);
    const sql = fs.readFileSync(filepath, 'utf8');

    await db.transaction(async (client) => {
      // Execute migration
      await client.query(sql);
      
      // Record migration
      await client.query(
        'INSERT INTO schema_migrations (name) VALUES ($1)',
        [filename]
      );
    });

    console.log(`  ✓ ${filename} applied`);
  }

  /**
   * Rollback last migration (for development)
   */
  async rollback() {
    const result = await db.query(
      'SELECT name FROM schema_migrations ORDER BY id DESC LIMIT 1'
    );

    if (result.rows.length === 0) {
      console.log('No migrations to rollback');
      return;
    }

    const lastMigration = result.rows[0].name;
    console.log(`Rolling back ${lastMigration}...`);
    
    // Note: Rollback would require down migrations
    // This is a simplified version
    await db.query('DELETE FROM schema_migrations WHERE name = $1', [lastMigration]);
    console.log('Rollback complete (manual schema cleanup required)');
  }
}

// Run if called directly
if (require.main === module) {
  require('dotenv').config();
  const runner = new MigrationRunner();
  runner.run();
}

module.exports = MigrationRunner;
