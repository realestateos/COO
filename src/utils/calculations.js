/**
 * Utility Functions
 * Helper functions for calculations and formatting
 */

/**
 * Format number as currency
 */
function formatCurrency(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(value);
}

/**
 * Format number with commas
 */
function formatNumber(value) {
  return new Intl.NumberFormat('en-US').format(value);
}

/**
 * Format percentage
 */
function formatPercent(value, decimals = 1) {
  return `${parseFloat(value).toFixed(decimals)}%`;
}

/**
 * Calculate percentage change
 */
function calculateChange(current, previous) {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous * 100).toFixed(1);
}

/**
 * Get date range for period
 */
function getDateRange(period, endDate = new Date()) {
  const end = new Date(endDate);
  const start = new Date(end);

  switch (period) {
    case 'day':
      start.setDate(start.getDate() - 1);
      break;
    case 'week':
      start.setDate(start.getDate() - 7);
      break;
    case 'month':
      start.setMonth(start.getMonth() - 1);
      break;
    case 'quarter':
      start.setMonth(start.getMonth() - 3);
      break;
    case 'year':
      start.setFullYear(start.getFullYear() - 1);
      break;
    default:
      start.setDate(start.getDate() - 7);
  }

  return {
    start: start.toISOString().split('T')[0],
    end: end.toISOString().split('T')[0]
  };
}

/**
 * Get previous period for comparison
 */
function getPreviousPeriod(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  const duration = end - start;

  const prevEnd = new Date(start.getTime() - 1);
  const prevStart = new Date(prevEnd.getTime() - duration);

  return {
    start: prevStart.toISOString().split('T')[0],
    end: prevEnd.toISOString().split('T')[0]
  };
}

/**
 * Calculate rolling average
 */
function rollingAverage(data, days) {
  if (data.length < days) return 0;
  const recent = data.slice(-days);
  return recent.reduce((sum, val) => sum + val, 0) / days;
}

/**
 * Detect anomalies using standard deviation
 */
function detectAnomalies(data, threshold = 2) {
  if (data.length < 7) return [];

  const mean = data.reduce((sum, val) => sum + val, 0) / data.length;
  const squaredDiffs = data.map(val => Math.pow(val - mean, 2));
  const variance = squaredDiffs.reduce((sum, val) => sum + val, 0) / data.length;
  const stdDev = Math.sqrt(variance);

  return data.map((val, index) => {
    const zScore = Math.abs((val - mean) / stdDev);
    return {
      index,
      value: val,
      isAnomaly: zScore > threshold,
      zScore: zScore.toFixed(2)
    };
  });
}

/**
 * Sleep function for delays
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Log with timestamp
 */
function log(message, level = 'info') {
  const timestamp = new Date().toISOString();
  const levels = { debug: 0, info: 1, warn: 2, error: 3 };
  const logLevel = levels[process.env.LOG_LEVEL] || 1;

  if (levels[level] >= logLevel) {
    console.log(`[${timestamp}] [${level.toUpperCase()}] ${message}`);
  }
}

module.exports = {
  formatCurrency,
  formatNumber,
  formatPercent,
  calculateChange,
  getDateRange,
  getPreviousPeriod,
  rollingAverage,
  detectAnomalies,
  sleep,
  log
};
