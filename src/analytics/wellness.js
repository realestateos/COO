/**
 * Burnout Detection Module
 * Track ISA performance trends, detect declining metrics, suggest breaks/coaching
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const Storage = require('../utils/storage');
const { log } = require('../utils/calculations');

class BurnoutDetection {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.storage = new Storage();
    
    // Thresholds for burnout indicators
    this.thresholds = {
      callDecline: 0.3,      // 30% decrease in calls
      appointmentDecline: 0.4, // 40% decrease in appointments
      talkTimeDecline: 0.25,  // 25% decrease in talk time
      consecutiveLowDays: 3,  // 3 consecutive days below baseline
      noImprovementDays: 5    // 5 days with no improvement
    };
  }

  /**
   * Analyze ISA for burnout indicators
   */
  async analyzeISA(isaId, isaName) {
    try {
      // Get 14 days of performance data
      const days = 14;
      const endDate = new Date().toISOString().split('T')[0];
      const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      // Get daily metrics
      const dailyMetrics = await this.getDailyMetrics(isaId, startDate, endDate);
      
      // Calculate trends
      const trends = this.calculateTrends(dailyMetrics);
      
      // Identify burnout indicators
      const indicators = this.identifyBurnoutIndicators(dailyMetrics, trends);
      
      // Calculate wellness score (100 = great, 0 = burnout risk)
      const wellnessScore = this.calculateWellnessScore(indicators, trends);
      
      // Generate recommendations
      const recommendations = this.generateRecommendations(indicators, wellnessScore);

      const analysis = {
        isaId,
        isaName,
        analyzedAt: new Date().toISOString(),
        period: { startDate, endDate },
        wellnessScore,
        status: this.determineStatus(wellnessScore, indicators),
        indicators,
        trends,
        recommendations,
        dailyMetrics: dailyMetrics.slice(-7) // Last 7 days only
      };

      // Store analysis
      this.storage.saveSnapshot('wellness', analysis);

      return analysis;
    } catch (error) {
      log(`Failed to analyze ISA ${isaName}: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Get daily metrics for ISA
   */
  async getDailyMetrics(isaId, startDate, endDate) {
    const metrics = [];
    const start = new Date(startDate);
    const end = new Date(endDate);

    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const dateStr = d.toISOString().split('T')[0];
      
      try {
        const dayMetrics = await this.isaKPI.getISAPerformance(dateStr, dateStr, isaId);
        metrics.push({
          date: dateStr,
          calls: dayMetrics.calls.total,
          talkTime: parseFloat(dayMetrics.calls.talkTimeDaily),
          appointments: dayMetrics.appointments.set,
          contacts: dayMetrics.contacts.total,
          score: this.isaKPI.calculateISAScore(dayMetrics)
        });
      } catch (error) {
        metrics.push({
          date: dateStr,
          calls: 0,
          talkTime: 0,
          appointments: 0,
          contacts: 0,
          score: 0,
          error: true
        });
      }
    }

    return metrics;
  }

  /**
   * Calculate performance trends
   */
  calculateTrends(dailyMetrics) {
    if (dailyMetrics.length < 7) {
      return { insufficient: true, message: 'Need at least 7 days of data' };
    }

    const firstHalf = dailyMetrics.slice(0, Math.floor(dailyMetrics.length / 2));
    const secondHalf = dailyMetrics.slice(Math.floor(dailyMetrics.length / 2));

    const avg = (arr, field) => arr.reduce((sum, d) => sum + d[field], 0) / arr.length;

    const firstAvgCalls = avg(firstHalf, 'calls');
    const secondAvgCalls = avg(secondHalf, 'calls');
    const callChange = firstAvgCalls > 0 
      ? ((secondAvgCalls - firstAvgCalls) / firstAvgCalls) 
      : 0;

    const firstAvgAppts = avg(firstHalf, 'appointments');
    const secondAvgAppts = avg(secondHalf, 'appointments');
    const apptChange = firstAvgAppts > 0 
      ? ((secondAvgAppts - firstAvgAppts) / firstAvgAppts) 
      : 0;

    const firstAvgTalk = avg(firstHalf, 'talkTime');
    const secondAvgTalk = avg(secondHalf, 'talkTime');
    const talkChange = firstAvgTalk > 0 
      ? ((secondAvgTalk - firstAvgTalk) / firstAvgTalk) 
      : 0;

    const firstAvgScore = avg(firstHalf, 'score');
    const secondAvgScore = avg(secondHalf, 'score');
    const scoreChange = firstAvgScore > 0 
      ? ((secondAvgScore - firstAvgScore) / firstAvgScore) 
      : 0;

    return {
      callChange: (callChange * 100).toFixed(1),
      apptChange: (apptChange * 100).toFixed(1),
      talkChange: (talkChange * 100).toFixed(1),
      scoreChange: (scoreChange * 100).toFixed(1),
      direction: scoreChange < -0.1 ? 'declining' : scoreChange > 0.1 ? 'improving' : 'stable'
    };
  }

  /**
   * Identify burnout indicators
   */
  identifyBurnoutIndicators(dailyMetrics, trends) {
    const indicators = [];

    // Check for declining trends
    if (parseFloat(trends.callChange) < -30) {
      indicators.push({
        type: 'call_decline',
        severity: parseFloat(trends.callChange) < -50 ? 'high' : 'medium',
        message: `Call volume decreased ${trends.callChange}%`,
        value: trends.callChange
      });
    }

    if (parseFloat(trends.apptChange) < -40) {
      indicators.push({
        type: 'appt_decline',
        severity: parseFloat(trends.apptChange) < -60 ? 'high' : 'medium',
        message: `Appointments decreased ${trends.apptChange}%`,
        value: trends.apptChange
      });
    }

    if (parseFloat(trends.talkChange) < -25) {
      indicators.push({
        type: 'talk_decline',
        severity: parseFloat(trends.talkChange) < -40 ? 'high' : 'medium',
        message: `Talk time decreased ${trends.talkChange}%`,
        value: trends.talkChange
      });
    }

    // Check for consecutive low days
    const recentDays = dailyMetrics.slice(-5);
    const lowDays = recentDays.filter(d => d.score < 50).length;
    if (lowDays >= 3) {
      indicators.push({
        type: 'consecutive_low',
        severity: lowDays >= 4 ? 'high' : 'medium',
        message: `${lowDays} of last 5 days with low performance`,
        value: lowDays
      });
    }

    // Check for zero appointment days
    const zeroApptDays = recentDays.filter(d => d.appointments === 0).length;
    if (zeroApptDays >= 4) {
      indicators.push({
        type: 'no_appointments',
        severity: zeroApptDays >= 5 ? 'high' : 'medium',
        message: `${zeroApptDays} of last 5 days with no appointments set`,
        value: zeroApptDays
      });
    }

    // Check for declining call quality (short calls)
    const avgCallDuration = dailyMetrics.slice(-3).reduce((sum, d) => sum + d.talkTime, 0) / 3;
    if (avgCallDuration < 2) {
      indicators.push({
        type: 'call_quality',
        severity: avgCallDuration < 1 ? 'high' : 'medium',
        message: `Low engagement: ${avgCallDuration.toFixed(1)} hrs talk time avg`,
        value: avgCallDuration
      });
    }

    return indicators;
  }

  /**
   * Calculate wellness score
   */
  calculateWellnessScore(indicators, trends) {
    let score = 100;

    // Deduct points for each indicator
    indicators.forEach(ind => {
      const deduction = ind.severity === 'high' ? 20 : 10;
      score -= deduction;
    });

    // Additional deductions for trend direction
    if (trends.direction === 'declining') {
      score -= 15;
    }

    return Math.max(0, score);
  }

  /**
   * Determine wellness status
   */
  determineStatus(score, indicators) {
    const highSeverity = indicators.filter(i => i.severity === 'high').length;
    
    if (score >= 80) return 'healthy';
    if (score >= 60) return 'watch';
    if (score >= 40 || highSeverity >= 2) return 'concern';
    return 'at_risk';
  }

  /**
   * Generate recommendations
   */
  generateRecommendations(indicators, wellnessScore) {
    const recommendations = [];

    if (wellnessScore < 40) {
      recommendations.push({
        priority: 'urgent',
        action: 'Schedule 1-on-1 coaching session immediately',
        reason: 'Multiple burnout indicators detected'
      });
      recommendations.push({
        priority: 'urgent',
        action: 'Consider temporary call volume reduction',
        reason: 'Prevent further decline'
      });
    }

    if (wellnessScore < 60) {
      recommendations.push({
        priority: 'high',
        action: 'Review recent call recordings for coaching opportunities',
        reason: 'Performance declining'
      });
    }

    // Specific recommendations based on indicators
    const hasCallDecline = indicators.some(i => i.type === 'call_decline');
    if (hasCallDecline) {
      recommendations.push({
        priority: 'medium',
        action: 'Focus on call quality over quantity - aim for 3 quality conversations',
        reason: 'Call volume declining'
      });
    }

    const hasApptDecline = indicators.some(i => i.type === 'appt_decline');
    if (hasApptDecline) {
      recommendations.push({
        priority: 'medium',
        action: 'Role-play appointment-setting scripts',
        reason: 'Appointment rate declining'
      });
    }

    const hasNoAppts = indicators.some(i => i.type === 'no_appointments');
    if (hasNoAppts) {
      recommendations.push({
        priority: 'high',
        action: 'Listen to top performer calls for technique comparison',
        reason: 'No appointments in recent days'
      });
    }

    const hasConsecutiveLow = indicators.some(i => i.type === 'consecutive_low');
    if (hasConsecutiveLow) {
      recommendations.push({
        priority: 'medium',
        action: 'Take a break - even a 15-minute walk can reset mindset',
        reason: 'Multiple consecutive low days'
      });
    }

    // Positive reinforcement
    if (wellnessScore >= 80) {
      recommendations.push({
        priority: 'low',
        action: 'Great performance! Share your techniques with the team',
        reason: 'Strong performance maintained'
      });
    }

    return recommendations;
  }

  /**
   * Analyze all ISAs
   */
  async analyzeAllISAs() {
    try {
      const team = await this.api.getTeamMembers();
      const isas = team.filter(m => m.role === 'ISA' || m.role === 'Inside Sales');

      const results = [];
      for (const isa of isas) {
        const analysis = await this.analyzeISA(isa.id, isa.name);
        results.push(analysis);
      }

      // Sort by wellness score
      results.sort((a, b) => a.wellnessScore - b.wellnessScore);

      return {
        analyzedAt: new Date().toISOString(),
        totalAnalyzed: results.length,
        atRisk: results.filter(r => r.status === 'at_risk'),
        concern: results.filter(r => r.status === 'concern'),
        watch: results.filter(r => r.status === 'watch'),
        healthy: results.filter(r => r.status === 'healthy'),
        all: results
      };
    } catch (error) {
      log(`Failed to analyze all ISAs: ${error.message}`, 'error');
      throw error;
    }
  }

  /**
   * Format analysis as text report
   */
  formatAsText(analysis) {
    const statusEmoji = {
      healthy: '✅',
      watch: '👀',
      concern: '⚠️',
      at_risk: '🚨'
    };

    const lines = [
      `${statusEmoji[analysis.status]} ${analysis.isaName}`,
      `Wellness Score: ${analysis.wellnessScore}/100 (${analysis.status})`,
      ''
    ];

    if (analysis.indicators.length > 0) {
      lines.push('Indicators:');
      analysis.indicators.forEach(ind => {
        const emoji = ind.severity === 'high' ? '🔴' : '🟡';
        lines.push(`  ${emoji} ${ind.message}`);
      });
      lines.push('');
    }

    if (analysis.recommendations.length > 0) {
      lines.push('Recommendations:');
      analysis.recommendations.forEach(rec => {
        const emoji = rec.priority === 'urgent' ? '🔴' : rec.priority === 'high' ? '🟠' : '🟢';
        lines.push(`  ${emoji} ${rec.action}`);
      });
    }

    return lines.join('\n');
  }

  /**
   * Update thresholds
   */
  updateThresholds(newThresholds) {
    this.thresholds = { ...this.thresholds, ...newThresholds };
    log('Wellness thresholds updated', 'info');
  }
}

module.exports = BurnoutDetection;

// Run if called directly
if (require.main === module) {
  const detector = new BurnoutDetection();
  
  detector.analyzeAllISAs()
    .then(result => {
      console.log('\n=== TEAM WELLNESS REPORT ===\n');
      result.all.forEach(analysis => {
        console.log(detector.formatAsText(analysis));
        console.log('\n---\n');
      });
    })
    .catch(err => {
      console.error('Analysis failed:', err);
      process.exit(1);
    });
}
