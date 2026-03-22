/**
 * Daily Morning Brief Generator
 * Creates the daily COO standup report
 */

const LoftyAPI = require('../api/lofty');
const InsideSalesKPI = require('../kpi/inside-sales');
const ConversionKPI = require('../kpi/conversion');
const FinanceKPI = require('../kpi/finance');

class DailyBrief {
  constructor() {
    this.api = new LoftyAPI();
    this.isaKPI = new InsideSalesKPI(this.api);
    this.conversionKPI = new ConversionKPI(this.api);
    this.financeKPI = new FinanceKPI(this.api);
  }

  /**
   * Generate daily brief
   */
  async generate(date = new Date()) {
    const yesterday = new Date(date);
    yesterday.setDate(yesterday.getDate() - 1);
    
    const yesterdayStr = yesterday.toISOString().split('T')[0];
    const todayStr = date.toISOString().split('T')[0];

    const [isaMetrics, responseTime, pipeline, pending] = await Promise.all([
      this.isaKPI.getISAPerformance(yesterdayStr, todayStr),
      this.isaKPI.getResponseTimeMetrics(24),
      this.conversionKPI.getPendingPipeline(),
      this.financeKPI.getPendingRevenue()
    ]);

    const alerts = this.generateAlerts(isaMetrics, responseTime, pipeline);

    return {
      date: todayStr,
      alerts,
      isaPerformance: isaMetrics,
      responseTime,
      pipeline,
      pendingRevenue: pending,
      summary: this.generateSummary(isaMetrics, responseTime, pipeline, pending)
    };
  }

  /**
   * Generate alerts requiring attention
   */
  generateAlerts(isaMetrics, responseTime, pipeline) {
    const alerts = [];

    // SLA breach
    if (!responseTime.isCompliant) {
      alerts.push({
        severity: 'critical',
        type: 'sla',
        message: `SLA compliance at ${responseTime.slaCompliance}% (target: 90%)`,
        action: 'Review uncontacted leads immediately'
      });
    }

    // ISA performance
    if (!isaMetrics.performance.callTargetMet) {
      alerts.push({
        severity: 'warning',
        type: 'isa',
        message: `Call volume below target: ${isaMetrics.calls.total} calls (target: ${isaMetrics.calls.target})`,
        action: 'Coach ISAs on dial volume'
      });
    }

    if (!isaMetrics.performance.talkTimeTargetMet) {
      alerts.push({
        severity: 'warning',
        type: 'isa',
        message: `Talk time below target: ${isaMetrics.calls.talkTimeDaily}hrs (target: 6hrs)`,
        action: 'Review call quality and connection rates'
      });
    }

    if (!isaMetrics.performance.appointmentTargetMet) {
      alerts.push({
        severity: 'warning',
        type: 'isa',
        message: `Appointments below target: ${isaMetrics.appointments.set} (target: ${isaMetrics.appointments.target})`,
        action: 'Focus on appointment setting scripts'
      });
    }

    // Pipeline
    if (pipeline.totalPending === 0) {
      alerts.push({
        severity: 'warning',
        type: 'pipeline',
        message: 'No pending deals in pipeline',
        action: 'Focus on getting listings under contract'
      });
    }

    return alerts;
  }

  /**
   * Generate executive summary
   */
  generateSummary(isaMetrics, responseTime, pipeline, pending) {
    const status = responseTime.isCompliant && isaMetrics.performance.appointmentTargetMet
      ? 'on_track'
      : 'needs_attention';

    return {
      status,
      headline: status === 'on_track' 
        ? 'Operations on track for the day'
        : 'Operations need attention - see alerts',
      keyMetrics: {
        calls: isaMetrics.calls.total,
        appointments: isaMetrics.appointments.set,
        pipelineValue: pipeline.totalValue,
        slaCompliance: responseTime.slaCompliance
      },
      priorities: this.generatePriorities(isaMetrics, responseTime, pipeline)
    };
  }

  /**
   * Generate today's priorities
   */
  generatePriorities(isaMetrics, responseTime, pipeline) {
    const priorities = [];

    if (!responseTime.isCompliant) {
      priorities.push('Contact all leads outside SLA immediately');
    }

    if (!isaMetrics.performance.callTargetMet) {
      priorities.push('Increase ISA dial volume to hit 100 calls/ISA');
    }

    if (!isaMetrics.performance.appointmentTargetMet) {
      priorities.push('Focus on appointment-setting during calls');
    }

    if (priorities.length === 0) {
      priorities.push('Maintain current performance levels');
      priorities.push('Focus on lead quality and conversion');
    }

    return priorities;
  }

  /**
   * Format report as text
   */
  formatAsText(report) {
    const lines = [
      `📊 COO DAILY BRIEF — ${report.date}`,
      '',
      '═══════════════════════════════════════════',
      ''
    ];

    // Alerts
    if (report.alerts.length > 0) {
      lines.push('🔥 CRITICAL ALERTS:');
      lines.push('');
      for (const alert of report.alerts) {
        const icon = alert.severity === 'critical' ? '🔴' : '🟡';
        lines.push(`${icon} ${alert.message}`);
        lines.push(`   → ${alert.action}`);
        lines.push('');
      }
      lines.push('═══════════════════════════════════════════');
      lines.push('');
    }

    // Summary
    lines.push(`📈 STATUS: ${report.summary.status === 'on_track' ? '✅ On Track' : '⚠️ Needs Attention'}`);
    lines.push(`   ${report.summary.headline}`);
    lines.push('');

    // Key Metrics
    lines.push('📊 KEY METRICS:');
    lines.push(`   Calls: ${report.summary.keyMetrics.calls}`);
    lines.push(`   Appointments: ${report.summary.keyMetrics.appointments}`);
    lines.push(`   Pipeline: $${parseInt(report.summary.keyMetrics.pipelineValue).toLocaleString()}`);
    lines.push(`   SLA: ${report.summary.keyMetrics.slaCompliance}%`);
    lines.push('');

    // ISA Performance
    lines.push('📞 ISA PERFORMANCE:');
    lines.push(`   Calls: ${report.isaPerformance.calls.total} (avg: ${report.isaPerformance.calls.dailyAverage}/day)`);
    lines.push(`   Talk Time: ${report.isaPerformance.calls.talkTimeHours} hrs`);
    lines.push(`   Contacts: ${report.isaPerformance.contacts.total} (${report.isaPerformance.contacts.rate}%)`);
    lines.push(`   Appointments: ${report.isaPerformance.appointments.set} (${report.isaPerformance.appointments.showRate}% show rate)`);
    lines.push('');

    // Pipeline
    lines.push('💼 PIPELINE:');
    lines.push(`   Pending Deals: ${report.pipeline.totalPending}`);
    lines.push(`   Total Value: $${parseInt(report.pipeline.totalValue).toLocaleString()}`);
    lines.push(`   Pending GCI: $${parseInt(report.pendingRevenue.pendingGCI).toLocaleString()}`);
    lines.push('');

    // Priorities
    lines.push('🎯 TODAY\'S PRIORITIES:');
    for (const priority of report.summary.priorities) {
      lines.push(`   • ${priority}`);
    }
    lines.push('');

    lines.push('═══════════════════════════════════════════');

    return lines.join('\n');
  }

  /**
   * Run the daily brief
   */
  async run() {
    try {
      console.log('Generating daily brief...\n');
      const report = await this.generate();
      console.log(this.formatAsText(report));
      return report;
    } catch (error) {
      console.error('Failed to generate daily brief:', error.message);
      throw error;
    }
  }
}

// Run if called directly
if (require.main === module) {
  const brief = new DailyBrief();
  brief.run();
}

module.exports = DailyBrief;
