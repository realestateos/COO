/**
 * Storage Utilities
 * Handles data persistence (SQLite wrapper)
 */

const fs = require('fs');
const path = require('path');

class Storage {
  constructor(dbPath = './data/coo.db') {
    this.dbPath = dbPath;
    this.ensureDirectory();
  }

  ensureDirectory() {
    const dir = path.dirname(this.dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  /**
   * Save KPI snapshot
   */
  saveSnapshot(category, data) {
    const snapshot = {
      timestamp: new Date().toISOString(),
      category,
      data
    };

    const filePath = `${this.dbPath}.${category}.json`;
    let snapshots = [];

    if (fs.existsSync(filePath)) {
      try {
        snapshots = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch (e) {
        snapshots = [];
      }
    }

    snapshots.push(snapshot);

    // Keep only last 365 days
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 365);
    snapshots = snapshots.filter(s => new Date(s.timestamp) > cutoff);

    fs.writeFileSync(filePath, JSON.stringify(snapshots, null, 2));
    return snapshot;
  }

  /**
   * Get snapshots for category
   */
  getSnapshots(category, days = 30) {
    const filePath = `${this.dbPath}.${category}.json`;

    if (!fs.existsSync(filePath)) {
      return [];
    }

    try {
      const snapshots = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);
      return snapshots.filter(s => new Date(s.timestamp) > cutoff);
    } catch (e) {
      return [];
    }
  }

  /**
   * Get latest snapshot
   */
  getLatestSnapshot(category) {
    const snapshots = this.getSnapshots(category, 1);
    return snapshots.length > 0 ? snapshots[snapshots.length - 1] : null;
  }

  /**
   * Save alert history
   */
  saveAlert(alert) {
    const filePath = `${this.dbPath}.alerts.json`;
    let alerts = [];

    if (fs.existsSync(filePath)) {
      try {
        alerts = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch (e) {
        alerts = [];
      }
    }

    alerts.push({
      ...alert,
      savedAt: new Date().toISOString()
    });

    // Keep only last 90 days
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - 90);
    alerts = alerts.filter(a => new Date(a.timestamp) > cutoff);

    fs.writeFileSync(filePath, JSON.stringify(alerts, null, 2));
  }

  /**
   * Get alert history
   */
  getAlerts(days = 7, severity = null) {
    const filePath = `${this.dbPath}.alerts.json`;

    if (!fs.existsSync(filePath)) {
      return [];
    }

    try {
      const alerts = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - days);

      return alerts.filter(a => {
        const dateMatch = new Date(a.timestamp) > cutoff;
        const severityMatch = severity ? a.severity === severity : true;
        return dateMatch && severityMatch;
      });
    } catch (e) {
      return [];
    }
  }
}

module.exports = Storage;
